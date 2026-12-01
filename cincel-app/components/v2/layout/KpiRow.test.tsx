// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Folder } from "lucide-react";

import { KpiTile } from "@/components/v2/layout/KpiRow";

afterEach(cleanup);

describe("KpiTile icon, selected and href", () => {
  it("renders the icon chip", () => {
    const { container } = render(<KpiTile label="Activos" value={4} icon={Folder} />);
    expect(container.querySelector('[data-slot="kpi-icon"]')).not.toBeNull();
  });

  it("is a link with aria-current when selected", () => {
    render(<KpiTile label="Activos" value={4} href="/proyectos" selected />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/proyectos");
    expect(link.getAttribute("aria-current")).toBe("page");
    expect(link.className).toContain("bg-secondary");
  });

  it("has no aria-current when not selected and stays a plain div without href", () => {
    const { container, rerender } = render(<KpiTile label="Activos" value={4} href="/proyectos" />);
    expect(screen.getByRole("link").getAttribute("aria-current")).toBeNull();
    rerender(<KpiTile label="Activos" value={4} selected />);
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector('[data-slot="kpi-tile"]')?.className).toContain("border-secondary-border");
  });

  it("applies to the large tile too", () => {
    const { container } = render(<KpiTile size="lg" label="Activos" value="4" icon={Folder} href="/p" selected />);
    expect(container.querySelector('[data-slot="kpi-icon"]')).not.toBeNull();
    expect(screen.getByRole("link").getAttribute("aria-current")).toBe("page");
  });
});
