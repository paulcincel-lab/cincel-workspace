"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { Skeleton } from "@/components/ui/shadcn/skeleton";
import { Stepper } from "@/components/widgets/Stepper";
import {
  CoverField,
  InfoFields,
  ManagerField,
  StartFields,
  SupportField,
  TeamFields,
  type StaffOption,
} from "@/components/proyectos/NuevoProyectoFields";
import { NuevoProyectoSummary } from "@/components/proyectos/NuevoProyectoSummary";
import { uploadObraPhotoAction } from "@/lib/actions/project-photos-actions";
import { createProjectV2Action, setProjectCoverAction } from "@/lib/actions/projects-actions";
import { actionErrorCode } from "@/lib/errors";
import { obraPhotoErrorText } from "@/lib/proyectos-v2/obra-photos-rules";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { catalogOptions } from "@/lib/query/options/catalog";
import { projectCreateStartOptions } from "@/lib/query/options/proyectos";
import {
  NUEVO_PROYECTO_STEP_LABEL,
  buildCreateInput,
  firstInvalidStep,
  parseSurface,
  startForFlow,
  validateStep,
  type NuevoProyectoErrors,
} from "@/lib/proyectos-v2/nuevo-proyecto";
import {
  NUEVO_PROYECTO_STEPS,
  useNuevoProyectoStore,
  type NuevoProyectoStep,
} from "@/lib/stores/nuevo-proyecto-store";
import { useHasHydrated } from "@/lib/stores/use-has-hydrated";

const CREATE_ERROR_TEXT: Record<string, string> = {
  NAME_TAKEN: "Ya existe un proyecto con ese nombre. Cámbialo en Información general.",
  FORBIDDEN: "No tienes permiso para crear proyectos.",
  PHASE_MISMATCH: "Una de las fases ya no pertenece a la etapa elegida. Vuelve a elegirlas en Alcance y etapas.",
  NO_PHASES: "Elige al menos una fase en Alcance y etapas.",
  INVALID: "Revisa los datos del proyecto: alguno no es válido.",
  EMPTY: "El nombre del proyecto es obligatorio.",
};

function createErrorText(err: unknown): string {
  return CREATE_ERROR_TEXT[actionErrorCode(err)] ?? "No se pudo crear el proyecto. Intenta de nuevo.";
}

/**
 * `/proyectos/nuevo` (#1217, plan P8): the four-step wizard (Información
 * general, Alcance y etapas, Equipo, Confirmación). The draft is the
 * page-scoped `useNuevoProyectoStore` (sessionStorage), so a reload keeps it.
 * Reads the prefetched catalog (`createStart`, clients, staff); the load of
 * each person is read lazily for the starting etapa. Creates through
 * `createProjectV2Action`, then goes to the new project's Resumen.
 */
export function NuevoProyectoWizard({ canSeeAdminData }: { canSeeAdminData: boolean }) {
  const hydrated = useHasHydrated(useNuevoProyectoStore);
  if (!hydrated) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-full max-w-md" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  return <WizardBody canSeeAdminData={canSeeAdminData} />;
}

function WizardBody({ canSeeAdminData }: { canSeeAdminData: boolean }) {
  const router = useRouter();
  const step = useNuevoProyectoStore((s) => s.step);
  const draft = useNuevoProyectoStore((s) => s.draft);
  const startTouched = useNuevoProyectoStore((s) => s.startTouched);
  const coverFile = useNuevoProyectoStore((s) => s.coverFile);
  const setStep = useNuevoProyectoStore((s) => s.setStep);
  const patchDraft = useNuevoProyectoStore((s) => s.patchDraft);
  const setStartTouched = useNuevoProyectoStore((s) => s.setStartTouched);
  const setCoverFile = useNuevoProyectoStore((s) => s.setCoverFile);
  const reset = useNuevoProyectoStore((s) => s.reset);

  const { data: startOptions } = useSuspenseQuery(projectCreateStartOptions());
  const { data: clients } = useSuspenseQuery(catalogOptions.contacts("cliente"));
  const { data: staffCatalog } = useSuspenseQuery(catalogOptions.staff());
  // The open tasks of each person in the starting etapa: lazy, optional.
  const loadQuery = useQuery(catalogOptions.assignableStaff(draft.initialWorkflowId));

  const [errors, setErrors] = useState<NuevoProyectoErrors>({});
  const [formError, setFormError] = useState("");
  const [surfaceText, setSurfaceText] = useState(draft.surfaceM2 === null ? "" : String(draft.surfaceM2));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // The flow's default Etapa inicial applies until the person picks one.
  useEffect(() => {
    if (startOptions && !startTouched) {
      patchDraft(startForFlow(startOptions, draft.flowId));
      setStartTouched(true);
    }
  }, [startOptions, startTouched, draft.flowId, patchDraft, setStartTouched]);

  // Each step change moves focus to the new step's heading.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const staff = useMemo<StaffOption[]>(() => {
    const load = new Map((loadQuery.data ?? []).map((s) => [s.id, s.openCount]));
    return staffCatalog.map((s) => ({ id: s.id, name: s.name, load: load.get(s.id) }));
  }, [staffCatalog, loadQuery.data]);

  const create = useActionMutation(createProjectV2Action, {
    invalidate: [
      qk.proyectos.all,
      qk.shell.projects(),
      qk.catalog.projectOptions(),
      qk.inicio(),
      qk.tareas.all,
      qk.shell.badges(),
    ],
    onFormError: (text) => setFormError(text),
  });

  const extras = { originRequired: canSeeAdminData };
  const index = NUEVO_PROYECTO_STEPS.indexOf(step);

  function patch(next: Parameters<typeof patchDraft>[0]) {
    patchDraft(next);
    if (Object.keys(errors).length > 0) setErrors({});
    if (formError) setFormError("");
  }

  function setSurface(text: string) {
    setSurfaceText(text);
    const value = parseSurface(text);
    patch({ surfaceM2: value === null || Number.isNaN(value) ? null : value });
  }

  function stepErrors(target: NuevoProyectoStep): NuevoProyectoErrors {
    const found = validateStep(target, draft, extras, startOptions);
    if (target === "info" && Number.isNaN(parseSurface(surfaceText))) {
      found.surfaceM2 = "La superficie debe ser un número mayor que 0.";
    }
    return found;
  }

  function goNext() {
    const found = stepErrors(step);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setStep(NUEVO_PROYECTO_STEPS[index + 1]);
  }

  function goBack() {
    setErrors({});
    if (index > 0) setStep(NUEVO_PROYECTO_STEPS[index - 1]);
  }

  function cancel() {
    reset();
    router.push("/proyectos");
  }

  async function submit() {
    const invalid = firstInvalidStep(draft, extras, startOptions);
    if (invalid) {
      setErrors(invalid.errors);
      setStep(invalid.step);
      return;
    }
    setFormError("");
    let created: { id: string };
    try {
      created = await create.mutateAsync(buildCreateInput(draft));
    } catch (err) {
      setFormError(createErrorText(err));
      return;
    }
    const id = created.id;
    let coverProblem: string | null = null;
    if (coverFile) {
      try {
        const form = new FormData();
        form.set("projectId", id);
        form.set("file", coverFile);
        const uploaded = await uploadObraPhotoAction(form);
        if (!uploaded.ok) {
          coverProblem = obraPhotoErrorText(uploaded.error);
        } else {
          const cover = await setProjectCoverAction({ id, driveFileId: uploaded.data.driveFileId });
          if (!cover.ok) coverProblem = obraPhotoErrorText(cover.error);
        }
      } catch (err) {
        coverProblem = obraPhotoErrorText(err);
      }
    }
    reset();
    toast.success("Proyecto creado");
    if (coverProblem) toast.error(`La portada no se guardó. ${coverProblem} Puedes subirla después en Archivos › Fotos de obra.`);
    router.push(`/proyectos/${id}`);
  }

  const common = { draft, errors, patch };
  const errorMessages = [...new Set(Object.values(errors))];
  const pending = create.isPending;
  const side = (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4">
          <CoverField file={coverFile} onFile={setCoverFile} />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <StartFields {...common} options={startOptions} withPhases={false} />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <ManagerField {...common} staff={staff} />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <SupportField {...common} staff={staff} />
        </CardContent>
      </Card>
    </div>
  );

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (step === "confirmar") void submit();
        else goNext();
      }}
    >
      <Stepper
        steps={NUEVO_PROYECTO_STEPS.map((id) => ({ id, label: NUEVO_PROYECTO_STEP_LABEL[id] }))}
        current={step}
        onStepSelect={(id) => {
          setErrors({});
          setStep(id as NuevoProyectoStep);
        }}
      />

      {errorMessages.length > 0 ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Revisa estos campos</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {errorMessages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      {formError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        Paso {index + 1} de {NUEVO_PROYECTO_STEPS.length}: {NUEVO_PROYECTO_STEP_LABEL[step]}
      </h2>

      {step === "info" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Información general</CardTitle>
            </CardHeader>
            <CardContent>
              <InfoFields
                {...common}
                clients={clients}
                staff={staff}
                showAdminFields={canSeeAdminData}
                surfaceText={surfaceText}
                setSurfaceText={setSurface}
              />
            </CardContent>
          </Card>
          {side}
        </div>
      ) : null}

      {step === "alcance" ? (
        <Card>
          <CardHeader>
            <CardTitle>Alcance y etapas</CardTitle>
          </CardHeader>
          <CardContent>
            <StartFields {...common} options={startOptions} withPhases />
          </CardContent>
        </Card>
      ) : null}

      {step === "equipo" ? (
        <Card>
          <CardHeader>
            <CardTitle>Equipo</CardTitle>
          </CardHeader>
          <CardContent>
            <TeamFields {...common} staff={staff} />
          </CardContent>
        </Card>
      ) : null}

      {step === "confirmar" ? (
        <NuevoProyectoSummary
          draft={draft}
          clients={clients}
          staff={staff}
          startOptions={startOptions}
          hasCover={coverFile !== null}
          onEdit={(target) => {
            setErrors({});
            setStep(target);
          }}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={cancel} disabled={pending}>
          Cancelar
        </Button>
        <div className="flex gap-2">
          {index > 0 ? (
            <Button type="button" variant="outline" onClick={goBack} disabled={pending}>
              Atrás
            </Button>
          ) : null}
          {step === "confirmar" ? (
            <Button type="submit" disabled={pending}>
              {pending ? "Creando…" : "Crear proyecto"}
            </Button>
          ) : (
            <Button type="submit">
              Siguiente
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
