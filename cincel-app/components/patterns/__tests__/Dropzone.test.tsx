// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";

import { Dropzone, matchesAccept } from "../Dropzone";

afterEach(cleanup);

const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });
const input = () => document.querySelector('input[type="file"]') as HTMLInputElement;

describe("matchesAccept", () => {
  it("matches extensions, exact mime types and wildcards", () => {
    expect(matchesAccept({ name: "a.PDF", type: "" }, [".pdf"])).toBe(true);
    expect(matchesAccept({ name: "a.png", type: "image/png" }, ["image/*"])).toBe(true);
    expect(matchesAccept({ name: "a.png", type: "image/png" }, ["image/jpeg"])).toBe(false);
    expect(matchesAccept({ name: "a.exe", type: "" }, [".pdf"])).toBe(false);
  });
});

describe("Dropzone", () => {
  it("opens the file input from the choose button", () => {
    render(<Dropzone accept={[".pdf"]} maxBytes={100} onFiles={() => {}} />);
    const click = vi.spyOn(input(), "click");
    fireEvent.click(screen.getByRole("button", { name: "Elegir archivos" }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("passes accepted picked files and shows type and size errors", () => {
    const onFiles = vi.fn();
    render(<Dropzone accept={[".pdf"]} maxBytes={100} multiple onFiles={onFiles} />);
    fireEvent.change(input(), {
      target: { files: [file("a.pdf", "application/pdf"), file("b.exe", ""), file("c.pdf", "application/pdf", 500)] },
    });
    expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: "a.pdf" })]);
    expect(screen.getByRole("alert").textContent).toContain("b.exe: Tipo de archivo no permitido.");
    expect(screen.getByRole("alert").textContent).toContain("c.pdf: El archivo supera");
  });

  it("accepts dropped files and marks the drag-over state", () => {
    const onFiles = vi.fn();
    render(<Dropzone accept={[".pdf"]} maxBytes={100} onFiles={onFiles} testId="zone" />);
    const zone = screen.getByTestId("zone");
    fireEvent.dragOver(zone);
    expect(zone.dataset.dragging).toBe("true");
    fireEvent.drop(zone, { dataTransfer: { files: [file("a.pdf", "application/pdf")] } });
    expect(zone.dataset.dragging).toBeUndefined();
    expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: "a.pdf" })]);
  });

  it("accepts pasted files that match and leaves other pastes alone", () => {
    const onFiles = vi.fn();
    render(<Dropzone accept={["image/png"]} maxBytes={100} onFiles={onFiles} />);
    const text = createEvent.paste(document, { clipboardData: { files: [] } });
    act(() => {
      document.dispatchEvent(text);
    });
    expect(onFiles).not.toHaveBeenCalled();
    const image = createEvent.paste(document, { clipboardData: { files: [file("p.png", "image/png")] } });
    act(() => {
      document.dispatchEvent(image);
    });
    expect(image.defaultPrevented).toBe(true);
    expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: "p.png" })]);
  });

  it("enforces maxFiles with a message and hides the zone when full", () => {
    const onFiles = vi.fn();
    const a = file("a.png", "image/png");
    const { rerender } = render(
      <Dropzone accept={["image/png"]} maxBytes={100} multiple maxFiles={2} value={[a]} onFiles={onFiles} tooManyMessage="Solo 2." />,
    );
    fireEvent.change(input(), { target: { files: [file("b.png", "image/png"), file("c.png", "image/png")] } });
    expect(onFiles).toHaveBeenCalledWith([a, expect.objectContaining({ name: "b.png" })]);
    expect(screen.getByRole("alert").textContent).toContain("Solo 2.");
    rerender(
      <Dropzone accept={["image/png"]} maxBytes={100} multiple maxFiles={1} value={[a]} onFiles={onFiles} />,
    );
    expect(screen.queryByRole("button", { name: "Elegir archivos" })).toBeNull();
  });

  it("removes a file from the list and swaps a single file with Cambiar", () => {
    const onFiles = vi.fn();
    const a = file("a.pdf", "application/pdf");
    render(<Dropzone accept={[".pdf"]} maxBytes={100} value={[a]} onFiles={onFiles} />);
    expect(screen.getByRole("button", { name: "Cambiar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitar a.pdf" }));
    expect(onFiles).toHaveBeenCalledWith([]);
    fireEvent.change(input(), { target: { files: [file("b.pdf", "application/pdf")] } });
    expect(onFiles).toHaveBeenLastCalledWith([expect.objectContaining({ name: "b.pdf" })]);
  });

  it("shows the error prop and the upload progress, and ignores input when disabled", () => {
    const onFiles = vi.fn();
    render(<Dropzone accept={[".pdf"]} maxBytes={100} error="Falló" progress={40} disabled onFiles={onFiles} />);
    expect(screen.getByRole("alert").textContent).toBe("Falló");
    expect(screen.getByRole("progressbar")).toBeTruthy();
    fireEvent.change(input(), { target: { files: [file("a.pdf", "application/pdf")] } });
    expect(onFiles).not.toHaveBeenCalled();
  });
});
