import { and, eq, isNull, ne, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { contacts } from "@/lib/db/schema";
import { recordChanges } from "@/lib/repositories/history-repository";
import { setContactPeople } from "@/lib/repositories/contacts-repository";
import type { ClienteContactoDraft, ClienteDraft } from "@/lib/types/clientes-v2";

/**
 * Nuevo cliente and Editar cliente (#1273, plan D5). A client is a `contacts`
 * row of type `cliente`; its contact people are `contact_people`. Names are
 * unique among live clients (case-insensitive, `contacts_type_name_lower_uq`),
 * archived ones included, so a restore never collides.
 */

const UNIQUE_VIOLATION = "23505";

const TRACKED_FIELDS = [
  "kind",
  "name",
  "legalName",
  "industry",
  "phone",
  "email",
  "website",
  "location",
  "acquisitionChannel",
] as const;

const clean = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t ? t : null;
};

function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && typeof e === "object" && depth < 4; depth += 1) {
    if ((e as { code?: unknown }).code === UNIQUE_VIOLATION) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/** The columns a draft writes; text is trimmed and emptied to null, the email is lower case. */
function toValues(draft: ClienteDraft) {
  return {
    name: draft.name.trim(),
    kind: draft.kind,
    legalName: clean(draft.legalName),
    industry: clean(draft.industry),
    phone: clean(draft.phone),
    email: clean(draft.email)?.toLowerCase() ?? null,
    website: clean(draft.website),
    location: clean(draft.location),
    acquisitionChannel: clean(draft.acquisitionChannel),
  };
}

/** Whether a live client already has that name (any case). `exceptId` leaves one client out (the one being edited). */
export async function clienteNameTaken(name: string, exceptId?: string): Promise<boolean> {
  const rows = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(
        eq(contacts.type, "cliente"),
        isNull(contacts.deletedAt),
        sql`lower(${contacts.name}) = lower(${name.trim()})`,
        exceptId ? ne(contacts.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

function toPeople(list: ClienteContactoDraft[]) {
  return list.map((p) => ({
    ...(p.id ? { id: p.id } : {}),
    name: p.name,
    role: p.role,
    phone: p.phone,
    email: p.email,
    isPrimary: p.isPrimary,
  }));
}

/** Creates the client and its contact people. Errors: NAME_TAKEN. */
export async function createCliente(draft: ClienteDraft, actorId: string): Promise<{ id: string }> {
  if (await clienteNameTaken(draft.name)) throw new Error("NAME_TAKEN");
  let row: typeof contacts.$inferSelect;
  try {
    [row] = await db
      .insert(contacts)
      .values({ type: "cliente", ...toValues(draft) })
      .returning();
  } catch (err) {
    if (isUniqueViolation(err)) throw new Error("NAME_TAKEN");
    throw err;
  }
  await recordChanges({
    entity: "contact",
    entityId: row.id,
    actorId,
    before: { name: null },
    after: { name: row.name },
    fields: ["name"],
  });
  if (draft.contacts?.length) await setContactPeople(row.id, toPeople(draft.contacts));
  return { id: row.id };
}

/**
 * Updates the fields present in `patch` (a missing key keeps its value) and,
 * when `patch.contacts` is present, replaces the contact people. Errors:
 * NOT_FOUND, NAME_TAKEN.
 */
export async function updateCliente(id: string, patch: Partial<ClienteDraft>, actorId: string): Promise<{ id: string }> {
  const [before] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.type, "cliente"), isNull(contacts.deletedAt)))
    .limit(1);
  if (!before) throw new Error("NOT_FOUND");

  const base: ClienteDraft = {
    name: before.name,
    kind: before.kind,
    legalName: before.legalName,
    industry: before.industry,
    phone: before.phone,
    email: before.email,
    website: before.website,
    location: before.location,
    acquisitionChannel: before.acquisitionChannel,
  };
  const { contacts: people, ...fields } = patch;
  const next: ClienteDraft = { ...base, ...fields };
  if (next.name.trim().toLowerCase() !== before.name.trim().toLowerCase() && (await clienteNameTaken(next.name, id))) {
    throw new Error("NAME_TAKEN");
  }

  let after: typeof contacts.$inferSelect;
  try {
    [after] = await db.update(contacts).set(toValues(next)).where(eq(contacts.id, id)).returning();
  } catch (err) {
    if (isUniqueViolation(err)) throw new Error("NAME_TAKEN");
    throw err;
  }
  await recordChanges({ entity: "contact", entityId: id, actorId, before, after, fields: TRACKED_FIELDS });
  if (people) await setContactPeople(id, toPeople(people));
  return { id };
}
