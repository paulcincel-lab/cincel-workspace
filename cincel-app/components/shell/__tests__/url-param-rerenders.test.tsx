// @vitest-environment happy-dom
/**
 * #1313: a component re-renders only for the URL params it uses. `useSearchParams`
 * is mocked over a tiny store, so, like in Next, every component that reads it
 * re-renders when the URL changes. A probe counts its own renders.
 */
import { act, cleanup, render } from "@testing-library/react";
import { memo, useSyncExternalStore } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => {
  let search = "";
  const listeners = new Set<() => void>();
  return {
    get: () => search,
    set(next: string) {
      search = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/mi-espacio",
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(nav.subscribe, nav.get, nav.get)),
}));

import { EstiloOverrideProvider, StyleProvider, useStyle } from "@/components/shell/StyleProvider";
import {
  MiEspacioLocationProvider,
  useMiEspacioLocation,
  withMiEspacioLocation,
} from "@/components/mi-espacio/mi-espacio-location";
import { useCalendarioListQuery, useCalendarioQuery } from "@/components/calendario/use-calendario-page";

afterEach(() => {
  cleanup();
  nav.set("");
});

describe("useStyle (#1313)", () => {
  const renders = { count: 0 };
  const StyleProbe = memo(function StyleProbe() {
    renders.count += 1;
    const { style, isOverridden } = useStyle();
    return <output data-testid="style">{`${style}|${isOverridden}`}</output>;
  });

  function renderProbe() {
    renders.count = 0;
    return render(
      <StyleProvider style="analitico" scope="staff">
        <EstiloOverrideProvider>
          <StyleProbe />
        </EstiloOverrideProvider>
      </StyleProvider>,
    );
  }

  it("doesn't re-render consumers when an unrelated param changes", async () => {
    const { getByTestId } = renderProbe();
    const before = renders.count;
    await act(async () => nav.set("tarea=t1"));
    await act(async () => nav.set("tarea=t1&comentar=1&evento=e:1&nota=n1"));
    await act(async () => nav.set(""));
    expect(renders.count).toBe(before);
    expect(getByTestId("style").textContent).toBe("analitico|false");
  });

  it("re-renders when ?estilo= changes", async () => {
    const { getByTestId } = renderProbe();
    const before = renders.count;
    await act(async () => nav.set("estilo=visual"));
    expect(renders.count).toBeGreaterThan(before);
    expect(getByTestId("style").textContent).toBe("visual|true");
  });
});

describe("Mi espacio views (#1313)", () => {
  const renders = { count: 0 };
  const View = withMiEspacioLocation(function View() {
    renders.count += 1;
    const { params } = useMiEspacioLocation();
    return <output data-testid="q">{params.get("q") ?? ""}</output>;
  }, "View");

  function renderView() {
    renders.count = 0;
    return render(
      <MiEspacioLocationProvider>
        <View />
      </MiEspacioLocationProvider>,
    );
  }

  it("doesn't re-render when ?tarea=, ?nota= or ?correo= change", async () => {
    renderView();
    const before = renders.count;
    await act(async () => nav.set("tarea=t1"));
    await act(async () => nav.set("tarea=t1&nota=n1"));
    await act(async () => nav.set("nota=nueva&correo=th1"));
    await act(async () => nav.set(""));
    expect(renders.count).toBe(before);
  });

  it("re-renders when a filter changes", async () => {
    const { getByTestId } = renderView();
    const before = renders.count;
    await act(async () => nav.set("q=acta&tarea=t1"));
    expect(renders.count).toBeGreaterThan(before);
    expect(getByTestId("q").textContent).toBe("acta");
  });
});

describe("Calendario list query (#1313)", () => {
  const seen: unknown[] = [];
  const renders = { list: 0, full: 0 };
  function ListProbe() {
    renders.list += 1;
    seen.push(useCalendarioListQuery());
    return null;
  }
  function FullProbe() {
    renders.full += 1;
    useCalendarioQuery();
    return null;
  }

  it("keeps the same query object when ?evento= or ?propuesta= change", async () => {
    seen.length = 0;
    renders.list = 0;
    renders.full = 0;
    render(
      <StyleProvider style="analitico" scope="staff">
        <ListProbe />
        <FullProbe />
      </StyleProvider>,
    );
    await act(async () => nav.set("evento=e:11111111-1111-4111-8111-111111111111"));
    await act(async () => nav.set("evento=e:11111111-1111-4111-8111-111111111111&propuesta=22222222-2222-4222-8222-222222222222"));
    expect(new Set(seen).size).toBe(1);
    expect(renders.full).toBeGreaterThan(1);
  });

  it("changes the query when a filter changes", async () => {
    seen.length = 0;
    render(
      <StyleProvider style="analitico" scope="staff">
        <ListProbe />
      </StyleProvider>,
    );
    await act(async () => nav.set("quien=todos"));
    expect(new Set(seen).size).toBe(2);
  });
});
