import { describe, expect, it } from "vitest";

import {
  LocationReportFiltersSchema,
  buildLocationReport,
  buildPersonDay,
  locationReportCsv,
  netSeconds,
  percentOf,
  totalOf,
  type ReportEntryRow,
  type ReportSegmentRow,
} from "@/lib/time-tracking/location-report";
import { parseLocationFilters, periodRange, toReportFilters } from "@/lib/time-tracking/location-report-filters";
import type { LocationReportFilters } from "@/lib/types/work-location";

const NOW = new Date("2026-12-02T20:00:00Z");
const at = (hhmm: string, day = "2026-12-01") => new Date(`${day}T${hhmm}:00Z`);

function segment(over: Partial<ReportSegmentRow> & Pick<ReportSegmentRow, "startedAt" | "endedAt" | "kind">): ReportSegmentRow {
  return {
    id: `seg-${over.kind}-${over.startedAt.getTime()}`,
    siteId: null,
    projectId: null,
    siteName: null,
    projectName: null,
    otherLabel: null,
    verification: "sin_verificar",
    source: "sidebar",
    ...over,
  };
}

function entry(over: Partial<ReportEntryRow> & Pick<ReportEntryRow, "entryId" | "staffId" | "segments">): ReportEntryRow {
  return {
    staffName: over.staffId === "a" ? "Ana Pérez" : "Luis Ruiz",
    workDate: "2026-12-01",
    startedAt: at("09:00"),
    endedAt: at("17:00"),
    source: "sidebar",
    locationKind: null,
    pauses: [],
    ...over,
  };
}

const FILTERS: LocationReportFilters = { from: "2026-12-01", to: "2026-12-02", staffId: null, areaId: null, kind: null };

// Ana: studio 09-13, obra 13-17 with a 1 h pause inside the obra segment. Luis: no segments, 09-17 with a 30 min pause.
const ENTRIES: ReportEntryRow[] = [
  entry({
    entryId: "e1",
    staffId: "a",
    pauses: [{ from: at("14:00").toISOString(), to: at("15:00").toISOString() }],
    segments: [
      segment({ kind: "oficina", startedAt: at("09:00"), endedAt: at("13:00"), siteId: "s1", siteName: "Estudio" }),
      segment({ kind: "obra", startedAt: at("13:00"), endedAt: at("17:00"), projectId: "p1", projectName: "Casa Lomas" }),
    ],
  }),
  entry({
    entryId: "e2",
    staffId: "b",
    pauses: [{ from: at("12:00").toISOString(), to: at("12:30").toISOString() }],
    segments: [],
  }),
];

describe("netSeconds", () => {
  it("removes the pauses that fall inside, clipped to the range and merged", () => {
    const start = at("09:00").getTime();
    const end = at("13:00").getTime();
    expect(netSeconds(start, end, [])).toBe(4 * 3600);
    expect(
      netSeconds(start, end, [
        { from: at("10:00").toISOString(), to: at("11:00").toISOString() },
        { from: at("10:30").toISOString(), to: at("11:30").toISOString() },
        { from: at("12:30").toISOString(), to: at("15:00").toISOString() },
      ]),
    ).toBe((4 - 1.5 - 0.5) * 3600);
  });

  it("runs an open pause until the end", () => {
    expect(netSeconds(at("09:00").getTime(), at("11:00").getTime(), [{ from: at("10:00").toISOString(), to: null }])).toBe(3600);
  });
});

describe("buildLocationReport", () => {
  it("totals segment hours minus the pauses inside them", () => {
    const report = buildLocationReport(ENTRIES, FILTERS, NOW);
    expect(report.byKind).toEqual({ oficina: 4, home_office: 0, obra: 3, otro: 0, sin_ubicacion: 7.5 });
    expect(report.totalHours).toBe(14.5);
    expect(report.withoutLocation).toBe(1);
  });

  it("keeps every day of the range and the day totals add up to the total", () => {
    const report = buildLocationReport(ENTRIES, FILTERS, NOW);
    expect(report.byDay.map((d) => d.date)).toEqual(["2026-12-01", "2026-12-02"]);
    const sum = report.byDay.reduce((acc, d) => acc + totalOf(d.hours), 0);
    expect(sum).toBe(report.totalHours);
    expect(report.byPerson.reduce((acc, p) => acc + totalOf(p.hours), 0)).toBe(report.totalHours);
  });

  it("groups hours and people by site or project", () => {
    const report = buildLocationReport(ENTRIES, FILTERS, NOW);
    expect(report.bySite).toEqual([
      { siteId: "s1", projectId: null, name: "Estudio", hours: 4, people: 1 },
      { siteId: null, projectId: "p1", name: "Casa Lomas", hours: 3, people: 1 },
    ]);
  });

  it("counts the days on site and orders people by hours", () => {
    const report = buildLocationReport(ENTRIES, FILTERS, NOW);
    expect(report.byPerson[0]).toMatchObject({ staffId: "b", daysOnSite: 0 });
    expect(report.byPerson[1]).toMatchObject({ staffId: "a", daysOnSite: 1 });
  });

  it("totals only the filtered location, and the totals still match", () => {
    const report = buildLocationReport(ENTRIES, { ...FILTERS, kind: "obra" }, NOW);
    expect(report.totalHours).toBe(3);
    expect(report.withoutLocation).toBe(0);
    const sinUbicacion = buildLocationReport(ENTRIES, { ...FILTERS, kind: "sin_ubicacion" }, NOW);
    expect(sinUbicacion.totalHours).toBe(7.5);
    expect(sinUbicacion.withoutLocation).toBe(1);
  });

  it("runs an open jornada until now", () => {
    const open = entry({
      entryId: "e3",
      staffId: "a",
      workDate: "2026-12-02",
      startedAt: at("18:00", "2026-12-02"),
      endedAt: null,
      segments: [segment({ kind: "home_office", startedAt: at("18:00", "2026-12-02"), endedAt: null })],
    });
    const report = buildLocationReport([open], FILTERS, NOW);
    expect(report.byKind.home_office).toBe(2);
  });

  it("is empty without entries", () => {
    const report = buildLocationReport([], FILTERS, NOW);
    expect(report.totalHours).toBe(0);
    expect(report.byPerson).toEqual([]);
    expect(percentOf(0, 0)).toBe(0);
  });
});

describe("buildPersonDay", () => {
  it("lists the segment timeline with net hours, pauses and the total", () => {
    const day = buildPersonDay(ENTRIES, "a", "2026-12-01", NOW);
    expect(day.name).toBe("Ana Pérez");
    expect(day.totalHours).toBe(7);
    expect(day.entries[0]?.segments.map((s) => [s.locationKind, s.label, s.hours, s.pauseMinutes])).toEqual([
      ["oficina", "Estudio", 4, 0],
      ["obra", "Casa Lomas", 3, 60],
    ]);
  });

  it("returns no entries for a day without jornada", () => {
    expect(buildPersonDay(ENTRIES, "a", "2026-12-02", NOW).entries).toEqual([]);
  });
});

describe("locationReportCsv", () => {
  it("writes one line per segment and one per jornada without location", () => {
    const csv = locationReportCsv(ENTRIES, FILTERS, NOW, (d) => d.toISOString().slice(11, 16));
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe("persona,fecha,entrada,salida,ubicacion,sitio_o_proyecto,otro,verificacion,origen,pausas_min,horas");
    expect(lines).toHaveLength(4);
    expect(lines[2]).toContain("Obra,Casa Lomas");
    expect(lines[2]?.endsWith(",60,3")).toBe(true);
    expect(lines[3]).toContain("Sin ubicación");
  });
});

describe("filters", () => {
  it("validates the range and the ids", () => {
    expect(LocationReportFiltersSchema.safeParse(FILTERS).success).toBe(true);
    expect(LocationReportFiltersSchema.safeParse({ ...FILTERS, from: "2026-12-03" }).success).toBe(false);
    expect(LocationReportFiltersSchema.safeParse({ ...FILTERS, from: "2026-01-01" }).success).toBe(false);
    expect(LocationReportFiltersSchema.safeParse({ ...FILTERS, staffId: "x" }).success).toBe(false);
    expect(LocationReportFiltersSchema.safeParse({ ...FILTERS, kind: "casa" }).success).toBe(false);
  });

  it("resolves the periods against today", () => {
    expect(periodRange("esta-semana", "2026-12-02")).toEqual({ from: "2026-11-30", to: "2026-12-02" });
    expect(periodRange("semana-pasada", "2026-12-02")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(periodRange("este-mes", "2026-12-02")).toEqual({ from: "2026-12-01", to: "2026-12-02" });
    expect(periodRange("mes-pasado", "2026-12-02")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodRange("mes-pasado", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("parses the URL and falls back on unknown values", () => {
    const params = new URLSearchParams({ periodo: "mes-pasado", ubicacion: "obra", persona: "nope" });
    const parsed = parseLocationFilters(params, "2026-12-02");
    expect(toReportFilters(parsed)).toEqual({ from: "2026-11-01", to: "2026-11-30", staffId: null, areaId: null, kind: "obra" });
    expect(parseLocationFilters(new URLSearchParams({ periodo: "x", ubicacion: "y" }), "2026-12-02").period).toBe("esta-semana");
  });
});
