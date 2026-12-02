"use client";

import Link from "next/link";
import { useMemo } from "react";

import { GoogleManagedBadge } from "@/components/equipo/GoogleManagedBadge";
import { RecheckAccessButton } from "@/components/equipo/RecheckAccessButton";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/shadcn/sheet";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import TeamMultiSelect from "@/components/ui/TeamMultiSelect";
import { formatMediumDateTime } from "@/lib/dates/zoned-formatters";
import { DEFAULT_SYSTEM_ACCESS_ROLE, SYSTEM_ACCESS_ROLES, normalizeSystemAccessRole } from "@/lib/data/roles";
import type { TeamCapabilities } from "@/lib/auth/permissions";
import type { TeamAvailability } from "@/lib/data/team";
import { revokedReasonLabel, type GoogleAccessState } from "@/lib/equipo/google-access";
import type { AccessPreviewState, MemberDraft } from "@/lib/equipo/types";
import { candidatePhasesFor, formatCandidatePhases } from "@/lib/equipo/candidate-phases";
import type { Position } from "@/lib/types/core";

const OTHER_AVAILABILITY_VALUE = "Otros...";

function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return "Sin registro";
  }

  return formatMediumDateTime(new Date(value));
}

interface MemberEditorDrawerProps {
  show: boolean;
  onClose: () => void;
  editingId: string | null;
  draft: MemberDraft;
  onChangeDraft: React.Dispatch<React.SetStateAction<MemberDraft>>;
  formError: string;
  onSave: () => void;
  accessPreviewState: AccessPreviewState;
  isEditingSelfProtectedAdmin: boolean;
  teamCapabilities: TeamCapabilities;
  availabilityOptions: readonly string[];
  /** The puestos catalog; candidate fases come from each puesto's `phases`. */
  positionOptions: Position[];
  /** Shows the link to Configuración → Puestos when the catalog is empty (admins only). */
  canManagePositions?: boolean;
  /** Acceso and puestos come from Google Workspace: those fields are read-only (FE §2.6). */
  googleManaged?: boolean;
  /** Administrador viewing a Google-managed member: shows **Revisar acceso ahora**. */
  canRecheckAccess?: boolean;
  /** The save is in flight: **Guardar** is disabled. */
  saving?: boolean;
  /** Google-linked member (#657): shows "Entra con Google" instead of the password controls. */
  googleAccess?: GoogleAccessState | null;
  /** Administrador only: shows the editable **Fecha de ingreso** field. */
  canEditHireDate?: boolean;
  /** Administrador only: active staff offered in the **Líder directo** select. */
  leaderOptions?: { id: string; name: string }[];
}

const NO_LEADER_VALUE = "__none__";

/** Slide-in modal form for adding or editing a team member. */
export function MemberEditorDrawer({
  show,
  onClose,
  editingId,
  draft,
  onChangeDraft,
  formError,
  onSave,
  accessPreviewState,
  isEditingSelfProtectedAdmin,
  teamCapabilities,
  availabilityOptions,
  positionOptions,
  canManagePositions = false,
  googleManaged = false,
  canRecheckAccess = false,
  saving = false,
  googleAccess = null,
  canEditHireDate = false,
  leaderOptions = [],
}: MemberEditorDrawerProps) {
  const canSave = editingId === null ? teamCapabilities.canCreateCollaborator : teamCapabilities.canEditCollaborator;

  // Inactive puestos stay listed only while the person still holds them, so a save doesn't drop them.
  const positionNames = useMemo(
    () => positionOptions.filter((p) => p.active || draft.positionIds.includes(p.id)).map((p) => p.name),
    [positionOptions, draft.positionIds]
  );
  // A person cannot lead themself.
  const leaderChoices = useMemo(() => leaderOptions.filter((o) => o.id !== editingId), [leaderOptions, editingId]);
  const positionIdByName = useMemo(() => new Map(positionOptions.map((p) => [p.name, p.id])), [positionOptions]);
  const positionNameById = useMemo(() => new Map(positionOptions.map((p) => [p.id, p.name])), [positionOptions]);
  const selectedPositionNames = draft.positionIds
    .map((id) => positionNameById.get(id))
    .filter((name): name is string => Boolean(name));
  const candidatePhases = useMemo(
    () => candidatePhasesFor(positionOptions, draft.positionIds),
    [positionOptions, draft.positionIds]
  );

  return (
    <Sheet open={show} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent className="w-[800px] max-w-[800px] overflow-y-auto text-foreground">
        <SheetHeader>
          <SheetTitle>{editingId === null ? "Agregar colaborador" : "Editar colaborador"}</SheetTitle>
        </SheetHeader>

        <div className="space-y-6 px-6 py-4">
          {formError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {formError}
            </div>
          ) : null}

          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Información laboral</h3>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <FormField>
                <Label className="mb-2 block">Nombre</Label>
                <Input
                  type="text"
                  value={draft.name}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, name: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Apellidos</Label>
                <Input
                  type="text"
                  value={draft.lastName}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, lastName: event.target.value }))}
                />
              </FormField>

              <div className="md:col-span-2">
                <div className="mb-2 flex items-center gap-2">
                  <label className="block text-sm font-medium text-foreground">Puestos</label>
                  {googleManaged ? <GoogleManagedBadge /> : null}
                </div>
                {googleManaged ? (
                  <div className="flex flex-wrap gap-1" data-testid="member-positions-readonly">
                    {selectedPositionNames.length > 0 ? (
                      selectedPositionNames.map((name) => (
                        <Badge key={name} variant="secondary">
                          {name}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-sm text-muted-foreground">Sin puesto</span>
                    )}
                  </div>
                ) : positionOptions.length === 0 ? (
                  <p className="text-sm text-muted-foreground" data-testid="member-positions-empty">
                    Aún no hay puestos.{" "}
                    {canManagePositions ? (
                      <>
                        Créalos en{" "}
                        <Link href="/configuracion/puestos" className="text-foreground underline">
                          Configuración → Puestos
                        </Link>
                        .
                      </>
                    ) : (
                      "Créalos en Configuración → Puestos."
                    )}
                  </p>
                ) : (
                  <TeamMultiSelect
                    options={positionNames}
                    selected={selectedPositionNames}
                    onChange={(names) => {
                      const ids = names
                        .map((name) => positionIdByName.get(name))
                        .filter((id): id is string => Boolean(id));
                      onChangeDraft((current) => ({ ...current, positionIds: ids }));
                    }}
                    placeholder="Buscar puesto..."
                    emptyText="Sin puesto"
                  />
                )}
                <p className="mt-1 text-xs text-muted-foreground" data-testid="member-candidate-phases">
                  Fases candidatas: {candidatePhases.length > 0 ? formatCandidatePhases(candidatePhases) : "ninguna"}
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2">
                  <label className="block text-sm font-medium text-foreground">Acceso</label>
                  {googleManaged ? <GoogleManagedBadge /> : null}
                </div>
                <Select
                  value={draft.access}
                  onValueChange={(value) => {
                    const normalized = normalizeSystemAccessRole(value as string) ?? DEFAULT_SYSTEM_ACCESS_ROLE;
                    onChangeDraft((current) => ({ ...current, access: normalized }));
                  }}
                  disabled={googleManaged || !teamCapabilities.canChangeCollaboratorAccess}
                >
                  <SelectTrigger
                    className="w-full"
                    aria-label="Acceso"
                    title={teamCapabilities.canChangeCollaboratorAccess ? "" : "No tienes permiso para cambiar el acceso"}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SYSTEM_ACCESS_ROLES.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">Nivel de acceso dentro de Cincel.</p>
              </div>

              <FormField>
                <Label className="mb-2 block">Capacidad</Label>
                <Input
                  type="number"
                  min={1}
                  value={draft.capacity}
                  onChange={(event) => {
                    const parsed = Number(event.target.value);
                    onChangeDraft((current) => ({ ...current, capacity: Number.isNaN(parsed) ? 1 : parsed }));
                  }}
                />
              </FormField>

              {canEditHireDate ? (
                <FormField>
                  <Label className="mb-2 block">Fecha de ingreso</Label>
                  <Input
                    type="date"
                    value={draft.hireDate}
                    onChange={(event) => onChangeDraft((current) => ({ ...current, hireDate: event.target.value }))}
                  />
                </FormField>
              ) : null}

              {canEditHireDate ? (
                <FormField>
                  <Label className="mb-2 block">Líder directo</Label>
                  <Select
                    items={{ [NO_LEADER_VALUE]: "Sin líder", ...Object.fromEntries(leaderChoices.map((o) => [o.id, o.name])) }}
                    value={draft.leaderId || NO_LEADER_VALUE}
                    onValueChange={(value) =>
                      onChangeDraft((current) => ({ ...current, leaderId: value === NO_LEADER_VALUE ? "" : (value as string) }))
                    }
                  >
                    <SelectTrigger className="w-full" aria-label="Líder directo">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_LEADER_VALUE}>Sin líder</SelectItem>
                      {leaderChoices.map((option) => (
                        <SelectItem key={option.id} value={option.id}>
                          {option.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-xs text-muted-foreground">Aprueba sus solicitudes de ausencia cuando la política lo indica.</p>
                </FormField>
              ) : null}

              <FormField>
                <Label className="mb-2 block">Disponibilidad</Label>
                <Select
                  items={{
                    ...Object.fromEntries(availabilityOptions.map((o) => [o, o])),
                    [OTHER_AVAILABILITY_VALUE]: "Otros...",
                  }}
                  value={draft.availability}
                  onValueChange={(value) => {
                    const selected = value as string;

                    if (selected === OTHER_AVAILABILITY_VALUE) {
                      const customAvailability = window.prompt("Nueva disponibilidad", "");
                      const trimmed = customAvailability?.trim();

                      if (trimmed) {
                        onChangeDraft((current) => ({ ...current, availability: trimmed as TeamAvailability }));
                      }

                      return;
                    }

                    onChangeDraft((current) => ({ ...current, availability: selected as TeamAvailability }));
                  }}
                >
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {availabilityOptions.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                    <SelectItem value={OTHER_AVAILABILITY_VALUE}>Otros...</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Acceso al sistema</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {googleAccess
                    ? "El colaborador inicia sesión con su cuenta de Google Workspace."
                    : "Administra aquí el acceso, la contraseña temporal y el historial de uso del colaborador."}
                </p>
              </div>

              <div className="flex flex-wrap gap-2" data-testid="member-access-badge">
                {googleAccess ? (
                  <Badge variant={googleAccess.accessRevokedAt ? "destructive" : "secondary"}>
                    {googleAccess.accessRevokedAt ? "Sin acceso" : "Entra con Google"}
                  </Badge>
                ) : (
                  <Badge
                    variant={accessPreviewState.status === "Acceso activo"
                      ? "success"
                      : accessPreviewState.status === "Sin contraseña temporal"
                        ? "destructive"
                        : accessPreviewState.status === "Pendiente de primer acceso"
                          ? "secondary"
                          : "outline"}
                  >
                    {accessPreviewState.status}
                  </Badge>
                )}
              </div>
            </div>

            {editingId !== null && googleManaged && canRecheckAccess ? (
              <div className="mt-4">
                <RecheckAccessButton staffId={editingId} />
              </div>
            ) : null}

            {googleAccess ? (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <p className="text-sm font-medium text-foreground">Último acceso</p>
                  <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(googleAccess.lastLoginAt)}</p>
                </div>

                {googleAccess.accessRevokedAt ? (
                  <div>
                    <p className="text-sm font-medium text-foreground">Acceso retirado</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {`${formatDateTime(googleAccess.accessRevokedAt)}: `}
                      {revokedReasonLabel(googleAccess.accessRevokedReason)}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="md:col-span-2 rounded-2xl border border-border bg-muted p-4">
                  <label className="flex items-center justify-between gap-4">
                    <div>
                      <span className="block text-sm font-medium text-foreground">Tiene acceso al sistema</span>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Si lo activas, el colaborador podrá iniciar sesión y ver el ERP según su acceso.
                      </p>
                    </div>

                    <Checkbox
                      aria-label="Tiene acceso al sistema"
                      checked={draft.systemAccessEnabled}
                      onCheckedChange={(checked) =>
                        onChangeDraft((current) => ({
                          ...current,
                          systemAccessEnabled: checked === true,
                          temporaryPassword: checked === true ? current.temporaryPassword : "",
                          temporaryPasswordConfirmation: checked === true ? current.temporaryPasswordConfirmation : "",
                        }))
                      }
                    />
                  </label>
                </div>

                {draft.systemAccessEnabled ? (
                  <>
                    <FormField>
                      <Label className="mb-2 block">Contraseña temporal</Label>
                      <Input
                        type="password"
                        value={draft.temporaryPassword}
                        onChange={(event) =>
                          onChangeDraft((current) => ({ ...current, temporaryPassword: event.target.value }))
                        }
                        placeholder={editingId === null ? "Asignar contraseña temporal" : "Solo si vas a restablecer"}
                      />
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {editingId === null
                          ? "Obligatoria al crear una cuenta con acceso al sistema."
                          : "Rellena este campo solo si vas a restablecer la contraseña."}
                      </p>
                    </FormField>

                    <FormField>
                      <Label className="mb-2 block">Confirmar contraseña temporal</Label>
                      <Input
                        type="password"
                        value={draft.temporaryPasswordConfirmation}
                        onChange={(event) =>
                          onChangeDraft((current) => ({ ...current, temporaryPasswordConfirmation: event.target.value }))
                        }
                        placeholder="Repetir contraseña temporal"
                      />
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Debe coincidir con la contraseña temporal.</p>
                    </FormField>

                    <div>
                      <p className="text-sm font-medium text-foreground">Último acceso</p>
                      <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(accessPreviewState.lastLoginAt)}</p>
                    </div>

                    <div>
                      <p className="text-sm font-medium text-foreground">Último cambio de contraseña</p>
                      <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(accessPreviewState.passwordUpdatedAt)}</p>
                    </div>
                  </>
                ) : (
                  <div className="md:col-span-2 rounded-2xl border border-border bg-card p-4 text-sm leading-relaxed text-muted-foreground">
                    Este colaborador no tendrá acceso al sistema ni podrá iniciar sesión. Podrá seguir asignado a proyectos,
                    tareas y recursos.
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Información personal</h3>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <FormField>
                <Label className="mb-2 block">Fecha nacimiento</Label>
                <Input
                  type="date"
                  value={draft.birthDate}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, birthDate: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Nacionalidad</Label>
                <Input
                  type="text"
                  value={draft.nationality}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, nationality: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Estado civil</Label>
                <Input
                  type="text"
                  value={draft.maritalStatus}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, maritalStatus: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">CURP</Label>
                <Input
                  type="text"
                  value={draft.curp}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, curp: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">RFC</Label>
                <Input
                  type="text"
                  value={draft.rfc}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, rfc: event.target.value }))}
                />
              </FormField>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Contacto</h3>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <FormField>
                <Label className="mb-2 block">Celular</Label>
                <Input
                  type="text"
                  value={draft.phone}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, phone: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Correo institucional</Label>
                <Input
                  type="email"
                  value={draft.institutionalEmail}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, institutionalEmail: event.target.value }))}
                  disabled={isEditingSelfProtectedAdmin}
                  title={isEditingSelfProtectedAdmin ? "Tu correo administrador principal esta protegido" : ""}
                />
              </FormField>

              <FormField className="md:col-span-2">
                <Label className="mb-2 block">Dirección</Label>
                <Input
                  type="text"
                  value={draft.address}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, address: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Teléfono de casa</Label>
                <Input
                  type="text"
                  value={draft.homePhone}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, homePhone: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Correo electrónico personal</Label>
                <Input
                  type="email"
                  value={draft.personalEmail}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, personalEmail: event.target.value }))}
                />
              </FormField>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Contacto de emergencia</h3>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <FormField>
                <Label className="mb-2 block">Nombre</Label>
                <Input
                  type="text"
                  value={draft.emergencyContactName}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, emergencyContactName: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Relación</Label>
                <Input
                  type="text"
                  value={draft.emergencyContactRelation}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, emergencyContactRelation: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Teléfono</Label>
                <Input
                  type="text"
                  value={draft.emergencyContactPhone}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, emergencyContactPhone: event.target.value }))}
                />
              </FormField>

              <FormField>
                <Label className="mb-2 block">Dirección</Label>
                <Input
                  type="text"
                  value={draft.emergencyContactAddress}
                  onChange={(event) => onChangeDraft((current) => ({ ...current, emergencyContactAddress: event.target.value }))}
                />
              </FormField>
            </div>
          </section>
        </div>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={onSave}
            disabled={!canSave || saving}
            title={canSave ? "" : "No tienes permiso para guardar cambios"}
          >
            {saving ? "Guardando…" : "Guardar"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
