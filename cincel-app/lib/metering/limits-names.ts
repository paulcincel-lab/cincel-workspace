/** Names of the people a limit is about (#1191), for the notification text. Server-only. */
import { inArray } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { staff } from "@/lib/db/schema";

export async function staffNameById(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: staff.id, name: staff.name, lastName: staff.lastName }).from(staff).where(inArray(staff.id, ids));
  return new Map(rows.map((r) => [r.id, [r.name, r.lastName].filter(Boolean).join(" ")]));
}
