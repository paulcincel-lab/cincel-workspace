// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

const fotos = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/proyectos/p1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/actions/page-data/proyectos-actions", () => ({
  getProyectoResumenData: vi.fn(),
  getProyectoResumenSummary: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/proyectos-v2-actions", () => ({ getProyectoFotos: fotos }));
vi.mock("@/lib/actions/etapa-start-actions", () => ({
  previewStartEtapaAction: vi.fn(() => new Promise(() => {})),
  startEtapaAction: vi.fn(),
  undoStartEtapaAction: vi.fn(),
}));
vi.mock("@/lib/actions/page-data/tareas-actions", () => ({ getTareasStartSlotData: vi.fn(() => new Promise(() => {})) }));
vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  resolveActivitiesCapabilities: () => ({ canViewActivities: true, canCreateActivity: true }),
}));
vi.mock("@/components/tareas/TaskSheet", () => ({
  TaskSheetRoute: () => null,
  taskSheetHref: (pathname: string, _search: unknown, id: string) => `${pathname}?tarea=${id}`,
}));
vi.mock("@/components/tareas/quick-add-create", () => ({ useQuickAddCreate: () => ({ create: vi.fn(), undo: vi.fn() }) }));
vi.mock("@/components/widgets/QuickAddRow", () => ({ QuickAddRow: () => <input aria-label="Nueva tarea" /> }));
vi.mock("@/components/widgets/EsencialItemRow", () => ({ EsencialItemRow: ({ title }: { title: string }) => <div>{title}</div> }));

// The Phase 1 widgets (#1201) are their own issue's: stand-ins that keep the props these layouts pass.
vi.mock("@/components/widgets/ProjectProgressCard", () => ({
  ProjectProgressCard: (p: {
    progress: number;
    open: number;
    overdue: number;
    openHref?: string;
    overdueHref?: string;
    next: { label: string } | null;
    footer?: React.ReactNode;
  }) => (
    <section aria-label="Avance del proyecto">
      <p>{p.progress} %</p>
      <a href={p.openHref}>{p.open} tareas abiertas</a>
      <a href={p.overdueHref}>{p.overdue} vencidas</a>
      {p.next ? <p>Siguiente: {p.next.label}</p> : null}
      {p.footer}
    </section>
  ),
}));
vi.mock("@/components/widgets/PhotoCarousel", () => ({
  PhotoCarousel: (p: { photos: Array<{ name: string }>; viewAllHref: string }) => (
    <section aria-label="Carrusel de fotos">
      {p.photos.map((photo) => (
        <span key={photo.name}>{photo.name}</span>
      ))}
      <a href={p.viewAllHref}>Ver todas</a>
    </section>
  ),
}));
vi.mock("@/components/widgets/InfoCard", () => ({
  InfoCard: (p: { title: string; header?: React.ReactNode; rows: Array<{ term: string; value: React.ReactNode }>; action?: React.ReactNode }) => (
    <section aria-label={p.title}>
      <h2>{p.title}</h2>
      {p.action}
      {p.header}
      <dl>
        {p.rows.map((row) => (
          <div key={row.term}>
            <dt>{row.term}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  ),
}));
vi.mock("@/components/widgets/TeamCard", () => ({
  TeamCard: (p: { manager: { name: string } | null; members: Array<{ name: string }>; level: string | null }) => (
    <section aria-label="Equipo y carga">
      <h2>Equipo y carga</h2>
      <p>{p.manager?.name}</p>
      <ul>
        {p.members.map((m) => (
          <li key={m.name}>{m.name}</li>
        ))}
      </ul>
      {p.level ? <span>Carga {p.level}</span> : null}
    </section>
  ),
}));
vi.mock("@/components/widgets/NextUpList", () => ({
  NextUpList: (p: { items: Array<{ id: string; title: string }>; onToggle?: (id: string, done: boolean) => void }) => (
    <ul aria-label="Siguientes tareas">
      {p.items.map((item) => (
        <li key={item.id}>
          <button type="button" onClick={() => p.onToggle?.(item.id, true)}>
            {item.title}
          </button>
        </li>
      ))}
    </ul>
  ),
}));

import { ResumenEsencialLayout } from "@/components/widgets/ResumenEsencialLayout";
import { ResumenVisualLayout, type ResumenVisualLayoutProps } from "@/components/widgets/ResumenVisualLayout";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { fixtureSummaryInput, HISTORY_EVENTS, TASK_ROWS } from "@/tests/unit/fixtures/project-summary";
import { resumenSummaryOfRows, seedResumenTasks } from "@/tests/unit/fixtures/resumen-summary";

afterEach(() => {
  cleanup();
  fotos.mockReset();
});

const NOW = new Date("2026-11-06T18:00:00.000Z");
const PHOTOS = {
  photos: [
    { driveFileId: "d1", name: "Fachada.jpg", url: "/api/proyectos/p1/cover?f=d1", takenAt: null, isCover: true },
    { driveFileId: "d2", name: "Sala.jpg", url: "/api/proyectos/p1/cover?f=d2", takenAt: null, isCover: false },
  ],
  coverDriveFileId: "d1",
};

function renderVisual(overrides: Partial<ResumenVisualLayoutProps> = {}) {
  const props: ResumenVisualLayoutProps = {
    data: fixtureSummaryInput({ showClientContacts: true }),
    summary: resumenSummaryOfRows(TASK_ROWS, "2026-11-06"),
    history: { events: HISTORY_EVENTS, status: "success", onRetry: vi.fn() },
    canCreate: true,
    onQuickAdd: vi.fn(async (draft) => ({ id: "t-new", title: draft.title })),
    onNewTask: vi.fn(),
    now: NOW,
    v2: true,
    ...overrides,
  };
  return { props, ...renderWithQueryClient(<ResumenVisualLayout {...props} />) };
}

describe("Resumen v2, Visual", () => {
  it("shows every section of the slide", async () => {
    fotos.mockResolvedValue(PHOTOS);
    renderVisual();
    expect(screen.getByRole("region", { name: "Avance del proyecto" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Información general" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Cliente" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Equipo y carga" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tareas por estatus" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Avance por etapa" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Lo que sigue" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Actividad reciente" })).toBeTruthy();
    expect(await screen.findByRole("region", { name: "Carrusel de fotos" })).toBeTruthy();
    expect(screen.getByText("Fachada.jpg")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver todas" }).getAttribute("href")).toBe("/proyectos/p1/archivos");
    // Today's S-curve and the recent files stay below the grid.
    expect(screen.getByRole("heading", { name: "Archivos" })).toBeTruthy();
  });

  it("holds the photo card's place with a skeleton while the photos load", () => {
    fotos.mockReturnValue(new Promise(() => {}));
    const { container } = renderVisual();
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Carrusel de fotos" })).toBeNull();
  });

  it("links the chips to the project's Tareas tab with that filter", () => {
    fotos.mockReturnValue(new Promise(() => {}));
    renderVisual();
    const card = screen.getByRole("region", { name: "Avance del proyecto" });
    expect(within(card).getByRole("link", { name: /tareas abiertas/ }).getAttribute("href")).toBe("/proyectos/p1/tareas?mostrar=abiertas");
    expect(within(card).getByRole("link", { name: /vencidas/ }).getAttribute("href")).toBe("/proyectos/p1/tareas?mostrar=vencidas");
  });

  it("hides the Cliente card without access to the contacts", () => {
    fotos.mockReturnValue(new Promise(() => {}));
    renderVisual({ data: fixtureSummaryInput({ showClientContacts: false }) });
    expect(screen.queryByRole("region", { name: "Cliente" })).toBeNull();
  });

  it("checks a task off through onToggleTask", () => {
    fotos.mockReturnValue(new Promise(() => {}));
    const onToggleTask = vi.fn();
    renderVisual({ onToggleTask });
    const first = within(screen.getByRole("list", { name: "Siguientes tareas" })).getAllByRole("button")[0]!;
    fireEvent.click(first);
    expect(onToggleTask).toHaveBeenCalledWith(expect.any(String), true);
  });

  it("keeps today's Resumen with v2 off", () => {
    renderVisual({ v2: false });
    expect(screen.queryByRole("region", { name: "Información general" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Equipo y carga" })).toBeTruthy();
  });

  it("has no axe violations", async () => {
    fotos.mockResolvedValue(PHOTOS);
    const { container } = renderVisual();
    await screen.findByRole("region", { name: "Carrusel de fotos" });
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

describe("Resumen v2, Esencial", () => {
  function seeded() {
    const client = createTestQueryClient();
    const input = fixtureSummaryInput({ showClientContacts: true });
    seedResumenTasks(client, input, []);
    return { client, input };
  }

  it("adds Información general and Cliente to Esencial and nothing else", async () => {
    const { client, input } = seeded();
    renderWithQueryClient(<ResumenEsencialLayout data={input} v2 />, { client });
    expect(screen.getByRole("region", { name: "Información general" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Cliente" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Carrusel de fotos" })).toBeNull();
    expect(screen.getByRole("region", { name: "Etapas" })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("region", { name: "Equipo" })).toBeTruthy());
  });

  it("leaves Esencial as it was with v2 off", () => {
    const { client, input } = seeded();
    renderWithQueryClient(<ResumenEsencialLayout data={input} v2={false} />, { client });
    expect(screen.queryByRole("region", { name: "Información general" })).toBeNull();
  });
});
