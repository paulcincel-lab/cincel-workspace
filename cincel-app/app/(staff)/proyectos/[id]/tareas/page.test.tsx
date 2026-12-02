import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: m.redirect }));

import ProjectTareasRedirectPage from "./page";

const ID = "7b1b6f0e-0c3e-4a64-9a43-5c1f0e0a1111";

beforeEach(() => {
  m.redirect.mockClear();
});

describe("/proyectos/[id]/tareas", () => {
  it("redirects to /tareas filtered by the project", async () => {
    await expect(ProjectTareasRedirectPage({ params: Promise.resolve({ id: ID }) })).rejects.toThrow(
      `NEXT_REDIRECT:/tareas?proyecto=${ID}`,
    );
  });

  it("keeps the old estado filter", async () => {
    await expect(
      ProjectTareasRedirectPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({ estado: "vencidas" }) }),
    ).rejects.toThrow(`NEXT_REDIRECT:/tareas?proyecto=${ID}&mostrar=en_retraso`);
  });
});
