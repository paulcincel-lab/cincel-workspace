"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";

import { FormDialog } from "@/components/patterns/FormDialog";
import { FormSheet, type FormSheetProps } from "@/components/patterns/FormSheet";
import TaskDependencies from "@/components/tareas/TaskDependencies";
import {
  TASK_ATTACHMENT_ACCEPT,
  TaskAttachmentGrid,
  TaskPhaseSelect,
  TaskSpaceSelect,
  TaskEtapaSelect,
  sortTaskHistory,
  taskAttachmentError,
  useTaskSheetCatalogs,
} from "@/components/tareas/task-detail-fields";
import {
  useAddTaskAttachmentMutation,
  useAddTaskCommentMutation,
  useAssignTaskMutation,
  useTaskStatusMutation,
  useEstimatedHoursMutation,
  useUpdateTaskMutation,
} from "@/components/tareas/task-sheet-mutations";
import TaskSubtasks from "@/components/tareas/TaskSubtasks";
import { WaitingBadge } from "@/components/tareas/TaskRowMeta";
import { HistoryEventList } from "@/components/ui/HistoryEventList";
import { PeopleStack, ResponsableAvatar } from "@/components/widgets/PeopleStack";
import { ImportDataPanel, useImportData } from "@/components/ui/ImportDataPanel";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Skeleton } from "@/components/ui/shadcn/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/shadcn/tabs";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { StatusChip } from "@/components/widgets/StatusChip";
import { EtapaBadge } from "@/components/widgets/EtapaBadge";
import { canChangeActivityStatus, resolveActivitiesCapabilities } from "@/lib/auth/permissions";
import { cachedDateTimeFormat } from "@/lib/dates/zoned-formatters";
import { actionErrorText } from "@/lib/errors";
import { mutationErrorText } from "@/lib/query/mutation";
import { taskOpenModeOptions } from "@/lib/query/options/me";
import { findTaskPlaceholder, taskSheetOptions } from "@/lib/query/options/tareas";
import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";
import { isDueDateLate, parseStatusValue, statusSelectItems, statusSelectValue } from "@/lib/tasks/status-options";
import { DEFAULT_TASK_OPEN_MODE } from "@/lib/tareas/task-open-mode";
import type { CatalogAssignableStaffOption } from "@/lib/types/catalog";
import type {
  HistoryEvent,
  ProjectSpaceRef,
  StaffRef,
  TaskDetail as TaskDetailType,
  TaskPatch,
  TaskPriority,
  TaskRef,
  WorkflowPhaseRef,
  WorkflowRef,
} from "@/lib/types/core";
import type { TaskOpenMode } from "@/lib/types/redesign";

import { TaskHoursField } from "./TaskHoursField";
import { TASK_COMMENT_PARAM } from "./TaskCommentCell";
import { HOURS_FIELD_LABEL, SUPPORT_COLUMN_LABEL } from "./task-table-copy";

export type TaskSheetProps = { taskId: string; onClose(): void };

/** The search param that opens the sheet over `/tareas` (FE §2.1). */
export const TASK_SHEET_PARAM = "tarea";

const PRIORITY_LABEL: Record<TaskPriority, string> = { alta: "Alta", media: "Media", baja: "Baja" };
const PRIORITIES: TaskPriority[] = ["alta", "media", "baja"];
const NO_MANAGER = "__none__";

const NOT_FOUND_COPY = "No encontramos esta tarea. Puede que ya no exista o que no tengas acceso a ella.";

/** `?…` of `search` with `tarea` set to `taskId`, or removed when `taskId` is null (other params kept). */
export function taskSheetSearch(search: string | URLSearchParams, taskId: string | null): string {
  const next = new URLSearchParams(typeof search === "string" ? search : search.toString());
  if (taskId) next.set(TASK_SHEET_PARAM, taskId);
  else next.delete(TASK_SHEET_PARAM);
  // "Open on the comment box" (#1294) belongs to the click that set it, never to the next task.
  next.delete(TASK_COMMENT_PARAM);
  const qs = next.toString();
  return qs ? `?${qs}` : "";
}

/** Href that opens the sheet for `taskId` over the current view (`/tareas?…&tarea=<id>`). */
export function taskSheetHref(pathname: string, search: string | URLSearchParams, taskId: string): string {
  return `${pathname}${taskSheetSearch(search, taskId)}`;
}

/**
 * Shallow URL change (`history.pushState` / `replaceState`): Next keeps
 * `useSearchParams` in sync without a server render, so the view under the
 * sheet is not re-rendered or refetched.
 */
function shallowNavigate(mode: "push" | "replace", href: string): void {
  const url = `${href}${window.location.hash}`;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

/**
 * Mounts `TaskSheet` from the URL: open while `?tarea=<id>` is present, closed
 * otherwise. Render it next to the view (never around it) so the view stays
 * mounted. Closing removes `tarea` with `history.replaceState` (no server
 * render); browser back pops the entry that added it, which closes the sheet
 * too.
 */
export function TaskSheetRoute() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const taskId = searchParams.get(TASK_SHEET_PARAM);
  // "Abrir tareas" (#1301): until it loads (or if it fails) tasks open in the panel, as before.
  const openMode = useQuery({ ...taskOpenModeOptions(), enabled: taskId !== null });
  const layout: TaskOpenMode = openMode.data?.mode ?? DEFAULT_TASK_OPEN_MODE;

  const close = useCallback(() => {
    shallowNavigate("replace", `${pathname}${taskSheetSearch(searchParams, null)}`);
  }, [pathname, searchParams]);

  if (!taskId) return null;
  return layout === "ventana" ? (
    <TaskDialog taskId={taskId} onClose={close} />
  ) : (
    <TaskSheet taskId={taskId} onClose={close} />
  );
}

// ── "@" mentions ────────────────────────────────────────────────────────────

/** Lower case without accents, for matching names. */
function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * The mention being typed at `caret`: the text after an "@" that starts the
 * comment or follows a space, up to the caret (no line breaks). Null when the
 * caret isn't inside a mention.
 */
export function activeMention(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.includes("\n") || query.length > 40) return null;
  return { start: at, query };
}

/** Staff whose name contains the query (case and accent insensitive), names starting with it first. */
export function mentionSuggestions(staff: StaffRef[], query: string, limit = 6): StaffRef[] {
  const q = fold(query.trim());
  const matches = staff.filter((s) => fold(s.name).includes(q));
  matches.sort((a, b) => Number(!fold(a.name).startsWith(q)) - Number(!fold(b.name).startsWith(q)));
  return matches.slice(0, limit);
}

/** `text` with the mention at `start…caret` replaced by "@Nombre Apellido ", and the new caret. */
export function insertMention(text: string, start: number, caret: number, name: string): { text: string; caret: number } {
  const inserted = `@${name} `;
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

type CommentComposerProps = {
  staff: StaffRef[];
  onSubmit(text: string): Promise<void>;
  /** Focuses the box and scrolls it into view on mount (opened from a Comentarios cell, #1294). */
  autoFocus?: boolean;
};

/** Comment box with "@" mentions; submits with "Comentar" or Ctrl/⌘ + Enter. */
const CommentComposer = memo(function CommentComposer({ staff, onSubmit, autoFocus = false }: CommentComposerProps) {
  const ids = useId();
  const textareaId = `${ids}-comentario`;
  const listId = `${ids}-menciones`;
  const errorId = `${ids}-error`;
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!autoFocus) return;
    ref.current?.scrollIntoView({ block: "center" });
    ref.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const suggestions = useMemo(() => (mention ? mentionSuggestions(staff, mention.query) : []), [mention, staff]);
  const open = suggestions.length > 0;
  const active = open ? Math.min(highlight, suggestions.length - 1) : -1;

  const syncMention = (value: string, caret: number) => {
    setMention(activeMention(value, caret));
    setHighlight(0);
  };

  const pick = (person: StaffRef) => {
    const el = ref.current;
    if (!mention) return;
    const caret = el?.selectionStart ?? text.length;
    // The caret can't sit before the "@" being completed.
    const next = insertMention(text, mention.start, Math.max(caret, mention.start + 1 + mention.query.length), person.name);
    setText(next.text);
    setMention(null);
    if (el) {
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(next.caret, next.caret);
      });
    }
  };

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit(trimmed);
      setText("");
      setMention(null);
    } catch (err) {
      setError(mutationErrorText(err));
    } finally {
      setPending(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlight((i) => (i + 1) % suggestions.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlight((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pick(suggestions[active]);
        return;
      }
      if (event.key === "Escape") {
        // Close the suggestions only, not the sheet.
        event.preventDefault();
        event.stopPropagation();
        setMention(null);
        return;
      }
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={textareaId}>Comentario</Label>
      <div className="relative">
        <Textarea
          ref={ref}
          id={textareaId}
          rows={2}
          value={text}
          placeholder="Escribe un comentario · usa @ para mencionar"
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open ? `${listId}-${active}` : undefined}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setText(event.target.value);
            syncMention(event.target.value, event.target.selectionStart ?? event.target.value.length);
          }}
          onBlur={() => setMention(null)}
          onKeyDown={onKeyDown}
        />
        {open ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="Mencionar a"
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
          >
            {suggestions.map((person, index) => (
              <li
                key={person.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className="cursor-pointer rounded-md px-2 py-1.5 text-sm aria-selected:bg-muted"
                // Keep the focus in the textarea while picking with the mouse.
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(person);
                }}
              >
                {person.name}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="button" size="sm" disabled={pending || !text.trim()} onClick={() => void submit()}>
          Comentar
        </Button>
      </div>
    </div>
  );
});

// ── Data ────────────────────────────────────────────────────────────────────

/** "29 sep 2026" before the dots and case are cleaned; one formatter for the module. */
const SHORT_DATE_FORMAT = cachedDateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Lower-case es-MX date ("29 sep 2026") for a YYYY-MM-DD value. */
export function formatShortDate(value: string): string {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return value;
  return SHORT_DATE_FORMAT.format(new Date(Date.UTC(y, m - 1, d)))
    .replace(/\./g, "")
    .toLowerCase();
}

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// ── Sheet ───────────────────────────────────────────────────────────────────

/**
 * Task sheet (redesign FE §3.4, frame `TareaDetalle`): opens from
 * `/tareas?tarea=<id>` over the mounted view, on the `FormSheet` shell.
 * Loads with one `getTaskSheetData` call (`taskSheetOptions`, which seeds the
 * catalog keys the selects read); every edit is a targeted mutation that
 * writes the detail from its result or patches it optimistically. Property
 * edits save right away; title and descripción save with "Guardar cambios".
 * Fase and Espacio render only when that data exists. A task the viewer
 * can't see loads as missing (the server returns null), so nothing of it
 * reaches the page.
 */
export function TaskSheet(props: TaskSheetProps) {
  return <TaskDetail {...props} layout="panel" />;
}

/**
 * Task dialog ("Ventana emergente", #1302): the same task as `TaskSheet`,
 * centered over the view (about 1080 px, full screen on a phone). The detail
 * goes on the left; Comentarios (composer first, then the thread) and
 * Actividad are tabs on the right.
 */
export function TaskDialog(props: TaskSheetProps) {
  return <TaskDetail {...props} layout="ventana" />;
}

/** The shell of each layout: the right sheet or the wide dialog. */
function DetailShell({ layout, ...props }: FormSheetProps & { layout: TaskOpenMode }) {
  if (layout === "ventana") return <FormDialog {...props} size="xl" />;
  return <FormSheet {...props} />;
}

// ── Sections ────────────────────────────────────────────────────────────────

/** Events shown at first and added by each "Ver más" (the server keeps the latest 200). */
export const HISTORY_PAGE_SIZE = 20;

/**
 * A bitácora with the latest `HISTORY_PAGE_SIZE` events and a "Ver más"
 * button for the older ones. `events` come oldest first, so the newest
 * entries (the comment just posted) always show.
 */
const HistorySection = memo(function HistorySection({
  events,
  names,
  empty,
}: {
  events: HistoryEvent[];
  names: Map<string, string>;
  empty: ReactNode;
}) {
  const [visible, setVisible] = useState(HISTORY_PAGE_SIZE);
  const hidden = Math.max(0, events.length - visible);
  const shown = hidden > 0 ? events.slice(hidden) : events;
  return (
    <>
      {hidden > 0 ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setVisible((n) => n + HISTORY_PAGE_SIZE)}>
          Ver más ({hidden})
        </Button>
      ) : null}
      <HistoryEventList events={shown} names={names} empty={empty} />
    </>
  );
});

/** Adjuntos: the grid and the upload field; its own error state, so a failed pick re-renders only this section. */
const AttachmentsSection = memo(function AttachmentsSection({
  task,
  onAttach,
}: {
  task: TaskDetailType;
  onAttach(file: File): void;
}) {
  const headingId = `tarea-${task.id}-adjuntos`;
  const [attachmentError, setAttachmentError] = useState("");
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const message = taskAttachmentError(file);
    setAttachmentError(message);
    if (!message) onAttach(file);
  };
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="text-base font-semibold text-foreground">
          Adjuntos
        </h3>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary hover:text-foreground">
          Adjuntar
          <input
            type="file"
            accept={TASK_ATTACHMENT_ACCEPT}
            className="sr-only"
            aria-label="Adjuntar imagen o .txt (máx. 10MB)"
            onChange={handleChange}
          />
        </label>
      </div>
      <TaskAttachmentGrid task={task} />
      {attachmentError ? <p className="text-xs text-destructive">{attachmentError}</p> : null}
    </section>
  );
});

/** The sheet's own section of a skeleton while the task loads: heading and a few lines. */
function SectionSkeleton({ label, lines = 2 }: { label: string; lines?: number }) {
  return (
    <section aria-busy="true" aria-label={`${label} (cargando)`} data-slot="task-skeleton" className="space-y-2">
      <h3 className="text-base font-semibold text-foreground">{label}</h3>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={i === lines - 1 ? "h-4 w-2/3" : "h-4 w-full"} />
      ))}
    </section>
  );
}

// ── Placeholder (list row) ──────────────────────────────────────────────────

/**
 * The task as its list row knows it, read-only, while the sheet loads
 * (`placeholderData`, #1315): title, status, responsable and dates show at
 * once; the description, activity and attachments are skeletons. Nothing here
 * edits and no draft exists until the real task arrives.
 */
function TaskPlaceholder({ task, layout }: { task: TaskDetailType; layout: TaskOpenMode }) {
  const detail = (
    <div data-slot="task-placeholder" className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusChip status={{ status: task.status, customStatus: task.customStatus }} />
        <WaitingBadge waitingOn={task.waitingOn} />
      </div>
      <div>
        <Label htmlFor={`tarea-${task.id}-titulo`} className="sr-only">
          Título
        </Label>
        <Input
          id={`tarea-${task.id}-titulo`}
          value={task.title}
          disabled
          readOnly
          className="h-auto text-lg font-semibold"
        />
      </div>
      <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 text-sm">
        <dt className="text-muted-foreground">Responsable</dt>
        <dd>
          <ResponsableAvatar person={task.manager} showUnassignedText className="text-foreground" />
        </dd>
        <dt className="text-muted-foreground">Proyecto</dt>
        <dd className="text-foreground">{task.project.name}</dd>
        <dt className="text-muted-foreground">Etapa</dt>
        <dd>{task.workflow ? <EtapaBadge etapa={task.workflow} variant="chip" /> : <span className="text-muted-foreground">Sin etapa</span>}</dd>
        <dt className="text-muted-foreground">Fase</dt>
        <dd className="text-foreground">{task.phase?.name ?? "—"}</dd>
        <dt className="text-muted-foreground">Fecha compromiso</dt>
        <dd className="text-foreground">{task.commitmentDate ? formatShortDate(task.commitmentDate) : "—"}</dd>
        <dt className="text-muted-foreground">Revisión</dt>
        <dd className="text-foreground">{task.reviewDate ? formatShortDate(task.reviewDate) : "—"}</dd>
        <dt className="text-muted-foreground">Prioridad</dt>
        <dd className="text-foreground">{PRIORITY_LABEL[task.priority]}</dd>
      </dl>
      <SectionSkeleton label="Descripción" lines={3} />
      <SectionSkeleton label="Adjuntos" lines={1} />
      {layout === "panel" ? <SectionSkeleton label="Actividad" lines={3} /> : null}
    </div>
  );
  if (layout !== "ventana") return <div data-slot="task-sheet">{detail}</div>;
  return (
    <div data-slot="task-dialog" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      {detail}
      <div className="min-w-0 lg:border-l lg:pl-6">
        <SectionSkeleton label="Conversación" lines={4} />
      </div>
    </div>
  );
}

// ── Form (draft) ────────────────────────────────────────────────────────────

type TaskFormFieldsProps = {
  task: TaskDetailType;
  catalogs: { etapas: WorkflowRef[]; staff: CatalogAssignableStaffOption[]; phases: WorkflowPhaseRef[]; spaces: ProjectSpaceRef[] };
  canEdit: boolean;
  canReassign: boolean;
  /** Where the "Guardar cambios" button finds the draft's save. */
  saveRef: MutableRefObject<(() => Promise<void>) | null>;
  onPatch(next: TaskPatch): void;
  onAssign(managerId: string | null): void;
  onHours(value: number | null): void;
  onSaveDraft(next: TaskPatch): Promise<void>;
};

/**
 * Title, properties and descripción: the part of the sheet that owns the
 * draft. It lives in its own component, reset by `key={task.id}`, so typing
 * re-renders only this part (not the 200 history events, the attachments or
 * the subtasks), and no state is set during render.
 */
const TaskFormFields = memo(function TaskFormFields({
  task,
  catalogs,
  canEdit,
  canReassign,
  saveRef,
  onPatch,
  onAssign,
  onHours,
  onSaveDraft,
}: TaskFormFieldsProps) {
  const { etapas, staff, phases } = catalogs;
  const [draft, setDraft] = useState({
    title: task.title,
    notes: task.notes ?? "",
    commitmentDate: task.commitmentDate ?? "",
    reviewDate: task.reviewDate ?? "",
  });

  /** "Guardar cambios": title and descripción; FormSheet shows a thrown error through `actionErrorText`. */
  const saveDraft = async () => {
    const title = draft.title.trim();
    if (!title) throw new Error("INVALID: title");
    const next: TaskPatch = {};
    if (title !== task.title) next.title = title;
    const notes = draft.notes.trim() ? draft.notes : null;
    if (notes !== (task.notes ?? null)) next.notes = notes;
    // Dates are held in the draft and saved here: saving on every keystroke sent an empty
    // value while a date was half typed, which cleared it and reset the field.
    if (draft.commitmentDate !== (task.commitmentDate ?? "")) next.commitmentDate = draft.commitmentDate || null;
    if (draft.reviewDate !== (task.reviewDate ?? "")) next.reviewDate = draft.reviewDate || null;
    if (Object.keys(next).length === 0) return;
    await onSaveDraft(next);
  };
  useEffect(() => {
    saveRef.current = saveDraft;
    return () => {
      saveRef.current = null;
    };
  });

  const ids = {
    title: `tarea-${task.id}-titulo`,
    notes: `tarea-${task.id}-descripcion`,
    commitment: `tarea-${task.id}-compromiso`,
    late: `tarea-${task.id}-vencida`,
    review: `tarea-${task.id}-revision`,
    hours: `tarea-${task.id}-horas`,
  };
  const isAdminTask = task.kind === "admin";
  const showEtapaSelect = !isAdminTask && !task.workflowId && etapas.length > 0;
  const showPhase = !isAdminTask && Boolean(task.workflowId) && (phases.length > 0 || task.phase !== null);
  const spaceOptions = catalogs.spaces.length > 0 ? catalogs.spaces : task.space ? [task.space] : [];
  const showSpace = !isAdminTask && spaceOptions.length > 0;
  const lateCommitment = isDueDateLate(task.commitmentDate, todayIso(), task);
  const managerMissing = task.manager !== null && !staff.some((s) => s.id === task.manager?.id);

  return (
    <>
      <div>
        <Label htmlFor={ids.title} className="sr-only">
          Título
        </Label>
        <Input
          id={ids.title}
          value={draft.title}
          disabled={!canEdit}
          onChange={(event) => setDraft((d) => ({ ...d, title: event.target.value }))}
          className="h-auto text-lg font-semibold"
        />
      </div>

      <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 text-sm">
        <dt className="text-muted-foreground">Estatus</dt>
        <dd>
          <StatusChip status={{ status: task.status, customStatus: task.customStatus }} />
        </dd>

        <dt className="text-muted-foreground">Responsable</dt>
        <dd>
          {canReassign ? (
            <Select
              items={{
                [NO_MANAGER]: "Sin responsable",
                ...Object.fromEntries(staff.map((s) => [s.id, s.name])),
                ...(managerMissing && task.manager ? { [task.manager.id]: task.manager.name } : {}),
              }}
              value={task.managerId ?? NO_MANAGER}
              onValueChange={(v) => {
                const next = v && v !== NO_MANAGER ? (v as string) : null;
                if (next === task.managerId) return;
                onAssign(next);
              }}
            >
              <SelectTrigger aria-label="Responsable" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_MANAGER}>Sin responsable</SelectItem>
                {managerMissing && task.manager ? (
                  <SelectItem value={task.manager.id}>{task.manager.name}</SelectItem>
                ) : null}
                {staff.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <ResponsableAvatar person={task.manager} showUnassignedText className="text-foreground" />
          )}
        </dd>

        <dt className="text-muted-foreground">{SUPPORT_COLUMN_LABEL}</dt>
        <dd data-slot="task-support" className="text-foreground">
          <PeopleStack people={task.support} label={SUPPORT_COLUMN_LABEL} />
        </dd>

        <dt className="text-muted-foreground">Proyecto</dt>
        <dd>
          <Link href={`/proyectos/${task.project.id}`} className="text-foreground underline underline-offset-4">
            {task.project.name}
          </Link>
        </dd>

        <dt className="text-muted-foreground">Etapa</dt>
        <dd>
          {task.workflow ? (
            <EtapaBadge etapa={task.workflow} variant="chip" />
          ) : showEtapaSelect ? (
            <TaskEtapaSelect
              etapas={etapas}
              disabled={!canEdit}
              triggerClassName="w-full"
              onChange={(id) => onPatch({ workflowId: id })}
            />
          ) : (
            <span className="text-muted-foreground">{isAdminTask ? "Administración" : "Sin etapa"}</span>
          )}
        </dd>

        {showPhase ? (
          <>
            <dt className="text-muted-foreground">Fase</dt>
            <dd>
              <TaskPhaseSelect
                task={task}
                phases={phases}
                disabled={!canEdit}
                triggerClassName="w-full"
                onChange={(id) => onPatch({ phaseId: id })}
              />
            </dd>
          </>
        ) : null}

        {showSpace ? (
          <>
            <dt className="text-muted-foreground">Espacio</dt>
            <dd>
              <TaskSpaceSelect
                task={task}
                spaces={spaceOptions}
                disabled={!canEdit}
                triggerClassName="w-full"
                onChange={(id) => onPatch({ spaceId: id })}
              />
            </dd>
          </>
        ) : null}

        <dt>
          <label htmlFor={ids.commitment} className="text-muted-foreground">
            Fecha compromiso
          </label>
        </dt>
        <dd className="space-y-1">
          <Input
            id={ids.commitment}
            type="date"
            value={draft.commitmentDate}
            disabled={!canEdit}
            aria-describedby={lateCommitment ? ids.late : undefined}
            onChange={(event) => setDraft((d) => ({ ...d, commitmentDate: event.target.value }))}
          />
          {lateCommitment && task.commitmentDate ? (
            <p id={ids.late} className="text-xs text-destructive">
              Vencida desde el {formatShortDate(task.commitmentDate)}
            </p>
          ) : null}
        </dd>

        <dt>
          <label htmlFor={ids.review} className="text-muted-foreground">
            Revisión
          </label>
        </dt>
        <dd>
          <Input
            id={ids.review}
            type="date"
            value={draft.reviewDate}
            disabled={!canEdit}
            onChange={(event) => setDraft((d) => ({ ...d, reviewDate: event.target.value }))}
          />
        </dd>

        <dt>
          <label htmlFor={ids.hours} className="text-muted-foreground">
            {HOURS_FIELD_LABEL}
          </label>
        </dt>
        <dd>
          <TaskHoursField id={ids.hours} task={task} disabled={!canEdit} onSave={onHours} />
        </dd>

        <dt className="text-muted-foreground">Prioridad</dt>
        <dd>
          <Select
            items={Object.fromEntries(PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]]))}
            value={task.priority}
            disabled={!canEdit}
            onValueChange={(v) => {
              if (v && v !== task.priority) onPatch({ priority: v as TaskPriority });
            }}
          >
            <SelectTrigger aria-label="Prioridad" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </dd>
      </dl>

      <section className="space-y-2">
        <Label htmlFor={ids.notes} className="text-base font-semibold">
          Descripción
        </Label>
        <Textarea
          id={ids.notes}
          rows={4}
          value={draft.notes}
          disabled={!canEdit}
          placeholder="Agrega una descripción"
          onChange={(event) => setDraft((d) => ({ ...d, notes: event.target.value }))}
        />
      </section>
    </>
  );
});

// ── Detail ──────────────────────────────────────────────────────────────────

/**
 * The task detail behind both layouts: one load, one set of mutations, the
 * same sections. `panel` stacks them in the sheet exactly as before;
 * `ventana` arranges them in two columns. While the sheet request is in
 * flight the list row (when a loaded view holds it) stands in as read-only
 * `placeholderData`; the catalogs, the import data and every edit wait for the
 * real task.
 */
function TaskDetail({ taskId, onClose, layout }: TaskSheetProps & { layout: TaskOpenMode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  // The row is read once per opened task: later list refetches must not swap the placeholder.
  const placeholder = useMemo(() => findTaskPlaceholder(queryClient, taskId), [queryClient, taskId]);
  const query = useQuery({ ...taskSheetOptions(taskId), placeholderData: placeholder });
  const task = query.data ?? null;
  // Only a task that really loaded gets the catalogs, the import data, a draft and edits.
  const loaded = task !== null && !query.isPlaceholderData ? task : null;

  const [error, setError] = useState<string | null>(null);
  const saveRef = useRef<(() => Promise<void>) | null>(null);

  const user = useSessionStore(selectCurrentUser);
  const capabilities = useMemo(() => resolveActivitiesCapabilities(user), [user]);
  const viewerId = user?.member.id ?? "";

  const importData = useImportData("task", loaded?.id);
  const catalogs = useTaskSheetCatalogs(loaded);
  const { statuses, etapas, staff, phases, spaces } = catalogs;
  const taskManager = loaded?.manager;
  const historyNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const list of [staff, phases, spaces, etapas, statuses]) for (const o of list) names.set(o.id, o.name);
    if (taskManager) names.set(taskManager.id, taskManager.name);
    return names;
  }, [staff, phases, spaces, etapas, statuses, taskManager]);

  // Hooks run before the task loads; the mutations only fire once it has.
  const target = useMemo(() => ({ id: taskId, projectId: task?.projectId ?? "" }), [taskId, task?.projectId]);
  const mutationOptions = useMemo(() => ({ onError: setError }), []);
  const update = useUpdateTaskMutation(target, mutationOptions);
  const hours = useEstimatedHoursMutation(target, mutationOptions);
  const status = useTaskStatusMutation(target, statuses, mutationOptions);
  const assign = useAssignTaskMutation(target, mutationOptions);
  const attach = useAddTaskAttachmentMutation(target, mutationOptions);
  // The composer shows its own error.
  const comment = useAddTaskCommentMutation(target, { onError: () => undefined });

  // Only the submit button waits for a save: the fields never lock while a mutation or a refetch runs.
  const busy = update.isPending || hours.isPending || status.isPending || assign.isPending || attach.isPending;

  const { mutate: mutateUpdate, mutateAsync: mutateUpdateAsync } = update;
  const { mutate: mutateAssign } = assign;
  const { mutate: mutateHours } = hours;
  const { mutate: mutateAttach } = attach;
  const { mutateAsync: mutateComment } = comment;

  const onPatch = useCallback(
    (next: TaskPatch) => {
      setError(null);
      mutateUpdate(next);
    },
    [mutateUpdate],
  );
  const onAssign = useCallback(
    (managerId: string | null) => {
      setError(null);
      mutateAssign(managerId);
    },
    [mutateAssign],
  );
  const onHours = useCallback(
    (value: number | null) => {
      setError(null);
      mutateHours(value);
    },
    [mutateHours],
  );
  const onSaveDraft = useCallback(
    async (next: TaskPatch) => {
      setError(null);
      try {
        await mutateUpdateAsync(next);
      } catch {
        // The mutation's onFormError already set the error copy shown in the sheet.
      }
    },
    [mutateUpdateAsync],
  );
  const onAttach = useCallback(
    (file: File) => {
      setError(null);
      mutateAttach({ file });
    },
    [mutateAttach],
  );
  const onComment = useCallback(
    async (text: string) => {
      await mutateComment(text);
    },
    [mutateComment],
  );

  /** Opens another task in this sheet; a new history entry (shallow), so browser back returns here. */
  const openTask = useCallback(
    (ref: Pick<TaskRef, "id">) => {
      shallowNavigate("push", taskSheetHref(pathname, searchParams, ref.id));
    },
    [pathname, searchParams],
  );

  const sortedHistory = useMemo(() => (loaded ? sortTaskHistory(loaded.history) : []), [loaded]);
  const statusItems = useMemo(() => statusSelectItems(statuses), [statuses]);
  const autoFocusComment = searchParams.get(TASK_COMMENT_PARAM) !== null;
  const submit = useCallback(async () => {
    await saveRef.current?.();
  }, []);

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  if (query.isError || (query.isSuccess && task === null)) {
    return (
      <DetailShell
        layout={layout}
        title="Tarea no disponible"
        open
        onOpenChange={handleOpenChange}
        onSubmit={async () => onClose()}
        submitLabel="Volver a la lista"
      >
        <p role="status" className="text-sm text-muted-foreground">
          {query.isError ? actionErrorText(query.error) : NOT_FOUND_COPY}
        </p>
      </DetailShell>
    );
  }

  if (!task) {
    return (
      <DetailShell
        layout={layout}
        title="Detalle de tarea"
        open
        onOpenChange={handleOpenChange}
        onSubmit={async () => undefined}
        submitLabel="Guardar cambios"
        pending
      >
        <p role="status" className="text-sm text-muted-foreground">
          Cargando tarea…
        </p>
      </DetailShell>
    );
  }

  if (!loaded) {
    return (
      <DetailShell
        layout={layout}
        title="Detalle de tarea"
        description={task.project.name}
        open
        onOpenChange={handleOpenChange}
        onSubmit={async () => undefined}
        submitLabel="Guardar cambios"
        pending
      >
        <TaskPlaceholder task={task} layout={layout} />
      </DetailShell>
    );
  }

  // Permissions (the server checks them again).
  const canEdit = capabilities.canCreateActivity;
  const canChangeStatus = canChangeActivityStatus({ capabilities, task: loaded, viewerId });
  const canReassign = capabilities.canChangeResponsible;
  const isSubtask = Boolean(loaded.parentTaskId && loaded.parentTitle !== null);

  const changeStatus = (value: string) => {
    if (value === statusSelectValue(loaded)) return;
    setError(null);
    status.mutate(parseStatusValue(value));
  };

  const statusRow = (
    <div className="flex flex-wrap items-center gap-3">
      <Select
        items={Object.fromEntries(statusItems.map((s) => [s.value, s.label]))}
        value={statusSelectValue(loaded)}
        disabled={!canChangeStatus}
        onValueChange={(v) => {
          if (v) changeStatus(v as string);
        }}
      >
        <SelectTrigger aria-label="Estatus" className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {statusItems.map((s) => (
            <SelectItem key={s.value} value={s.value}>
              {s.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <WaitingBadge waitingOn={loaded.waitingOn} />
    </div>
  );

  const parentLine = (
    <>
      {loaded.parentTaskId ? (
        loaded.parentTitle !== null ? (
          <p className="text-sm text-muted-foreground">
            Subtarea de{" "}
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0"
              onClick={() => openTask({ id: loaded.parentTaskId as string })}
            >
              {loaded.parentTitle}
            </Button>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Tarea padre eliminada</p>
        )
      ) : null}
    </>
  );

  const form = (
    <TaskFormFields
      key={loaded.id}
      task={loaded}
      catalogs={catalogs}
      canEdit={canEdit}
      canReassign={canReassign}
      saveRef={saveRef}
      onPatch={onPatch}
      onAssign={onAssign}
      onHours={onHours}
      onSaveDraft={onSaveDraft}
    />
  );

  const subtasks = (
    <>
      {!isSubtask ? (
        <TaskSubtasks key={loaded.id} parentId={loaded.id} projectId={loaded.projectId} onOpenSubtask={openTask} />
      ) : null}
    </>
  );

  const dependencies = (
    <TaskDependencies
      key={`deps-${loaded.id}`}
      taskId={loaded.id}
      projectId={loaded.projectId}
      onOpenTask={openTask}
    />
  );

  const attachments = <AttachmentsSection task={loaded} onAttach={onAttach} />;

  const commentComposer = (
    <CommentComposer key={loaded.id} staff={staff} autoFocus={autoFocusComment} onSubmit={onComment} />
  );

  const shellProps = {
    title: "Detalle de tarea",
    description: loaded.project.name,
    open: true,
    onOpenChange: handleOpenChange,
    onSubmit: submit,
    submitLabel: "Guardar cambios",
    pending: busy,
    error,
  };

  const activityId = `tarea-${loaded.id}-actividad`;

  if (layout === "ventana") {
    const comments = sortedHistory.filter((event) => event.kind === "comentario");
    const changes = sortedHistory.filter((event) => event.kind !== "comentario");
    return (
      <DetailShell layout={layout} {...shellProps}>
        <div data-slot="task-dialog" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <div data-slot="task-dialog-detail" className="min-w-0 space-y-6">
            {statusRow}
            {parentLine}
            {form}
            {subtasks}
            {dependencies}
            {attachments}
            <ImportDataPanel importData={importData} />
          </div>
          <section
            data-slot="task-dialog-conversation"
            aria-label="Conversación"
            className="min-w-0 space-y-3 lg:border-l lg:pl-6"
          >
            <Tabs defaultValue="comentarios">
              <TabsList>
                <TabsTrigger value="comentarios">Comentarios {comments.length}</TabsTrigger>
                <TabsTrigger value="actividad">Actividad</TabsTrigger>
              </TabsList>
              <TabsContent value="comentarios" className="space-y-4 pt-3">
                {commentComposer}
                <HistorySection
                  events={comments}
                  names={historyNames}
                  empty={<p className="text-sm text-muted-foreground">Aún no hay comentarios. Escribe el primero.</p>}
                />
              </TabsContent>
              <TabsContent value="actividad" className="pt-3">
                <HistorySection
                  events={changes}
                  names={historyNames}
                  empty={<p className="text-sm text-muted-foreground">Todavía no hay actividad en esta tarea.</p>}
                />
              </TabsContent>
            </Tabs>
          </section>
        </div>
      </DetailShell>
    );
  }

  return (
    <DetailShell layout={layout} {...shellProps}>
      <div data-slot="task-sheet" className="space-y-6">
        {/* Header row: the status select; the sheet's own close button sits in its header. */}
        {statusRow}

        {parentLine}

        {/* Title, properties grid and descripción: they own the draft. */}
        {form}

        {subtasks}

        {dependencies}

        {attachments}

        <section aria-labelledby={activityId} className="space-y-3">
          <h3 id={activityId} className="text-base font-semibold text-foreground">
            Actividad
          </h3>
          <HistorySection
            events={sortedHistory}
            names={historyNames}
            empty={<p className="text-sm text-muted-foreground">Todavía no hay actividad en esta tarea.</p>}
          />
          {commentComposer}
        </section>

        <ImportDataPanel importData={importData} />
      </div>
    </DetailShell>
  );
}
