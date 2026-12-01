/**
 * E2E: Proyectos (Project Flow FE §15) — a name-only create that starts
 * Presale with its 10 unassigned template tasks, the Etapa column in every
 * Estilo (never "Etapa" / "Etapas"), the ficha's Etapas card, the
 * NAME_TAKEN copy, and the Presale → Diseño hand-off: once every
 * Presale·Cobro task is done the project shows in Diseño's
 * "Listos para iniciar". Also the create's "Etapa inicial" (#1034): Diseño
 * with some fases, and "Ninguno".
 *
 * IMPORTANT: Run only against an ephemeral or local environment (never shared staging).
 */
import { test, expect, type Page } from "@playwright/test";

import { loginAsAdmin, seedAuth } from "./helpers/seed-auth";
import { BASE_URL, withDb } from "./helpers/redesign";

const RUN_ID = Date.now();

/** Presale has 10 template tasks in the default catalog (`scripts/default-catalog.mjs`). */
const PRESALE_TEMPLATE_COUNT = 10;

/** Matches a column header or label that still says "Etapa" / "Etapas". */
const ETAPA = /^etapas?$/i;

/**
 * The seeded auto-start defaults: Presale starts on create, every other etapa
 * is manual (so a ready project waits in "Listos para iniciar"). Other specs
 * may change them in Etapas y fases, so put them back once before this file runs.
 */
async function restoreAutoStartDefaults(): Promise<void> {
  await withDb(async (sql) => {
    await sql`update core.workflows set auto_start = 'on_create' where key = 'presale' and deleted_at is null`;
    await sql`update core.workflows set auto_start = 'manual' where key <> 'presale' and deleted_at is null`;
  });
}

/** A client-less project with a started Presale stage, as auto-start leaves it. */
async function seedProjectInPresale(name: string): Promise<string> {
  return withDb(async (sql) => {
    const [presale] = await sql<{ id: string }[]>`
      select id from core.workflows where key = 'presale' and deleted_at is null limit 1`;
    if (!presale) throw new Error("seeded Presale etapa not found");
    const [project] = await sql<{ id: string }[]>`
      insert into core.projects (name, current_workflow_id, status)
      values (${name}, ${presale.id}, 'activo') returning id`;
    await sql`insert into core.project_stages (project_id, workflow_id) values (${project.id}, ${presale.id})`;
    return project.id;
  });
}

/** Opens "Nuevo proyecto" from /proyectos (Analítico), fills the name and submits. */
async function submitNewProject(page: Page, name: string): Promise<void> {
  await page.goto(`${BASE_URL}/proyectos?estilo=analitico`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1, name: "Proyectos" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Nuevo proyecto" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Nuevo proyecto" })).toBeVisible();
  await dialog.getByLabel("Nombre del proyecto").fill(name);
  await dialog.getByRole("button", { name: "Crear proyecto" }).click();
}

/** Opens "Nuevo proyecto", fills the name and picks `etapa` in "Etapa inicial" (#1034); does not submit. */
async function openNewProjectWithEtapa(page: Page, name: string, etapa: string) {
  await page.goto(`${BASE_URL}/proyectos?estilo=analitico`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1, name: "Proyectos" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Nuevo proyecto" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre del proyecto").fill(name);
  const select = dialog.getByRole("combobox", { name: "Etapa inicial" });
  // Defaults to Presale, the first etapa, while its auto-start is on.
  await expect(select).toHaveText(/Presale/, { timeout: 15_000 });
  await select.click();
  await page.getByRole("option", { name: etapa, exact: true }).click();
  await expect(select).toHaveText(new RegExp(etapa));
  return dialog;
}

/** The project's stages and workflow tasks, by etapa key. */
async function projectFlowRows(projectId: string) {
  return withDb(async (sql) => {
    const stages = await sql<{ key: string }[]>`
      select w.key from core.project_stages ps join core.workflows w on w.id = ps.workflow_id
      where ps.project_id = ${projectId}`;
    const tasks = await sql<{ key: string; phase_id: string; manager_id: string | null }[]>`
      select w.key, t.phase_id, t.manager_id from core.tasks t join core.workflows w on w.id = t.workflow_id
      where t.project_id = ${projectId} and t.kind = 'workflow' and t.deleted_at is null`;
    const [project] = await sql<{ current: string | null }[]>`
      select w.key as current from core.projects p left join core.workflows w on w.id = p.current_workflow_id
      where p.id = ${projectId}`;
    return { stages: stages.map((r) => r.key), tasks, current: project?.current ?? null };
  });
}

/** Lands on the new project's page and returns its id. */
async function landedProjectId(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/proyectos\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  const match = /\/proyectos\/([0-9a-f-]{36})$/.exec(page.url());
  if (!match) throw new Error(`unexpected project URL: ${page.url()}`);
  return match[1];
}

/** Creates a project by name from the UI and returns its id from the URL it lands on. */
async function createProjectFromUi(page: Page, name: string): Promise<string> {
  await submitNewProject(page, name);
  return landedProjectId(page);
}

test.beforeAll(async () => {
  await restoreAutoStartDefaults();
});

test.describe("Proyectos · etapas", () => {
  test.beforeEach(async ({ page }) => {
    await seedAuth(page);
    await loginAsAdmin(page, BASE_URL);
  });

  test("a name-only create starts Presale with 10 unassigned tasks and lists it under Etapa", async ({ page }) => {
    const name = `Proyecto E2E ${RUN_ID}`;

    await page.goto(`${BASE_URL}/proyectos?estilo=analitico`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Nuevo proyecto" }).first().click();
    const dialog = page.getByRole("dialog");
    // Only the name is required; no initial "Etapa" to pick.
    await expect(dialog.getByText("Solo necesitas el nombre. Presale se inicia automáticamente.")).toBeVisible();
    await expect(dialog.getByText(/etapa/i)).toHaveCount(0);
    await page.keyboard.press("Escape");

    const projectId = await createProjectFromUi(page, name);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30_000 });

    // Presale auto-start created its 10 template tasks, none of them assigned.
    const counts = await withDb(async (sql) => {
      const [row] = await sql<{ total: number; unassigned: number; stages: number }[]>`
        select
          (select count(*)::int from core.tasks t
             join core.workflows w on w.id = t.workflow_id
            where t.project_id = ${projectId} and w.key = 'presale' and t.kind = 'workflow' and t.deleted_at is null) as total,
          (select count(*)::int from core.tasks t
             join core.workflows w on w.id = t.workflow_id
            where t.project_id = ${projectId} and w.key = 'presale' and t.kind = 'workflow' and t.deleted_at is null
              and t.manager_id is null
              and not exists (select 1 from core.task_support s where s.task_id = t.id)) as unassigned,
          (select count(*)::int from core.project_stages ps
             join core.workflows w on w.id = ps.workflow_id
            where ps.project_id = ${projectId} and w.key = 'presale') as stages`;
      return row;
    });
    expect(counts.total).toBe(PRESALE_TEMPLATE_COUNT);
    expect(counts.unassigned).toBe(PRESALE_TEMPLATE_COUNT);
    expect(counts.stages).toBe(1);

    // Analítico: the table has a Etapa column (no "Etapa") and the row sits in Presale.
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&q=${encodeURIComponent(name)}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("columnheader", { name: /^etapa actual$/i }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("columnheader", { name: ETAPA })).toHaveCount(0);
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(row).toBeVisible();
    await expect(row.getByText("Presale", { exact: true })).toBeVisible();

    // Esencial: the card's etapa line names Presale.
    await page.goto(`${BASE_URL}/proyectos?estilo=esencial`, { waitUntil: "domcontentloaded" });
    await page.getByRole("searchbox", { name: "Buscar proyectos" }).fill(name);
    await expect(page.getByRole("group", { name: "Etapa actual: Presale" }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(ETAPA)).toHaveCount(0);

    // Visual: the project grid has its card with the Presale chip.
    await page.goto(`${BASE_URL}/proyectos?estilo=visual`, { waitUntil: "domcontentloaded" });
    const visualCard = page.locator(`[data-slot="project-card"][data-project="${projectId}"]`);
    await expect(visualCard).toBeVisible({ timeout: 30_000 });
    // The chip names the etapa, then the current fase ("Presale · Inicial").
    await expect(visualCard.getByText(/^Presale( · .+)?$/)).toBeVisible();
    await expect(page.getByText(ETAPA)).toHaveCount(0);

    // Ficha: a "Etapas" card (never "Etapas") with Presale started and current.
    await page.goto(`${BASE_URL}/proyectos/${projectId}/ficha`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Etapas", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: ETAPA })).toHaveCount(0);
    const started = page.getByRole("list", { name: "Etapas iniciadas" });
    await expect(started.locator("li").filter({ hasText: "Presale" }).getByText("Etapa actual")).toBeVisible();
    await expect(started.getByText(/Iniciado el/).first()).toBeVisible();
  });

  test("picking Diseño as the starting etapa starts only Diseño with the checked fases, unassigned", async ({ page }) => {
    const name = `Proyecto Diseño E2E ${RUN_ID}`;
    const dialog = await openNewProjectWithEtapa(page, name, "Diseño");

    // Diseño's fases are listed, all checked; uncheck the last one.
    const phases = dialog.getByRole("group", { name: "Fases" }).getByRole("checkbox");
    const total = await phases.count();
    expect(total).toBeGreaterThan(1);
    for (let i = 0; i < total; i++) await expect(phases.nth(i)).toBeChecked();
    await phases.nth(total - 1).click();
    await expect(phases.nth(total - 1)).not.toBeChecked();

    await dialog.getByRole("button", { name: "Crear proyecto" }).click();
    const projectId = await landedProjectId(page);

    const rows = await projectFlowRows(projectId);
    expect(rows.stages).toEqual(["diseno"]);
    expect(rows.current).toBe("diseno");
    expect(rows.tasks.length).toBeGreaterThan(0);
    expect(rows.tasks.every((t) => t.key === "diseno" && t.manager_id === null)).toBe(true);
    // The unchecked (last) fase got no tasks.
    const [lastPhase] = await withDb(
      (sql) => sql<{ id: string }[]>`
        select p.id from core.workflow_phases p join core.workflows w on w.id = p.workflow_id
        where w.key = 'diseno' and p.active order by p.sort_order desc, p.name desc limit 1`,
    );
    expect(rows.tasks.some((t) => t.phase_id === lastPhase.id)).toBe(false);
  });

  test("«Ninguno» creates the project with no etapa; it shows as Sin etapa", async ({ page }) => {
    const name = `Proyecto sin etapa E2E ${RUN_ID}`;
    const dialog = await openNewProjectWithEtapa(page, name, "Ninguno");
    await expect(dialog.getByRole("group", { name: "Fases" })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Crear proyecto" }).click();
    const projectId = await landedProjectId(page);

    const rows = await projectFlowRows(projectId);
    expect(rows.stages).toEqual([]);
    expect(rows.current).toBeNull();
    expect(rows.tasks).toHaveLength(0);

    // Analítico: a row like any other, "Sin etapa" in Etapa actual.
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&q=${encodeURIComponent(name)}`, { waitUntil: "domcontentloaded" });
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row.getByText("Sin etapa", { exact: true })).toBeVisible();

    // Visual: the project grid has its card with the "Sin etapa" chip.
    await page.goto(`${BASE_URL}/proyectos?estilo=visual`, { waitUntil: "domcontentloaded" });
    const visualCard = page.locator(`[data-slot="project-card"][data-project="${projectId}"]`);
    await expect(visualCard).toBeVisible({ timeout: 30_000 });
    await expect(visualCard.getByText("Sin etapa", { exact: true })).toBeVisible();

    // Resumen (#1043), every style: the empty state with "Iniciar una etapa", never Presale's default fases.
    const etapaSection = {
      visual: page.getByRole("region", { name: "Avance del proyecto" }),
      esencial: page.getByRole("region", { name: "Etapas" }),
      analitico: page.locator("#s-etapas"),
    };
    for (const estilo of ["visual", "esencial", "analitico"] as const) {
      await page.goto(`${BASE_URL}/proyectos/${projectId}?estilo=${estilo}`, { waitUntil: "domcontentloaded" });
      const section = etapaSection[estilo];
      const empty = section.getByTestId("resumen-no-etapa");
      await expect(empty).toBeVisible({ timeout: 30_000 });
      await expect(empty.getByText("Este proyecto aún no tiene etapa.")).toBeVisible();
      await expect(empty.getByRole("button", { name: "Iniciar una etapa" })).toBeVisible();
      await expect(section.getByText(/Presale/)).toHaveCount(0);
    }

    // The button opens the Iniciar etapa sheet with an etapa picker and nothing preselected.
    await page.getByTestId("resumen-no-etapa").getByRole("button", { name: "Iniciar una etapa" }).click();
    const sheet = page.getByRole("dialog", { name: "Iniciar etapa" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("combobox", { name: "Etapa" })).toContainText("Elige una etapa");
  });

  test("a duplicate project name, in any casing, is refused with the NAME_TAKEN copy", async ({ page }) => {
    const name = `Proyecto repetido E2E ${RUN_ID}`;
    await seedProjectInPresale(name);

    await submitNewProject(page, name.toUpperCase());
    await expect(page.getByRole("dialog").getByText("Ya existe un proyecto con ese nombre.")).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/proyectos(\?|$)/);
  });

  test("completing Presale·Cobro moves the project to Diseño's «Listos para iniciar»", async ({ page }) => {
    const name = `Proyecto cobro E2E ${RUN_ID}`;
    const projectId = await createProjectFromUi(page, name);

    // `/actividades/diseno` redirects here: Tareas · Analítico filtered to Diseño, with the start slot.
    const disenoUrl = `${BASE_URL}/tareas?estilo=analitico&etapa=diseno`;
    const readyRow = page.getByRole("listitem").filter({ hasText: name }).filter({ hasText: /Listo desde/ });
    const startButton = page.getByRole("button", { name: `Iniciar Diseño en ${name}` });

    // Before Cobro is done the project waits in "Próximos".
    await page.goto(disenoUrl, { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/^Listos para iniciar/).first()).toBeVisible({ timeout: 30_000 });
    await expect(readyRow).toHaveCount(0);
    await expect(startButton).toHaveCount(0);
    await page.getByRole("button", { name: /^Próximos/ }).click();
    await expect(page.getByText(new RegExp(`${name} · falta Cobro de Presale`))).toBeVisible({ timeout: 15_000 });

    // Complete every Presale·Cobro task of the project.
    const closed = await withDb(
      (sql) => sql`
        update core.tasks t set status = 'completado', custom_status_id = null, closed_at = now()
        from core.workflow_phases p, core.workflows w
        where t.project_id = ${projectId} and t.phase_id = p.id and p.workflow_id = w.id
          and w.key = 'presale' and p.key = 'cobro' and t.deleted_at is null
        returning t.id`,
    );
    expect(closed.length).toBeGreaterThan(0);

    await page.goto(disenoUrl, { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/^Listos para iniciar/).first()).toBeVisible({ timeout: 30_000 });
    await expect(readyRow).toBeVisible({ timeout: 15_000 });
    await expect(startButton).toBeVisible();
  });
});

/**
 * Proyectos v2 (#1219). These flows sit behind the Proyectos v2 flags
 * (`lib/proyectos-v2/flags.ts`), which stay off until the performance gate, so
 * they run only when the server under test was built with them on:
 * `E2E_PROYECTOS_V2=1`.
 */
const V2 = process.env.E2E_PROYECTOS_V2 === "1";

/** A client-less project in the given status, with a started Presale stage. */
async function seedProjectWithStatus(name: string, status: "activo" | "pausado" | "completado"): Promise<string> {
  return withDb(async (sql) => {
    const [presale] = await sql<{ id: string }[]>`
      select id from core.workflows where key = 'presale' and deleted_at is null limit 1`;
    if (!presale) throw new Error("seeded Presale etapa not found");
    const [project] = await sql<{ id: string }[]>`
      insert into core.projects (name, current_workflow_id, status)
      values (${name}, ${presale.id}, ${status}::core.project_status) returning id`;
    await sql`insert into core.project_stages (project_id, workflow_id) values (${project.id}, ${presale.id})`;
    return project.id;
  });
}

async function projectStatus(projectId: string): Promise<string> {
  return withDb(async (sql) => {
    const [row] = await sql<{ status: string }[]>`select status::text from core.projects where id = ${projectId}`;
    return row.status;
  });
}

test.describe("Proyectos v2 · secciones", () => {
  test.skip(!V2, "needs the Proyectos v2 flags on (E2E_PROYECTOS_V2=1)");

  test.beforeEach(async ({ page }) => {
    await seedAuth(page);
    await loginAsAdmin(page, BASE_URL);
  });

  test("pause, resume, finish and reopen from the row menu move the project between sections", async ({ page }) => {
    const name = `Proyecto estados E2E ${RUN_ID}`;
    const projectId = await seedProjectWithStatus(name, "activo");
    const q = encodeURIComponent(name);

    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=en_proceso&q=${q}`, { waitUntil: "domcontentloaded" });
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(row).toBeVisible({ timeout: 30_000 });

    await row.getByRole("button", { name: /Acciones|Más acciones/ }).click();
    await page.getByRole("menuitem", { name: "Pausar" }).click();
    await expect.poll(() => projectStatus(projectId), { timeout: 15_000 }).toBe("pausado");

    await row.getByRole("button", { name: /Acciones|Más acciones/ }).click();
    await page.getByRole("menuitem", { name: "Reanudar" }).click();
    await expect.poll(() => projectStatus(projectId), { timeout: 15_000 }).toBe("activo");

    await row.getByRole("button", { name: /Acciones|Más acciones/ }).click();
    await page.getByRole("menuitem", { name: "Marcar como terminado" }).click();
    await expect.poll(() => projectStatus(projectId), { timeout: 15_000 }).toBe("completado");
    await expect(row).toHaveCount(0);

    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&seccion=terminados&q=${q}`, { waitUntil: "domcontentloaded" });
    const finished = page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(finished).toBeVisible({ timeout: 30_000 });
    await finished.getByRole("button", { name: /Acciones|Más acciones/ }).click();
    await page.getByRole("menuitem", { name: "Reabrir" }).click();
    await expect.poll(() => projectStatus(projectId), { timeout: 15_000 }).toBe("activo");
  });

  test("En proceso and Terminados render in the three Estilos with the section tabs", async ({ page }) => {
    const activo = `Proyecto en proceso E2E ${RUN_ID}`;
    const terminado = `Proyecto terminado E2E ${RUN_ID}`;
    await seedProjectWithStatus(activo, "activo");
    await seedProjectWithStatus(terminado, "completado");

    for (const estilo of ["analitico", "visual", "esencial"] as const) {
      await test.step(`En proceso · ${estilo}`, async () => {
        await page.goto(`${BASE_URL}/proyectos?estilo=${estilo}&seccion=en_proceso&q=${encodeURIComponent(activo)}`, {
          waitUntil: "domcontentloaded",
        });
        await expect(page.getByRole("tab", { name: /^En proceso/ })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("tab", { name: /^Terminados/ })).toBeVisible();
        await expect(page.getByText(activo, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText(terminado, { exact: true })).toHaveCount(0);
      });
      await test.step(`Terminados · ${estilo}`, async () => {
        await page.goto(`${BASE_URL}/proyectos?estilo=${estilo}&seccion=terminados&q=${encodeURIComponent(terminado)}`, {
          waitUntil: "domcontentloaded",
        });
        await expect(page.getByText(terminado, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText(activo, { exact: true })).toHaveCount(0);
      });
    }
  });

  test("switching the section keeps the URL shareable and Estilo does not change it", async ({ page }) => {
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico`, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /^Terminados/ }).click();
    await expect(page).toHaveURL(/seccion=terminados/, { timeout: 15_000 });
    await page.getByRole("link", { name: "Visual" }).first().click().catch(() => undefined);
    await expect(page).toHaveURL(/seccion=terminados/);
  });
});

test.describe("Proyectos v2 · Nuevo proyecto", () => {
  test.skip(!V2, "needs the Proyectos v2 flags on (E2E_PROYECTOS_V2=1)");

  test.beforeEach(async ({ page }) => {
    await seedAuth(page);
    await loginAsAdmin(page, BASE_URL);
  });

  test("?nuevo=1 lands on the page and the 4 steps create a project", async ({ page }) => {
    const name = `Proyecto wizard E2E ${RUN_ID}`;
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico&nuevo=1`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/proyectos\/nuevo/, { timeout: 30_000 });
    // The old dialog is not reachable.
    await expect(page.getByRole("dialog", { name: "Nuevo proyecto" })).toHaveCount(0);

    // Step 1: Información general.
    await page.getByLabel("Nombre").first().fill(name);
    await page.getByRole("button", { name: "Siguiente" }).click();
    // Step 2: Alcance y etapas.
    await expect(page.getByRole("heading", { name: "Alcance y etapas" })).toBeVisible();
    await page.getByRole("button", { name: "Siguiente" }).click();
    // Step 3: Equipo.
    await expect(page.getByRole("heading", { name: "Equipo" })).toBeVisible();
    await page.getByRole("button", { name: "Siguiente" }).click();
    // Step 4: Confirmación.
    await expect(page.getByRole("heading", { name: "Confirmación" })).toBeVisible();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Crear proyecto" }).click();

    const projectId = await landedProjectId(page);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 30_000 });
    const rows = await projectFlowRows(projectId);
    expect(rows.current).toBe("presale");
  });

  test("#1165: Etapa inicial in the wizard follows the chosen flow and starts only that etapa", async ({ page }) => {
    const name = `Proyecto 1165 E2E ${RUN_ID}`;
    await page.goto(`${BASE_URL}/proyectos/nuevo`, { waitUntil: "domcontentloaded" });
    await page.getByLabel("Nombre").first().fill(name);
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(page.getByRole("heading", { name: "Alcance y etapas" })).toBeVisible({ timeout: 15_000 });
    const etapa = page.getByRole("combobox", { name: "Etapa inicial" });
    await etapa.click();
    await page.getByRole("option", { name: "Diseño", exact: true }).click();
    await expect(etapa).toHaveText(/Diseño/);
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Crear proyecto" }).click();

    const projectId = await landedProjectId(page);
    const rows = await projectFlowRows(projectId);
    expect(rows.stages).toEqual(["diseno"]);
    expect(rows.current).toBe("diseno");
  });

  test("Cancelar returns to Proyectos and clears the draft", async ({ page }) => {
    await page.goto(`${BASE_URL}/proyectos/nuevo`, { waitUntil: "domcontentloaded" });
    await page.getByLabel("Nombre").first().fill(`Borrador E2E ${RUN_ID}`);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page).toHaveURL(/\/proyectos(\?|$)/, { timeout: 15_000 });
    await page.goto(`${BASE_URL}/proyectos/nuevo`, { waitUntil: "domcontentloaded" });
    await expect(page.getByLabel("Nombre").first()).toHaveValue("");
  });
});

test.describe("Proyectos v2 · barra superior y Jornada", () => {
  test.skip(!V2, "needs the Proyectos v2 flags on (E2E_PROYECTOS_V2=1)");

  test.beforeEach(async ({ page }) => {
    await seedAuth(page);
    await loginAsAdmin(page, BASE_URL);
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test("the top bar has search, notifications, apps and the account menu", async ({ page }) => {
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico`, { waitUntil: "domcontentloaded" });
    const bar = page.getByRole("banner");
    await expect(bar.getByRole("searchbox").or(bar.getByRole("button", { name: /Buscar/ })).first()).toBeVisible({
      timeout: 30_000,
    });
    await bar.getByRole("button", { name: /Notificaciones/ }).click();
    await expect(page.getByRole("link", { name: "Ver todo" })).toBeVisible();
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: /Aplicaciones/ }).click();
    await expect(page.getByRole("menuitem", { name: /Google Drive/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: /Cuenta|Menú de cuenta/ }).click();
    await expect(page.getByRole("menuitem").first()).toBeVisible();
  });

  test("search opens the command palette", async ({ page }) => {
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico`, { waitUntil: "domcontentloaded" });
    await page.getByRole("banner").getByRole("button", { name: /Buscar/ }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
  });

  test("the Jornada card shows its state and a timer", async ({ page }) => {
    await page.goto(`${BASE_URL}/proyectos?estilo=analitico`, { waitUntil: "domcontentloaded" });
    const card = page.getByRole("region", { name: "Jornada" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/En curso|En pausa|Sin iniciar|Cerrada/).first()).toBeVisible();
    await expect(card.getByText(/\d{1,2}:\d{2}:\d{2}/).first()).toBeVisible();
  });
});
