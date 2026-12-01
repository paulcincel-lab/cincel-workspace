import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";

import { contacts, flows, flowTramos, projectMembers, projects, staff, workflows } from "@/lib/db/schema";
import { db } from "@/lib/db/client";
import { ensureAssignClientTask } from "@/lib/project-flow/admin-tasks";
import { startChosenOnCreate } from "@/lib/project-flow/auto-start";
import type { FlowExecutor } from "@/lib/project-flow/db";
import { FLOW_ERROR, flowError } from "@/lib/project-flow/errors";
import { isEtapaInFlow } from "@/lib/project-flow/flow-etapas";
import { recordChanges } from "@/lib/repositories/history-repository";
import { isProjectNameTaken } from "@/lib/repositories/projects-repository";
import type { NewProjectDraft } from "@/lib/types/proyectos-v2";

/** Who creates the project and what they may set (the action resolves it from the session). */
export type CreateProjectV2Actor = {
  staffId: string;
  /** `canSeeAdminData`: client, new client and "Quién trajo el proyecto" are admin only. */
  isAdmin: boolean;
  /** `activities.canCreateActivity`: choosing the starting etapa. */
  canPickStartEtapa: boolean;
};

export type CreateProjectV2Result = { id: string; name: string; promoted: boolean };

const validation = (detail: string) => new Error(`VALIDATION: ${detail}`);

const clean = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t ? t : null;
};

/** Live projects of these statuses cannot share a name (firm-wide rule, BE §9.9). */
async function assertNameFree(tx: FlowExecutor, name: string, exceptId?: string): Promise<void> {
  const [clash] = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        isNull(projects.deletedAt),
        inArray(projects.status, ["activo", "pausado"]),
        sql`lower(${projects.name}) = lower(${name})`,
        exceptId ? ne(projects.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (clash) throw flowError(FLOW_ERROR.NAME_TAKEN);
}

/** The chosen active flow, else the default one; VALIDATION when the chosen flow does not exist or is inactive. */
async function resolveFlow(tx: FlowExecutor, flowId: string | null): Promise<{ id: string; etapaIds: string[] } | null> {
  const [flow] = flowId
    ? await tx.select({ id: flows.id }).from(flows).where(and(eq(flows.id, flowId), eq(flows.active, true))).limit(1)
    : await tx.select({ id: flows.id }).from(flows).where(eq(flows.isDefault, true)).limit(1);
  if (!flow) {
    if (flowId) throw validation("el flujo elegido no existe o está inactivo");
    return null;
  }
  const rows = await tx.select({ workflowId: flowTramos.workflowId }).from(flowTramos).where(eq(flowTramos.flowId, flow.id));
  return { id: flow.id, etapaIds: rows.map((r) => r.workflowId) };
}

async function assertStaffExist(tx: FlowExecutor, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const found = await tx
    .select({ id: staff.id })
    .from(staff)
    .where(and(inArray(staff.id, ids), isNull(staff.deletedAt)));
  if (found.length !== new Set(ids).size) throw validation("una de las personas elegidas ya no existe");
}

/**
 * Creates a project from the Nuevo proyecto draft in ONE transaction (#1216):
 * the row with every field, the client (existing or new), the members, the
 * assign-client task, the starting etapa and the history. A failure in any
 * part rolls back the whole project. With `draft.prospectId` the prospect is
 * promoted in place (same id and history) instead of inserting a row.
 * Drive folders are the action's `after()` work. Errors: VALIDATION, NAME_TAKEN,
 * NOT_FOUND, FORBIDDEN, INVALID, PHASE_MISMATCH, NO_PHASES.
 */
export async function createProjectFromDraft(draft: NewProjectDraft, actor: CreateProjectV2Actor): Promise<CreateProjectV2Result> {
  const name = draft.name.trim();
  if (!name) throw flowError(FLOW_ERROR.EMPTY);
  if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) {
    throw validation("la fecha de entrega no puede ser anterior al inicio");
  }
  const adminFieldsSent = Boolean(draft.clientId || clean(draft.newClientName) || draft.originStaffId);
  if (adminFieldsSent && !actor.isAdmin) throw flowError(FLOW_ERROR.FORBIDDEN, "admin only fields");
  if (draft.initialWorkflowId && !actor.canPickStartEtapa) throw flowError(FLOW_ERROR.FORBIDDEN, "start etapa");
  if (draft.initialPhaseIds.length > 0 && !draft.initialWorkflowId) throw validation("las fases necesitan una etapa inicial");

  const supportIds = draft.supportIds.filter((id) => id !== draft.managerId && id !== draft.coordinatorId);
  const staffIds = [draft.managerId, draft.coordinatorId, draft.originStaffId, ...supportIds].filter((id): id is string => !!id);

  try {
    return await db.transaction(async (tx) => {
      await assertStaffExist(tx, staffIds);
      const flow = await resolveFlow(tx, draft.flowId);

      // Etapa inicial: it must be one of the flow's etapas (a flow without etapas falls back to the catalog).
      if (draft.initialWorkflowId) {
        const [live] = await tx
          .select({ id: workflows.id })
          .from(workflows)
          .where(and(eq(workflows.id, draft.initialWorkflowId), isNull(workflows.deletedAt), eq(workflows.active, true)))
          .limit(1);
        if (!live) throw validation("la etapa inicial no existe o está inactiva");
        if (flow && flow.etapaIds.length > 0 && !isEtapaInFlow(flow.etapaIds, draft.initialWorkflowId)) {
          throw validation("la etapa inicial no pertenece al flujo elegido");
        }
      }

      // Client: an existing cliente, or a new one with only a name.
      let clientId: string | null = null;
      let newClientName: string | null = null;
      if (draft.clientId) {
        const [client] = await tx
          .select({ id: contacts.id })
          .from(contacts)
          .where(and(eq(contacts.id, draft.clientId), eq(contacts.type, "cliente"), isNull(contacts.deletedAt)))
          .limit(1);
        if (!client) throw validation("el cliente elegido ya no existe");
        clientId = client.id;
      } else if (clean(draft.newClientName)) {
        const wanted = clean(draft.newClientName)!;
        const [existing] = await tx
          .select({ id: contacts.id })
          .from(contacts)
          .where(and(eq(contacts.type, "cliente"), isNull(contacts.deletedAt), sql`lower(${contacts.name}) = lower(${wanted})`))
          .limit(1);
        if (existing) {
          clientId = existing.id;
        } else {
          const [created] = await tx.insert(contacts).values({ type: "cliente", kind: "empresa", name: wanted }).returning({ id: contacts.id });
          clientId = created.id;
          newClientName = wanted;
          await recordChanges(
            { entity: "contact", entityId: created.id, actorId: actor.staffId, before: { name: null }, after: { name: wanted }, fields: ["name"] },
            tx,
          );
        }
      }

      const fields = {
        name,
        clientId,
        originStaffId: draft.originStaffId ?? null,
        projectKind: draft.projectKind,
        projectType: clean(draft.projectType),
        surfaceM2: draft.surfaceM2 === null ? null : String(draft.surfaceM2),
        scope: draft.scope,
        description: clean(draft.description),
        addressStreet: clean(draft.addressStreet),
        addressCity: clean(draft.addressCity),
        addressState: clean(draft.addressState),
        startDate: draft.startDate,
        endDate: draft.endDate,
        coverDriveFileId: draft.coverDriveFileId,
        coverUpdatedAt: draft.coverDriveFileId ? new Date() : null,
        flowId: flow?.id ?? null,
        managerId: draft.managerId,
        coordinatorId: draft.coordinatorId,
      };

      let projectId: string;
      let promoted = false;
      if (draft.prospectId) {
        const [prospect] = await tx
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(and(eq(projects.id, draft.prospectId), eq(projects.status, "prospecto"), isNull(projects.deletedAt)))
          .limit(1)
          .for("update");
        if (!prospect) throw flowError(FLOW_ERROR.NOT_FOUND, "prospect");
        await assertNameFree(tx, name, prospect.id);
        await tx
          .update(projects)
          .set({
            ...fields,
            status: "activo",
            prospectStage: null,
            nextStepOn: null,
            nextStepNote: null,
            promotedAt: new Date(),
          })
          .where(eq(projects.id, prospect.id));
        projectId = prospect.id;
        promoted = true;
        await recordChanges(
          {
            entity: "project",
            entityId: projectId,
            actorId: actor.staffId,
            before: { status: "prospecto", name: prospect.name },
            after: { status: "activo", name },
            fields: ["status", "name"],
          },
          tx,
        );
      } else {
        await assertNameFree(tx, name);
        const [row] = await tx
          .insert(projects)
          .values({ ...fields, status: "activo" })
          .returning({ id: projects.id });
        projectId = row.id;
        await recordChanges(
          { entity: "project", entityId: projectId, actorId: actor.staffId, before: { created: null }, after: { created: name }, fields: ["created"] },
          tx,
        );
      }

      // Members: responsable, coordinador and equipo de apoyo.
      const members = new Map<string, string | null>();
      if (draft.managerId) members.set(draft.managerId, "Responsable");
      if (draft.coordinatorId && !members.has(draft.coordinatorId)) members.set(draft.coordinatorId, "Coordinador");
      for (const id of supportIds) if (!members.has(id)) members.set(id, null);
      if (members.size > 0) {
        await tx
          .insert(projectMembers)
          .values([...members].map(([staffId, role]) => ({ projectId, staffId, role })))
          .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.staffId], set: { role: sql`excluded.role` } });
        await recordChanges(
          { entity: "project", entityId: projectId, actorId: actor.staffId, before: { members: 0 }, after: { members: members.size }, fields: ["members"] },
          tx,
        );
      }
      if (clientId) {
        await recordChanges(
          {
            entity: "project",
            entityId: projectId,
            actorId: actor.staffId,
            before: { client: null },
            after: { client: newClientName ?? clientId },
            fields: ["client"],
          },
          tx,
        );
      } else {
        await ensureAssignClientTask(tx, projectId, actor.staffId);
      }

      if (draft.initialWorkflowId) {
        await startChosenOnCreate(
          tx,
          projectId,
          actor.staffId,
          draft.initialWorkflowId,
          draft.initialPhaseIds.length > 0 ? draft.initialPhaseIds : undefined,
        );
      }
      return { id: projectId, name, promoted };
    });
  } catch (err) {
    if (isProjectNameTaken(err)) throw flowError(FLOW_ERROR.NAME_TAKEN);
    throw err;
  }
}
