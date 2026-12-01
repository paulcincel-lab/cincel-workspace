// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AvatarGroup, avatarGroupLabel, capAvatarGroup } from "@/components/v2/status/AvatarGroup";
import { MemberChip } from "@/components/widgets/MemberChip";
import { ProgressBar } from "@/components/widgets/ProgressBar";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { progressToneForEtapa } from "@/lib/proyectos-v2/progress-tone";

afterEach(cleanup);

describe("ProjectThumb", () => {
  it("falls back to the initials on muted without a cover", () => {
    const { container } = render(<ProjectThumb name="Casa Lomas" src={null} />);
    const el = container.querySelector("[data-slot=project-thumb]")!;
    expect(el.textContent).toBe("CL");
    expect(el.className).toContain("bg-muted");
    expect(el.getAttribute("aria-label")).toBe("Foto de Casa Lomas");
  });

  it("renders a fixed-size lazy image, eager with priority", () => {
    const { container, rerender } = render(<ProjectThumb name="Casa Lomas" src="/api/x/cover" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("Foto de Casa Lomas");
    expect(img.getAttribute("width")).toBe("64");
    expect(img.getAttribute("height")).toBe("40");
    expect(img.getAttribute("loading")).toBe("lazy");
    rerender(<ProjectThumb name="Casa Lomas" src="/api/x/cover" priority />);
    expect(container.querySelector("img")!.getAttribute("loading")).toBe("eager");
  });
});

describe("AvatarGroup", () => {
  const people = ["Ana López", "Beto Ruiz", "Carla Paz", "Dani Sol", "Eva Mar", "Fer Gil"].map((name, i) => ({
    id: `p-${i}`,
    name,
  }));

  it("caps at 4 and counts the rest", () => {
    expect(capAvatarGroup(people)).toEqual({ shown: people.slice(0, 4), extra: 2 });
    const { container } = render(<AvatarGroup people={people} />);
    expect(container.querySelectorAll("[data-slot=avatar]")).toHaveLength(4);
    expect(container.querySelector("[data-slot=avatar-group-count]")?.textContent).toBe("+2");
  });

  it("has one aria-label listing every name", () => {
    expect(avatarGroupLabel(people.slice(0, 2))).toBe("Ana López, Beto Ruiz");
    render(<AvatarGroup people={people.slice(0, 2)} />);
    expect(screen.getByRole("group", { name: "Ana López, Beto Ruiz" })).toBeTruthy();
  });

  it("renders nothing without people", () => {
    const { container } = render(<AvatarGroup people={[]} />);
    expect(container.firstChild).toBeNull();
  });
});

describe("MemberChip", () => {
  it("labels the remove button and calls onRemove with the staff id", () => {
    const onRemove = vi.fn();
    render(<MemberChip staffId="s-1" name="Ana López" onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: "Quitar a Ana López del equipo" }));
    expect(onRemove).toHaveBeenCalledWith("s-1");
  });

  it("has no remove button without onRemove", () => {
    render(<MemberChip staffId="s-1" name="Ana López" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("ProgressBar tones", () => {
  it("maps the known etapas to their chart slot and others to neutral", () => {
    expect(progressToneForEtapa({ key: "presale", sortOrder: 9 })).toBe(1);
    expect(progressToneForEtapa({ key: "diseno", sortOrder: 9 })).toBe(2);
    expect(progressToneForEtapa({ key: "construccion", sortOrder: 9 })).toBe(3);
    expect(progressToneForEtapa({ key: "decoracion", sortOrder: 9 })).toBe(4);
    expect(progressToneForEtapa({ key: "otra", sortOrder: 5 })).toBe(5);
    expect(progressToneForEtapa({ key: "otra", sortOrder: 7 })).toBe("neutral");
    expect(progressToneForEtapa({ key: "otra", sortOrder: 7, colorSlot: 2 })).toBe(2);
    expect(progressToneForEtapa(null)).toBe("neutral");
  });

  it("uses the tone classes and a mono percentage", () => {
    const { container } = render(<ProgressBar value={42.4} tone={3} label="Avance" />);
    expect(container.querySelector("[data-slot=progress-track]")?.className).toContain("bg-chart-3/15");
    expect(container.querySelector("[data-slot=progress-indicator]")?.className).toContain("bg-chart-3");
    expect(container.querySelector("[data-slot=progress-bar-value]")?.textContent).toBe("42%");
  });

  it("uses a neutral fill for etapas outside the slots", () => {
    const { container } = render(<ProgressBar value={10} tone="neutral" label="Avance" />);
    expect(container.querySelector("[data-slot=progress-indicator]")?.className).toContain("bg-muted-foreground");
  });
});
