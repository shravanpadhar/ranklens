// @ts-nocheck: CI only.
import { expect, test } from "@playwright/test";

test("compare shows all four modes", async ({ page, isMobile }) => {
  await page.goto("/compare?q=what%20causes%20the%20northern%20lights");
  if (isMobile) {
    for (const name of ["BM25", "Dense", "Hybrid (RRF)", "Hybrid + LTR"]) {
      await page.getByRole("tab", { name }).click();
      await expect(page.getByRole("tabpanel").getByRole("article").first()).toBeVisible({ timeout: 30_000 });
    }
  } else {
    for (const name of ["BM25", "Dense", "Hybrid (RRF)", "Hybrid + LTR"]) {
      await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
    }
    await expect(page.getByRole("article").first()).toBeVisible({ timeout: 30_000 });
  }
});
