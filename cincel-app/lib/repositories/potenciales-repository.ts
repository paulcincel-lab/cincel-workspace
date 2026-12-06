import { and, eq, isNull, sql } from "drizzle-orm";

import { POTENCIAL_STALE_DAYS } from "@/lib/clientes-v2/potenciales";
import { db } from "@/lib/db/client";
import { contactPeople, contacts, historyEvents, projects } from "@/lib/db/schema";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import { recordChange } from "@/lib/repositories/history-repository";
import { createProspect, promoteProspect, updateProspect } from "@/lib/repositories/prospects-repository";
import type { PotencialDraft, PotencialRow, PotencialesFilters, PotencialesKpis, PotencialesPageData } from "@/lib/types/clientes-v2";
import type { ProjectKind, ProspectStage } from "@/lib/types/proyectos-v2";

/**
 * Potenciales (Clientes v2, D2, #1271): the prospects of Proyectos, seen from
 * Clientes. A potencial is a `projects` row with status `prospecto`; the
 * contact it was registered with lives on the row (`prospect_contact_*`) until
 * "Convertir en cliente" creates or links the client. Errors thrown as
 * `flowError` codes: NOT_FOUND, NAME_TAKEN, INVALID, EMPTY.
 */

type RawRow = {
  id: string;
  name: string;
  project_kind: ProjectKind | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  stage: ProspectStage | null;
  created_at: string;
  activity_at: string | null;
};

const iso = (column: ReturnType<typeof sql>) =>
  sql`to_char(${column} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

const clean = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const liveProspect = sql`${projects.status} = 'prospecto' and ${projects.deletedAt} is null`;

function toRow(r: RawRow): PotencialRow {
  return {
    id: r.id,
    name: r.name,
    projectKind: r.project_kind,
    contactName: r.contact_name,
    contactPhone: r.contact_phone,
    contactEmail: r.contact_email,
    estado: r.stage ?? "en_revision",
    createdAt: r.created_at,
    lastActivityAt: r.activity_at,
  };
}

/** The potencial rows matching `where`, newest first, each with its latest history event (one lateral join). */
async function selectRows(where: ReturnType<typeof sql>): Promise<PotencialRow[]> {
  const rows = await db.execute<RawRow>(sql`
    select
      ${projects.id} as id,
      ${projects.name} as name,
      ${projects.projectKind} as project_kind,
      coalesce(${projects.prospectContactName}, ${contacts.name}) as contact_name,
      coalesce(${projects.prospectContactPhone}, ${contacts.phone}) as contact_phone,
      coalesce(${projects.prospectContactEmail}, ${contacts.email}) as contact_email,
      ${projects.prospectStage} as stage,
      ${iso(sql`${projects.createdAt}`)} as created_at,
      ${iso(sql`la.event_at`)} as activity_at
    from ${projects}
    left join ${contacts} on ${contacts.id} = ${projects.clientId}
    left join lateral (
      select he.event_at
      from ${historyEvents} he
      where he.entity = 'project' and he.entity_id = ${projects.id}
      order by he.event_at desc, he.created_at desc
      limit 1
    ) la on true
    where ${where}
    order by ${projects.createdAt} desc, ${projects.name} asc
  `);
  return Array.from(rows, toRow);
}

/**
 * `qk.clientes.potenciales(f)`: the filtered rows and the KPIs of every live
 * prospect (the tiles do not follow the filters). Two statements.
 */
export async function listPotenciales(filters: PotencialesFilters, now: Date = new Date()): Promise<PotencialesPageData> {
  const q = filters.q.trim();
  const like = `%${escapeLike(q)}%`;
  const where = sql`${liveProspect}
    ${filters.tipoProyecto ? sql`and ${projects.projectKind} = ${filters.tipoProyecto}` : sql``}
    ${filters.estado ? sql`and ${projects.prospectStage} = ${filters.estado}` : sql``}
    ${
      q
        ? sql`and (${projects.name} ilike ${like} or ${projects.prospectContactName} ilike ${like} or ${contacts.name} ilike ${like} or ${projects.prospectContactEmail} ilike ${like})`
        : sql``
    }`;

  const [rows, kpiRows] = await Promise.all([
    selectRows(where),
    db.execute<Record<string, number>>(sql`
      select
        count(*)::int as total,
        count(*) filter (where ${projects.prospectStage} = 'propuesta_enviada')::int as en_cotizacion,
        count(*) filter (where ${projects.prospectStage} = 'seguimiento')::int as seguimiento,
        count(*) filter (
          where coalesce(
            (select max(he.event_at) from ${historyEvents} he where he.entity = 'project' and he.entity_id = ${projects.id}),
            ${projects.createdAt}
          ) < ${now.toISOString()}::timestamptz - make_interval(days => ${POTENCIAL_STALE_DAYS})
        )::int as sin_actividad
      from ${projects}
      where ${liveProspect}
    `),
  ]);

  const k = Array.from(kpiRows)[0] ?? {};
  const kpis: PotencialesKpis = {
    total: Number(k.total ?? 0),
    enCotizacion: Number(k.en_cotizacion ?? 0),
    seguimiento: Number(k.seguimiento ?? 0),
    sinActividad: Number(k.sin_actividad ?? 0),
  };
  return { kpis, rows };
}

/** One live potencial row, or null. */
export async function getPotencialRow(id: string): Promise<PotencialRow | null> {
  const [row] = await selectRows(sql`${liveProspect} and ${projects.id} = ${id}`);
  return row ?? null;
}

/** The national number as typed, with the +52 prefix added when it has none. */
export function withCountryCode(phone: string | null | undefined): string | null {
  const text = clean(phone);
  if (!text) return null;
  return text.startsWith("+") ? text : `+52 ${text}`;
}

/**
 * Registro rápido: a `prospecto` project (no Drive folders, etapa or tasks)
 * with its contact on the row. Responsable = the creator. Errors: EMPTY, NAME_TAKEN.
 */
export async function createPotencial(draft: PotencialDraft, actorId: string): Promise<PotencialRow> {
  const created = await createProspect({ name: draft.name, stage: draft.estado, projectKind: draft.projectKind }, actorId);
  await db
    .update(projects)
    .set({
      prospectContactName: clean(draft.contactName),
      prospectContactPhone: withCountryCode(draft.phone),
      prospectContactEmail: clean(draft.email)?.toLowerCase() ?? null,
    })
    .where(eq(projects.id, created.id));
  return (await getPotencialRow(created.id))!;
}

/** Edit of a potencial: the project fields through the prospect update, the contact on the row. Errors: NOT_FOUND, EMPTY, NAME_TAKEN. */
export async function updatePotencial(id: string, patch: Partial<PotencialDraft>, actorId: string): Promise<PotencialRow> {
  const projectPatch: Parameters<typeof updateProspect>[1] = {};
  if (patch.name !== undefined) projectPatch.name = patch.name;
  if (patch.projectKind !== undefined) projectPatch.projectKind = patch.projectKind;
  if (patch.estado !== undefined) projectPatch.stage = patch.estado;
  await updateProspect(id, projectPatch, actorId);

  const contact: Partial<typeof projects.$inferInsert> = {};
  if (patch.contactName !== undefined) contact.prospectContactName = clean(patch.contactName);
  if (patch.phone !== undefined) contact.prospectContactPhone = withCountryCode(patch.phone);
  if (patch.email !== undefined) contact.prospectContactEmail = clean(patch.email)?.toLowerCase() ?? null;
  if (Object.keys(contact).length > 0) {
    const updated = await db
      .update(projects)
      .set(contact)
      .where(and(eq(projects.id, id), eq(projects.status, "prospecto"), isNull(projects.deletedAt)))
      .returning({ id: projects.id });
    if (updated.length === 0) throw flowError(FLOW_ERROR.NOT_FOUND);
  }
  return (await getPotencialRow(id))!;
}

/**
 * Convertir en cliente: links the potencial to a client (the chosen one, the
 * one it already has, an existing client with the same name, or a new one made
 * from its contact) and promotes the prospect to En proceso. Same project id
 * and history. Errors: NOT_FOUND, INVALID, NAME_TAKEN. Returns the client id;
 * the caller schedules the Drive folders afterwards.
 */
export async function convertPotencial(
  id: string,
  clientId: string | null | undefined,
  actorId: string,
): Promise<{ id: string; clientId: string }> {
  const linked = await db.transaction(async (tx) => {
    const [project] = await tx
      .select({
        id: projects.id,
        name: projects.name,
        clientId: projects.clientId,
        contactName: projects.prospectContactName,
        contactPhone: projects.prospectContactPhone,
        contactEmail: projects.prospectContactEmail,
      })
      .from(projects)
      .where(and(eq(projects.id, id), eq(projects.status, "prospecto"), isNull(projects.deletedAt)))
      .limit(1)
      .for("update");
    if (!project) throw flowError(FLOW_ERROR.NOT_FOUND);

    const liveClient = and(eq(contacts.type, "cliente"), isNull(contacts.deletedAt), isNull(contacts.archivedAt));
    let target: string;
    if (clientId) {
      const [chosen] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.id, clientId), liveClient))
        .limit(1);
      if (!chosen) throw flowError(FLOW_ERROR.INVALID, "clientId");
      target = chosen.id;
    } else if (project.clientId) {
      target = project.clientId;
    } else {
      const name = clean(project.contactName) ?? project.name;
      const [same] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.type, "cliente"), isNull(contacts.deletedAt), sql`lower(${contacts.name}) = lower(${name})`))
        .limit(1);
      if (same) {
        target = same.id;
      } else {
        const [created] = await tx
          .insert(contacts)
          .values({
            type: "cliente",
            kind: "particular",
            name,
            phone: project.contactPhone,
            email: project.contactEmail,
          })
          .returning({ id: contacts.id });
        target = created.id;
        if (clean(project.contactName)) {
          await tx.insert(contactPeople).values({
            contactId: target,
            name: project.contactName!,
            phone: project.contactPhone,
            email: project.contactEmail,
            isPrimary: true,
            sortOrder: 0,
          });
        }
        await recordChange(
          { entity: "contact", entityId: target, actorId, field: "name", before: null, after: name },
          tx,
        );
      }
    }

    if (target !== project.clientId) {
      await tx.update(projects).set({ clientId: target }).where(eq(projects.id, id));
      await recordChange(
        { entity: "project", entityId: id, actorId, field: "clientId", before: project.clientId, after: target },
        tx,
      );
    }
    return target;
  });

  await promoteProspect(id, {}, actorId);
  return { id, clientId: linked };
}

/**
 * Archivar: the prospect leaves Potenciales and Prospectos as `cancelado` (it
 * shows in Proyectos › Terminados with the cancelled ones), keeping its stage,
 * contact and history. Errors: NOT_FOUND.
 */
export async function archivePotencial(id: string, actorId: string): Promise<{ id: string }> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(projects)
      .set({ status: "cancelado" })
      .where(and(eq(projects.id, id), eq(projects.status, "prospecto"), isNull(projects.deletedAt)))
      .returning({ id: projects.id });
    if (!row) throw flowError(FLOW_ERROR.NOT_FOUND);
    await recordChange(
      { entity: "project", entityId: id, actorId, field: "status", before: "prospecto", after: "cancelado" },
      tx,
    );
  });
  return { id };
}

/** Undo of "Archivar": a cancelled prospect (never promoted) is a potencial again. Errors: NOT_FOUND. */
export async function unarchivePotencial(id: string, actorId: string): Promise<{ id: string }> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(projects)
      .set({ status: "prospecto" })
      .where(
        and(
          eq(projects.id, id),
          eq(projects.status, "cancelado"),
          isNull(projects.deletedAt),
          isNull(projects.promotedAt),
          sql`${projects.prospectStage} is not null`,
        ),
      )
      .returning({ id: projects.id });
    if (!row) throw flowError(FLOW_ERROR.NOT_FOUND);
    await recordChange(
      { entity: "project", entityId: id, actorId, field: "status", before: "cancelado", after: "prospecto" },
      tx,
    );
  });
  return { id };
}
