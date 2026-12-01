import { beforeEach, describe, expect, it } from "vitest";

import { resetTerminadosUi, useTerminadosUi } from "./terminados-store";

beforeEach(() => resetTerminadosUi());

describe("useTerminadosUi", () => {
  it("opens each cursor once, in order", () => {
    const { loadMore } = useTerminadosUi.getState();
    loadMore("a");
    loadMore("b");
    loadMore("a");
    expect(useTerminadosUi.getState().cursors).toEqual(["a", "b"]);
  });

  it("drops the opened pages whenever a filter changes", () => {
    const s = useTerminadosUi.getState();
    s.loadMore("a");
    s.setQuery("casa");
    expect(useTerminadosUi.getState().cursors).toEqual([]);
    s.loadMore("b");
    s.setResponsable("s1");
    expect(useTerminadosUi.getState().cursors).toEqual([]);
    s.loadMore("c");
    s.setIncluirCancelados(true);
    expect(useTerminadosUi.getState()).toMatchObject({ cursors: [], q: "casa", responsable: "s1", incluirCancelados: true });
  });

  it("resets to the defaults", () => {
    useTerminadosUi.getState().setIncluirCancelados(true);
    resetTerminadosUi();
    expect(useTerminadosUi.getState().incluirCancelados).toBe(false);
  });
});
