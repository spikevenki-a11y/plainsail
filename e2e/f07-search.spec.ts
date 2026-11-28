import { test, expect, signInAs, signUpNew, unique, db } from "./fixtures";

test.describe("F07 find work", () => {
  test("F07-H1 field query", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/search?q=" + encodeURIComponent('type:bug status:"to do"'));
    await expect(page.getByRole("status").filter({ hasText: /match/ })).toBeVisible();
    const rows = page.getByRole("table", { name: "Search results" }).getByRole("row");
    expect(await rows.count()).toBeGreaterThan(1);
    for (const lozenge of await page.getByRole("table", { name: "Search results" }).locator("tbody tr").allInnerTexts()) expect(lozenge).toMatch(/TO DO|To Do/i);
    await a11y("S13 results");
  });
  test("F07-E1 unknown field", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/search?q=colour:red");
    await expect(page.getByRole("alert").filter({ hasText: "Unknown field “colour”" })).toBeVisible();
  });
  test("F07-E2 no results", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/search?q=zzzzqqq");
    await expect(page.getByRole("heading", { name: "No matching items" })).toBeVisible();
    await a11y("S13 empty");
  });
  test("F07-E3 hostile input is just text", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    for (const q of ["'; drop table work_items; --", "%_\\", "label:\"a'b\"", "a:b:c", "(((", "assignee:%"]) {
      await page.goto("/search?q=" + encodeURIComponent(q));
      await expect(page.getByRole("heading", { name: "Search work" })).toBeVisible();
    }
    const [{ n }] = await db()`select count(*)::int as n from work_items`;
    expect(n).toBeGreaterThan(20);
  });
  test("F07-E4 another team's items never show up", async ({ page }) => {
    await signUpNew(page, "Searcher", `${unique("srch")}@other.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill("Search Co");
    await page.getByLabel("First space").fill("Lookups");
    await page.getByRole("button", { name: "Create team and space" }).click();
    await page.waitForURL(/\/backlog/);
    await page.goto("/search?q=checkout");
    await expect(page.getByRole("heading", { name: "No matching items" })).toBeVisible();
  });
});
