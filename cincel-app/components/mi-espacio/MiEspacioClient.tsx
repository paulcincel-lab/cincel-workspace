"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { lazy, Suspense, useEffect, useMemo, type ReactNode } from "react";

import { Alert, AlertAction, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import { LoadingSkeleton } from "@/components/shell/LoadingSkeleton";
import { PageStyleLayout } from "@/components/widgets/PageStyleLayout";
import { IMPLEMENTED as GMAIL_IMPLEMENTED } from "@/lib/actions/gmail-actions.flags";
import { IMPLEMENTED } from "@/lib/actions/my-space-actions.flags";
import { actionErrorText } from "@/lib/errors";
import { sortNotes } from "@/lib/my-space/note-ui";
import { flattenPages, meNotesOptions } from "@/lib/query/options/mi-espacio";

import { GmailReader } from "./GmailReader";
import { JornadaSegments } from "./JornadaSegments";
import { NoteEditor } from "./NoteEditor";
import { MiEspacioLocationProvider } from "./mi-espacio-location";
import { NEW_NOTE, NOTE_PARAM, THREAD_PARAM, replaceMiEspacioParam } from "./search-params";

export type MiEspacioClientProps = {
  /** `?nota=<id>` (or "nueva") on the first render; afterwards the URL is read. */
  noteParam: string | null;
  /** `canCreateActivity` (page data): the task quick add. Default false. */
  canCreateTask?: boolean;
};

// One chunk per style: a viewer downloads only the layout of the style they see.
const MiEspacioBoard = lazy(() =>
  import("@/components/widgets/MiEspacioBoard").then((m) => ({ default: m.MiEspacioBoard })),
);
const MiEspacioEsencial = lazy(() =>
  import("@/components/widgets/MiEspacioEsencial").then((m) => ({ default: m.MiEspacioEsencial })),
);
const MiEspacioAnalitico = lazy(() =>
  import("@/components/widgets/MiEspacioAnalitico").then((m) => ({ default: m.MiEspacioAnalitico })),
);

/** While a style's chunk loads (a style switch): the route's loading skeleton. */
function LayoutFallback() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <LoadingSkeleton variant="list" rows={6} />
      <LoadingSkeleton variant="cards" />
    </div>
  );
}

export const MI_ESPACIO_TITLE = "Mi espacio";
export const MI_ESPACIO_DESCRIPTION = "Tu bandeja, notas, checklists y recordatorios.";
export const MI_ESPACIO_PRIVATE_CHIP = "Solo tú lo ves";

/**
 * /mi-espacio client (redesign FE §3.3, §5; ADR 0004): one layout per style
 * through `PageStyleLayout` (Visual `MiEspacioBoard`, Esencial
 * `MiEspacioEsencial`, Analítico `MiEspacioAnalitico`), plus what every
 * style shares: the `?nota=` not-found notice, the `?correo=` Gmail reader
 * and the note editor. Each style's layout loads as its own chunk (the
 * server still renders it; the fallback only shows on a style switch).
 * Every list reads its query (`me.*`, seeded by the page); mutations patch
 * those queries, so nothing here keeps a copy of server data. This component never branches on the style.
 */
export function MiEspacioClient(props: MiEspacioClientProps) {
  // The params that open something (`?nota=`, `?correo=`) are read by the hosts
  // below, not here: opening a note or a thread re-renders only them, never the
  // style layouts (#1313). The layouts read the rest of the URL through the
  // location provider.
  return (
    <MiEspacioLocationProvider>
      <MiEspacioContent {...props} />
    </MiEspacioLocationProvider>
  );
}

/** The `?nota=` state: the param (or the first-render `noteParam` when the URL is unavailable) and the note it names. */
function useNoteParam(initial: string | null) {
  const searchParams = useSearchParams();
  const notesQuery = useInfiniteQuery({ ...meNotesOptions(), enabled: IMPLEMENTED.fetchNotesAction });
  const notes = useMemo(() => sortNotes(flattenPages(notesQuery.data?.pages)), [notesQuery.data]); // data-patterns: server-order

  // `?nota=<id>` | `?nota=nueva` → NoteEditor; an id that is not one of my live notes → NOT_FOUND copy.
  const noteParam = searchParams ? searchParams.get(NOTE_PARAM) : initial;
  const isNewNote = noteParam === NEW_NOTE && IMPLEMENTED.createNoteAction;
  const editingNote = noteParam && noteParam !== NEW_NOTE ? (notes.find((n) => n.id === noteParam) ?? null) : null;
  // A deep link to an older note: load the next pages until it shows up or the list ends.
  const seekingNote =
    noteParam !== null && noteParam !== NEW_NOTE && editingNote === null && (notesQuery.hasNextPage ?? false);
  const noteNotFound =
    noteParam !== null && noteParam !== NEW_NOTE && editingNote === null && !seekingNote && !notesQuery.isPending;
  return { notesQuery, isNewNote, editingNote, seekingNote, noteNotFound };
}

const closeNote = () => replaceMiEspacioParam(NOTE_PARAM, null);

/** The `?nota=` not-found notice, shown inside the style layout. */
function NoteNotice({ noteParam }: { noteParam: string | null }) {
  const { noteNotFound } = useNoteParam(noteParam);
  if (!noteNotFound) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{actionErrorText("NOT_FOUND")}</AlertDescription>
      <AlertAction>
        <Button type="button" variant="outline" size="sm" onClick={closeNote}>
          Cerrar
        </Button>
      </AlertAction>
    </Alert>
  );
}

/** The note editor and the deep-link seek. */
function NoteEditorHost({ noteParam }: { noteParam: string | null }) {
  const { notesQuery, isNewNote, editingNote, seekingNote } = useNoteParam(noteParam);
  const { fetchNextPage: fetchMoreNotes, isFetchingNextPage: fetchingMoreNotes } = notesQuery;
  useEffect(() => {
    if (seekingNote && !fetchingMoreNotes) void fetchMoreNotes();
  }, [seekingNote, fetchingMoreNotes, fetchMoreNotes]);
  const editorOpen = isNewNote || (editingNote !== null && IMPLEMENTED.updateNoteAction);
  return (
    <NoteEditor
      note={isNewNote ? null : editingNote}
      open={editorOpen}
      onOpenChange={(open) => {
        if (!open) closeNote();
      }}
      onSaved={(note) => {
        if (isNewNote) replaceMiEspacioParam(NOTE_PARAM, note.id);
      }}
      onArchived={closeNote}
    />
  );
}

/** The `?correo=` Gmail reader. */
function ReaderHost() {
  const threadId = useSearchParams()?.get(THREAD_PARAM) ?? null;
  if (!GMAIL_IMPLEMENTED.fetchGmailThreadAction || !threadId) return null;
  return <GmailReader threadId={threadId} onClose={() => replaceMiEspacioParam(THREAD_PARAM, null)} />;
}

function MiEspacioContent(props: MiEspacioClientProps) {
  const showNotes = IMPLEMENTED.fetchNotesAction;
  // Shared by every style: the ?nota= not-found notice, the ?correo= reader and the note editor.
  const noteParam = props.noteParam;
  const notice: ReactNode = showNotes ? <NoteNotice noteParam={noteParam} /> : null;
  const reader: ReactNode = <ReaderHost />;

  return (
    <>
      <Suspense fallback={<LayoutFallback />}>
        <PageStyleLayout
          visual={() => <MiEspacioBoard notice={notice} reader={reader} canCreateTask={props.canCreateTask ?? false} />}
          esencial={() => <MiEspacioEsencial notice={notice} reader={reader} />}
          analitico={() => <MiEspacioAnalitico notice={notice} reader={reader} />}
        />
      </Suspense>
      <div className="mt-6">
        <JornadaSegments />
      </div>
      {showNotes ? <NoteEditorHost noteParam={noteParam} /> : null}
    </>
  );
}
