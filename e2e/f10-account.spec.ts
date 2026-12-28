import { test, expect, signInAs, signUpNew, unique, db } from "./fixtures";

test.describe("F10 account and auth", () => {
  test("F10-H1 profile changes persist", async ({ page, a11y }) => {
    await signInAs(page, "Ana Silva");
    await page.goto("/account");
    await a11y("account");
    await page.getByLabel("Name").fill("Ana S.");
    await page.getByLabel("Time zone").selectOption("America/Sao_Paulo");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Name")).toHaveValue("Ana S.");
    await expect(page.getByLabel("Time zone")).toHaveValue("America/Sao_Paulo");
  });
  test("F10-H2 sign out on every device", async ({ page }) => {
    await signInAs(page, "Lena Fischer");
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out on every device" }).click();
    await page.waitForURL(/\/login\?signedout=all/);
    await expect(page.getByText("You’re signed out on every device.")).toBeVisible();
    // signed-out visitors at / get the landing page; app pages still send them to sign in
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("keeps up with");
    await page.goto("/account");
    await page.waitForURL(/\/login/);
  });
  test("F10-H3 a solo user deletes their account", async ({ page }) => {
    const email = `${unique("bye")}@example.test`;
    await signUpNew(page, "Leaving Soon", email);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill(unique("Solo "));
    await page.getByLabel("First project").fill("Gone");
    await page.getByRole("button", { name: "Create team and project" }).click();
    await page.waitForURL(/\/backlog/);
    await page.goto("/account");
    const btn = page.getByRole("button", { name: "Delete my account" });
    await expect(btn).toBeDisabled();
    await page.getByLabel("Type DELETE to confirm").fill("DELETE");
    await btn.click();
    await page.waitForURL(/deleted=1/);
    const [{ n }] = await db()`select count(*)::int as n from profiles where email = ${email}`;
    expect(n).toBe(0);
  });
  test("F10-N1 sole owner with teammates can't delete", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/account");
    await page.getByLabel("Type DELETE to confirm").fill("DELETE");
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(page.getByText(/only owner of Acme Studio/)).toBeVisible();
  });
  test("F10-E1 no open redirect after sign-in", async ({ page }) => {
    await page.goto("/login?next=//evil.example/x");
    await page.getByLabel("Work email").fill("sam@acme.test");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL((u) => u.hostname === "localhost");
    expect(new URL(page.url()).hostname).toBe("localhost");
  });
});
