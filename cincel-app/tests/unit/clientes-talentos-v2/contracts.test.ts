// @vitest-environment node
/**
 * Clientes v2 and Talentos v2 contracts (#1267, #1278): the flags are off,
 * the stubs answer `NOT_IMPLEMENTED` or an empty default, `canManagePeople` is
 * registered and the zod inputs parse.
 */
import { describe, expect, it } from "vitest";

import { addClienteNotaAction, archiveClientAction, createClienteAction } from "@/lib/actions/clientes-actions";
import { createPerformanceReviewAction, setPersonaBenefitsAction } from "@/lib/actions/talentos-actions";
import type { AuthenticatedUser, TeamMember } from "@/lib/auth/auth-service";
import { canManagePeople } from "@/lib/auth/permissions";
import { PERMISSIONS_MODULES_REGISTRY } from "@/lib/auth/permissionsRegistry";
import { CLIENTES_V2_ENABLED } from "@/lib/clientes-v2/flags";
import { SYSTEM_ACCESS_ROLES, type SystemAccessRole } from "@/lib/data/roles";
import { loadArchivados, loadClienteFicha, loadClienteNotas, loadClientes, loadPotenciales } from "@/lib/loaders/clientes-v2";
import { loadPersonaAnalisis, loadPersonaPerfil, loadPersonaReviews, loadPersonasOverview } from "@/lib/loaders/talentos-v2";
import { PERSONAS_V2_ENABLED } from "@/lib/personas-v2/flags";
import { SOPORTE_GITHUB_ENABLED } from "@/lib/soporte/flags";
import { CLIENTE_ESTADO_LABEL, CLIENTES_SECTIONS } from "@/lib/types/clientes-v2";
import { CONTRACT_TYPE_LABEL } from "@/lib/types/talentos-v2";
import { ClienteDraftSchema, PotencialDraftSchema } from "@/lib/validation/clientes-v2";
import { PerformanceReviewDraftSchema, SkillLabelSchema } from "@/lib/validation/talentos-v2";

const ID = "00000000-0000-4000-8000-000000001267";

function userWith(role: SystemAccessRole): AuthenticatedUser {
  const member = {
    id: ID,
    name: "Prueba",
    role: "Colaborador",
    area: "General",
    capacity: 8,
    availability: "Disponible",
    active: true,
  } as unknown as TeamMember;
  return { member, email: "prueba@example.test", access: role };
}

describe("flags", () => {
  it("are off", () => {
    expect(CLIENTES_V2_ENABLED).toBe(false);
    expect(PERSONAS_V2_ENABLED).toBe(false);
    expect(SOPORTE_GITHUB_ENABLED).toBe(false);
  });
});

describe("canManagePeople", () => {
  it("is on for Administrador and Dirección only by default", () => {
    const on = SYSTEM_ACCESS_ROLES.filter((role) => canManagePeople(userWith(role)));
    expect(on).toEqual(["Administrador", "Dirección"]);
    expect(canManagePeople(null)).toBe(false);
  });

  it("is registered in the permissions matrix", () => {
    const entry = PERMISSIONS_MODULES_REGISTRY.find((m) => m.id === "people");
    expect(entry?.actions.map((a) => a.id)).toEqual(["canManagePeople"]);
  });
});

describe("Clientes v2 stubs", () => {
  const user = userWith("Administrador");

  it("reads return empty defaults", async () => {
    const list = await loadClientes(user, { q: "", estado: null, tipo: null, giro: null, orderBy: "name", orderDir: "asc" });
    expect(list.rows).toEqual([]);
    expect(Object.keys(list.counts).sort()).toEqual([...CLIENTES_SECTIONS].sort());
    expect((await loadPotenciales(user, { q: "", tipoProyecto: null, estado: null })).rows).toEqual([]);
    expect((await loadArchivados(user, { q: "", giro: null })).rows).toEqual([]);
    expect(await loadClienteFicha(user, { id: ID })).toBeNull();
    expect((await loadClienteNotas(user, { id: ID })).notes).toEqual([]);
  });

  it("writes answer NOT_IMPLEMENTED", async () => {
    expect(await archiveClientAction({ id: ID })).toEqual({ ok: false, error: "NOT_IMPLEMENTED" });
    expect(await createClienteAction({ name: "Cliente", kind: "empresa" })).toEqual({ ok: false, error: "NOT_IMPLEMENTED" });
    expect(await addClienteNotaAction({ contactId: ID, body: "Nota" })).toEqual({ ok: false, error: "NOT_IMPLEMENTED" });
  });

  it("labels the estados", () => {
    expect(CLIENTE_ESTADO_LABEL.activo).toBe("Activo");
  });

  it("parses the drafts", () => {
    expect(ClienteDraftSchema.parse({ name: " Cliente ", kind: "empresa", industry: "" }).industry).toBeNull();
    expect(PotencialDraftSchema.safeParse({ name: "", projectKind: "otro", estado: "en_revision" }).success).toBe(false);
  });
});

describe("Talentos v2 stubs", () => {
  const user = userWith("Administrador");

  it("reads return empty defaults", async () => {
    const overview = await loadPersonasOverview(user, { q: "", area: null, estado: "todos" });
    expect(overview).toEqual({ total: 0, areas: [], activos: 0, enVacaciones: 0, cards: [] });
    expect(await loadPersonaPerfil(user, { id: ID })).toBeNull();
    expect(await loadPersonaAnalisis(user, { id: ID })).toBeNull();
    expect(await loadPersonaReviews(user, { id: ID })).toEqual({ reviews: [], canWrite: false });
  });

  it("writes answer NOT_IMPLEMENTED", async () => {
    expect(await setPersonaBenefitsAction({ staffId: ID, benefitIds: [] })).toEqual({ ok: false, error: "NOT_IMPLEMENTED" });
    expect(
      await createPerformanceReviewAction({ staffId: ID, periodLabel: "2026", reviewedOn: "2026-12-01", score: 4.5, feedback: null }),
    ).toEqual({ ok: false, error: "NOT_IMPLEMENTED" });
  });

  it("labels the contract types and parses the inputs", () => {
    expect(CONTRACT_TYPE_LABEL.tiempo_completo).toBe("Tiempo completo");
    expect(SkillLabelSchema.safeParse("").success).toBe(false);
    expect(
      PerformanceReviewDraftSchema.safeParse({ staffId: ID, periodLabel: "2026", reviewedOn: "2026-12-01", score: 6 }).success,
    ).toBe(false);
  });
});
