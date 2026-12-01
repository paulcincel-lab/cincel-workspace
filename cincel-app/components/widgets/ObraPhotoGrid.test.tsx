// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ObraPhoto } from "@/lib/types/proyectos-v2";

import { ObraPhotoGrid } from "./ObraPhotoGrid";

afterEach(cleanup);

const PHOTOS: ObraPhoto[] = [
  { driveFileId: "d1", name: "Fachada", url: "/api/p/1", takenAt: null, isCover: true },
  { driveFileId: "d2", name: "Cocina", url: "/api/p/2", takenAt: null, isCover: false },
];

describe("ObraPhotoGrid", () => {
  it("shows every photo, marks the cover and offers 'Usar como portada' on the others", () => {
    const onSetCover = vi.fn();
    render(<ObraPhotoGrid photos={PHOTOS} canSetCover onSetCover={onSetCover} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("Portada")).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "Usar como portada" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onSetCover).toHaveBeenCalledWith("d2");
  });

  it("hides the action without edit access", () => {
    render(<ObraPhotoGrid photos={PHOTOS} canSetCover={false} onSetCover={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Usar como portada" })).toBeNull();
  });

  it("disables the button of the photo being set", () => {
    render(<ObraPhotoGrid photos={PHOTOS} canSetCover pendingId="d2" onSetCover={vi.fn()} />);
    expect((screen.getByRole("button", { name: "Usar como portada" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
