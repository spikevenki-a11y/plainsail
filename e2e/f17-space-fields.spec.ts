import { test, expect, signInAs, db } from "./fixtures";

const webFields = (f: object) => db()`update spaces set fields = ${db().json(f as never)} where key = 'WEB'`;

test.describe("F17 simple by default: fields, cards, defaults (S19)", () => {
  test("F17-H1 turning a field off hides it, but not where an item already has a value", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/settings");
    await a11y("S19 with fields, cards and defaults");
    await page.getByRole("checkbox", { name: "Due date" }).first().click();
    await expect(page.getByText("Due date turned off").first()).toBeVisible();
    await page.getByRole("checkbox", { name: "Labels" }).first().click();
    await expect(page.getByText("Labels turned off").first()).toBeVisible();
    const [withLabels] = await db()`select s.key || '-' || w.number as key from work_items w join spaces s on s.id = w.space_id where s.key = 'WEB' and cardinality(w.labels) > 0 and w.due_date is null limit 1`;
    const [bare] = await db()`select s.key || '-' || w.number as key from work_items w join spaces s on s.id = w.space_id where s.key = 'WEB' and cardinality(w.labels) = 0 and w.due_date is null and w.deleted_at is null limit 1`;
    await page.goto(`/browse/${bare.key}`);
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByText("Story points")).toBeVisible();
    await expect(details.getByText("Labels")).toHaveCount(0);
    await expect(details.getByText("Due date")).toHaveCount(0);
    await page.goto(`/browse/${withLabels.key}`);
    await expect(details.getByText("Labels")).toBeVisible();
    await webFields({ points: true, labels: true, dueDate: true });
  });

  test("F17-H2 choose what cards show", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await db()`update work_items set due_date = '2020-01-15' where number = 10 and space_id = (select id from spaces where key = 'WEB')`;
    await page.goto("/s/WEB/settings");
    const cards = page.getByRole("region", { name: "Board cards" });
    await cards.getByRole("checkbox", { name: "Assignee" }).click();
    await expect(page.getByText("Cards hide assignee").first()).toBeVisible();
    await cards.getByRole("checkbox", { name: "Due date" }).click();
    await expect(page.getByText("Cards show due date").first()).toBeVisible();
    await page.goto("/s/WEB/board");
    const card = page.getByRole("article").filter({ hasText: "WEB-10" });
    await expect(card.getByText(/Overdue · Jan 15/)).toBeVisible();
    await expect(page.getByRole("article").first().getByRole("img", { name: /Unassigned|Lena|Sam|Priya/ })).toHaveCount(0);
    await db()`update spaces set card_fields = '{epic,labels,priority,points,assignee}' where key = 'WEB'`;
    await db()`update work_items set due_date = null where number = 10 and space_id = (select id from spaces where key = 'WEB')`;
  });

  test("F17-H3 defaults per work type fill the create dialog and quick create", async ({ page, browser }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/settings");
    const defaults = page.getByRole("region", { name: "Defaults for new items" });
    await defaults.getByText("Bug", { exact: true }).click();
    const form = page.getByRole("form", { name: "Defaults for Bug" });
    await form.getByRole("combobox", { name: "Default assignee for Bug" }).click();
    await page.getByRole("option", { name: "Whoever creates it" }).click();
    await form.getByRole("combobox", { name: "Default priority for Bug" }).click();
    await page.getByRole("option", { name: "High", exact: true }).click();
    await form.getByLabel("Labels").fill("triage");
    await form.getByLabel("Description template").fill("Steps to reproduce:");
    await form.getByRole("button", { name: "Save defaults" }).click();
    await expect(page.getByText("Defaults saved for Bug").first()).toBeVisible();
    await expect(defaults.getByText(/Starts assigned to whoever creates it, high priority, labels triage, a description template/)).toBeVisible();

    const sam = await (await browser.newContext()).newPage();
    await signInAs(sam, "Sam Okafor");
    await sam.goto("/s/WEB/backlog");
    await sam.waitForLoadState("networkidle");
    await sam.keyboard.press("c");
    const dlg = sam.getByRole("dialog", { name: "Create work item" });
    await dlg.getByRole("combobox", { name: "Work type" }).click();
    await sam.getByRole("option", { name: "Bug" }).click();
    await expect(dlg.getByRole("combobox", { name: "Priority" })).toHaveText(/High/);
    await expect(dlg.getByRole("combobox", { name: "Assignee" })).toHaveText(/Sam Okafor/);
    await expect(dlg.getByLabel("Description")).toHaveValue("Steps to reproduce:");
    await dlg.getByLabel("Summary").fill("Checkout button does nothing");
    await dlg.getByRole("button", { name: "Create", exact: true }).click();
    await expect(sam.getByText(/WEB-\d+ created/).first()).toBeVisible();
    const [row] = await db()`select priority, labels, assignee_id = (select id from profiles where email = 'sam@acme.test') as mine, description_text from work_items where summary = 'Checkout button does nothing'`;
    expect(row).toMatchObject({ priority: 2, labels: ["triage"], mine: true, description_text: "Steps to reproduce:" });
    await db()`update work_types set defaults = '{}' where name = 'Bug'`;
  });

  test("F17-N1 members see the settings read-only", async ({ page }) => {
    await signInAs(page, "Lena Fischer");
    await page.goto("/s/WEB/settings");
    await expect(page.getByRole("checkbox", { name: "Story points" }).first()).toBeDisabled();
    await expect(page.getByRole("region", { name: "Board cards" }).getByRole("checkbox", { name: "Epic" })).toBeDisabled();
    await page.getByRole("region", { name: "Defaults for new items" }).getByText("Task", { exact: true }).click();
    await expect(page.getByRole("button", { name: "Save defaults" })).toHaveCount(0);
  });

  test("F17-E1 (BUG-018) switching type keeps what the person already picked", async ({ page }) => {
    await db()`update work_types set defaults = '{"priority":2}' where name = 'Bug' and space_id = (select id from spaces where key = 'WEB')`;
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog");
    await page.waitForLoadState("networkidle");
    await page.locator("body").press("c");
    const dlg = page.getByRole("dialog", { name: "Create work item" });
    await dlg.getByRole("combobox", { name: "Priority" }).click();
    await page.getByRole("option", { name: "Lowest" }).click();
    await dlg.getByRole("combobox", { name: "Work type" }).click();
    await page.getByRole("option", { name: "Bug" }).click();
    await expect(dlg.getByRole("combobox", { name: "Priority" })).toHaveText(/Lowest/);
    await page.keyboard.press("Escape");
    await db()`update work_types set defaults = '{}' where name = 'Bug'`;
  });

  test("F17-E2 (BUG-021) List hides the Points column when points are off and nothing has points", async ({ page }) => {
    await db()`update spaces set fields = '{"points": false, "labels": false, "dueDate": false}' where key = 'MOB'`;
    await db()`update work_items set points = null where space_id = (select id from spaces where key = 'MOB')`;
    await signInAs(page, "Priya Raman");
    await page.goto("/s/MOB/list");
    await expect(page.getByRole("columnheader", { name: "Summary" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Points" })).toHaveCount(0);
    await page.goto("/s/WEB/list");
    await expect(page.getByRole("columnheader", { name: "Points" })).toBeVisible();
    await db()`update spaces set fields = '{"points": true, "labels": true, "dueDate": true}' where key = 'MOB'`;
  });
});
