/**
 * E2E: Prospectos (Proyectos v2, plan P2-P4, P13). A prospect is a `projects`
 * row with status `prospecto`: quick register, inline Estado edit, delete with
 * "Deshacer", and promotion to En proceso (same id).
 *
 * Behind `PROSPECTOS_ENABLED` (`lib/proyectos-v2/flags.ts`), which stays off
 * until the performance gate, so it runs only with `E2E_PROYECTOS_V2=1`.
 *
 * IMPORTANT: Run only against an ephemeral or local environment (never shared staging).
 */
import { test, expect } from "@playwright/test";

import { loginAsAdmin, seedAuth } from "./helpers/seed-auth";
import { BASE_URL, withDb } from "./helpers/redesign";

const RUN_ID = Date.now();
const V2 = process.env.E2E_PROYECTOS_V2 === "1";

type ProspectRow = { id: string; status: string; stage: string | null; deleted: boolean };

async function prospectByName(name: string): Promise<ProspectRow | null> {
  return withDb(async (sql) => {
    const [row] = await sql<{ id: string; status: string; stage: string | null; deleted: boolean }[]>`
      select id, status::text, prospect_stage::text as stage, deleted_at is not null as deleted
      from core.projects where name = ${name} order by created_at desc limit 1`;
    return row ?? null;
  });
}

async function seedProspect(name: string, stage = "en_revision"): Promise<string> {
  return withDb(async (sql) => {
    const [row] = await sql<{ id: string }[]>`
      insert into core.projects (name, status, prospect_stage)
      values (${name}, 'prospecto', ${stage}::core.prospect_stage) returning id`;
    return row.id;
  });
}

test.describe("Prospectos", () => {
  test.skip(!V2, "needs the Proyectos v2 flags on (E2E_PROYECTOS_V2=1)");

  test.beforeEach(async ({ page }) => {
    await seedAuth(page);
    await loginAsAdmin(page, BASE_URL);
  });

  test("the Prospectos tab shows the KPI row and potential value", async ({ page }) => {
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=prospectos`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("tab", { name: /^Prospectos/ })).toBeVisible({ timeout: 30_000 });
    for (const label of ["En revisión", "Propuesta enviada", "Seguimiento"]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText(/Valor potencial/).first()).toBeVisible();
  });

  test("registers a prospect from the quick-add row with the keyboard; it enters En revisión", async ({ page }) => {
    const name = `Prospecto E2E ${RUN_ID}`;
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=prospectos`, { waitUntil: "domcontentloaded" });
    const nameInput = page.getByRole("textbox", { name: /^Nombre/ }).first();
    await expect(nameInput).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Entra como En revisión")).toBeVisible();
    await nameInput.fill(name);
    await nameInput.press("Enter");

    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toBeVisible({ timeout: 15_000 });
    // Prospects have no project view: the row is not a link.
    await expect(row.getByRole("link", { name })).toHaveCount(0);

    await expect.poll(() => prospectByName(name), { timeout: 15_000 }).toMatchObject({
      status: "prospecto",
      stage: "en_revision",
    });
  });

  test("edits the Estado inline", async ({ page }) => {
    const name = `Prospecto estado E2E ${RUN_ID}`;
    await seedProspect(name);
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=prospectos&q=${encodeURIComponent(name)}`, {
      waitUntil: "domcontentloaded",
    });
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByText("En revisión", { exact: true }).click();
    await page.getByRole("option", { name: "Propuesta enviada" }).click();
    await expect(row.getByText("Propuesta enviada", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => prospectByName(name), { timeout: 15_000 }).toMatchObject({ stage: "propuesta_enviada" });
  });

  test("deletes a prospect with a toast and Deshacer restores it", async ({ page }) => {
    const name = `Prospecto borrar E2E ${RUN_ID}`;
    await seedProspect(name);
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=prospectos&q=${encodeURIComponent(name)}`, {
      waitUntil: "domcontentloaded",
    });
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toBeVisible({ timeout: 30_000 });

    await row.getByRole("button", { name: /Acciones|Más acciones/ }).click();
    await page.getByRole("menuitem", { name: "Borrar prospecto" }).click();
    // No confirmation dialog; the row goes at once and the toast offers Deshacer.
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(row).toHaveCount(0);
    const toast = page.getByText("Prospecto borrado");
    await expect(toast).toBeVisible();
    await expect.poll(async () => (await prospectByName(name))?.deleted, { timeout: 15_000 }).toBe(true);

    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(page.getByRole("row").filter({ hasText: name })).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await prospectByName(name))?.deleted, { timeout: 15_000 }).toBe(false);
  });

  test("promotes a prospect to En proceso keeping its id", async ({ page }) => {
    const name = `Prospecto promover E2E ${RUN_ID}`;
    const id = await seedProspect(name, "seguimiento");
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=prospectos&q=${encodeURIComponent(name)}`, {
      waitUntil: "domcontentloaded",
    });
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: /Acciones|Más acciones/ }).click();
    await page.getByRole("menuitem", { name: "Pasar a En proceso" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /Pasar a En proceso|Promover|Confirmar/ }).click();

    await expect(row).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(() => prospectByName(name), { timeout: 15_000 }).toMatchObject({ id, status: "activo" });

    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=en_proceso&q=${encodeURIComponent(name)}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible({ timeout: 30_000 });
  });

  test("a prospect never appears under En proceso or Terminados", async ({ page }) => {
    const name = `Prospecto aparte E2E ${RUN_ID}`;
    await seedProspect(name);
    for (const seccion of ["en_proceso", "terminados"]) {
      await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=${seccion}&q=${encodeURIComponent(name)}`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByRole("tab", { name: /^En proceso/ })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    }
  });
});
