"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { AccordionPanels } from "@/components/ui/AccordionPanels";
import { Badge } from "@/components/ui/shadcn/badge";
import { statusColorToken, taskStatusLabel } from "@/lib/tasks/status-options";
import { StatusBadge } from "@/components/v2/status/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { FormField } from "@/components/ui/shadcn/form-field";
import { RadioGroup } from "@/components/ui/shadcn/radio-group";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { OptionCard } from "@/components/patterns/OptionCard";
import { Label } from "@/components/ui/shadcn/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Skeleton } from "@/components/ui/shadcn/skeleton";
import { DriveLinksEditor } from "@/components/ui/DriveLinksEditor";
import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/shadcn/alert-dialog";
import { ProjectAdminFields, projectAdminPatch, type ProjectAdminValue } from "@/components/proyectos/ProjectAdminFields";
import { ProjectBitacoraCard } from "@/components/proyectos/ProjectBitacoraCard";
import { canRemapImport, RemapImportSheet } from "@/components/proyectos/RemapImportSheet";
import { ProjectEtapasCard } from "@/components/proyectos/ProjectEtapasCard";
import { ProjectSpacesCard } from "@/components/proyectos/ProjectSpacesCard";
import { fichaTasksListFilters, groupFichaTasks, NO_PHASE_LABEL } from "@/lib/proyectos/task-groups";
import { listItemOfRow } from "@/lib/tareas/page-data";
import { hasImportData, ImportDataPanel, useImportData } from "@/components/ui/ImportDataPanel";
import { useGoogleConnectResult } from "@/lib/google/use-google-connect-result";

import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";
import { canSeeAdminData, resolveActivitiesCapabilities, resolveProjectsCapabilities } from "@/lib/auth/permissions";
import {
  setProjectMembersAction,
  setProjectContactsAction,
  addProjectLinkAction,
  removeProjectLinkAction,
} from "@/lib/actions/projects-actions";
import { actionErrorCode, actionErrorText } from "@/lib/errors";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { catalogContactsOptions, catalogStaffOptions, catalogEtapasOptions } from "@/lib/query/options/catalog";
import { proyectoFichaOptions } from "@/lib/query/options/proyectos";
import { tareasListInfiniteOptions } from "@/lib/query/options/tareas";
import { useUpdateProjectInfoMutation, useUpdateProjectMutation } from "@/lib/proyectos/ficha-mutations";
import {
  PROJECT_DESCRIPTION_MAX,
  PROJECT_KINDS,
  PROJECT_KIND_LABEL,
  PROJECT_SCOPES,
  PROJECT_SCOPE_LABEL,
  type ProjectKind,
  type ProjectScope,
} from "@/lib/types/proyectos-v2";
import { ProjectInfoPatchSchema, type ProjectInfoPatch } from "@/lib/validation/proyectos-v2";
import type { ProjectDetail, ProjectLink, TaskLinkInput } from "@/lib/types/core";

const NO_VALUE = "__none__";

/** The Ficha edit form: text inputs hold strings, the patch is built on save. */
type InfoDraft = {
  projectKind: ProjectKind | null;
  projectType: string;
  addressStreet: string;
  addressCity: string;
  addressState: string;
  surfaceM2: string;
  scope: ProjectScope | null;
  description: string;
  startDate: string;
  endDate: string;
  managerId: string | null;
  coordinatorId: string | null;
};

type InfoField = keyof InfoDraft;

const INFO_FIELD_ERROR: Partial<Record<InfoField, string>> = {
  surfaceM2: "Escribe una superficie mayor a 0.",
  description: `La descripción admite hasta ${PROJECT_DESCRIPTION_MAX} caracteres.`,
  endDate: "La fecha de fin no puede ser anterior al inicio.",
};

function infoDraftOf(project: ProjectDetail): InfoDraft {
  return {
    projectKind: project.projectKind ?? null,
    projectType: project.projectType ?? "",
    addressStreet: project.addressStreet ?? "",
    addressCity: project.addressCity ?? "",
    addressState: project.addressState ?? "",
    surfaceM2: project.surfaceM2 ? String(project.surfaceM2) : "",
    scope: project.scope ?? null,
    description: project.description ?? "",
    startDate: project.startDate ?? "",
    endDate: project.endDate ?? "",
    managerId: project.manager?.id ?? null,
    coordinatorId: project.coordinator?.id ?? null,
  };
}

/** The patch of the draft: blank text is none; the kind detail only travels with "Otro". */
function infoPatchOf(draft: InfoDraft): Record<string, unknown> {
  const text = (v: string) => (v.trim() === "" ? null : v.trim());
  const surface = draft.surfaceM2.trim() === "" ? null : Number(draft.surfaceM2.trim().replace(",", "."));
  return {
    projectKind: draft.projectKind,
    ...(draft.projectKind === "otro" ? { projectType: text(draft.projectType) } : {}),
    addressStreet: text(draft.addressStreet),
    addressCity: text(draft.addressCity),
    addressState: text(draft.addressState),
    surfaceM2: surface,
    scope: draft.scope,
    description: draft.description === "" ? null : draft.description,
    startDate: text(draft.startDate),
    endDate: text(draft.endDate),
    managerId: draft.managerId,
    coordinatorId: draft.coordinatorId,
  };
}

/** Spanish copy for a failed link add: the action's own copy, or the copy for its code. */
function linkErrorText(err: unknown): string {
  if (err instanceof Error && err.message && actionErrorCode(err) === "") return err.message;
  return actionErrorText(err);
}

const PROJECT_STATUS_LABEL: Record<ProjectDetail["status"], string> = {
  prospecto: "Prospecto",
  activo: "Activo",
  pausado: "Pausado",
  completado: "Completado",
  cancelado: "Cancelado",
};

/** A staff picker with a "none" option (Responsable, Coordinador). */
function StaffSelect({
  staff,
  value,
  onChange,
}: {
  staff: Array<{ id: string; name: string }>;
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  return (
    <Select
      items={{ [NO_VALUE]: "Sin asignar", ...Object.fromEntries(staff.map((s) => [s.id, s.name])) }}
      value={value ?? NO_VALUE}
      onValueChange={(v) => onChange(v === NO_VALUE ? null : (v as string))}
    >
      <SelectTrigger className="mt-1 w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_VALUE}>Sin asignar</SelectItem>
        {staff.map((s) => (
          <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The admin-only patch (client, origin), or null when the draft leaves them as saved. */
function adminPatchIfChanged(project: ProjectDetail, value: ProjectAdminValue) {
  const patch = projectAdminPatch(value);
  const same =
    patch.clientId === (project.client?.id ?? null) &&
    patch.origin === (project.origin ?? null) &&
    patch.originStaffId === (project.originStaffId ?? null);
  return same ? null : patch;
}

/** The page under `ProjectTabs`, inside the `AppShell` the staff layout mounts. */
function Frame({ tabs, children }: { tabs: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      {tabs}
      <div>{children}</div>
    </div>
  );
}

export type ProjectFichaClientProps = {
  projectId: string;
  /** `ProjectTabs` of the project shell (FE §3.5). */
  tabs: ReactNode;
};

/**
 * `/proyectos/[id]/ficha`: the project's ficha form. Reads
 * `qk.proyectos.tab(id,'ficha')` (prefetched by the page) and the editor's
 * catalogs (`catalog.staff`, `catalog.contacts()`, `catalog.etapas`), which
 * the page prefetches for editors. Every save is a `useActionMutation` that
 * updates only the keys it changes; edit drafts are local form state.
 */
export function ProjectFichaClient({ projectId, tabs }: ProjectFichaClientProps) {
  const googleConnectResult = useGoogleConnectResult();
  const importData = useImportData("project", projectId);
  const authenticatedUser = useSessionStore(selectCurrentUser);
  const caps = useMemo(() => resolveProjectsCapabilities(authenticatedUser), [authenticatedUser]);
  const isAdmin = canSeeAdminData(authenticatedUser);

  const ficha = useQuery(proyectoFichaOptions(projectId));
  const staffQuery = useQuery({ ...catalogStaffOptions(), enabled: caps.canEditProjectGeneral });
  const contactsQuery = useQuery({ ...catalogContactsOptions(), enabled: caps.canEditProjectGeneral });
  const etapasQuery = useQuery({ ...catalogEtapasOptions(), enabled: caps.canChangeProjectStage || isAdmin });

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<InfoDraft>(() => infoDraftOf({} as ProjectDetail));
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<InfoField, string>>>({});
  const [adminDraft, setAdminDraft] = useState<ProjectAdminValue>({ clientId: null, origin: null, originStaffId: null });
  const [confirmClientChange, setConfirmClientChange] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [remapOpen, setRemapOpen] = useState(false);
  const [remapNotice, setRemapNotice] = useState<string | null>(null);

  const fichaKey = qk.proyectos.tab(projectId, "ficha");
  // Edit mode closes as soon as the saved project is in the cache, not after the refetch.
  const update = useUpdateProjectMutation(projectId, { onFormError: setSaveError, onSaved: () => setIsEditing(false) });
  // The Ficha fields save through the validated `updateProjectInfoAction`; the admin-only ones (client, origin) through `updateProject`.
  const pendingAdminPatch = useRef<ReturnType<typeof projectAdminPatch> | null>(null);
  const updateInfo = useUpdateProjectInfoMutation(projectId, {
    onFormError: setSaveError,
    staff: staffQuery.data,
    onSaved: () => {
      const adminPatch = pendingAdminPatch.current;
      pendingAdminPatch.current = null;
      if (adminPatch) update.mutate(adminPatch);
      else setIsEditing(false);
    },
  });
  const setMembers = useActionMutation<Array<{ staffId: string; role?: string | null }>, void>(
    (members) => setProjectMembersAction(projectId, members),
    { invalidate: [fichaKey, qk.proyectos.resumen(projectId), qk.proyectos.list()] },
  );
  const setContacts = useActionMutation<Array<{ contactId: string; role?: string | null }>, void>(
    (contacts) => setProjectContactsAction(projectId, contacts),
    {
      invalidate: [
        fichaKey,
        qk.proyectos.resumen(projectId),
        qk.proyectos.list(),
        qk.proyectos.tab(projectId, "clientes"),
      ],
    },
  );
  const addLinkMutation = useActionMutation<TaskLinkInput, ProjectLink>(
    (input) => addProjectLinkAction(projectId, input),
    { invalidate: [fichaKey], onFormError: setLinkError },
  );
  const removeLinkMutation = useActionMutation<string, void>((linkId) => removeProjectLinkAction(projectId, linkId), {
    invalidate: [fichaKey],
  });

  // The task rows: 30 a page with "Cargar más" (`qk.tareas.list`), grouped as they load.
  const canViewTasks = useMemo(() => resolveActivitiesCapabilities(authenticatedUser).canViewActivities, [authenticatedUser]);
  const taskList = useInfiniteQuery({
    ...tareasListInfiniteOptions(fichaTasksListFilters(projectId, isAdmin)),
    enabled: canViewTasks,
  });
  const taskPages = taskList.data?.pages;
  const tasks = useMemo(() => (taskPages ?? []).flatMap((page) => page.rows.map(listItemOfRow)), [taskPages]);
  const taskTotal = taskPages?.at(-1)?.total ?? tasks.length;
  // Etapa → Fase (FE §3.5); admins also get the project's admin tasks.
  const taskGroups = useMemo(() => groupFichaTasks(tasks, { includeAdmin: isAdmin }), [tasks, isAdmin]);
  const staff = staffQuery.data ?? [];
  const allContacts = contactsQuery.data ?? [];
  const clients = allContacts.filter((c) => c.type === "cliente");
  const contacts = allContacts.filter((c) => c.type !== "cliente");

  if (ficha.isPending) {
    return (
      <Frame tabs={tabs}>
        <div className="space-y-3" aria-label="Ficha del proyecto">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-40 w-full" />
        </div>
      </Frame>
    );
  }

  const project = ficha.data?.project ?? null;
  if (!project) {
    return (
      <Frame tabs={tabs}>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-foreground">
            Proyecto no encontrado
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">No existe un proyecto con este identificador.</p>
          <Link href="/proyectos" className={`mt-4 ${buttonVariants()}`}>
            Volver a proyectos
          </Link>
        </div>
      </Frame>
    );
  }

  function startEditing() {
    if (!project || !caps.canEditProjectGeneral) return;
    setDraft(infoDraftOf(project));
    setFieldErrors({});
    setAdminDraft({
      clientId: project.client?.id ?? null,
      origin: project.origin,
      originStaffId: project.originStaffId,
    });
    setSaveError(null);
    setIsEditing(true);
  }

  /** The admin draft picks a different client than the saved one. */
  function clientChanged(): boolean {
    if (!project || !isAdmin) return false;
    return (adminDraft.clientId ?? null) !== (project.client?.id ?? null);
  }

  function requestSave() {
    if (clientChanged()) {
      setConfirmClientChange(true);
      return;
    }
    saveEditing();
  }

  function saveEditing() {
    setConfirmClientChange(false);
    setSaveError(null);
    const patch = infoPatchOf(draft);
    const checked = ProjectInfoPatchSchema.safeParse(patch);
    if (!checked.success) {
      const errors: Partial<Record<InfoField, string>> = {};
      for (const issue of checked.error.issues) {
        const field = issue.path[0] as InfoField;
        errors[field] ??= INFO_FIELD_ERROR[field] ?? "Revisa este campo.";
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    // Client and origin are admin-only: non-admins never send those keys (FORBIDDEN otherwise).
    // The backend closes "Asignar cliente y origen" when a client is set (RD-10): the
    // invalidation refetches the ficha, admin tasks included.
    pendingAdminPatch.current = isAdmin && project ? adminPatchIfChanged(project, adminDraft) : null;
    updateInfo.mutate(checked.data as ProjectInfoPatch);
  }

  function setDraftField<K extends InfoField>(key: K, value: InfoDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setFieldErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  }

  const saving = update.isPending || updateInfo.isPending;
  const draftClientName = adminDraft.clientId ? clients.find((c) => c.id === adminDraft.clientId)?.name ?? null : null;

  function toggleMember(staffId: string) {
    if (!project) return;
    const already = project.members.some((m) => m.id === staffId);
    const next = already
      ? project.members.filter((m) => m.id !== staffId).map((m) => ({ staffId: m.id, role: m.role }))
      : [...project.members.map((m) => ({ staffId: m.id, role: m.role })), { staffId, role: null }];
    setMembers.mutate(next);
  }

  function toggleContact(contactId: string) {
    if (!project) return;
    const already = project.contacts.some((c) => c.id === contactId);
    const next = already
      ? project.contacts.filter((c) => c.id !== contactId).map((c) => ({ contactId: c.id, role: c.role }))
      : [...project.contacts.map((c) => ({ contactId: c.id, role: c.role })), { contactId, role: null }];
    setContacts.mutate(next);
  }

  function addLink(input: TaskLinkInput) {
    setLinkError(null);
    // The action words its own validation copy; show it instead of the generic one.
    addLinkMutation.mutate(input, { onError: (err) => setLinkError(linkErrorText(err)) });
  }

  function removeLink(linkId: string) {
    removeLinkMutation.mutate(linkId);
  }

  return (
    <Frame tabs={tabs}>
        {remapNotice ? (
          <Alert className="mb-3">
            <AlertDescription>{remapNotice}</AlertDescription>
          </Alert>
        ) : null}

        {googleConnectResult ? (
          <p className={`mb-3 text-sm ${googleConnectResult.success ? "text-muted-foreground" : "text-destructive"}`}>
            {googleConnectResult.message}
          </p>
        ) : null}

        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold text-foreground">Ficha</h2>
              <Badge variant="secondary">{PROJECT_STATUS_LABEL[project.status]}</Badge>
            </div>
            {isAdmin ? (
              <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                <span>Cliente:</span>
                {project.client ? (
                  <Link href={`/directorio?contact=${project.client.id}`} className="underline">
                    {project.client.name}
                  </Link>
                ) : (
                  <>
                    <Badge variant="destructive">Por asignar</Badge>
                    {caps.canEditProjectGeneral && !isEditing ? (
                      <Button variant="link" size="sm" className="h-auto p-0" onClick={startEditing}>
                        Asignar
                      </Button>
                    ) : null}
                  </>
                )}
              </p>
            ) : null}
          </div>
          <div className="flex gap-2">
            {canRemapImport(authenticatedUser, project) && !isEditing ? (
              <Button variant="outline" onClick={() => setRemapOpen(true)}>
                Reacomodar importación
              </Button>
            ) : null}
            {caps.canEditProjectGeneral ? (
              isEditing ? (
                <>
                  <Button variant="outline" disabled={saving} onClick={() => setIsEditing(false)}>Cancelar</Button>
                  <Button disabled={saving} onClick={requestSave}>Guardar</Button>
                </>
              ) : (
                <Button variant="outline" onClick={startEditing}>Editar</Button>
              )
            ) : null}
            {isEditing ? null : (
              <Link href="/proyectos" className={buttonVariants({ variant: "outline" })}>
                Cerrar
              </Link>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-foreground">Datos generales</h2>
              {isEditing && saveError ? (
                <Alert variant="destructive" className="mt-4">
                  <AlertDescription>{saveError}</AlertDescription>
                </Alert>
              ) : null}
              {isEditing ? (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {isAdmin ? (
                    <ProjectAdminFields
                      value={adminDraft}
                      onChange={setAdminDraft}
                      clients={clients}
                      staff={staff}
                      projectHasClient={project.client !== null}
                    />
                  ) : null}
                  <FormField className="sm:col-span-2">
                    <Label className="block text-sm font-normal text-muted-foreground">Tipo de proyecto</Label>
                    <RadioGroup
                      aria-label="Tipo de proyecto"
                      className="mt-1 grid-cols-2 sm:grid-cols-4"
                      value={draft.projectKind ?? ""}
                      onValueChange={(v) => setDraftField("projectKind", (v as ProjectKind) || null)}
                    >
                      {PROJECT_KINDS.map((kind) => (
                        <OptionCard key={kind} value={kind} label={PROJECT_KIND_LABEL[kind]} />
                      ))}
                    </RadioGroup>
                  </FormField>
                  {draft.projectKind === "otro" ? (
                    <FormField className="sm:col-span-2">
                      <Label className="block text-sm font-normal text-muted-foreground">Detalle del tipo</Label>
                      <Input
                        value={draft.projectType}
                        maxLength={120}
                        onChange={(e) => setDraftField("projectType", e.target.value)}
                        className="mt-1"
                      />
                    </FormField>
                  ) : null}
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Superficie</Label>
                    <div className="relative mt-1">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={draft.surfaceM2}
                        aria-invalid={fieldErrors.surfaceM2 ? true : undefined}
                        onChange={(e) => setDraftField("surfaceM2", e.target.value)}
                        className="pr-12"
                      />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                        m²
                      </span>
                    </div>
                    {fieldErrors.surfaceM2 ? <p className="mt-1 text-sm text-destructive">{fieldErrors.surfaceM2}</p> : null}
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Alcance</Label>
                    <Select
                      items={{ [NO_VALUE]: "Sin alcance", ...PROJECT_SCOPE_LABEL }}
                      value={draft.scope ?? NO_VALUE}
                      onValueChange={(v) => setDraftField("scope", v === NO_VALUE ? null : (v as ProjectScope))}
                    >
                      <SelectTrigger className="mt-1 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_VALUE}>Sin alcance</SelectItem>
                        {PROJECT_SCOPES.map((scope) => (
                          <SelectItem key={scope} value={scope}>{PROJECT_SCOPE_LABEL[scope]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField className="sm:col-span-2">
                    <Label className="block text-sm font-normal text-muted-foreground">Descripción</Label>
                    <Textarea
                      value={draft.description}
                      aria-invalid={fieldErrors.description ? true : undefined}
                      onChange={(e) => setDraftField("description", e.target.value)}
                      className="mt-1"
                    />
                    <p className={`mt-1 text-right text-xs ${draft.description.length > PROJECT_DESCRIPTION_MAX ? "text-destructive" : "text-muted-foreground"}`}>
                      {draft.description.length} / {PROJECT_DESCRIPTION_MAX}
                    </p>
                    {fieldErrors.description ? <p className="text-sm text-destructive">{fieldErrors.description}</p> : null}
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Calle</Label>
                    <Input
                      value={draft.addressStreet}
                      onChange={(e) => setDraftField("addressStreet", e.target.value)}
                      className="mt-1"
                    />
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Ciudad</Label>
                    <Input
                      value={draft.addressCity}
                      onChange={(e) => setDraftField("addressCity", e.target.value)}
                      className="mt-1"
                    />
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Estado</Label>
                    <Input
                      value={draft.addressState}
                      onChange={(e) => setDraftField("addressState", e.target.value)}
                      className="mt-1"
                    />
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Fecha de inicio</Label>
                    <Input
                      type="date"
                      value={draft.startDate}
                      onChange={(e) => setDraftField("startDate", e.target.value)}
                      className="mt-1"
                    />
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Fecha de fin</Label>
                    <Input
                      type="date"
                      value={draft.endDate}
                      aria-invalid={fieldErrors.endDate ? true : undefined}
                      onChange={(e) => setDraftField("endDate", e.target.value)}
                      className="mt-1"
                    />
                    {fieldErrors.endDate ? <p className="mt-1 text-sm text-destructive">{fieldErrors.endDate}</p> : null}
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Responsable</Label>
                    <StaffSelect staff={staff} value={draft.managerId} onChange={(v) => setDraftField("managerId", v)} />
                  </FormField>
                  <FormField>
                    <Label className="block text-sm font-normal text-muted-foreground">Coordinador</Label>
                    <StaffSelect staff={staff} value={draft.coordinatorId} onChange={(v) => setDraftField("coordinatorId", v)} />
                  </FormField>
                </div>
              ) : (
                <dl className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
                  <div><dt className="text-muted-foreground">Tipo</dt><dd>{project.projectKind ? (project.projectKind === "otro" && project.projectType ? project.projectType : PROJECT_KIND_LABEL[project.projectKind]) : project.projectType || "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Superficie</dt><dd>{project.surfaceM2 ? `${project.surfaceM2} m²` : "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Alcance</dt><dd>{project.scope ? PROJECT_SCOPE_LABEL[project.scope] : "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Dirección</dt><dd>{[project.addressStreet, project.addressCity, project.addressState].filter(Boolean).join(", ") || "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Inicio</dt><dd>{project.startDate || "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Fin</dt><dd>{project.endDate || "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Responsable</dt><dd>{project.manager?.name ?? "Sin responsable"}</dd></div>
                  <div><dt className="text-muted-foreground">Coordinador</dt><dd>{project.coordinator?.name ?? "Sin coordinador"}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-muted-foreground">Descripción</dt><dd className="whitespace-pre-wrap">{project.description || "—"}</dd></div>
                  {isAdmin ? (
                    <>
                      <div><dt className="text-muted-foreground">Origen</dt><dd>{project.origin || "—"}</dd></div>
                      <div><dt className="text-muted-foreground">Quién trajo el proyecto</dt><dd>{project.originStaff?.name ?? "Nadie del equipo"}</dd></div>
                    </>
                  ) : null}
                </dl>
              )}
            </section>

            <ProjectEtapasCard
              project={project}
              workflows={etapasQuery.data ?? []}
              canChangeEtapa={caps.canChangeProjectStage}
              isAdmin={isAdmin}
              hasTasksWithoutEtapa={ficha.data?.hasTasksWithoutEtapa ?? false}
            />

            <ProjectSpacesCard projectId={project.id} canEdit={caps.canEditProjectGeneral} />

            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-foreground">Tareas ({taskTotal})</h2>
              {taskList.isPending && canViewTasks ? (
                <Skeleton className="h-24 w-full" />
              ) : tasks.length === 0 ? (
                <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm">Sin tareas todavía.</p>
              ) : (
                <AccordionPanels
                  groups={taskGroups.map((group) => ({
                    id: group.id,
                    title: group.name,
                    count: group.count,
                    content: (
                      <div className="border-t border-border">
                        {group.phases.map((phaseGroup) => (
                          <div key={phaseGroup.id}>
                            {group.kind === "etapa" ? (
                              <div className="bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground">
                                {phaseGroup.phase ? phaseGroup.name : <Badge variant="outline">{NO_PHASE_LABEL}</Badge>}
                              </div>
                            ) : null}
                            <ul className="divide-y divide-border text-sm">
                              {phaseGroup.tasks.map((t) => (
                                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2">
                                  <span>
                                    {t.title}
                                    {t.space ? <span className="ml-2 text-xs text-muted-foreground">{t.space.name}</span> : null}
                                  </span>
                                  <div className="flex shrink-0 items-center gap-3">
                                    <StatusBadge label={taskStatusLabel(t)} token={statusColorToken(t)} />
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    ),
                  }))}
                />
              )}
              {taskList.hasNextPage ? (
                <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                  <span>{tasks.length} de {taskTotal} tareas</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={taskList.isFetchingNextPage}
                    onClick={() => void taskList.fetchNextPage()}
                  >
                    Cargar más
                  </Button>
                </div>
              ) : null}
            </section>

            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-foreground">Enlaces de Drive</h2>
              {linkError ? (
                <Alert variant="destructive" className="mt-4">
                  <AlertDescription>{linkError}</AlertDescription>
                </Alert>
              ) : null}
              <div className="mt-4">
                <DriveLinksEditor
                  links={project.links}
                  onAdd={caps.canEditProtectedProjectData ? addLink : undefined}
                  onRemove={caps.canEditProtectedProjectData ? removeLink : undefined}
                />
              </div>
            </section>

            <ProjectBitacoraCard projectId={project.id} />

            {hasImportData(importData) ? (
              <section className="rounded-2xl border border-border bg-card px-6 py-2 shadow-sm">
                <ImportDataPanel importData={importData} />
              </section>
            ) : null}
          </div>

          <div className="space-y-6">
            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-foreground">Equipo del proyecto</h2>
              <ul className="mt-4 space-y-2 text-sm">
                {caps.canEditProjectGeneral
                  ? staff.map((s) => {
                      const isMember = project.members.some((m) => m.id === s.id);
                      return (
                        <li key={s.id} className="flex items-center justify-between">
                          <span>{s.name}</span>
                          <Button
                            variant={isMember ? "destructive" : "outline"}
                            size="sm"
                            disabled={setMembers.isPending}
                            onClick={() => toggleMember(s.id)}
                          >
                            {isMember ? "Quitar" : "Agregar"}
                          </Button>
                        </li>
                      );
                    })
                  : project.members.map((m) => (
                      <li key={m.id} className="flex items-center justify-between">
                        <span>{m.name}</span>
                        <Badge variant="secondary">En equipo</Badge>
                      </li>
                    ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-foreground">Socios y proveedores</h2>
              <ul className="mt-4 space-y-2 text-sm">
                {caps.canEditProjectGeneral
                  ? contacts.map((c) => {
                      const isLinked = project.contacts.some((pc) => pc.id === c.id);
                      return (
                        <li key={c.id} className="flex items-center justify-between">
                          <span>{c.name}</span>
                          <Button
                            variant={isLinked ? "destructive" : "outline"}
                            size="sm"
                            disabled={setContacts.isPending}
                            onClick={() => toggleContact(c.id)}
                          >
                            {isLinked ? "Quitar" : "Agregar"}
                          </Button>
                        </li>
                      );
                    })
                  : project.contacts.map((c) => (
                      <li key={c.id} className="flex items-center justify-between">
                        <span>{c.name}</span>
                        <Badge variant="secondary">Vinculado</Badge>
                      </li>
                    ))}
              </ul>
            </section>
          </div>
        </div>

        <AlertDialog open={confirmClientChange} onOpenChange={(next) => (next ? undefined : setConfirmClientChange(false))}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Cambiar el cliente del proyecto?</AlertDialogTitle>
              <AlertDialogDescription>
                El cliente de «{project.name}» pasará de {project.client?.name ?? "sin cliente"} a{" "}
                {draftClientName ?? "sin cliente"}.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction disabled={saving} onClick={saveEditing}>
                Cambiar cliente
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {canRemapImport(authenticatedUser, project) ? (
          <RemapImportSheet
            projectId={project.id}
            open={remapOpen}
            onOpenChange={setRemapOpen}
            onApplied={(updated) => setRemapNotice(`Se reacomodaron ${updated} tareas.`)}
          />
        ) : null}
    </Frame>
  );
}
