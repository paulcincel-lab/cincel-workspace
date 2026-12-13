// @vitest-environment happy-dom
/**
 * #1306: opening a task (`?tarea=`, `&comentar=`) must not re-render the
 * Analítico rows. `useSearchParams` is mocked over a tiny store, so, like in
 * Next, every component that reads it re-renders when the URL changes; the
 * page bundle hook (`useTareasPageReady`) is the real one, since it is what
 * used to pull the table into every URL change (through `useStyle`).
 */
import { act, cleanup } from "@testing-library/react";
import { useSyncExternalStore, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  usePathname: () => "/tareas",
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(nav.subscribe, nav.get, nav.get)),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, scroll, prefetch, ...rest }: { href: string; children: ReactNode; scroll?: boolean; prefetch?: boolean }) => {
    void scroll;
    void prefetch;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

vi.mock("@/lib/actions/page-data/tareas-actions", () => ({
  getTareasPageData: vi.fn(),
  getTareasFacets: vi.fn(),
  getTareasSummary: vi.fn(),
  getTareasListPage: vi.fn(async () => ({ rows: [], nextCursor: null, total: 0 })),
  getTareasBoard: vi.fn(),
  getTareasBoardColumn: vi.fn(),
  getTaskCellCatalogs: vi.fn(),
}));
vi.mock("@/components/widgets/QuickAddRow", () => ({ QuickAddRow: () => null }));
vi.mock("./quick-add-create", () => ({ useQuickAddCreate: () => ({ create: vi.fn(), undo: vi.fn() }) }));

// Every cell of every row goes through `renderAnaliticoTaskCell`: its calls are the row renders.
const cellRenders = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/widgets/analitico-task-cell", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/widgets/analitico-task-cell")>();
  return {
    ...actual,
    renderAnaliticoTaskCell: (...args: Parameters<typeof actual.renderAnaliticoTaskCell>) => {
      cellRenders.count += 1;
      return actual.renderAnaliticoTaskCell(...args);
    },
  };
});

import { TareasAnalitico } from "./TareasAnalitico";
import { TareasLocationProvider, useTareasLocation } from "./tareas-location";
import { ANALITICO_ETAPAS, ANALITICO_FACETS, ANALITICO_SUMMARY, seedAnalitico } from "./fixtures/analitico-summary";
import { useStyle } from "@/components/shell/StyleProvider";
import { qk } from "@/lib/query/keys";
import { tareasListFiltersOf, tareasPageKeyInputOf } from "@/lib/query/options/tareas";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { resetTareasUi } from "@/lib/stores/tareas-ui-store";
import { parseTareasQuery } from "@/lib/tareas/query";

const STAFF = [{ id: "s1", name: "Ana Ruiz" }];
const EMPTY = { title: "No hay tareas con estos filtros" };
const onSearch = () => {};
const onQuery = () => {};

/** Like the Tareas shell: re-renders on every URL change (`useStyle`), passes stable props down. */
function Shell() {
  useStyle();
  const { query } = useTareasLocation();
  return (
    <TareasAnalitico
      query={query}
      facets={ANALITICO_FACETS}
      etapas={ANALITICO_ETAPAS}
      staff={STAFF}
      actions={null}
      search=""
      onSearch={onSearch}
      onQuery={onQuery}
      empty={EMPTY}
      canCreate
    />
  );
}

function renderShell() {
  nav.set("estilo=analitico");
  const query = parseTareasQuery(new URLSearchParams(""));
  const client = createTestQueryClient();
  seedAnalitico(client, tareasListFiltersOf(query), ANALITICO_SUMMARY);
  // The page bundle is in for every style, so `useTareasPageReady` is true with the real hook.
  for (const estilo of ["visual", "esencial", "analitico"] as const) {
    client.setQueryData(qk.tareas.page(tareasPageKeyInputOf(query, estilo)), { facets: ANALITICO_FACETS, etapas: ANALITICO_ETAPAS, staff: STAFF });
  }
  return renderWithQueryClient(
    <TareasLocationProvider>
      <Shell />
    </TareasLocationProvider>,
    { client },
  );
}

beforeEach(() => {
  resetTareasUi();
  cellRenders.count = 0;
});

afterEach(() => {
  cleanup();
  nav.set("");
});

describe("TareasAnalitico re-renders (#1306)", () => {
  it("doesn't re-render the rows when a task opens, moves to its comments or closes", async () => {
    const { container } = renderShell();
    await act(async () => {});
    expect(container.querySelectorAll("[data-row-id]").length).toBeGreaterThan(0);
    const before = cellRenders.count;
    expect(before).toBeGreaterThan(0);

    await act(async () => nav.set("estilo=analitico&tarea=t1"));
    await act(async () => nav.set("estilo=analitico&tarea=t1&comentar=1"));
    await act(async () => nav.set("estilo=analitico&tarea=t2"));
    await act(async () => nav.set("estilo=analitico"));

    expect(cellRenders.count).toBe(before);
  });

  it("still re-renders when the list's own params change", async () => {
    renderShell();
    await act(async () => {});
    const before = cellRenders.count;
    await act(async () => nav.set("estilo=analitico&orden=titulo-asc"));
    expect(cellRenders.count).toBeGreaterThan(before);
  });
});
