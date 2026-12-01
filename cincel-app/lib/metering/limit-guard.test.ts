import { beforeEach, describe, expect, it, vi } from "vitest";

const { blockedMock, evaluateMock } = vi.hoisted(() => ({ blockedMock: vi.fn(), evaluateMock: vi.fn() }));

vi.mock("@/lib/metering/limits-server", () => ({
  isAssistantBlockedByLimit: blockedMock,
  evaluateUsageLimits: evaluateMock,
}));

import { assistantLimitResponse, evaluateLimitsAfterTurn } from "@/lib/metering/limit-guard";
import { USAGE_LIMIT_REACHED_MESSAGE } from "@/lib/metering/limits";

beforeEach(() => {
  blockedMock.mockReset();
  evaluateMock.mockReset();
});

describe("assistantLimitResponse", () => {
  it("does nothing when the limit does not apply or stop_on_limit is off", async () => {
    blockedMock.mockResolvedValue(false);
    expect(await assistantLimitResponse("s1")).toBeNull();
  });

  it("answers with the limit message instead of calling the model", async () => {
    blockedMock.mockResolvedValue(true);
    const response = await assistantLimitResponse("s1");
    expect(response).not.toBeNull();
    expect(response?.status).toBe(200);
    expect(await response?.text()).toContain(USAGE_LIMIT_REACHED_MESSAGE);
  });

  it("fails open when the check throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    blockedMock.mockRejectedValue(new Error("db down"));
    expect(await assistantLimitResponse("s1")).toBeNull();
  });
});

describe("evaluateLimitsAfterTurn", () => {
  it("never throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    evaluateMock.mockRejectedValue(new Error("boom"));
    await expect(evaluateLimitsAfterTurn()).resolves.toBeUndefined();
  });
});
