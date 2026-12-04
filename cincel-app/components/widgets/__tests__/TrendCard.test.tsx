// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { StyleProvider } from "@/components/shell/StyleProvider";
import { TrendCard, trendLabel } from "@/components/widgets/TrendCard";

const points = [
  { on: "2026-06-01", value: 3 },
  { on: "2026-07-01", value: 5 },
  { on: "2026-08-01", value: 8 },
];

function renderCard(props: Partial<React.ComponentProps<typeof TrendCard>> = {}) {
  return render(
    <StyleProvider style="visual" scope="staff">
      <TrendCard label="Ingresos" value="$ 12.4 M" rangeLabel="últimos 3 meses" points={points} {...props} />
    </StyleProvider>,
  );
}

afterEach(cleanup);

describe("TrendCard", () => {
  it("states the range in the sparkline label", () => {
    renderCard();
    const img = screen.getByRole("img", { name: trendLabel("Ingresos", "últimos 3 meses", [3, 5, 8]) });
    expect(img.getAttribute("aria-label")).toContain("últimos 3 meses");
    expect(img.getAttribute("height")).toBe("32");
  });

  it("draws the area and a dot on the last point", () => {
    const { container } = renderCard();
    expect(container.querySelector('[data-slot="sparkline-area"]')).not.toBeNull();
    expect(container.querySelector('[data-slot="sparkline-end"]')).not.toBeNull();
  });

  it("shows the change pill or the unit", () => {
    const { container } = renderCard({ changePct: 12.34, unit: "MXN" });
    expect(container.querySelector('[data-slot="trend-change"]')?.textContent).toBe("+12.3 %");
    expect(screen.getByText("MXN")).toBeTruthy();
  });

  it("omits the pill without a change and the sparkline without data", () => {
    const { container } = renderCard({ changePct: null, points: [{ on: "2026-08-01", value: 4 }] });
    expect(container.querySelector('[data-slot="trend-change"]')).toBeNull();
    expect(container.querySelector('[data-slot="sparkline"]')).toBeNull();
  });
});
