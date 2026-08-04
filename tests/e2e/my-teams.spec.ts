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
    for (const path of ["/builder", "/my-teams"]) {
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
    for (const path of [
      "/api/vgc/data-status",
      "/api/vgc/pokemon?format=gen9championsvgc2026regmb",
      "/api/vgc/teams",
      "/api/vgc/preferences",
      "/api/pokemon",
      "/api/pokemon/garchomp",
    ])
      expect((await request.get(path)).status(), path).toBe(401);
    for (const path of ["/api/vgc/teams", "/api/vgc/teams/generate"])
      expect(
        (await request.post(path, { data: { pokemon: "garchomp" } })).status(),
        path,
      ).toBe(401);
    expect(
      (await request.post("/api/vgc/playbook/pdf", { data: {} })).status(),
    ).toBe(401);
  });
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });

  test("saves a forged team to the locker and deletes it again", async ({
    page,
  }) => {
    await page.goto("/builder");
    await expect(
      page.getByText("Verified data ready", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "My teams" })).toBeVisible();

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

    await page.getByRole("link", { name: "My teams" }).click();
    await expect(
      page.getByRole("heading", { name: "My teams." }),
    ).toBeVisible();
    const saved = page.locator(".saved-team");
    await expect(saved).toHaveCount(1);
    await expect(saved.first()).toContainText("Garchomp core");

    await saved.first().getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("No saved teams yet.")).toBeVisible();
  });
});
