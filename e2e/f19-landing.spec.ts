import { test, expect, signInAs } from "./fixtures";

test.describe("F19 landing page", () => {
  test("F19-H1 signed-out visitors see the landing page at / and can start", async ({ page, a11y }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "The tracker that keeps up with your team." })).toBeVisible();
    await expect(page).toHaveTitle(/^Plainsail: /);
    await a11y("landing");
    await page.getByRole("link", { name: "See pricing" }).click();
    await expect(page.getByRole("heading", { name: "Simple pricing, per person" })).toBeInViewport();
    await page.getByText("What happens when the trial ends?").click();
    await expect(page.getByText(/never charge without a card/)).toBeVisible();
    await page.getByRole("banner").getByRole("link", { name: "Start free" }).click();
    await page.waitForURL(/\/(signup|login)/);
  });

  test("F19-H2 signed-in people still get the app at /", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Your projects" })).toBeVisible();
  });

  test("F19-E1 landing at 390px: no sideways scroll, no axe violations", async ({ page, a11y }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/welcome");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await a11y("landing at 390");
  });
});

test("health check reports the database is reachable", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
