// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Folder } from "lucide-react";

import { SectionTabs, type SectionTabsProps } from "@/components/widgets/SectionTabs";

const items: SectionTabsProps["items"] = [
  { id: "a", label: "Activos", href: "/x", icon: Folder, count: 3 },
  { id: "b", label: "Terminados", href: "/x/terminados", count: 12 },
];

function link(label: string): HTMLAnchorElement {
  const el = screen.getByText(label).closest("a");
  if (!el) throw new Error(`no link for ${label}`);
  return el;
}

afterEach(cleanup);

describe("SectionTabs", () => {
  it("renders real links and marks only the current one", () => {
    render(<SectionTabs ariaLabel="Secciones" items={items} current="b" />);
    expect(link("Activos").getAttribute("href")).toBe("/x");
    expect(link("Terminados").getAttribute("aria-current")).toBe("page");
    expect(link("Activos").getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Secciones" })).toBeTruthy();
  });

  it("shows the icon and the counts in each style", () => {
    const { container, rerender } = render(<SectionTabs ariaLabel="S" items={items} current="a" countStyle="paren" />);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("(3)")).toBeTruthy();
    rerender(<SectionTabs ariaLabel="S" items={items} current="a" countStyle="pill" />);
    expect(screen.getByText("12").getAttribute("data-slot")).toBe("section-tab-count");
    expect(screen.getByText("12").className).toContain("rounded-full");
  });

  it("scrolls sideways", () => {
    render(<SectionTabs ariaLabel="S" items={items} current="a" />);
    expect(screen.getByRole("navigation").className).toContain("overflow-x-auto");
  });
});
