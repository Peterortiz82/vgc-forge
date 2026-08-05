import { test, expect } from "@playwright/test";
import { STORAGE_STATE } from "./auth-fixtures";

/**
 * The two reference tools. Both render straight from the imported dataset, so
 * these tests double as a check that the import produced usable evidence rather
 * than empty tables.
 */

test.use({ storageState: STORAGE_STATE });

test.describe("speed-tier explorer", () => {
  test("doubles the field under Tailwind and inverts under Trick Room", async ({
    page,
  }) => {
    await page.goto("/speed-tiers");
    await expect(
      page.getByRole("heading", { name: "Know who moves first." }),
    ).toBeVisible();

    const rows = page.locator(".speed-row:not(.speed-head)");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(10);

    // Each row states the spread it was computed from, because these are the
    // most-used builds rather than the only ones.
    await expect(rows.first()).toContainText("%");

    const topSpeed = async () =>
      Number(
        (await rows.first().locator(".speed-value").innerText()).split("\n")[0],
      );
    const base = await topSpeed();
    expect(base).toBeGreaterThan(100);

    await page.getByRole("button", { name: "Tailwind", exact: true }).click();
    expect(await topSpeed()).toBe(base * 2);
    await page.getByRole("button", { name: "Tailwind", exact: true }).click();
    expect(await topSpeed()).toBe(base);

    // Trick Room reverses the ordering without changing any number.
    const fastestName = await rows.first().locator(".speed-name").innerText();
    await page.getByRole("button", { name: "Trick Room", exact: true }).click();
    const slowestFirst = await rows.first().locator(".speed-name").innerText();
    expect(slowestFirst).not.toBe(fastestName);
    expect(await topSpeed()).toBeLessThan(base);

    // Icy Wind is a stat stage, so the whole field slows by a third.
    await page.getByRole("button", { name: "Trick Room", exact: true }).click();
    await page.getByRole("button", { name: "Icy Wind −1" }).click();
    expect(await topSpeed()).toBe(Math.floor(base / 1.5));
  });
});

test.describe("meta explorer", () => {
  test("shows a usage leaderboard and a full per-Pokémon breakdown", async ({
    page,
  }) => {
    await page.goto("/meta");
    await expect(
      page.getByRole("heading", { name: "What the ladder is actually doing." }),
    ).toBeVisible();

    const leaders = page.locator(".usage-leader");
    await expect(leaders.first()).toBeVisible();
    expect(await leaders.count()).toBeGreaterThan(20);

    // The detail panel loads for the top Pokémon without a click.
    await expect(page.locator(".usage-detail")).toBeVisible({ timeout: 20000 });
    await expect(page.locator(".usage-stat-row")).toBeVisible();
    await expect(page.locator(".usage-bar-row").first()).toBeVisible();

    // Checks and counters is real encounter evidence that has been imported since
    // day one and never displayed until now.
    await expect(page.getByText("Checks and counters")).toBeVisible();

    // Selecting another Pokémon swaps the panel.
    const firstName = await page.locator(".usage-detail h2").innerText();
    await leaders.nth(3).click();
    await expect(page.locator(".usage-detail h2")).not.toHaveText(firstName);

    // Search narrows the list.
    await page.getByLabel("Find a Pokémon").fill("chomp");
    await expect(leaders.first()).toContainText(/chomp/i);
  });
});
