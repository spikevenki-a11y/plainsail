import { test, expect, signInAs, db } from "./fixtures";

test.describe("F14 reports (S16)", () => {
  test("F14-H1 running sprint: tiles, burndown, report lists, velocity", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/reports");
    await expect(page.getByRole("heading", { name: "WEB Sprint 2", level: 2 })).toBeVisible();
    await expect(page.getByText("Committed at start").first()).toBeVisible();
    await expect(page.getByRole("img", { name: /WEB Sprint 2 burndown: \d+(\.\d)? points remaining/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Completed/ })).toBeVisible();
    await expect(page.getByRole("group", { name: /Velocity over 1 finished sprint/ })).toBeVisible();
    await a11y("S16 reports");
  });
  test("F14-H2 keyboard reads the burndown day by day", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/reports");
    const chart = page.getByRole("img", { name: /burndown/ });
    await chart.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("status").filter({ hasText: /points remaining|Not reached yet/ })).toBeVisible();
    await page.getByRole("button", { name: "Show as a table" }).first().click();
    await expect(page.getByRole("table", { name: /burndown/ }).getByRole("row")).toHaveCount(16); // header + 15 days
  });
  test("F14-H3 switch to a finished sprint", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/reports");
    await page.getByRole("combobox", { name: "Sprint" }).click();
    await page.getByRole("option", { name: "WEB Sprint 1" }).click();
    await expect(page.getByRole("heading", { name: "WEB Sprint 1", level: 2 })).toBeVisible();
    await expect(page.getByText(/· finished/)).toBeVisible();
  });
  test("F14-E1 kanban and no-sprint projects explain themselves", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/MOB/reports");
    await expect(page.getByRole("heading", { name: "Sprint reports are for scrum projects" })).toBeVisible();
    await page.goto("/s/OPS/reports");
    await expect(page.getByRole("heading", { name: "No sprint has started yet" })).toBeVisible();
  });
  test("F14-E2 reports fit a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/reports");
    await expect(page.getByRole("heading", { name: "Burndown" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

// The guard fixture fails these on a hydration error (React #418), which is what mismatched dates cause.
for (const [locale, timezoneId] of [["en-IN", "Pacific/Auckland"], ["de-DE", "America/Los_Angeles"]]) {
  test.describe(`F14 dates for a ${locale} browser in ${timezoneId}`, () => {
    test.use({ locale, timezoneId });
    test("F14-H4 backlog and reports show sprint dates in the browser's time zone", async ({ page }) => {
      const [s] = await db()<{ start_at: Date; end_at: Date }[]>`select s.start_at, s.end_at from sprints s where s.name = 'WEB Sprint 2'`;
      const day = (d: Date, year?: "numeric") => d.toLocaleDateString("en", { day: "numeric", month: "short", year, timeZone: timezoneId });
      await signInAs(page, "Priya Raman");
      await page.goto("/s/WEB/reports");
      await expect(page.getByText(`${day(s.start_at, "numeric")} – ${day(s.end_at, "numeric")} · running`)).toBeVisible();
      await page.goto("/s/WEB/backlog");
      await expect(page.getByText(`${day(s.start_at)} – ${day(s.end_at)}`)).toBeVisible();
      await page.waitForLoadState("networkidle");
    });
  });
}
