import { test, expect } from "@playwright/test";

test("builds, explains, exports, and persists a team", async ({ page }) => {
  await page.goto("/builder");
  await page.getByLabel("Search Pokémon").fill("Flutter");
  await page.getByRole("option", { name: /Flutter Mane/ }).click();
  await page.getByLabel("Search Pokémon").fill("Incineroar");
  await page.getByRole("option", { name: /Incineroar/ }).click();
  await page
    .locator("select")
    .filter({ has: page.locator("option") })
    .nth(1)
    .selectOption({ label: "Balance" });
  await page.getByRole("button", { name: /Forge six Pokémon/ }).click();
  await expect(page.getByText("Complete competitive sets")).toBeVisible();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
  await expect(page.getByText("Recommended teammate").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Copy team/ })).toBeEnabled();
  await page.reload();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
});
