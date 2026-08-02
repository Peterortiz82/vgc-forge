import { test, expect } from "@playwright/test";
test("builds and persists a team", async ({ page }) => {
  await page.goto("/builder");
  const search = page.getByLabel("Search Pokémon");
  await search.fill("Flutter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.getByRole("heading", { name: "Add a favorite" }).click();
  await expect(page.getByRole("listbox")).toBeHidden();
  await search.fill("Flutter");
  await page.getByRole("option", { name: /Flutter Mane/ }).click();
  await search.fill("Incineroar");
  await page.getByRole("option", { name: /Incineroar/ }).click();
  await page.getByRole("button", { name: /Forge six Pokémon/ }).click();
  await expect(page.getByText("Complete competitive sets")).toBeVisible();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
  await expect(page.getByText("Recommended teammate").first()).toBeVisible();
  await page.reload();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
});
