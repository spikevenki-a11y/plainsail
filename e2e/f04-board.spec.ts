import { test, expect, signInAs } from "./fixtures";

const col = (page: import("@playwright/test").Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });

test.describe("F04 work the board", () => {
  test("F04-H1 move a card with its menu, persists", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board");
    await a11y("S06 board");
    const card = col(page, "To Do").getByRole("article").filter({ hasText: "Remember the last used payment method" });
    await card.hover();
    await card.getByRole("button", { name: /^Move WEB-/ }).click();
    await page.getByRole("menuitem", { name: "In Review" }).click();
    await expect(col(page, "In Review").getByText("Remember the last used payment method")).toBeVisible();
    await page.reload();
    await expect(col(page, "In Review").getByText("Remember the last used payment method")).toBeVisible();
  });

  test("F04-H2 drag a card to Done with the mouse", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board");
    const card = col(page, "In Progress").getByRole("article").filter({ hasText: "Turn on two-step sign-in" });
    const target = col(page, "Done");
    const a = (await card.boundingBox())!, b = (await target.boundingBox())!;
    await page.mouse.move(a.x + 40, a.y + 20); await page.mouse.down();
    await page.mouse.move(a.x + 60, a.y + 30, { steps: 5 });
    await page.mouse.move(b.x + b.width / 2, b.y + 100, { steps: 15 });
    await page.mouse.up();
    await expect(col(page, "Done").getByText("Turn on two-step sign-in")).toBeVisible();
    await page.reload();
    await expect(col(page, "Done").getByText("Turn on two-step sign-in")).toBeVisible();
  });

  test("F04-E1 dragging is off while filters are on", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board");
    await page.getByRole("button", { name: "Only my items" }).click();
    const card = page.getByRole("article").first();
    await card.hover();
    await expect(card.getByRole("button", { name: /^Move WEB-/ })).toBeVisible(); // menu still works
    const before = await page.getByRole("article").count();
    const a = (await card.boundingBox())!;
    await page.mouse.move(a.x + 40, a.y + 20); await page.mouse.down();
    await page.mouse.move(a.x + 400, a.y + 40, { steps: 10 }); await page.mouse.up();
    await expect(page.getByRole("article")).toHaveCount(before);
  });

  test("F04-E2 offline move rolls back with a message", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board");
    const card = col(page, "To Do").getByRole("article").first();
    const text = (await card.innerText()).split("\n")[0];
    await page.context().setOffline(true);
    await card.hover();
    await card.getByRole("button", { name: /^Move WEB-/ }).click();
    await page.getByRole("menuitem", { name: "In Progress" }).click();
    await expect(page.getByText(/Couldn’t move|Couldn't move|connection/i).first()).toBeVisible();
    await expect(col(page, "To Do").getByText(text)).toBeVisible();
    await page.context().setOffline(false);
  });

  test("F04-E3 scrum project without a running sprint", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/OPS/board");
    await expect(page.getByRole("heading", { name: "No sprint is running" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to the backlog" })).toBeVisible();
  });

  test("F04-E4 kanban board has no sprint controls", async ({ page, a11y }) => {
    await signInAs(page, "Sam Okafor");
    await page.goto("/s/MOB/board");
    await expect(page.getByRole("heading", { name: "Board", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Complete sprint" })).toHaveCount(0);
    await a11y("S06 kanban");
  });

  test("F04-E5 board at 390px scrolls inside the board only", async ({ page, a11y }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await a11y("S06 board 390px");
  });

  test("F04-E6 filter the board by work type", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board");
    await expect(page.getByRole("article").first()).toBeVisible();
    const all = await page.getByRole("article").count();
    await page.getByRole("button", { name: "Filter by type" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Bug" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /Filter by type, 1 selected/ })).toBeVisible();
    const bugs = page.getByRole("article");
    await expect.poll(() => bugs.count()).toBeLessThan(all);
    for (const t of await bugs.getByRole("img", { name: /^(Bug|Story|Task|Sub-task)$/ }).all()) await expect(t).toHaveAttribute("aria-label", "Bug");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByRole("article")).toHaveCount(all);
  });

  test("F04-N1 viewer can't move cards", async ({ page }) => {
    await signInAs(page, "Kenji Mori");
    await page.goto("/s/WEB/board");
    const card = page.getByRole("article").first();
    await card.hover();
    await expect(card.getByRole("button", { name: /^Move WEB-/ })).toHaveCount(0);
  });
});
