import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { contacts, flows, historyEvents, projects, staff } from "@/lib/db/schema";
import { autoStartOnCreate, startChosenOnCreate } from "@/lib/project-flow/auto-start";
import { ensureAssignClientTask } from "@/lib/project-flow/admin-tasks";
import type { FlowExecutor } from "@/lib/project-flow/db";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import { projectCoverUrl } from "@/lib/proyectos-v2/cover-url";
import { recordChange, recordChanges } from "@/lib/repositories/history-repository";
import { isProjectNameTaken } from "@/lib/repositories/projects-repository";
import {
  PROSPECT_STAGE_LABEL,
  type ProjectKind,
  type ProjectScope,
  type ProspectDraft,
  type ProspectKpis,
  type ProspectRow,
  type ProspectStage,
  type ProspectosFilters,
  type ProspectosPageData,
} from "@/lib/types/proyectos-v2";

/**
 * Prospects (Proyectos v2, plan P2 to P4, P13, #1210): `projects` rows with
 * status `prospecto`. No Drive folders, etapa or tasks until promotion. Errors
 * thrown as `flowError` codes: NOT_FOUND, NAME_TAKEN, INVALID, EMPTY.
 */

/** Fields whose change is written to `history_events` (entity `project`). */
const PROSPECT_TRACKED_FIELDS = [
  "name",
  "prospectStage",
  "estimatedValueMxn",
  "nextStepOn",
  "nextStepNote",
  "projectKind",
  "scope",
  "clientId",
  "managerId",
] as const;

const WEEKS = 4;

type RawRow = {
  id: string;
  name: string;
  stage: ProspectStage | null;
  value: number | null;
  next_step_on: string | null;
  next_step_note: string | null;
  project_kind: ProjectKind | null;
  scope: ProjectScope | null;
  client_id: string | null;
  client_name: string | null;
  manager_id: string | null;
  manager_name: string | null;
  has_cover: boolean;
  cover_updated_at: string | null;
  activity_at: string | null;
  activity_kind: "cambio" | "comentario" | null;
  activity_field: string | null;
  activity_after: string | null;
  activity_comment: string | null;
  created_at: string;
  updated_at: string;
};

const iso = (column: ReturnType<typeof sql>) =>
  sql`to_char(${column} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** One short line for the latest history event of a prospect. */
export function prospectActivityText(
  kind: "cambio" | "comentario" | null,
  field: string | null,
  after: string | null,
  comment: string | null,
): string | null {
  if (kind === "comentario") return comment ? (comment.length > 80 ? `${comment.slice(0, 79)}…` : comment) : "Comentario";
  if (kind !== "cambio" || !field) return null;
  switch (field) {
    case "created":
      return "Prospecto creado";
    case "prospectStage":
      return `Etapa: ${after ? (PROSPECT_STAGE_LABEL[after as ProspectStage] ?? after) : "sin etapa"}`;
    case "estimatedValueMxn":
      return "Valor estimado actualizado";
    case "nextStepOn":
    case "nextStepNote":
      return "Próximo paso actualizado";
    case "managerId":
      return "Responsable cambiado";
    case "clientId":
      return "Cliente actualizado";
    case "projectKind":
    case "scope":
      return "Tipo de proyecto actualizado";
    case "name":
      return "Nombre actualizado";
    case "deleted":
      return after === "true" ? "Prospecto borrado" : "Prospecto restaurado";
    case "status":
      return after === "activo" ? "Promovido a En proceso" : "Estado actualizado";
    default:
      return "Prospecto actualizado";
  }
}

function toRow(r: RawRow): ProspectRow {
  return {
    id: r.id,
    name: r.name,
    stage: r.stage ?? "en_revision",
    estimatedValueMxn: r.value === null ? null : Number(r.value),
    nextStepOn: r.next_step_on,
    nextStepNote: r.next_step_note,
    projectKind: r.project_kind,
    scope: r.scope,
    clientId: r.client_id,
    clientName: r.client_name,
    coverUrl: r.has_cover ? projectCoverUrl(r.id, r.cover_updated_at, 128) : null,
    managerId: r.manager_id,
    managerName: r.manager_name,
    lastActivityAt: r.activity_at,
    lastActivityText: prospectActivityText(r.activity_kind, r.activity_field, r.activity_after, r.activity_comment),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * The prospect rows, newest change first, with the latest history event of
 * each one through a single lateral join. `where` narrows the live prospects.
 */
async function selectRows(exec: FlowExecutor, where: ReturnType<typeof sql>): Promise<ProspectRow[]> {
  const rows = await exec.execute<RawRow>(sql`
    select
      ${projects.id} as id,
      ${projects.name} as name,
      ${projects.prospectStage} as stage,
      ${projects.estimatedValueMxn}::float8 as value,
      to_char(${projects.nextStepOn}, 'YYYY-MM-DD') as next_step_on,
      ${projects.nextStepNote} as next_step_note,
      ${projects.projectKind} as project_kind,
      ${projects.scope} as scope,
      ${projects.clientId} as client_id,
      ${contacts.name} as client_name,
      ${projects.managerId} as manager_id,
      nullif(trim(concat_ws(' ', ${staff.name}, ${staff.lastName})), '') as manager_name,
      (${projects.coverDriveFileId} is not null or ${projects.photosFolderId} is not null) as has_cover,
      ${iso(sql`${projects.coverUpdatedAt}`)} as cover_updated_at,
      ${iso(sql`la.event_at`)} as activity_at,
      la.kind as activity_kind,
      la.field as activity_field,
      la.after_value as activity_after,
      la.comment as activity_comment,
      ${iso(sql`${projects.createdAt}`)} as created_at,
      ${iso(sql`${projects.updatedAt}`)} as updated_at
    from ${projects}
    left join ${contacts} on ${contacts.id} = ${projects.clientId}
    left join ${staff} on ${staff.id} = ${projects.managerId}
    left join lateral (
      select he.event_at, he.kind, he.field, he.after_value, he.comment
      from ${historyEvents} he
      where he.entity = 'project' and he.entity_id = ${projects.id}
      order by he.event_at desc, he.created_at desc
      limit 1
    ) la on true
    where ${where}
    order by ${projects.updatedAt} desc, ${projects.name} asc
  `);
  return Array.from(rows, toRow);
}

const liveProspect = sql`${projects.status} = 'prospecto' and ${projects.deletedAt} is null`;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * `qk.proyectos.prospectos(f)`: the filtered rows and the KPIs of every live
 * prospect (the tiles do not follow the filters). Two statements: the rows
 * with their latest activity, and one aggregate with the potential value of
 * each of the last 4 weeks.
 */
export async function listProspects(
  filters: ProspectosFilters,
  today: string,
  now: Date = new Date(),
): Promise<ProspectosPageData> {
  const q = filters.q.trim();
  const where = sql`${liveProspect}
    ${filters.stage ? sql`and ${projects.prospectStage} = ${filters.stage}` : sql``}
    ${filters.responsable ? sql`and ${projects.managerId} = ${filters.responsable}` : sql``}
    ${
      q
        ? sql`and (${projects.name} ilike ${`%${escapeLike(q)}%`} or ${contacts.name} ilike ${`%${escapeLike(q)}%`})`
        : sql``
    }`;

  const weekEnds = Array.from({ length: WEEKS - 1 }, (_, i) => (WEEKS - 1 - i) * 7);
  const weekly = weekEnds.map(
    (days, i) =>
      sql`coalesce(sum(${projects.estimatedValueMxn}) filter (where ${projects.createdAt} <= ${now.toISOString()}::timestamptz - make_interval(days => ${sql.raw(String(days))})), 0)::float8 as w${sql.raw(String(i))}`,
  );

  const [rows, kpiRows] = await Promise.all([
    selectRows(db, where),
    db.execute<Record<string, number>>(sql`
      select
        count(*)::int as total,
        coalesce(sum(${projects.estimatedValueMxn}), 0)::float8 as value,
        count(*) filter (where ${projects.prospectStage} = 'en_revision')::int as en_revision,
        count(*) filter (where ${projects.prospectStage} = 'propuesta_enviada')::int as propuesta_enviada,
        count(*) filter (where ${projects.prospectStage} = 'seguimiento')::int as seguimiento,
        count(*) filter (where ${projects.nextStepOn} <= ${today}::date)::int as due,
        ${sql.join(weekly, sql`, `)}
      from ${projects}
      where ${liveProspect}
    `),
  ]);

  const k = Array.from(kpiRows)[0] ?? {};
  const potential = Number(k.value ?? 0);
  const kpis: ProspectKpis = {
    count: Number(k.total ?? 0),
    potentialValueMxn: potential,
    byStage: {
      en_revision: Number(k.en_revision ?? 0),
      propuesta_enviada: Number(k.propuesta_enviada ?? 0),
      seguimiento: Number(k.seguimiento ?? 0),
    },
    followUpsDue: Number(k.due ?? 0),
    weeklyValueMxn: [...weekEnds.map((_, i) => Number(k[`w${i}`] ?? 0)), potential],
  };
  return { rows, kpis };
}

/** One live prospect row, or null. */
export async function getProspectRow(id: string, exec: FlowExecutor = db): Promise<ProspectRow | null> {
  const [row] = await selectRows(exec, sql`${liveProspect} and ${projects.id} = ${id}`);
  return row ?? null;
}

/** NAME_TAKEN: another live prospect with the same name, case-insensitive. */
async function assertProspectNameFree(exec: FlowExecutor, name: string, exceptId?: string): Promise<void> {
  const [clash] = await exec
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        isNull(projects.deletedAt),
        eq(projects.status, "prospecto"),
        sql`lower(${projects.name}) = lower(${name})`,
        exceptId ? ne(projects.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (clash) throw flowError(FLOW_ERROR.NAME_TAKEN);
}

/** INVALID unless the contact is a live cliente. */
async function assertClient(exec: FlowExecutor, clientId: string): Promise<void> {
  const [row] = await exec
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, clientId), eq(contacts.type, "cliente"), isNull(contacts.deletedAt)))
    .limit(1);
  if (!row) throw flowError(FLOW_ERROR.INVALID, "clientId");
}

/** INVALID unless the staff member is live and active. */
async function assertResponsable(exec: FlowExecutor, managerId: string): Promise<void> {
  const rows = await exec
    .select({ id: staff.id })
    .from(staff)
    .where(and(inArray(staff.id, [managerId]), eq(staff.active, true), isNull(staff.deletedAt)))
    .limit(1);
  if (rows.length === 0) throw flowError(FLOW_ERROR.INVALID, "managerId");
}

const clean = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Column values of a draft (or a patch): only the keys that are present. */
function draftValues(draft: Partial<ProspectDraft>): Partial<typeof projects.$inferInsert> {
  const values: Partial<typeof projects.$inferInsert> = {};
  if (draft.name !== undefined) values.name = draft.name.trim();
  if (draft.stage !== undefined) values.prospectStage = draft.stage;
  if (draft.estimatedValueMxn !== undefined) {
    values.estimatedValueMxn = draft.estimatedValueMxn === null ? null : draft.estimatedValueMxn.toFixed(2);
  }
  if (draft.nextStepOn !== undefined) values.nextStepOn = draft.nextStepOn;
  if (draft.nextStepNote !== undefined) values.nextStepNote = clean(draft.nextStepNote);
  if (draft.projectKind !== undefined) values.projectKind = draft.projectKind;
  if (draft.scope !== undefined) values.scope = draft.scope;
  if (draft.clientId !== undefined) values.clientId = draft.clientId;
  if (draft.managerId !== undefined) values.managerId = draft.managerId;
  return values;
}

/**
 * Quick create: status `prospecto`, stage `en_revision` (unless given),
 * responsable = the creator (unless given). One insert and one `created`
 * history row; no Drive call, etapa or task.
 */
export async function createProspect(draft: ProspectDraft, actorId: string): Promise<ProspectRow> {
  const name = draft.name.trim();
  if (!name) throw flowError(FLOW_ERROR.EMPTY);
  try {
    const id = await db.transaction(async (tx) => {
      await assertProspectNameFree(tx, name);
      if (draft.clientId) await assertClient(tx, draft.clientId);
      if (draft.managerId) await assertResponsable(tx, draft.managerId);
      const [row] = await tx
        .insert(projects)
        .values({
          ...draftValues(draft),
          name,
          status: "prospecto",
          prospectStage: draft.stage ?? "en_revision",
          managerId: draft.managerId === undefined ? actorId : draft.managerId,
        })
        .returning({ id: projects.id, name: projects.name });
      await recordChange(
        { entity: "project", entityId: row.id, actorId, field: "created", before: null, after: row.name },
        tx,
      );
      return row.id;
    });
    return (await getProspectRow(id))!;
  } catch (err) {
    if (isProjectNameTaken(err)) throw flowError(FLOW_ERROR.NAME_TAKEN);
    throw err;
  }
}

/** Inline edit. One history row per changed field. Errors: NOT_FOUND, EMPTY, NAME_TAKEN, INVALID. */
export async function updateProspect(id: string, patch: Partial<ProspectDraft>, actorId: string): Promise<ProspectRow> {
  const values = draftValues(patch);
  if (values.name !== undefined && !values.name) throw flowError(FLOW_ERROR.EMPTY);
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), eq(projects.status, "prospecto"), isNull(projects.deletedAt)))
      .limit(1)
      .for("update");
    if (!before) throw flowError(FLOW_ERROR.NOT_FOUND);
    if (values.name !== undefined && values.name.toLowerCase() !== before.name.toLowerCase()) {
      await assertProspectNameFree(tx, values.name, id);
    }
    if (patch.clientId) await assertClient(tx, patch.clientId);
    if (patch.managerId) await assertResponsable(tx, patch.managerId);
    if (Object.keys(values).length === 0) return;
    const [after] = await tx.update(projects).set(values).where(eq(projects.id, id)).returning();
    await recordChanges(
      { entity: "project", entityId: id, actorId, before, after, fields: PROSPECT_TRACKED_FIELDS },
      tx,
    );
  }).catch((err) => {
    if (isProjectNameTaken(err)) throw flowError(FLOW_ERROR.NAME_TAKEN);
    throw err;
  });
  return (await getProspectRow(id))!;
}

/** Soft delete; history is never deleted. Errors: NOT_FOUND. */
export async function softDeleteProspect(id: string, actorId: string): Promise<{ id: string }> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(projects)
      .set({ deletedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.status, "prospecto"), isNull(projects.deletedAt)))
      .returning({ id: projects.id });
    if (!row) throw flowError(FLOW_ERROR.NOT_FOUND);
    await recordChange({ entity: "project", entityId: id, actorId, field: "deleted", before: false, after: true }, tx);
  });
  return { id };
}

/** Undo of the delete. Errors: NOT_FOUND, NAME_TAKEN (a live prospect took the name meanwhile). */
export async function restoreProspect(id: string, actorId: string): Promise<{ id: string }> {
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.status, "prospecto"), isNotNull(projects.deletedAt)))
        .limit(1)
        .for("update");
      if (!row) throw flowError(FLOW_ERROR.NOT_FOUND);
      await assertProspectNameFree(tx, row.name, id);
      await tx.update(projects).set({ deletedAt: null }).where(eq(projects.id, id));
      await recordChange(
        { entity: "project", entityId: id, actorId, field: "deleted", before: true, after: false },
        tx,
      );
    });
  } catch (err) {
    if (isProjectNameTaken(err)) throw flowError(FLOW_ERROR.NAME_TAKEN);
    throw err;
  }
  return { id };
}

/** The chosen flow (INVALID unless active), else the default flow, else null. */
async function resolveFlowId(tx: FlowExecutor, flowId: string | undefined): Promise<string | null> {
  if (flowId) {
    const [chosen] = await tx
      .select({ id: flows.id })
      .from(flows)
      .where(and(eq(flows.id, flowId), eq(flows.active, true)))
      .limit(1);
    if (!chosen) throw flowError(FLOW_ERROR.INVALID, "flowId");
    return chosen.id;
  }
  const [fallback] = await tx.select({ id: flows.id }).from(flows).where(eq(flows.isDefault, true)).limit(1);
  return fallback?.id ?? null;
}

export type PromoteOptions = {
  flowId?: string;
  /** Undefined follows the flow's auto-start; null starts no etapa; an id starts that etapa. */
  startWorkflowId?: string | null;
  phaseIds?: string[];
};

/**
 * Promotion to En proceso in one transaction: status `activo`, `promoted_at`,
 * the flow, the "Asignar cliente y origen" task when there is no client, the
 * starting etapa and the history changes. Same id and history. The caller
 * schedules the Drive folders afterwards (a failure leaves the project active
 * with `drive_folder_status = failed`). Errors: NOT_FOUND, NAME_TAKEN, INVALID,
 * PHASE_MISMATCH, NO_PHASES.
 */
export async function promoteProspect(
  id: string,
  options: PromoteOptions,
  actorId: string,
  now: Date = new Date(),
): Promise<{ id: string }> {
  const { startWorkflowId, phaseIds, flowId } = options;
  if (phaseIds !== undefined && !startWorkflowId) throw flowError(FLOW_ERROR.INVALID, "phaseIds");
  try {
    await db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.status, "prospecto"), isNull(projects.deletedAt)))
        .limit(1)
        .for("update");
      if (!before) throw flowError(FLOW_ERROR.NOT_FOUND);
      // The firm-wide rule covers activo projects: another one with this name blocks the promotion.
      const [clash] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(
          and(
            isNull(projects.deletedAt),
            inArray(projects.status, ["activo", "pausado"]),
            sql`lower(${projects.name}) = lower(${before.name})`,
            ne(projects.id, id),
          ),
        )
        .limit(1);
      if (clash) throw flowError(FLOW_ERROR.NAME_TAKEN);
      const chosenFlowId = await resolveFlowId(tx, flowId);
      const [after] = await tx
        .update(projects)
        .set({
          status: "activo",
          promotedAt: now,
          prospectStage: null,
          ...(chosenFlowId ? { flowId: chosenFlowId } : {}),
        })
        .where(eq(projects.id, id))
        .returning();
      if (after.clientId === null) await ensureAssignClientTask(tx, id, actorId);
      if (startWorkflowId === undefined) await autoStartOnCreate(tx, id, actorId);
      else if (startWorkflowId !== null) await startChosenOnCreate(tx, id, actorId, startWorkflowId, phaseIds);
      await recordChange({ entity: "project", entityId: id, actorId, field: "status", before: "prospecto", after: "activo" }, tx);
      await recordChange(
        { entity: "project", entityId: id, actorId, field: "promotedAt", before: null, after: now.toISOString() },
        tx,
      );
    });
  } catch (err) {
    if (isProjectNameTaken(err)) throw flowError(FLOW_ERROR.NAME_TAKEN);
    throw err;
  }
  return { id };
}
