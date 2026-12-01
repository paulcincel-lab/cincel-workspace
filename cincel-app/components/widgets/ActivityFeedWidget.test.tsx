// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StyleProvider } from "@/components/shell/StyleProvider";

import { ActivityFeedWidget } from "./ActivityFeedWidget";

afterEach(() => cleanup());

const ev = (n: number) => ({ id: `e${n}`, text: `Evento ${n}`, at: "2026-12-01T10:00:00Z", when: "hoy 10:00", href: `/x/${n}` });

function horizontal(items: ReturnType<typeof ev>[], viewAllHref?: string) {
  return render(
    <StyleProvider style="visual" scope="staff">
      <ActivityFeedWidget title="Actividad reciente" emptyTitle="Aún no hay actividad" items={items} orientation="horizontal" viewAllHref={viewAllHref} />
    </StyleProvider>,
  );
}

describe("ActivityFeedWidget horizontal", () => {
  it("empty: empty state", () => {
    horizontal([]);
    expect(screen.getByText("Aún no hay actividad")).toBeTruthy();
  });

  it("one event", () => {
    horizontal([ev(1)]);
    expect(screen.getByText("Evento 1")).toBeTruthy();
    expect(screen.queryByText("Ver actividad completa →")).toBeNull();
  });

  it("full: three events max and the view-all link", () => {
    horizontal([1, 2, 3, 4].map(ev), "/proyectos/p/actividad");
    expect(screen.getByTestId("recent-activity").getAttribute("data-orientation")).toBe("horizontal");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Ver actividad completa →" }).getAttribute("href")).toBe("/proyectos/p/actividad");
  });
});
