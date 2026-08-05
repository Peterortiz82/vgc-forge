import { test, expect } from "@playwright/test";
import { STORAGE_STATE } from "./auth-fixtures";

test.describe("signed out", () => {
  test("the landing page stays public and points at sign-in", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Build around/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Sign in to build/ }),
    ).toBeVisible();
  });

  test("every app page requires a session", async ({ page }) => {
    // Invariant 6: new routes are closed by default, so every page added to the
    // app belongs in this list.
    for (const path of [
      "/builder",
      "/my-teams",
      "/meta",
      "/speed-tiers",
      "/arena",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(
        new RegExp(`/sign-in\\?next=${encodeURIComponent(path)}`),
      );
      await expect(
        page.getByRole("heading", { name: "Sign in" }),
      ).toBeVisible();
    }
  });

  test("the vgc and pokemon APIs reject anonymous requests", async ({
    request,
  }) => {
    const uuid = "11111111-1111-4111-8111-111111111111";
    for (const path of [
      "/api/vgc/data-status",
      "/api/vgc/pokemon?format=gen9championsvgc2026regmb",
      "/api/vgc/teams",
      `/api/vgc/teams/${uuid}`,
      `/api/vgc/teams/${uuid}/playbook`,
      `/api/vgc/teams/${uuid}/versions`,
      "/api/vgc/preferences",
      "/api/vgc/usage?format=gen9championsvgc2026regmb",
      "/api/vgc/arena",
      `/api/vgc/arena/${uuid}`,
      "/api/vgc/scenarios?format=gen9championsvgc2026regmb",
      `/api/vgc/scenarios/${uuid}`,
      "/api/pokemon",
      "/api/pokemon/garchomp",
    ])
      expect((await request.get(path)).status(), path).toBe(401);

    for (const path of [
      "/api/vgc/teams",
      "/api/vgc/teams/generate",
      `/api/vgc/teams/${uuid}/versions`,
      "/api/vgc/benchmarks",
      "/api/vgc/arena",
      `/api/vgc/arena/${uuid}`,
      "/api/vgc/scenarios",
      `/api/vgc/scenarios/${uuid}`,
      "/api/vgc/playbook/pdf",
    ])
      expect(
        (await request.post(path, { data: { pokemon: "garchomp" } })).status(),
        path,
      ).toBe(401);

    expect(
      (
        await request.patch(`/api/vgc/teams/${uuid}`, { data: { notes: "x" } })
      ).status(),
    ).toBe(401);
    expect((await request.delete(`/api/vgc/arena/${uuid}`)).status()).toBe(401);
  });
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });
  // Both tests here save to the same locker, so they must not interleave.
  test.describe.configure({ mode: "serial", timeout: 120_000 });

  test("saves a forged team to the locker and deletes it again", async ({
    page,
  }) => {
    await page.goto("/builder");
    await expect(
      page.getByText("Verified data ready", { exact: true }),
    ).toBeVisible();
    // Section navigation moved into the shared AppNav, where the locker link is
    // labelled "Locker" alongside Meta, Speed and Arena.
    await expect(page.getByRole("link", { name: "Locker" })).toBeVisible();

    const search = page.getByLabel("Search Pokémon");
    await search.fill("Garchomp");
    await page
      .getByRole("option", {
        name: "Garchomp Dragon / Ground · Legal in this regulation",
        exact: true,
      })
      .click();
    await page.getByRole("button", { name: "Forge six Pokémon" }).click();
    await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);

    const save = page.getByRole("button", { name: "Save team" });
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByText("Saved to My teams")).toBeVisible();

    await page.getByRole("link", { name: "Locker" }).click();
    await expect(
      page.getByRole("heading", { name: "My teams." }),
    ).toBeVisible();
    const saved = page.locator(".saved-team");
    await expect(saved).toHaveCount(1);
    await expect(saved.first()).toContainText("Garchomp core");

    await saved.first().getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("No saved teams yet.")).toBeVisible();
  });

  test("a saved team explains itself and takes notes", async ({ page }) => {
    // Everything asserted here was already being written to Postgres on save and
    // read back by nothing before Phase 2.
    await page.goto("/builder");
    await expect(
      page.getByText("Verified data ready", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Search Pokémon").fill("Incineroar");
    await page
      .getByRole("option", { name: /^Incineroar/, exact: false })
      .first()
      .click();
    await page.getByRole("button", { name: "Forge six Pokémon" }).click();
    await expect(page.locator(".slot:not(.empty)")).toHaveCount(6);
    await page.getByRole("button", { name: "Save team" }).click();
    await expect(page.getByText("Saved to My teams")).toBeVisible();

    await page.goto("/my-teams");
    await page
      .locator(".saved-team")
      .first()
      .getByRole("link", { name: "Open" })
      .click();

    // The stored score breakdown and legality snapshot.
    await expect(
      page.getByRole("heading", { name: "Why this team" }),
    ).toBeVisible();
    await expect(page.locator(".score-row").first()).toBeVisible();
    await expect(page.locator(".score-factors").first()).toBeVisible();
    await expect(page.getByText("Legal when saved")).toBeVisible();

    // Damage benchmarks computed by the simulator against the current meta.
    await expect(page.locator(".benchmark").first()).toBeVisible();

    // Notes round-trip through a PATCH and survive a reload.
    await page
      .getByLabel("What you learned")
      .fill("Lead Incineroar into rain.");
    await page.getByRole("button", { name: "Save notes" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("What you learned")).toHaveValue(
      "Lead Incineroar into rain.",
    );

    // The playbook is rebuilt from the dataset the team was generated against.
    await page.getByRole("button", { name: "Rebuild playbook" }).click();
    await expect(page.locator(".playbook-callout")).toBeVisible({
      timeout: 30000,
    });

    await page.goto("/my-teams");
    await page
      .locator(".saved-team")
      .first()
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(page.getByText("No saved teams yet.")).toBeVisible();
  });
});
