import { test, expect } from "@playwright/test";

test("forges and persists a verified Champions team", async ({ page }) => {
  await page.goto("/builder");
  await expect(
    page.getByText("Verified data ready", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("355 legal species and forms · Champions M-B", {
      exact: true,
    }),
  ).toBeVisible();

  const search = page.getByLabel("Search Pokémon");
  await search.fill("Charizard");
  const baseSprite = await page
    .getByRole("option", {
      name: "Charizard Fire / Flying · Legal in this regulation",
      exact: true,
    })
    .locator("img")
    .getAttribute("src");
  const megaXSprite = await page
    .getByRole("option", {
      name: "Charizard-Mega-X Fire / Dragon · Legal in this regulation",
      exact: true,
    })
    .locator("img")
    .getAttribute("src");
  const megaYSprite = await page
    .getByRole("option", {
      name: "Charizard-Mega-Y Fire / Flying · Legal in this regulation",
      exact: true,
    })
    .locator("img")
    .getAttribute("src");
  expect(new Set([baseSprite, megaXSprite, megaYSprite]).size).toBe(3);
  expect(megaXSprite).toContain("charizard-megax.png");
  expect(megaYSprite).toContain("charizard-megay.png");

  await search.fill("Garchomp");
  await page
    .getByRole("option", {
      name: "Garchomp Dragon / Ground · Legal in this regulation",
      exact: true,
    })
    .click();

  await page.getByRole("button", { name: "Forge six Pokémon" }).click();
  await expect(page.getByText("Complete competitive sets")).toBeVisible();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
  await expect(page.getByText("Recommended teammate").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy team" })).toBeEnabled();
  await expect(page.getByText("Your Team Playbook is ready.")).toBeVisible();
  await page.getByRole("button", { name: "View playbook" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByText("Suggested leads", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Evidence key", { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Download PDF" })
    .click();
  const playbookDownload = await downloadPromise;
  expect(playbookDownload.suggestedFilename()).toBe(
    "vgc-forge-team-playbook.pdf",
  );
  await page.getByRole("button", { name: "Close playbook" }).click();

  const originalTeam = await page.locator(".slot-name").allTextContents();
  await page.getByLabel("Playstyle").selectOption("Hyper offense");
  await page.getByLabel("Speed mode").selectOption("Fast");
  await page.getByLabel("Risk").selectOption("Aggressive");
  await expect(
    page.getByText("Current build: Hyper offense · Fast · Aggressive", {
      exact: true,
    }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      (await page.locator(".slot-name").allTextContents()).join(","),
    )
    .not.toBe(originalTeam.join(","));
  await expect(page.getByRole("button", { name: "Copy team" })).toBeEnabled();

  await page.reload();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(0);
});
