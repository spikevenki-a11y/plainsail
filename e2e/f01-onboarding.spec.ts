import { test, expect, signUpNew, unique, db } from "./fixtures";

test.describe("F01 new team gets started", () => {
  test("F01-H1 sign up → onboarding → empty backlog", async ({ page, a11y }) => {
    await signUpNew(page, "Rosa Delgado", `${unique("rosa")}@example.test`);
    await page.waitForURL(/onboarding/);
    await a11y("S02 onboarding");
    await page.getByLabel("Team name").fill("Delgado Design");
    await page.getByLabel("First project").fill("Client Projects");
    await expect(page.getByLabel("Key")).toHaveValue("CP");
    await page.getByRole("button", { name: "Create team and project" }).click();
    await page.waitForURL(/\/s\/CP\/backlog/);
    await expect(page.getByText("The backlog is empty")).toBeVisible();
    await a11y("S07 empty backlog");
  });

  test("F01-E1 accents and emoji in names", async ({ page }) => {
    await signUpNew(page, "Zoë Ñúñez", `${unique("zoe")}@example.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill("Café Équipe 🚀");
    await page.getByLabel("First project").fill("Données Clients");
    const key = await page.getByLabel("Key").inputValue();
    expect(key).toMatch(/^[A-Z][A-Z0-9]{1,9}$/);
    await page.getByRole("button", { name: "Create team and project" }).click();
    await page.waitForURL(/\/backlog/);
    await expect(page.getByRole("navigation", { name: /Données Clients project/ })).toBeVisible();
    const [org] = await db()`select name from orgs where name = ${"Café Équipe 🚀"}`;
    expect(org?.name).toBe("Café Équipe 🚀");
  });

  test("F01-E2 very long team name is capped at 80", async ({ page }) => {
    await signUpNew(page, "Long Name", `${unique("long")}@example.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill("x".repeat(100));
    await expect(page.getByLabel("Team name")).toHaveValue("x".repeat(80));
  });

  test("F01-E3 invalid key shows an error and blocks submit", async ({ page }) => {
    await signUpNew(page, "Key Tester", `${unique("key")}@example.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill("Keys");
    await page.getByLabel("First project").fill("Things");
    await page.getByLabel("Key").fill("1AB");
    await expect(page.getByText("Use 2–10 letters or digits, starting with a letter.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create team and project" })).toBeDisabled();
  });

  test("F01-E4 double click on submit creates one team", async ({ page }) => {
    const team = unique("Twice ");
    await signUpNew(page, "Double Click", `${unique("dbl")}@example.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill(team);
    await page.getByLabel("First project").fill("Double");
    await page.getByRole("button", { name: "Create team and project" }).dblclick();
    await page.waitForURL(/\/backlog/);
    const [{ n }] = await db()`select count(*)::int as n from orgs where name = ${team}`;
    expect(n).toBe(1);
  });

  test("F01-E5 onboarding fits a 390px phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signUpNew(page, "Phone User", `${unique("phone")}@example.test`);
    await page.waitForURL(/onboarding/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.getByRole("button", { name: "Create team and project" })).toBeVisible();
  });

  test("F01-E6 keyboard only", async ({ page }) => {
    await signUpNew(page, "Keys Only", `${unique("kb")}@example.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").focus();
    await page.keyboard.type("Keyboard Co");
    await page.keyboard.press("Tab"); // Scrum radio
    await page.keyboard.press("ArrowDown"); // Kanban
    await page.keyboard.press("Tab");
    await page.keyboard.type("Flow Work");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/s\/FW\/board/);
  });

  test("F01-N1 signing up twice with one email is refused", async ({ page }) => {
    const email = `${unique("again")}@example.test`;
    await signUpNew(page, "First Time", email);
    await page.waitForURL(/onboarding/);
    await page.context().clearCookies();
    await signUpNew(page, "Second Time", email);
    await expect(page.getByText(/already exists/)).toBeVisible();
    const [{ n }] = await db()`select count(*)::int as n from profiles where email = ${email}`;
    expect(n).toBe(1);
  });

  test("F01-N2 signed-out visitor is sent to sign in", async ({ page }) => {
    await page.goto("/s/WEB/board");
    await page.waitForURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });
});
