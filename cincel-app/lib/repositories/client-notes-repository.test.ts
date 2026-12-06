// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ db: {} }));

import { canEditClientNote } from "./client-notes-repository";

const ME = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000a2";

describe("canEditClientNote", () => {
  it("lets the author edit and delete their own note", () => {
    expect(canEditClientNote(ME, { id: ME, isAdmin: false })).toBe(true);
  });

  it("denies someone else's note to a non-administrator", () => {
    expect(canEditClientNote(OTHER, { id: ME, isAdmin: false })).toBe(false);
  });

  it("lets an administrator manage any note", () => {
    expect(canEditClientNote(OTHER, { id: ME, isAdmin: true })).toBe(true);
  });

  it("leaves the migrated note (no author) to administrators", () => {
    expect(canEditClientNote(null, { id: ME, isAdmin: false })).toBe(false);
    expect(canEditClientNote(null, { id: ME, isAdmin: true })).toBe(true);
  });
});
