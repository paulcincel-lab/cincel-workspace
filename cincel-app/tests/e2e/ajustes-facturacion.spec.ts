/**
 * E2E: Ajustes › Facturación (#1188). Only administrators see the section
 * and open the page; anyone else gets a 404 and the PDF route answers 403.
 * The billing service is not configured in the E2E environment, so an admin
 * sees the "no configurado" notice, which must be axe clean.
 *
 * IMPORTANT: Run only against an ephemeral or local environment (never shared staging).
 */
import { test, expect } from "@playwright/test";
import { BASE_URL, createStaffUser, expectAxeClean, setAppearanceFor, signedInContext } from "./helpers/redesign";

const PAGE = "/ajustes/facturacion";

test.describe("Ajustes › Facturación", () => {
  test("an admin sees the section in the nav and the page is axe clean", async ({ browser }) => {
    const admin = await createStaffUser({ tag: "FacturacionAdmin", role: "Administrador" });
    await setAppearanceFor(admin.email, { theme: "azul", mode: "light" });
    const { context, page } = await signedInContext(browser, admin, { colorScheme: "light" });
    try {
      await page.goto(`${BASE_URL}/ajustes/apariencia`, { waitUntil: "load" });
      await expect(page.getByRole("link", { name: "Facturación" })).toBeVisible({ timeout: 30_000 });
      await page.goto(`${BASE_URL}${PAGE}`, { waitUntil: "load" });
      await expect(page.getByRole("heading", { name: /Facturación/ })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText("Solo administradores")).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectAxeClean(page, PAGE);
    } finally {
      await context.close();
    }
  });

  test("anyone else gets a 404 and no nav item, and the PDF route refuses them", async ({ browser }) => {
    const viewer = await createStaffUser({ tag: "FacturacionColab", role: "Colaborador" });
    const { context, page } = await signedInContext(browser, viewer, { colorScheme: "light" });
    try {
      const response = await page.goto(`${BASE_URL}${PAGE}`, { waitUntil: "load" });
      expect(response?.status()).toBe(404);
      await page.goto(`${BASE_URL}/ajustes/apariencia`, { waitUntil: "load" });
      await expect(page.getByRole("link", { name: "Facturación" })).toHaveCount(0);
      const pdf = await page.request.get(`${BASE_URL}/api/facturacion/facturas/F-1/pdf`);
      expect(pdf.status()).toBe(403);
    } finally {
      await context.close();
    }
  });
});
