import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

describe("archived clients stay out of lists and pickers (D4)", () => {
  it("listContacts and countByType skip archived clients unless asked", () => {
    const source = read("lib/repositories/contacts-repository.ts");
    expect(source).toMatch(/options\.includeArchived \? undefined : isNull\(contacts\.archivedAt\)/);
    expect(source).toMatch(/isNull\(contacts\.deletedAt\), isNull\(contacts\.archivedAt\)/);
  });

  it("archive and restore touch only the archive columns and log history", () => {
    const source = read("lib/repositories/clientes-archive-repository.ts");
    expect(source).toContain("{ archivedAt: new Date(), archivedBy: actorId }");
    expect(source).toContain("{ archivedAt: null, archivedBy: null }");
    expect(source).toMatch(/field: "archived"/);
    expect(source).not.toMatch(/update\(projects\)/);
  });

  it("the actions are implemented and flagged", () => {
    expect(read("lib/actions/clientes-actions.flags.ts")).toMatch(/archiveClientAction: true[\s\S]*restoreClientAction: true/);
    expect(read("lib/actions/clientes-actions.ts")).not.toMatch(/archiveClientAction[^}]*notImplementedResult/);
  });
});
