// @vitest-environment node
/**
 * Pure rules of the work location of a jornada (#1193): the opening segment,
 * "Cambiar ubicación" keeping segments contiguous with no gaps or overlaps,
 * closing, hours per location minus the pauses inside each segment, and the
 * browser check keeping only its result.
 */
import { describe, expect, it } from "vitest";

import {
  changeSegmentLocation,
  closeOpenSegment,
  distanceMeters,
  hoursByLocation,
  locationLabel,
  normalizeChoice,
  openingSegment,
  openSegmentOf,
  sameLocation,
  verifyAgainstSite,
} from "@/lib/time-tracking/work-location";
import type { TimeEntrySegment } from "@/lib/types/work-location";

const T9 = "2026-12-01T15:00:00.000Z"; // 09:00 in Mexico City
const T13 = "2026-12-01T19:00:00.000Z";
const T14 = "2026-12-01T20:00:00.000Z";
const T18 = "2026-12-02T00:00:00.000Z"; // 18:00 in Mexico City

function start(choice = { kind: "oficina" as const, siteId: "site-1" }): TimeEntrySegment {
  const segment = openingSegment({ timeEntryId: "e1", choice, now: T9, source: "sidebar" });
  if (!segment) throw new Error("invalid choice");
  return segment;
}

/** No gaps, no overlaps, one open at most, in order. */
function expectContiguous(segments: TimeEntrySegment[]) {
  expect(segments.filter((segment) => segment.endedAt === null).length).toBeLessThanOrEqual(1);
  for (let i = 1; i < segments.length; i++) expect(segments[i].startedAt).toBe(segments[i - 1].endedAt);
}

describe("openingSegment", () => {
  it("opens a segment at the start with the place of its kind only", () => {
    expect(start()).toMatchObject({
      timeEntryId: "e1",
      startedAt: T9,
      endedAt: null,
      locationKind: "oficina",
      siteId: "site-1",
      projectId: null,
      otherLabel: null,
      verification: "sin_verificar",
      source: "sidebar",
    });
    const home = openingSegment({
      timeEntryId: "e1",
      choice: { kind: "home_office", siteId: "x", projectId: "y", otherLabel: "z" },
      now: T9,
      source: "login",
    });
    expect(home).toMatchObject({ locationKind: "home_office", siteId: null, projectId: null, otherLabel: null, source: "login" });
  });

  it("keeps the project of an obra and the text of otro", () => {
    expect(normalizeChoice({ kind: "obra", projectId: "p1" })).toMatchObject({ kind: "obra", projectId: "p1", siteId: null });
    expect(normalizeChoice({ kind: "otro", otherLabel: "  Visita a proveedor " })).toMatchObject({
      kind: "otro",
      otherLabel: "Visita a proveedor",
    });
  });

  it("refuses otro without text and keeps the verification result", () => {
    expect(openingSegment({ timeEntryId: "e1", choice: { kind: "otro", otherLabel: "  " }, now: T9, source: "sidebar" })).toBeNull();
    expect(
      openingSegment({ timeEntryId: "e1", choice: { kind: "oficina", verification: "dentro" }, now: T9, source: "sidebar" }),
    ).toMatchObject({ verification: "dentro" });
  });
});

describe("changeSegmentLocation", () => {
  it("closes the open segment and opens a contiguous one at the same instant", () => {
    const next = changeSegmentLocation({
      segments: [start()],
      choice: { kind: "obra", projectId: "p1" },
      now: T13,
      source: "sidebar",
    });
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ startedAt: T9, endedAt: T13, locationKind: "oficina" });
    expect(next[1]).toMatchObject({ startedAt: T13, endedAt: null, locationKind: "obra", projectId: "p1" });
    expectContiguous(next);
  });

  it("keeps contiguity through several changes", () => {
    let segments = [start()];
    segments = changeSegmentLocation({ segments, choice: { kind: "home_office" }, now: T13, source: "sidebar" });
    segments = changeSegmentLocation({ segments, choice: { kind: "otro", otherLabel: "Proveedor" }, now: T14, source: "sidebar" });
    expect(segments.map((segment) => segment.locationKind)).toEqual(["oficina", "home_office", "otro"]);
    expectContiguous(segments);
    expect(closeOpenSegment(segments, T18).at(-1)?.endedAt).toBe(T18);
    expectContiguous(closeOpenSegment(segments, T18));
  });

  it("does nothing for the same place, an invalid answer or a closed jornada", () => {
    const segments = [start()];
    expect(changeSegmentLocation({ segments, choice: { kind: "oficina", siteId: "site-1", verification: "dentro" }, now: T13, source: "sidebar" })).toBe(segments);
    expect(changeSegmentLocation({ segments, choice: { kind: "otro", otherLabel: "" }, now: T13, source: "sidebar" })).toBe(segments);
    const closed = closeOpenSegment(segments, T13);
    expect(changeSegmentLocation({ segments: closed, choice: { kind: "home_office" }, now: T14, source: "sidebar" })).toBe(closed);
  });

  it("never closes a segment before it started", () => {
    const next = changeSegmentLocation({ segments: [start()], choice: { kind: "home_office" }, now: "2026-12-01T14:00:00.000Z", source: "sidebar" });
    expect(next[0].endedAt).toBe(T9);
    expect(next[1].startedAt).toBe(T9);
  });
});

describe("closeOpenSegment and helpers", () => {
  it("closes only the open segment", () => {
    const closed = closeOpenSegment([start()], T13);
    expect(closed[0].endedAt).toBe(T13);
    expect(openSegmentOf(closed)).toBeNull();
    expect(closeOpenSegment(closed, T14)).toBe(closed);
  });

  it("compares places without the verification result and labels them", () => {
    expect(sameLocation({ kind: "obra", projectId: "p1" }, { kind: "obra", projectId: "p1", siteId: null })).toBe(true);
    expect(sameLocation({ kind: "obra", projectId: "p1" }, { kind: "obra", projectId: "p2" })).toBe(false);
    expect(locationLabel({ locationKind: "home_office", otherLabel: null })).toBe("Home office");
    expect(locationLabel({ locationKind: "otro", otherLabel: "Visita a proveedor" })).toBe("Visita a proveedor");
  });
});

describe("hoursByLocation", () => {
  it("adds each segment's duration per kind", () => {
    const hours = hoursByLocation(
      [
        { startedAt: T9, endedAt: T13, locationKind: "oficina", pauses: [] },
        { startedAt: T13, endedAt: T18, locationKind: "obra", pauses: [] },
      ],
      T18,
    );
    expect(hours.oficina).toBeCloseTo(4);
    expect(hours.obra).toBeCloseTo(5);
    expect(hours.home_office).toBe(0);
  });

  it("deducts only the pauses inside each segment, splitting one that spans two", () => {
    // Pause 12:00-14:00 local (18:00-20:00 UTC): 1 h in the morning segment, 1 h in the afternoon one.
    const hours = hoursByLocation(
      [
        { startedAt: T9, endedAt: T13, locationKind: "oficina", pauses: [{ from: "2026-12-01T18:00:00.000Z", to: T14 }] },
        { startedAt: T13, endedAt: T18, locationKind: "home_office", pauses: [{ from: "2026-12-01T18:00:00.000Z", to: T14 }] },
      ],
      T18,
    );
    expect(hours.oficina).toBeCloseTo(3);
    expect(hours.home_office).toBeCloseTo(4);
  });

  it("counts an open segment up to now and an open pause up to the segment's end", () => {
    const hours = hoursByLocation(
      [{ startedAt: T9, endedAt: null, locationKind: "oficina", pauses: [{ from: T13, to: null }] }],
      T14,
    );
    expect(hours.oficina).toBeCloseTo(4);
  });

  it("matches the entry's worked hours: the segments partition it", () => {
    const pauses = [{ from: "2026-12-01T17:00:00.000Z", to: "2026-12-01T17:30:00.000Z" }];
    const split = hoursByLocation(
      [
        { startedAt: T9, endedAt: T13, locationKind: "oficina", pauses },
        { startedAt: T13, endedAt: T18, locationKind: "obra", pauses },
      ],
      T18,
    );
    const whole = hoursByLocation([{ startedAt: T9, endedAt: T18, locationKind: "otro", pauses }], T18);
    expect(split.oficina + split.obra).toBeCloseTo(whole.otro);
  });
});

describe("browser check", () => {
  const site = { lat: 19.4326, lng: -99.1332, radiusM: 150 };

  it("measures meters between two points", () => {
    expect(distanceMeters(site, site)).toBe(0);
    expect(distanceMeters(site, { lat: 19.4336, lng: -99.1332 })).toBeGreaterThan(100);
    expect(distanceMeters(site, { lat: 19.4336, lng: -99.1332 })).toBeLessThan(120);
  });

  it("returns only dentro, fuera or sin_verificar", () => {
    expect(verifyAgainstSite({ lat: 19.4327, lng: -99.1332 }, site)).toBe("dentro");
    expect(verifyAgainstSite({ lat: 19.45, lng: -99.1332 }, site)).toBe("fuera");
    expect(verifyAgainstSite({ lat: 19.4327, lng: -99.1332 }, { lat: null, lng: null, radiusM: 150 })).toBe("sin_verificar");
  });
});
