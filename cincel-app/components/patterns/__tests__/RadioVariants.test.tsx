// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, waitFor, render, screen } from "@testing-library/react";
import { Building2, Home } from "lucide-react";
import { useState } from "react";

import { ChipRadio } from "../ChipRadio";
import { OptionCard } from "../OptionCard";
import { RadioGroup } from "@/components/ui/shadcn/radio-group";

afterEach(cleanup);

function Cards() {
  const [value, setValue] = useState("casa");
  return (
    <RadioGroup value={value} onValueChange={(next) => setValue(String(next))} aria-label="Tipo">
      <OptionCard value="casa" label="Casa" icon={Home} />
      <OptionCard value="edificio" label="Edificio" icon={Building2} description="Varias unidades" />
      <ChipRadio value="a" label="Chip A" />
      <ChipRadio value="b" label="Chip B" disabled />
    </RadioGroup>
  );
}

describe("OptionCard and ChipRadio", () => {
  it("render native radios with the label and mark the checked one", () => {
    render(<Cards />);
    const casa = screen.getByRole("radio", { name: /Casa/ });
    expect(casa.getAttribute("aria-checked")).toBe("true");
    expect(casa.getAttribute("data-variant")).toBe("card");
    expect(screen.getByRole("radio", { name: /Chip A/ }).getAttribute("data-variant")).toBe("chip");
    expect(screen.getByRole("radio", { name: /Edificio/ }).textContent).toContain("Varias unidades");
  });

  it("select on click and not when disabled", () => {
    render(<Cards />);
    fireEvent.click(screen.getByRole("radio", { name: /Edificio/ }));
    expect(screen.getByRole("radio", { name: /Edificio/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: /Casa/ }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("radio", { name: /Chip B/ }));
    expect(screen.getByRole("radio", { name: /Chip B/ }).getAttribute("aria-checked")).toBe("false");
  });

  it("move the selection with the arrow keys", async () => {
    render(<Cards />);
    const casa = screen.getByRole("radio", { name: /Casa/ });
    act(() => casa.focus());
    act(() => {
      fireEvent.keyDown(casa, { key: "ArrowDown" });
    });
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: /Edificio/ }).getAttribute("aria-checked")).toBe("true"),
    );
  });
});
