// @vitest-environment node
/**
 * Two-level decisions, the `tomado` ledger row, history events and the team
 * time-off read against a real Postgres (#1192). Runs only when
 * TEST_DATABASE_URL points at a migrated database. Every row a test creates
 * belongs to staff created here and is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;

if (url) process.env.DATABASE_URL = url;
process.env.APP_ORIGIN = "https://cincel.example";

const session = vi.hoisted(() => ({ access: "Colaborador" as string, memberId: "", name: "" }));
const pendingAfter = vi.hoisted(() => [] as Promise<unknown>[]);
const mail = vi.hoisted(() => ({ sent: [] as { to: string | string[]; subject: string; text: string }[] }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => {
    pendingAfter.push(Promise.resolve().then(task));
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({
    member: {
      id: session.memberId,
      name: session.name,
      role: session.access,
      area: "",
      capacity: 0,
      availability: "",
      active: true,
      institutionalEmail: "",
      phone: "",
    },
    email: "",
    access: session.access,
  })),
}));
vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  sendMail: vi.fn(async (message: { to: string | string[]; subject: string; text: string }) => {
    mail.sent.push(message);
    return { sent: true };
  }),
}));

const run = randomUUID().slice(0, 8);

async function flushAfter(): Promise<void> {
  while (pendingAfter.length) await pendingAfter.shift();
}

describe.skipIf(!url)("time off decisions (test DB)", async () => {
  const { eq, inArray } = await import("drizzle-orm");
  const { db } = await import("@/lib/db/client");
  const schema = await import("@/lib/db/schema");
  const { unwrapActions } = await import("@/tests/helpers/action-result");
  const actions = unwrapActions(await import("@/lib/actions/vacations-actions"));
  const { readTeamTimeOff } = await import("@/lib/vacations/team-time-off-reads");
  const { VACATION_POLICY_SETTING_KEY, DEFAULT_VACATION_POLICY } = await import("@/lib/vacations/policy");

  const staffIds: string[] = [];
  const people = { requester: "", colleague: "", first: "", second: "" };
  const names = { requester: `Ana ${run}`, colleague: `Beto ${run}`, first: `Carla ${run}`, second: `Dario ${run}` };
  let originalPolicy: string | null = null;

  async function makeStaff(name: string, role: string): Promise<string> {
    const [row] = await db
      .insert(schema.staff)
      .values({ name, role, email: `${name.toLowerCase().replace(/\s+/g, ".")}@cincel.example` })
      .returning({ id: schema.staff.id });
    staffIds.push(row!.id);
    return row!.id;
  }

  function as(person: keyof typeof people, access?: string) {
    session.memberId = people[person];
    session.name = names[person];
    session.access = access ?? (person === "first" || person === "second" ? "Dirección" : "Colaborador");
  }

  async function setPolicy(secondLevelAboveDays: number | null) {
    const value = JSON.stringify({
      version: 1,
      data: { ...DEFAULT_VACATION_POLICY, approval: { ...DEFAULT_VACATION_POLICY.approval, secondLevelAboveDays } },
    });
    await db
      .insert(schema.appSettings)
      .values({ key: VACATION_POLICY_SETTING_KEY, value })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } });
  }

  async function insertRequest(staffId: string, days: number, from = "2031-07-07"): Promise<string> {
    const [row] = await db
      .insert(schema.vacationRequests)
      .values({ staffId, fromDate: from, toDate: from, days, status: "pendiente", kind: "vacaciones" })
      .returning({ id: schema.vacationRequests.id });
    return row!.id;
  }

  async function clear(): Promise<void> {
    const requests = await db
      .select({ id: schema.vacationRequests.id })
      .from(schema.vacationRequests)
      .where(inArray(schema.vacationRequests.staffId, staffIds));
    const ids = requests.map((r) => r.id);
    if (ids.length) {
      await db.delete(schema.vacationLedger).where(inArray(schema.vacationLedger.requestId, ids));
      await db.delete(schema.historyEvents).where(inArray(schema.historyEvents.entityId, ids));
    }
    await db.delete(schema.vacationRequests).where(inArray(schema.vacationRequests.staffId, staffIds));
    await db.delete(schema.notifications).where(inArray(schema.notifications.staffId, staffIds));
  }

  beforeAll(async () => {
    people.requester = await makeStaff(names.requester, "Colaborador");
    people.colleague = await makeStaff(names.colleague, "Colaborador");
    people.first = await makeStaff(names.first, "Dirección");
    people.second = await makeStaff(names.second, "Administrador");
    const [row] = await db
      .select({ value: schema.appSettings.value })
      .from(schema.appSettings)
      .where(eq(schema.appSettings.key, VACATION_POLICY_SETTING_KEY));
    originalPolicy = row?.value ?? null;
  });

  afterEach(async () => {
    await flushAfter();
    await clear();
    mail.sent.length = 0;
  });

  afterAll(async () => {
    if (originalPolicy === null) {
      await db.delete(schema.appSettings).where(eq(schema.appSettings.key, VACATION_POLICY_SETTING_KEY));
    } else {
      await db.update(schema.appSettings).set({ value: originalPolicy }).where(eq(schema.appSettings.key, VACATION_POLICY_SETTING_KEY));
    }
    if (staffIds.length) {
      await clear();
      await db.delete(schema.staff).where(inArray(schema.staff.id, staffIds));
    }
  });

  it("approves a short request in one step, writes the tomado row and the history", async () => {
    await setPolicy(5);
    const id = await insertRequest(people.requester, 2);
    as("first");
    const decided = await actions.decideVacationAction(id, "aprobada");
    expect(decided.status).toBe("aprobada");

    const ledger = await db.select().from(schema.vacationLedger).where(eq(schema.vacationLedger.requestId, id));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ kind: "tomado", days: -2, staffId: people.requester });

    const history = await db.select().from(schema.historyEvents).where(eq(schema.historyEvents.entityId, id));
    expect(history.map((h) => [h.field, h.beforeValue, h.afterValue])).toContainEqual(["status", "pendiente", "aprobada"]);
  });

  it("sends a long request to second review and needs a different decider", async () => {
    await setPolicy(3);
    const id = await insertRequest(people.requester, 5);
    as("first");
    const first = await actions.decideVacationAction(id, "aprobada");
    expect(first.status).toBe("en_segunda_revision");
    await flushAfter();
    // The other decider hears about it, the requester does not yet.
    expect(mail.sent.some((m) => String(m.to) === `dario.${run}@cincel.example`)).toBe(true);
    expect(mail.sent.some((m) => String(m.to) === `ana.${run}@cincel.example`)).toBe(false);
    expect(await db.select().from(schema.vacationLedger).where(eq(schema.vacationLedger.requestId, id))).toHaveLength(0);

    await expect(actions.decideVacationAction(id, "aprobada")).rejects.toThrow(/^FORBIDDEN/);

    as("second");
    const final = await actions.decideVacationAction(id, "aprobada");
    expect(final.status).toBe("aprobada");
    await flushAfter();
    const [row] = await db.select().from(schema.vacationRequests).where(eq(schema.vacationRequests.id, id));
    expect(row).toMatchObject({ decidedBy: people.first, secondDecidedBy: people.second });
    expect(row?.secondDecidedAt).toBeInstanceOf(Date);
    expect(mail.sent.some((m) => String(m.to) === `ana.${run}@cincel.example` && m.subject.includes("aprobada"))).toBe(true);
    expect(await db.select().from(schema.vacationLedger).where(eq(schema.vacationLedger.requestId, id))).toHaveLength(1);
  });

  it("requires a note to reject, at either level, and never writes a tomado row", async () => {
    await setPolicy(3);
    const id = await insertRequest(people.requester, 5);
    as("first");
    await expect(actions.decideVacationAction(id, "rechazada")).rejects.toThrow(/^INVALID/);
    await actions.decideVacationAction(id, "aprobada");
    as("second");
    await expect(actions.decideVacationAction(id, "rechazada", "   ")).rejects.toThrow(/^INVALID/);
    const rejected = await actions.decideVacationAction(id, "rechazada", "Cierre de obra");
    expect(rejected.status).toBe("rechazada");
    expect(await db.select().from(schema.vacationLedger).where(eq(schema.vacationLedger.requestId, id))).toHaveLength(0);
  });

  it("never lets a requester decide their own request", async () => {
    await setPolicy(null);
    const id = await insertRequest(people.first, 1);
    as("first");
    await expect(actions.decideVacationAction(id, "aprobada")).rejects.toThrow(/^FORBIDDEN/);
  });

  describe("readTeamTimeOff", () => {
    async function viewer(person: keyof typeof people) {
      as(person);
      return {
        member: {
          id: session.memberId,
          name: session.name,
          role: session.access,
          area: "",
          capacity: 0,
          availability: "",
          active: true,
          institutionalEmail: "",
          phone: "",
        },
        email: "",
        access: session.access,
      } as never;
    }

    it("hides the type and the pending requests of others from a collaborator, and gives deciders the queue", async () => {
      await setPolicy(null);
      const approved = await insertRequest(people.requester, 1, "2031-07-07");
      await db.update(schema.vacationRequests).set({ status: "aprobada" }).where(eq(schema.vacationRequests.id, approved));
      const pending = await insertRequest(people.requester, 1, "2031-07-08");

      const asColleague = await readTeamTimeOff(await viewer("colleague"), "2031-07");
      const mineIds = asColleague.absences.filter((a) => a.staffId === people.requester);
      expect(mineIds.map((a) => a.id)).toEqual([approved]);
      expect(mineIds[0]).toMatchObject({ typeId: null, typeName: null });
      expect(asColleague.queue).toEqual([]);

      const asOwner = await readTeamTimeOff(await viewer("requester"), "2031-07");
      expect(asOwner.absences.filter((a) => a.staffId === people.requester).map((a) => a.id).sort()).toEqual([approved, pending].sort());
      expect(asOwner.absences.find((a) => a.id === approved)?.typeName).toBeTruthy();

      const asDecider = await readTeamTimeOff(await viewer("first"), "2031-07");
      expect(asDecider.queue.map((q) => q.id)).toContain(pending);
      expect(asDecider.queue.find((q) => q.id === pending)).toMatchObject({ canDecide: true, level: 1 });
    });
  });
});
