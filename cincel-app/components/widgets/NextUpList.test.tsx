// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Link from "next/link";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NextUpList, type NextUpItem } from "./NextUpList";

afterEach(() => cleanup());

const item = (n: number, done = false): NextUpItem => ({ id: `t${n}`, title: `Tarea ${n}`, dueOn: "2026-12-05", done });

describe("NextUpList", () => {
  it("empty: message, quick-add only with onAdd", () => {
    const { rerender } = render(<NextUpList items={[]} />);
    expect(screen.getByText("No hay tareas abiertas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Agregar" })).toBeNull();
    rerender(<NextUpList items={[]} onAdd={() => {}} />);
    expect(screen.getByRole("button", { name: "Agregar" })).toBeTruthy();
  });

  it("renders the action inside the header", () => {
    render(<NextUpList items={[item(1)]} action={<Link href="/tareas">Ver tareas →</Link>} />);
    expect(screen.getByRole("link", { name: "Ver tareas →" })).toBeTruthy();
  });

  it("one item: toggles through onToggle", () => {
    const onToggle = vi.fn();
    render(<NextUpList items={[item(1)]} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Tarea 1" }));
    expect(onToggle).toHaveBeenCalledWith("t1", true);
  });

  it("full: the header counts done items and quick-add sends the trimmed title", () => {
    const onAdd = vi.fn();
    render(<NextUpList items={[item(1, true), item(2), item(3), item(4, true)]} onAdd={onAdd} />);
    expect(screen.getByText("2 de 4")).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "Lo que sigue" })).toHaveLength(1);
    expect(screen.getAllByRole("progressbar")).toHaveLength(4);
    fireEvent.change(screen.getByLabelText("Nueva tarea"), { target: { value: "  Pedir cotización " } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(onAdd).toHaveBeenCalledWith("Pedir cotización");
  });

  it("one progress bar per task: its own progress, 100 when done", () => {
    render(<NextUpList items={[{ ...item(1), progress: 40 }, item(2), item(3, true)]} />);
    const bar = (title: string) => screen.getByRole("progressbar", { name: `Avance de ${title}` }).getAttribute("aria-valuenow");
    expect(bar("Tarea 1")).toBe("40");
    expect(bar("Tarea 2")).toBe("0");
    expect(bar("Tarea 3")).toBe("100");
  });
});
