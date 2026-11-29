import { test, expect, signInAs, unique, db } from "./fixtures";

const count = async (summary: string) => (await db()`select count(*)::int as n from work_items where summary = ${summary} and deleted_at is null`)[0].n as number;

test.describe("F02 capture work", () => {
  test.beforeEach(async ({ page }) => { await signInAs(page, "Priya Raman"); });

  test("F02-H1 inline create in the backlog", async ({ page, a11y }) => {
    const s = unique("Inline item ");
    await page.goto("/s/WEB/backlog");
    await a11y("S07 backlog");
    await page.getByRole("button", { name: "Create item in Backlog" }).click();
    await page.getByLabel("New item in Backlog").fill(s);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("list", { name: "Backlog" }).getByText(s)).toBeVisible();
    await page.reload();
    await expect(page.getByRole("list", { name: "Backlog" }).getByText(s)).toBeVisible();
  });

  test("F02-H2 global create with the c shortcut", async ({ page, a11y }) => {
    const s = unique("Shortcut item ");
    await page.goto("/s/WEB/backlog");
    await expect(page.getByRole("heading", { name: "Backlog", level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle"); // the shortcut is wired up on hydration
    await page.keyboard.press("c");
    const dlg = page.getByRole("dialog", { name: "Create work item" });
    await expect(dlg).toBeVisible();
    await a11y("S11 create dialog");
    await dlg.getByLabel("Summary").fill(s);
    await dlg.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText(/WEB-\d+ created/).first()).toBeVisible();
    expect(await count(s)).toBe(1);
  });

  test("F02-E1 empty summary is refused", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Create" }).first().click();
    const dlg = page.getByRole("dialog", { name: "Create work item" });
    await dlg.getByRole("button", { name: "Create", exact: true }).click();
    await expect(dlg.getByText("Write a summary.")).toBeVisible();
  });

  test("F02-E2 255 characters, HTML, emoji and accents are stored as text", async ({ page }) => {
    const hostile = `<img src=x onerror="window.__xss=1"> Ünïcødé 🐛 ${unique("")}`;
    const long = ("L" + unique("")).padEnd(255, "o");
    await page.goto("/s/WEB/backlog");
    await page.getByRole("button", { name: "Create item in Backlog" }).click();
    for (const s of [hostile, long]) {
      await page.getByLabel("New item in Backlog").fill(s);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("list", { name: "Backlog" }).getByText(s.slice(0, 40))).toBeVisible();
    }
    expect(await count(hostile)).toBe(1);
    expect(await count(long)).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await page.getByLabel("New item in Backlog").fill("x".repeat(300));
    await expect(page.getByLabel("New item in Backlog")).toHaveValue("x".repeat(255));
  });

  test("F02-E3 double click on Create makes one item", async ({ page }) => {
    const s = unique("Double ");
    await page.goto("/s/WEB/list");
    await page.getByRole("button", { name: "Create" }).first().click();
    const dlg = page.getByRole("dialog", { name: "Create work item" });
    await dlg.getByLabel("Summary").fill(s);
    await dlg.getByRole("button", { name: "Create", exact: true }).dblclick();
    await expect(page.getByText(/WEB-\d+ created/).first()).toBeVisible();
    await page.waitForTimeout(800);
    expect(await count(s)).toBe(1);
  });

  test("F02-E4 create another keeps the dialog open", async ({ page }) => {
    const a = unique("Another A "), b = unique("Another B ");
    await page.goto("/s/WEB/backlog");
    await page.getByRole("button", { name: "Create" }).first().click();
    const dlg = page.getByRole("dialog", { name: "Create work item" });
    await dlg.getByRole("checkbox", { name: "Create another" }).click();
    await dlg.getByLabel("Summary").fill(a);
    await dlg.getByRole("button", { name: "Create", exact: true }).click();
    await expect(dlg.getByLabel("Summary")).toHaveValue("");
    await expect(dlg.getByLabel("Summary")).toBeFocused();
    await dlg.getByLabel("Summary").fill(b);
    await dlg.getByRole("button", { name: "Create", exact: true }).click();
    await expect(dlg).toBeVisible();
    await expect.poll(async () => (await count(a)) + (await count(b))).toBe(2);
  });

  test("F02-E5 (BUG-001) dropdowns inside the Create dialog work with a mouse", async ({ page }) => {
    const s = unique("Mouse picked ");
    await page.goto("/s/WEB/backlog");
    await page.getByRole("button", { name: "Create" }).first().click();
    const dlg = page.getByRole("dialog", { name: "Create work item" });
    await dlg.getByRole("combobox", { name: "Work type" }).click();
    await page.getByRole("option", { name: "Bug" }).click({ timeout: 5000 });
    await dlg.getByRole("combobox", { name: "Assignee" }).click();
    await page.getByRole("option", { name: "Sam Okafor" }).click({ timeout: 5000 });
    await dlg.getByLabel("Summary").fill(s);
    await dlg.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText(/WEB-\d+ created/).first()).toBeVisible();
    const [row] = await db()`select t.name as type, p.display_name as who from work_items w join work_types t on t.id = w.type_id join profiles p on p.id = w.assignee_id where w.summary = ${s}`;
    expect(row).toEqual({ type: "Bug", who: "Sam Okafor" });
  });

  test("F02-E6 (BUG-002) quick-create keeps focus so you can type several in a row", async ({ page }) => {
    const a = unique("Row A "), b = unique("Row B ");
    await page.goto("/s/WEB/backlog");
    await page.getByRole("button", { name: "Create item in Backlog" }).click();
    const input = page.getByLabel("New item in Backlog");
    await input.fill(a); await input.press("Enter");
    await expect(page.getByRole("list", { name: "Backlog" }).getByText(a)).toBeVisible();
    await expect(input).toBeFocused();
    await page.keyboard.type(b); await page.keyboard.press("Enter");
    await expect(page.getByRole("list", { name: "Backlog" }).getByText(b)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Create item in Backlog" })).toBeVisible();
  });

  test("F02-N1 view-only guest has no create controls", async ({ page }) => {
    await page.context().clearCookies();
    await signInAs(page, "Kenji Mori");
    await page.goto("/s/WEB/backlog");
    await expect(page.getByText("View only").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Create item in/ })).toHaveCount(0);
  });
});
