// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ObraPhoto } from "@/lib/types/proyectos-v2";

import { PhotoCarousel } from "./PhotoCarousel";

const photo = (n: number): ObraPhoto => ({ driveFileId: `f${n}`, name: `Foto ${n}`, url: `https://example.test/${n}.jpg`, takenAt: null, isCover: n === 1 });

afterEach(() => cleanup());

describe("PhotoCarousel", () => {
  it("empty: offers the upload only when allowed", () => {
    const { rerender } = render(<PhotoCarousel photos={[]} viewAllHref="/archivos" canUpload />);
    expect(screen.getByText("Sube fotos de obra")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Subir fotos" })).toBeTruthy();
    rerender(<PhotoCarousel photos={[]} viewAllHref="/archivos" />);
    expect(screen.queryByRole("link", { name: "Subir fotos" })).toBeNull();
  });

  it("one photo: no dots, first image eager", () => {
    render(<PhotoCarousel photos={[photo(1)]} viewAllHref="/archivos" />);
    expect(screen.queryByRole("group", { name: "Elegir foto" })).toBeNull();
    expect(document.querySelector("img")?.getAttribute("loading")).toBe("eager");
    expect(screen.getByRole("link", { name: "Ver todas" }).getAttribute("href")).toBe("/archivos");
  });

  it("full: five photos max, rest lazy, dots move with arrow keys", () => {
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
    render(<PhotoCarousel photos={[1, 2, 3, 4, 5, 6, 7].map(photo)} viewAllHref="/archivos" />);
    const imgs = [...document.querySelectorAll("img")];
    expect(imgs).toHaveLength(5);
    expect(imgs.map((i) => i.getAttribute("loading"))).toEqual(["eager", "lazy", "lazy", "lazy", "lazy"]);
    const dots = screen.getByRole("group", { name: "Elegir foto" }).querySelectorAll("button");
    expect(dots).toHaveLength(5);
    expect(dots[0]!.getAttribute("aria-label")).toBe("Foto 1 de 5");
    expect(dots[0]!.getAttribute("aria-current")).toBe("true");
    dots[0]!.focus();
    fireEvent.keyDown(dots[0]!, { key: "ArrowRight" });
    expect(dots[1]!.getAttribute("aria-current")).toBe("true");
    expect(document.activeElement).toBe(dots[1]);
    fireEvent.keyDown(dots[1]!, { key: "End" });
    expect(dots[4]!.getAttribute("aria-current")).toBe("true");
    fireEvent.keyDown(dots[4]!, { key: "ArrowRight" });
    expect(dots[4]!.getAttribute("aria-current")).toBe("true");
    expect(scrollTo).toHaveBeenCalled();
  });
});
