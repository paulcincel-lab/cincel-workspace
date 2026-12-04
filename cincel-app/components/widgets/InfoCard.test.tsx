// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { Info, Mail } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";

import { InfoCard } from "./InfoCard";

afterEach(() => cleanup());

describe("InfoCard", () => {
  it("empty: head only", () => {
    render(<InfoCard title="Cliente" rows={[]} />);
    expect(screen.getByText("Cliente")).toBeTruthy();
    expect(document.querySelector("dl")).toBeNull();
  });

  it("shows the title icon, hidden from assistive tech", () => {
    render(<InfoCard title="Información general" icon={Info} rows={[]} />);
    const svg = screen.getByText("Información general").querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  it("one row: term and value in a dl", () => {
    render(<InfoCard title="Cliente" rows={[{ term: "Correo", value: "a@b.mx", icon: Mail }]} />);
    expect(screen.getByText("Correo").tagName).toBe("DT");
    expect(screen.getByText("a@b.mx").tagName).toBe("DD");
  });

  it("full: header, action and rows", () => {
    render(
      <InfoCard
        title="Información general"
        header={<p>Casa Lomas SA</p>}
        action={<button type="button">Editar</button>}
        rows={[
          { term: "Superficie", value: "120 m²" },
          { term: "Ubicación", value: "CDMX" },
        ]}
      />,
    );
    expect(screen.getByText("Casa Lomas SA")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Editar" })).toBeTruthy();
    expect(document.querySelectorAll("dt")).toHaveLength(2);
  });
});
