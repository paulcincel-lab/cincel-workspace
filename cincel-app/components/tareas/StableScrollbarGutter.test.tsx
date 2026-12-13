// @vitest-environment happy-dom
/**
 * #1306: what opening a task does to `<html>` and `<body>`. The tasks open in
 * Base UI dialogs (popup) or sheets (panel), whose scroll lock writes the
 * `<html>` scrollbar gutter (an expensive full relayout unless it is already
 * stable, which `StableScrollbarGutter` keeps on /tareas). They must never
 * set `pointer-events: none` on `<body>`, which would restyle every node.
 */
import { act, cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { STABLE_SCROLLBAR_GUTTER_CSS, StableScrollbarGutter } from "./StableScrollbarGutter";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/shadcn/sheet";

afterEach(cleanup);

/** Every `pointer-events` value written on `<html>` or `<body>` while `run` goes. */
async function pointerEventWrites(run: () => Promise<void>): Promise<string[]> {
  const seen: string[] = [];
  const check = (tag: string, style: string | null) => {
    const value = /pointer-events:\s*([^;]+)/.exec(style ?? "")?.[1]?.trim();
    if (value) seen.push(`${tag}:${value}`);
  };
  // `oldValue` too: a write cleared in the same tick still shows up in the next record.
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      const el = r.target as HTMLElement;
      check(el.tagName, r.oldValue);
      check(el.tagName, el.getAttribute("style"));
    }
  });
  const record = () => {
    for (const el of [document.documentElement, document.body]) check(el.tagName, el.getAttribute("style"));
  };
  const options = { attributes: true, attributeFilter: ["style"], attributeOldValue: true };
  observer.observe(document.documentElement, options);
  observer.observe(document.body, options);
  try {
    await run();
    await new Promise((r) => setTimeout(r, 50));
    record();
  } finally {
    observer.disconnect();
  }
  return seen;
}

function Harness({ kind }: { kind: "dialog" | "sheet" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)}>
        toggle
      </button>
      {kind === "dialog" ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogTitle>Tarea</DialogTitle>
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent>
            <SheetTitle>Tarea</SheetTitle>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}

describe("opening a task (#1306)", () => {
  it("keeps the page's scrollbar gutter stable on /tareas", () => {
    render(<StableScrollbarGutter />);
    const style = document.querySelector('style[data-slot="stable-scrollbar-gutter"]');
    expect(style?.textContent).toBe(STABLE_SCROLLBAR_GUTTER_CSS);
    expect(STABLE_SCROLLBAR_GUTTER_CSS).toMatch(/^html\{scrollbar-gutter:stable\}$/);
  });

  it.each(["dialog", "sheet"] as const)("a task %s never sets pointer-events on <body> or <html>, open or closed", async (kind) => {
    const { getByRole } = render(<Harness kind={kind} />);
    const toggle = getByRole("button", { name: "toggle" });
    const writes = await pointerEventWrites(async () => {
      await act(async () => toggle.click());
      expect(document.querySelector('[role="dialog"]')).not.toBeNull();
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
    });
    expect(writes).toEqual([]);
    expect(document.body.style.pointerEvents).toBe("");
  });
});
