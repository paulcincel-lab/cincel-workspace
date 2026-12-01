/**
 * The assistant's monthly limit as the chat route uses it (#1191). Fails
 * open: a database error never blocks the assistant, and with no limit rows
 * nothing changes. Server-only.
 */
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { randomUUID } from "node:crypto";

import { USAGE_LIMIT_REACHED_MESSAGE } from "@/lib/metering/limits";
import { evaluateUsageLimits, isAssistantBlockedByLimit } from "@/lib/metering/limits-server";

/** The assistant's answer when the limit is reached, as a normal chat stream with one text message. */
export function usageLimitReachedResponse(): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      const id = randomUUID();
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: USAGE_LIMIT_REACHED_MESSAGE });
      writer.write({ type: "text-end", id });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

/** The limit response when this person's assistant must stop, else null. */
export async function assistantLimitResponse(staffId: string): Promise<Response | null> {
  try {
    return (await isAssistantBlockedByLimit(staffId)) ? usageLimitReachedResponse() : null;
  } catch (err) {
    console.error(JSON.stringify({ level: "error", msg: "usage_limit.check_failed", err: err instanceof Error ? err.message : String(err) }));
    return null;
  }
}

/** After an assistant turn: alert admins of any threshold crossed. Never throws. */
export async function evaluateLimitsAfterTurn(): Promise<void> {
  try {
    await evaluateUsageLimits();
  } catch (err) {
    console.error(JSON.stringify({ level: "error", msg: "usage_limit.evaluate_failed", err: err instanceof Error ? err.message : String(err) }));
  }
}
