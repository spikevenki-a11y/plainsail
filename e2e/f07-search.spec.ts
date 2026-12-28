import { test, expect, signInAs, signUpNew, unique, db } from "./fixtures";

test.describe("F07 find work", () => {
  test("F07-H3 project: narrows to one project, and the old space: name and /spaces link still work", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    for (const field of ["project", "space"]) {
      await page.goto("/search?q=" + encodeURIComponent(`${field}:MOB`));
      const keys = page.getByRole("table", { name: "Search results" }).locator("tbody tr");
      await expect(keys.first()).toBeVisible();
      for (const row of await keys.allInnerTexts()) expect(row).toMatch(/MOB-\d+/);
    }
    await page.goto("/spaces?new=1");
    await expect(page).toHaveURL(/\/projects/);
    await expect(page.getByRole("dialog", { name: "Create project" })).toBeVisible();
  });
  test("F07-H1 field query", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/search?q=" + encodeURIComponent('type:bug status:"to do"'));
    await expect(page.getByRole("status").filter({ hasText: /match/ })).toBeVisible();
    const rows = page.getByRole("table", { name: "Search results" }).getByRole("row");
    expect(await rows.count()).toBeGreaterThan(1);
    for (const lozenge of await page.getByRole("table", { name: "Search results" }).locator("tbody tr").allInnerTexts()) expect(lozenge).toMatch(/TO DO|To Do/i);
    await a11y("S13 results");
  });
  test("F07-H2 save a search, share it, and only the owner can delete it", async ({ page, browser, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/search?q=" + encodeURIComponent("type:bug"));
    await page.getByRole("button", { name: "Save this search" }).click();
    await page.getByLabel("Filter name").fill("All bugs");
    await page.getByRole("checkbox", { name: "Share with my team" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved “All bugs”").first()).toBeVisible();
    await page.goto("/search?q=" + encodeURIComponent("assignee:me"));
    await page.getByRole("button", { name: "Save this search" }).click();
    await page.getByLabel("Filter name").fill("Mine only");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("list", { name: "Saved filters" }).getByRole("link", { name: "Mine only" })).toBeVisible();
    await a11y("S13 with saved filters");
    // reuse in one click
    await page.getByRole("list", { name: "Saved filters" }).getByRole("link", { name: "All bugs" }).click();
    await expect(page).toHaveURL(/q=type%3Abug/);
    // teammate sees the shared one only, and can't delete it
    const sam = await (await browser.newContext()).newPage();
    await signInAs(sam, "Sam Okafor");
    await sam.goto("/search");
    const list = sam.getByRole("list", { name: "Saved filters" });
    await expect(list.getByRole("link", { name: /All bugs/ })).toBeVisible();
    await expect(list.getByRole("link", { name: /Mine only/ })).toHaveCount(0);
    await expect(sam.getByRole("button", { name: "Delete the filter All bugs" })).toHaveCount(0);
    // owner deletes
    await page.getByRole("button", { name: "Delete the filter Mine only" }).click();
    await expect(page.getByRole("list", { name: "Saved filters" }).getByRole("link", { name: "Mine only" })).toHaveCount(0);
  });
  test("F07-E5 a broken search can't be saved", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/search?q=colour:red");
    await expect(page.getByRole("button", { name: "Save this search" })).toHaveCount(0);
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
    await page.getByLabel("First project").fill("Lookups");
    await page.getByRole("button", { name: "Create team and project" }).click();
    await page.waitForURL(/\/backlog/);
    await page.goto("/search?q=checkout");
    await expect(page.getByRole("heading", { name: "No matching items" })).toBeVisible();
  });
});
