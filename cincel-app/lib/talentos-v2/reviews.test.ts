import { describe, expect, it } from "vitest";

import type { PerformanceReview } from "@/lib/types/talentos-v2";

import { clampReviewScore, formatReviewDate, formatReviewScore, parseReviewScore, resolveReviewAccess, reviewHistoryText, sortReviews } from "./reviews";

const review = (id: string, reviewedOn: string): PerformanceReview => ({
  id,
  staffId: "s",
  periodLabel: "2026 · 2.º semestre",
  reviewedOn,
  score: 4.5,
  feedback: null,
  reviewerId: null,
  reviewerName: null,
});

describe("resolveReviewAccess", () => {
  it("lets canManagePeople and the leader write and read", () => {
    expect(resolveReviewAccess({ canManagePeople: true, isLeader: false, isSelf: false })).toEqual({ canWrite: true, canRead: true });
    expect(resolveReviewAccess({ canManagePeople: false, isLeader: true, isSelf: false })).toEqual({ canWrite: true, canRead: true });
  });
  it("lets the person read but not write their own", () => {
    expect(resolveReviewAccess({ canManagePeople: false, isLeader: false, isSelf: true })).toEqual({ canWrite: false, canRead: true });
  });
  it("hides everything from anyone else", () => {
    expect(resolveReviewAccess({ canManagePeople: false, isLeader: false, isSelf: false })).toEqual({ canWrite: false, canRead: false });
  });
});

describe("score helpers", () => {
  it("formats with one decimal", () => {
    expect(formatReviewScore(4)).toBe("4.0");
    expect(formatReviewScore(4.55)).toMatch(/^4\.[56]$/);
  });
  it("parses comma and dot and rejects out of range", () => {
    expect(parseReviewScore("4,5")).toBe(4.5);
    expect(parseReviewScore("5")).toBe(5);
    expect(parseReviewScore("0.9")).toBeNull();
    expect(parseReviewScore("5.1")).toBeNull();
    expect(parseReviewScore("")).toBeNull();
    expect(parseReviewScore("abc")).toBeNull();
  });
  it("clamps and rounds", () => {
    expect(clampReviewScore(7)).toBe(5);
    expect(clampReviewScore(0)).toBe(1);
    expect(clampReviewScore(3.24)).toBe(3.2);
  });
});

describe("dates and order", () => {
  it("formats the date with the year", () => {
    expect(formatReviewDate("2026-12-12")).toBe("12 dic 2026");
    expect(formatReviewDate("nope")).toBe("—");
  });
  it("sorts newest first", () => {
    expect(sortReviews([review("a", "2026-01-01"), review("b", "2026-06-01")]).map((r) => r.id)).toEqual(["b", "a"]);
  });
  it("describes a change", () => {
    expect(reviewHistoryText({ periodLabel: "2026", score: 4 })).toBe("2026: 4.0");
  });
});
