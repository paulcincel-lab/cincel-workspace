import { describe, expect, it } from "vitest";

import { etapasOfFlow, flowEtapaIds, isEtapaInFlow } from "./flow-etapas";

describe("flow-etapas", () => {
  const flow = { tramos: [{ workflowId: "b" }, { workflowId: "a" }] };

  it("lists the flow's etapa ids in flow order", () => {
    expect(flowEtapaIds(flow)).toEqual(["b", "a"]);
    expect(flowEtapaIds(null)).toEqual([]);
  });

  it("checks membership", () => {
    expect(isEtapaInFlow(["a", "b"], "a")).toBe(true);
    expect(isEtapaInFlow(["a", "b"], "c")).toBe(false);
  });

  it("keeps only the flow's etapas in catalog order", () => {
    const etapas = [{ id: "a" }, { id: "c" }, { id: "b" }];
    expect(etapasOfFlow(etapas, ["b", "a"])).toEqual([{ id: "a" }, { id: "b" }]);
  });
});
