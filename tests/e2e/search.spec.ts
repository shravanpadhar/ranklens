// @ts-nocheck: CI only (@playwright/test is installed in the e2e workflow).
import { expect, test } from "@playwright/test";

test("type a query → results → open 'Why here?'", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search query" }).fill("what is the capital of australia");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=what/);
  const first = page.getByRole("article").first();
  await expect(first).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/ms total/).first()).toBeVisible();
  const why = first.getByText("Why here?");
  if (await why.count()) {
    await why.click();
    await expect(first.getByText(/feature contributions/i)).toBeVisible();
  }
});

test("mode toggle syncs the URL", async ({ page }) => {
  await page.goto("/?q=boil%20an%20egg");
  await page.getByRole("radio", { name: "BM25" }).click();
  await expect(page).toHaveURL(/mode=bm25/);
  await expect(page.getByRole("article").first()).toBeVisible({ timeout: 30_000 });
});

test("example chip runs a search", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("list", { name: "Example queries" }).getByRole("button").first().click();
  await expect(page.getByRole("article").first()).toBeVisible({ timeout: 30_000 });
});
