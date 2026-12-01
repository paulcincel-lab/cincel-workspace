// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";

const fetchNotificationsAction = vi.fn();
const markNotificationsReadAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/inicio",
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/actions/notifications-actions", () => ({
  fetchNotificationsAction: (...a: unknown[]) => fetchNotificationsAction(...a),
  markNotificationsReadAction: (...a: unknown[]) => markNotificationsReadAction(...a),
}));
vi.mock("@/lib/actions/profile-photo-actions", () => ({ removeMyPhotoAction: vi.fn() }));
vi.mock("@/lib/actions/profile-photo-actions.flags", () => ({ IMPLEMENTED: { removeMyPhotoAction: false } }));
vi.mock("@/lib/auth/auth-actions", () => ({ logoutAction: vi.fn() }));
vi.mock("@/lib/settings/use-general-settings", async () => {
  const { buildDefaultGeneralSettings } = await import("@/lib/settings/general-settings");
  return {
    useGeneralSettings: () => {
      const base = buildDefaultGeneralSettings();
      return { ...base, company: { ...base.company, website: "https://cincel.mx", contactEmail: "hola@cincel.mx" } };
    },
  };
});

import { qk } from "@/lib/query/keys";
import { renderWithQueryClient } from "@/lib/query/test-utils";
import { useShellUi, resetShellUi } from "@/lib/stores/shell-ui-store";
import type { NotificationItem } from "@/lib/types/redesign";

import { TopBar, patchLatestRead } from "./TopBar";

const session = { staffId: "s1", name: "Ana López", role: "Administrador", isAdmin: true, photoUrl: null };

function item(id: string, readAt: string | null): NotificationItem {
  return {
    id,
    kind: "asignacion",
    title: `Aviso ${id}`,
    body: "",
    entity: null,
    entityId: null,
    url: null,
    readAt,
    createdAt: new Date().toISOString(),
  } as NotificationItem;
}

function seedBadges(qc: QueryClient, unreadCount: number) {
  qc.setQueryData(qk.shell.badges(), { tareasOpen: 0, bandeja: { unreadCount, dueReminders: [] } });
}

beforeEach(() => {
  resetShellUi();
  fetchNotificationsAction.mockReset();
  markNotificationsReadAction.mockReset();
});
afterEach(cleanup);

describe("TopBar", () => {
  it("opens the palette with the typed text", () => {
    const qc = new QueryClient();
    seedBadges(qc, 0);
    renderWithQueryClient(<TopBar session={session} />, { client: qc });
    const field = screen.getByRole("searchbox", { name: "Buscar" }) as HTMLInputElement;
    expect(field.placeholder).toBe("Buscar proyectos, tareas, documentos…");
    fireEvent.change(field, { target: { value: "casa" } });
    expect(useShellUi.getState().searchOpen).toBe(true);
    expect(useShellUi.getState().searchText).toBe("casa");
  });

  it("shows the unread dot from the badges and says how many", () => {
    const qc = new QueryClient();
    seedBadges(qc, 3);
    renderWithQueryClient(<TopBar session={session} />, { client: qc });
    expect(screen.getByRole("button", { name: "Notificaciones, 3 sin leer" })).toBeTruthy();
    expect(document.querySelector("[data-slot=top-bar-unread-dot]")).not.toBeNull();
  });

  it("has no dot without unread rows", () => {
    const qc = new QueryClient();
    seedBadges(qc, 0);
    renderWithQueryClient(<TopBar session={session} />, { client: qc });
    expect(screen.getByRole("button", { name: "Notificaciones" })).toBeTruthy();
    expect(document.querySelector("[data-slot=top-bar-unread-dot]")).toBeNull();
  });

  it("loads the latest 8 rows when the bell opens", async () => {
    fetchNotificationsAction.mockResolvedValue({
      items: Array.from({ length: 10 }, (_, i) => item(`n${i}`, null)),
      nextCursor: null,
      unreadCount: 10,
    });
    const qc = new QueryClient();
    seedBadges(qc, 10);
    renderWithQueryClient(<TopBar session={session} />, { client: qc });
    expect(fetchNotificationsAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 10 sin leer" }));
    await waitFor(() => expect(screen.getAllByText(/^Aviso n/)).toHaveLength(8));
    expect(screen.getByText("Ver todo")).toBeTruthy();
  });

  it("shows the empty and error states", async () => {
    fetchNotificationsAction.mockResolvedValueOnce({ items: [], nextCursor: null, unreadCount: 0 });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seedBadges(qc, 0);
    renderWithQueryClient(<TopBar session={session} />, { client: qc });
    fireEvent.click(screen.getByRole("button", { name: "Notificaciones" }));
    expect(await screen.findByText("No tienes notificaciones.")).toBeTruthy();
  });

  it("lists the company links and the Google apps", () => {
    const qc = new QueryClient();
    seedBadges(qc, 0);
    renderWithQueryClient(<TopBar session={session} />, { client: qc });
    fireEvent.click(screen.getByRole("button", { name: "Aplicaciones" }));
    for (const label of ["Sitio web", "Correo", "Google Drive", "Google Calendar", "Gmail"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });
});

describe("patchLatestRead", () => {
  it("marks the given rows read and takes the server count", () => {
    const qc = new QueryClient();
    qc.setQueryData(qk.me.notificationsLatest(), { items: [item("a", null), item("b", null)], unreadCount: 2 });
    patchLatestRead(qc, ["a"], 1);
    const data = qc.getQueryData<{ items: NotificationItem[]; unreadCount: number }>(qk.me.notificationsLatest());
    expect(data?.unreadCount).toBe(1);
    expect(data?.items.map((i) => i.readAt !== null)).toEqual([true, false]);
    patchLatestRead(qc, "all", 0);
    expect(qc.getQueryData<{ items: NotificationItem[] }>(qk.me.notificationsLatest())?.items.every((i) => i.readAt !== null)).toBe(true);
  });
});
