import { test, expect, type Page } from "@playwright/test";
import { seedStorageState, storageStatePath } from "./session";

/**
 * The arena end to end: set up a battle, get the preview drill graded, play a
 * turn, and prove the battle survives a reload.
 *
 * That last assertion is the important one. The whole arena rests on a battle
 * being a pure function of its stored inputs — no server-side session — and a
 * reload that resumes mid-battle is the only way to demonstrate it from outside.
 *
 * Uses its own account, because saving a team here would otherwise race the
 * locker spec running in a parallel worker.
 */

// Forging a team, building an opponent through the generator, grading a drill
// against the simulator and playing a turn is genuinely several seconds of work.
test.describe.configure({ timeout: 180_000 });

// The path is fixed; `beforeAll` fills it in before any context is created.
test.use({ storageState: storageStatePath("arena") });
test.beforeAll(async () => {
  await seedStorageState("arena");
});

/** The arena needs a team, and the builder is the honest way to get one. */
async function forgeAndSave(page: Page) {
  await page.goto("/builder");
  await expect(
    page.getByText("Verified data ready", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search Pokémon").fill("Kingambit");
  await page
    .getByRole("option", { name: /^Kingambit/, exact: false })
    .first()
    .click();
  await page.getByRole("button", { name: "Forge six Pokémon" }).click();
  await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
  await page.getByRole("button", { name: "Save team" }).click();
  await expect(page.getByText("Saved to My teams")).toBeVisible();
}

/** Picks a move for every slot awaiting one, targeting when the engine asks. */
async function chooseTurn(page: Page) {
  const slots = page.locator(".move-slot");
  const count = await slots.count();
  for (let index = 0; index < count; index += 1) {
    const slot = slots.nth(index);
    const damaging = slot.locator(".move-button:has(.move-damage)");
    const button = (await damaging.count())
      ? damaging.first()
      : slot.locator(".move-button").first();
    await button.click();
    const target = page.locator(".field-mon.targetable").first();
    if (await target.isVisible().catch(() => false)) await target.click();
  }
}

test.describe("practice arena", () => {
  test("grades a bring-four, plays a turn, and resumes after a reload", async ({
    page,
  }) => {
    await forgeAndSave(page);

    await page.getByRole("link", { name: "Arena" }).click();
    await expect(
      page.getByRole("heading", { name: /Play the games/ }),
    ).toBeVisible();

    // Three genuinely different opponents, not a difficulty slider.
    for (const level of ["Random", "Coach", "Tournament"])
      await expect(page.getByText(level, { exact: true })).toBeVisible();
    await page.locator('.level-option:has-text("Coach") input').check();
    await page.getByRole("button", { name: /Enter the arena/ }).click();
    // Creating a battle builds the opponent with the generator and validates it
    // through Showdown, which is seconds of real work rather than a redirect.
    await expect(page).toHaveURL(/\/arena\/[0-9a-f-]{36}/, { timeout: 60_000 });

    // Team preview shows both sheets in full: Open Team Sheets is in the real
    // Reg M-B ruleset, so hiding the opponent's sets would train the wrong game.
    await expect(
      page.getByRole("heading", { name: "Team preview" }),
    ).toBeVisible();
    const sheets = page.locator(".sheet");
    await expect(sheets).toHaveCount(2);
    await expect(sheets.nth(0).locator(".sheet-card")).toHaveCount(6);

    const mine = sheets.nth(1).locator(".sheet-card.selectable");
    for (let index = 0; index < 4; index += 1) await mine.nth(index).click();
    await expect(sheets.nth(1).locator(".sheet-order")).toHaveCount(4);
    // The first two picks are the leads.
    await expect(sheets.nth(1).locator(".sheet-order.lead")).toHaveCount(2);

    await page.getByRole("button", { name: /Grade my bring/ }).click();
    const scores = page.locator(".drill-score-value");
    await expect(scores.first()).toBeVisible({ timeout: 60000 });
    await expect(page.locator(".drill-findings li").first()).toBeVisible();
    // Every claim is labelled, and nothing is passed off as an observed bring rate.
    await expect(page.locator(".evidence").first()).toBeVisible();
    await expect(page.locator(".arena-caveat")).toContainText(
      "team-level usage",
    );

    await page.getByRole("button", { name: /Start the battle/ }).click();
    await expect(page.locator(".battle-field")).toBeVisible({ timeout: 60000 });

    // Two actives a side, a speed order for the turn, and exact damage on the
    // move buttons — all computed by the simulator on the server.
    await expect(page.locator(".field-mon.player")).toHaveCount(2);
    await expect(page.locator(".speed-chip").first()).toBeVisible();
    await expect(page.locator(".move-damage").first()).toBeVisible();

    const logLines = page.locator(".log-line");
    const before = await logLines.count();
    await chooseTurn(page);
    await expect(page.locator(".pending-chip").first()).toBeVisible();
    await page.getByRole("button", { name: /Lock in turn/ }).click();

    // A resolved turn always logs a move being used.
    await expect(page.getByText(/used /).first()).toBeVisible({
      timeout: 60000,
    });
    expect(await logLines.count()).toBeGreaterThan(before);
    await expect(page.locator(".arena-sub")).toContainText("turn 2");

    // The battle is stored as inputs only, so a reload replays it exactly.
    const resolved = await logLines.count();
    await page.reload();
    await expect(page.locator(".battle-field")).toBeVisible({ timeout: 60000 });
    await expect(page.locator(".arena-sub")).toContainText("turn 2");
    expect(await logLines.count()).toBe(resolved);
  });

  test("generates a puzzle and grades an answer against the best line", async ({
    page,
  }) => {
    await page.goto("/arena");
    await page.getByRole("button", { name: "Generate" }).click();
    const puzzles = page.locator(".puzzle-list li");
    await expect(puzzles.first()).toBeVisible({ timeout: 90000 });

    await puzzles.first().locator("a").click();
    await expect(
      page.getByRole("heading", { name: /What do you play here/ }),
    ).toBeVisible();
    await expect(page.locator(".battle-field")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".difficulty").first()).toBeVisible();

    await chooseTurn(page);
    await page.getByRole("button", { name: /Commit to this line/ }).click();

    // Scored by regret, with the stronger lines shown so the answer teaches.
    await expect(page.locator(".drill-score-value")).toBeVisible({
      timeout: 60000,
    });
    await expect(page.locator(".review-list li").first()).toBeVisible();
    await expect(page.locator(".review-list li").first()).toContainText("best");
  });
});
