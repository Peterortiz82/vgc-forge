import { test, expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { database } from "../../src/db/client";
import { users } from "../../src/db/schema";
import { E2E_EMAIL, E2E_PASSWORD } from "./auth-fixtures";

/**
 * Exercises the sign-in / sign-up / sign-out server actions through the real
 * forms. The other specs inject a session cookie, which skips these paths
 * entirely.
 */

const SIGNED_UP_EMAIL = "e2e-signup@vgc-forge.test";

const signIn = async (
  page: import("@playwright/test").Page,
  email: string,
  password: string,
) => {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
};

test.describe("sign-in form", () => {
  test("signs in and returns to the page that required it", async ({
    page,
  }) => {
    await page.goto("/my-teams");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fmy-teams/);
    await signIn(page, E2E_EMAIL, E2E_PASSWORD);
    await expect(page).toHaveURL(/\/my-teams$/);
    await expect(
      page.getByRole("heading", { name: "My teams." }),
    ).toBeVisible();
    await expect(page.getByText(E2E_EMAIL)).toBeVisible();
  });

  test("rejects a wrong password without revealing which field failed", async ({
    page,
  }) => {
    await page.goto("/sign-in");
    await signIn(page, E2E_EMAIL, "definitely-wrong-password");
    await expect(page.locator(".auth-error")).toHaveText(
      "Incorrect email or password.",
    );
    await expect(page).toHaveURL(/\/sign-in/);
    // The typed email survives the failed attempt.
    await expect(page.getByLabel("Email")).toHaveValue(E2E_EMAIL);
  });

  test("rejects an unknown account with the same message", async ({ page }) => {
    await page.goto("/sign-in");
    await signIn(page, "nobody@vgc-forge.test", E2E_PASSWORD);
    await expect(page.locator(".auth-error")).toHaveText(
      "Incorrect email or password.",
    );
  });

  test("signs out, and the builder is protected again", async ({ page }) => {
    await page.goto("/sign-in");
    await signIn(page, E2E_EMAIL, E2E_PASSWORD);
    await expect(page).toHaveURL(/\/builder$/);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/builder");
    await expect(page).toHaveURL(/\/sign-in/);
  });
});

test.describe("sign-up form", () => {
  test.beforeEach(async () => {
    await database().delete(users).where(eq(users.email, SIGNED_UP_EMAIL));
  });
  test.afterAll(async () => {
    await database().delete(users).where(eq(users.email, SIGNED_UP_EMAIL));
  });

  const fill = async (
    page: import("@playwright/test").Page,
    code: string,
    password = "signup-password-1234",
  ) => {
    await page.getByLabel("Email").fill(SIGNED_UP_EMAIL);
    await page.getByLabel("Password").fill(password);
    await page.getByLabel("Invite code").fill(code);
    await page.getByRole("button", { name: "Create account" }).click();
  };

  test("refuses a wrong invite code", async ({ page }) => {
    await page.goto("/sign-up");
    await fill(page, "not-the-invite-code");
    await expect(page.locator(".auth-error")).toHaveText(
      "That invite code is not valid.",
    );
    await expect(page).toHaveURL(/\/sign-up/);
  });

  test("creates an account with the right code and signs straight in", async ({
    page,
  }) => {
    const code = process.env.SIGNUP_CODE;
    expect(code, "SIGNUP_CODE must be set to test sign-up").toBeTruthy();
    await page.goto("/sign-up");
    await fill(page, code!);
    await expect(page).toHaveURL(/\/builder$/);
    await expect(page.getByText(SIGNED_UP_EMAIL)).toBeVisible();

    // A second attempt with the same email is reported, not crashed.
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/sign-up");
    await fill(page, code!);
    await expect(page.locator(".auth-error")).toHaveText(
      "That email is already registered.",
    );
  });
});
