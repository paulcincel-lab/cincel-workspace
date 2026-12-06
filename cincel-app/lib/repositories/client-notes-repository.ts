import { and, count, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { clientNotes, contacts, staff } from "@/lib/db/schema";
import { recordChange } from "@/lib/repositories/history-repository";
import type { ClienteNota } from "@/lib/types/clientes-v2";

/** The viewer of a client note: its staff id and whether it is an administrator. */
export type ClientNoteViewer = { id: string; isAdmin: boolean };

/** Field name of the history events of a note ("Cambió nota …" in the client's bitácora). */
const NOTE_FIELD = "nota";

type NoteRow = {
  id: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  createdAt: Date;
};

/** Own note, or any note for an administrator. A migrated note (no author) is an administrator's. */
export function canEditClientNote(authorId: string | null, viewer: ClientNoteViewer): boolean {
  return viewer.isAdmin || (authorId !== null && authorId === viewer.id);
}

function toNota(row: NoteRow, viewer: ClientNoteViewer): ClienteNota {
  return {
    id: row.id,
    authorId: row.authorId,
    authorName: row.authorName,
    authorPhotoUrl: row.authorId ? `/api/staff/${row.authorId}/photo` : null,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    canEdit: canEditClientNote(row.authorId, viewer),
  };
}

const NOTE_COLUMNS = {
  id: clientNotes.id,
  authorId: clientNotes.authorId,
  authorName: staff.name,
  body: clientNotes.body,
  createdAt: clientNotes.createdAt,
};

/** The notes of a client, newest first; `limit` keeps the latest N (the Resumen card shows 3). */
export async function listClientNotes(
  contactId: string,
  viewer: ClientNoteViewer,
  limit?: number
): Promise<ClienteNota[]> {
  const query = db
    .select(NOTE_COLUMNS)
    .from(clientNotes)
    .leftJoin(staff, eq(staff.id, clientNotes.authorId))
    .where(and(eq(clientNotes.contactId, contactId), isNull(clientNotes.deletedAt)))
    .orderBy(desc(clientNotes.createdAt), desc(clientNotes.id));
  const rows = limit === undefined ? await query : await query.limit(limit);
  return rows.map((row) => toNota(row, viewer));
}

/** How many live notes a client has. */
export async function countClientNotes(contactId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(clientNotes)
    .where(and(eq(clientNotes.contactId, contactId), isNull(clientNotes.deletedAt)));
  return row?.total ?? 0;
}

async function authorName(authorId: string | null): Promise<string | null> {
  if (!authorId) return null;
  const [row] = await db.select({ name: staff.name }).from(staff).where(eq(staff.id, authorId));
  return row?.name ?? null;
}

/** Adds a note and logs a history event on the client. Errors: NOT_FOUND (no such client). */
export async function addClientNote(
  input: { contactId: string; body: string },
  viewer: ClientNoteViewer
): Promise<ClienteNota> {
  const [contact] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, input.contactId), isNull(contacts.deletedAt)));
  if (!contact) throw new Error("NOT_FOUND: client");
  const [row] = await db
    .insert(clientNotes)
    .values({ contactId: input.contactId, authorId: viewer.id, body: input.body })
    .returning();
  await recordChange({
    entity: "contact",
    entityId: input.contactId,
    actorId: viewer.id,
    field: NOTE_FIELD,
    before: null,
    after: input.body,
  });
  return toNota({ ...row, authorName: await authorName(row.authorId) }, viewer);
}

async function getLiveNote(id: string) {
  const [row] = await db
    .select()
    .from(clientNotes)
    .where(and(eq(clientNotes.id, id), isNull(clientNotes.deletedAt)));
  if (!row) throw new Error("NOT_FOUND: note");
  return row;
}

/** Edits a note and logs the change. Errors: NOT_FOUND, FORBIDDEN (not the author nor an administrator). */
export async function updateClientNote(
  input: { id: string; body: string },
  viewer: ClientNoteViewer
): Promise<ClienteNota> {
  const before = await getLiveNote(input.id);
  if (!canEditClientNote(before.authorId, viewer)) throw new Error("FORBIDDEN: note edit");
  const [row] = await db
    .update(clientNotes)
    .set({ body: input.body })
    .where(eq(clientNotes.id, input.id))
    .returning();
  await recordChange({
    entity: "contact",
    entityId: before.contactId,
    actorId: viewer.id,
    field: NOTE_FIELD,
    before: before.body,
    after: input.body,
  });
  return toNota({ ...row, authorName: await authorName(row.authorId) }, viewer);
}

/** Soft deletes a note and logs it. Errors: NOT_FOUND, FORBIDDEN (not the author nor an administrator). */
export async function deleteClientNote(id: string, viewer: ClientNoteViewer): Promise<{ id: string }> {
  const before = await getLiveNote(id);
  if (!canEditClientNote(before.authorId, viewer)) throw new Error("FORBIDDEN: note delete");
  await db.update(clientNotes).set({ deletedAt: new Date() }).where(eq(clientNotes.id, id));
  await recordChange({
    entity: "contact",
    entityId: before.contactId,
    actorId: viewer.id,
    field: NOTE_FIELD,
    before: before.body,
    after: null,
  });
  return { id };
}
