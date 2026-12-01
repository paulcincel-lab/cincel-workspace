import { describe, expect, it } from "vitest";

import { DEFAULT_USAGE_VISIBILITY } from "@/lib/metering/schemas";
import type { UsageLimit, UsageRow, UsageVisibilityPolicy } from "@/lib/metering/types";
import {
  ConsumoFiltersSchema,
  buildConsumoReport,
  buildDaySeries,
  buildFeatureRows,
  consumoFiltersToSearch,
  initialsOf,
  ownUsageVisible,
  parseConsumoFilters,
  resolveConsumoPeriod,
  type ConsumoReportInput,
} from "@/lib/metering/usage-report";

const ANA = "11111111-1111-4111-8111-111111111111";
const LUIS = "22222222-2222-4222-8222-222222222222";

const row = (r: Partial<UsageRow>): UsageRow => ({
  day: null,
  staffId: null,
  feature: null,
  model: null,
  inputTokens: 0,
  outputTokens: 0,
  costMxn: 0,
  ...r,
});

describe("periods and filters", () => {
  it("resolves the presets from today's date", () => {
    expect(resolveConsumoPeriod("mes", "2026-12-15")).toEqual({ from: "2026-12-01", to: "2026-12-15" });
    expect(resolveConsumoPeriod("mes-anterior", "2026-12-15")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolveConsumoPeriod("mes-anterior", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(resolveConsumoPeriod("90d", "2026-12-31")).toEqual({ from: "2026-10-03", to: "2026-12-31" });
  });

  it("parses the URL and falls back to Este mes on anything invalid", () => {
    const today = "2026-12-15";
    expect(parseConsumoFilters(new URLSearchParams(""), today)).toEqual({
      periodo: "mes",
      from: "2026-12-01",
      to: "2026-12-15",
      staffId: null,
      feature: null,
      model: null,
    });
    const custom = parseConsumoFilters(
      new URLSearchParams(`periodo=personalizado&desde=2026-10-01&hasta=2026-10-31&persona=${ANA}&funcion=correo&modelo=m1`),
      today,
    );
    expect(custom).toMatchObject({ periodo: "personalizado", from: "2026-10-01", to: "2026-10-31", staffId: ANA, feature: "correo", model: "m1" });
    expect(parseConsumoFilters(new URLSearchParams("periodo=personalizado&desde=2026-10-31&hasta=2026-10-01"), today).periodo).toBe("mes");
    expect(parseConsumoFilters(new URLSearchParams("periodo=x&persona=nope&funcion=otra"), today)).toMatchObject({
      periodo: "mes",
      staffId: null,
      feature: null,
    });
  });

  it("writes the URL without the defaults and round-trips", () => {
    const today = "2026-12-15";
    expect(consumoFiltersToSearch(parseConsumoFilters(new URLSearchParams(""), today))).toBe("");
    const filters = parseConsumoFilters(new URLSearchParams(`periodo=personalizado&desde=2026-10-01&hasta=2026-10-31&funcion=resumenes`), today);
    const search = consumoFiltersToSearch(filters);
    expect(parseConsumoFilters(new URLSearchParams(search), today)).toEqual(filters);
  });

  it("validates the filters the actions receive", () => {
    const ok = { periodo: "mes", from: "2026-12-01", to: "2026-12-15", staffId: null, feature: null, model: null };
    expect(ConsumoFiltersSchema.safeParse(ok).success).toBe(true);
    expect(ConsumoFiltersSchema.safeParse({ ...ok, to: "2026-11-01" }).success).toBe(false);
    expect(ConsumoFiltersSchema.safeParse({ ...ok, from: "2020-01-01" }).success).toBe(false);
    expect(ConsumoFiltersSchema.safeParse({ ...ok, feature: "otra" }).success).toBe(false);
  });
});

describe("aggregation of the service rows", () => {
  const dayRows = [
    row({ day: "2026-12-01", inputTokens: 100, outputTokens: 40, costMxn: 1.5 }),
    row({ day: "2026-12-03", inputTokens: 300, outputTokens: 60, costMxn: 2.5 }),
  ];

  it("fills the days without usage with zero", () => {
    expect(buildDaySeries(dayRows, "2026-12-01", "2026-12-04")).toEqual([
      { day: "2026-12-01", inputTokens: 100, outputTokens: 40 },
      { day: "2026-12-02", inputTokens: 0, outputTokens: 0 },
      { day: "2026-12-03", inputTokens: 300, outputTokens: 60 },
      { day: "2026-12-04", inputTokens: 0, outputTokens: 0 },
    ]);
  });

  it("lists the features in the canonical order and leaves out the unused ones", () => {
    const rows = [
      row({ feature: "importacion", inputTokens: 5, outputTokens: 5 }),
      row({ feature: "asistente", inputTokens: 70, outputTokens: 30 }),
    ];
    expect(buildFeatureRows(rows).map((f) => [f.feature, f.label, f.totalTokens])).toEqual([
      ["asistente", "Asistente", 100],
      ["importacion", "Importación", 10],
    ]);
  });

  const limits: UsageLimit[] = [
    { id: "l1", staffId: null, monthlyTokens: 1000, alertAt: [80, 100], stopOnLimit: true },
    { id: "l2", staffId: LUIS, monthlyTokens: 100, alertAt: [80, 100], stopOnLimit: false },
  ];
  const input: ConsumoReportInput = {
    filters: { periodo: "mes", from: "2026-12-01", to: "2026-12-04", staffId: null, feature: null, model: null },
    dayRows,
    featureRows: [row({ feature: "asistente", inputTokens: 400, outputTokens: 100, costMxn: 4 })],
    staffRows: [
      row({ staffId: ANA, inputTokens: 300, outputTokens: 100, costMxn: 3 }),
      row({ staffId: LUIS, inputTokens: 100, outputTokens: 0, costMxn: 1 }),
    ],
    monthStaffRows: [
      row({ staffId: ANA, inputTokens: 600, outputTokens: 100 }),
      row({ staffId: LUIS, inputTokens: 90, outputTokens: 0 }),
    ],
    staff: [
      { id: ANA, name: "Ana Pérez", puesto: "Arquitecta", role: "Colaborador" },
      { id: LUIS, name: "Luis Ruiz", puesto: null, role: "Administrador" },
    ],
    optionStaffIds: [LUIS, ANA],
    optionModels: ["m2", "m1", "m1"],
    limits,
    policy: { ...DEFAULT_USAGE_VISIBILITY, mode: "todo_el_equipo" },
    overrides: new Map([[ANA, "nunca"]]),
    month: "2026-12",
  };

  it("totals match the rows and every person's share adds up", () => {
    const report = buildConsumoReport(input);
    expect(report.totals).toEqual({ inputTokens: 400, outputTokens: 100, costMxn: 4, activePeople: 2 });
    expect(report.people.map((p) => [p.name, p.pctOfTotal])).toEqual([
      ["Ana Pérez", 80],
      ["Luis Ruiz", 20],
    ]);
    expect(report.options).toEqual({
      people: [
        { id: ANA, name: "Ana Pérez" },
        { id: LUIS, name: "Luis Ruiz" },
      ],
      models: ["m1", "m2"],
    });
  });

  it("measures the limits against the month, not the filtered period", () => {
    const report = buildConsumoReport(input);
    expect(report.limit).toEqual({ month: "2026-12", usedTokens: 790, limitTokens: 1000, usedPct: 79, stopOnLimit: true });
    const luis = report.people.find((p) => p.staffId === LUIS)!;
    expect(luis).toMatchObject({ personalLimitTokens: 100, personalUsedPct: 90 });
    expect(report.people.find((p) => p.staffId === ANA)).toMatchObject({ personalLimitTokens: null, personalUsedPct: null });
    expect(report.alerts).toEqual([{ staffId: LUIS, name: "Luis Ruiz", thresholdPct: 80, usedPct: 90 }]);
  });

  it("has no limit, no alerts and empty lists without usage", () => {
    const report = buildConsumoReport({ ...input, dayRows: [], featureRows: [], staffRows: [], monthStaffRows: [], limits: [] });
    expect(report.totals).toEqual({ inputTokens: 0, outputTokens: 0, costMxn: 0, activePeople: 0 });
    expect(report.limit).toMatchObject({ limitTokens: null, usedPct: null, usedTokens: 0 });
    expect(report.people).toEqual([]);
    expect(report.alerts).toEqual([]);
    expect(report.features).toEqual([]);
  });

  it("marks who can see their own usage: Nunca beats the policy, Administrador always can", () => {
    const report = buildConsumoReport(input);
    expect(report.people.find((p) => p.staffId === ANA)?.ownVisibility).toBe(false);
    expect(report.people.find((p) => p.staffId === LUIS)?.ownVisibility).toBe(true);
  });
});

describe("ownUsageVisible", () => {
  const policy = (mode: UsageVisibilityPolicy["mode"], roles: string[] = []): UsageVisibilityPolicy => ({
    ...DEFAULT_USAGE_VISIBILITY,
    mode,
    roles: roles as UsageVisibilityPolicy["roles"],
  });
  it("follows the mode", () => {
    const colaborador = { role: "Colaborador" };
    expect(ownUsageVisible(colaborador, policy("nadie"), "hereda")).toBe(false);
    expect(ownUsageVisible(colaborador, policy("todo_el_equipo"), "hereda")).toBe(true);
    expect(ownUsageVisible(colaborador, policy("por_rol", ["Colaborador"]), "hereda")).toBe(true);
    expect(ownUsageVisible(colaborador, policy("por_rol", ["Dirección"]), "hereda")).toBe(false);
    expect(ownUsageVisible(colaborador, policy("por_persona"), "hereda")).toBe(false);
    expect(ownUsageVisible(colaborador, policy("por_persona"), "siempre")).toBe(true);
    expect(ownUsageVisible({ role: "Administrador" }, policy("nadie"), "hereda")).toBe(true);
    expect(ownUsageVisible({ role: "Administrador" }, policy("todo_el_equipo"), "nunca")).toBe(false);
  });
});

describe("initialsOf", () => {
  it("takes the first and last initial", () => {
    expect(initialsOf("Ana María Pérez")).toBe("AP");
    expect(initialsOf("Luis")).toBe("L");
    expect(initialsOf("")).toBe("");
  });
});
