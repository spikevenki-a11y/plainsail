import { test, expect, signInAs, signUpNew, unique, db } from "./fixtures";

test.describe("F05 update an item", () => {
  test("F05-H1 edit fields in the panel; history records them", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog?item=WEB-10");
    const panel = page.getByRole("region", { name: "WEB-10 details" });
    await expect(panel).toBeVisible();
    await a11y("S10 panel");
    await panel.getByRole("button", { name: /^Summary:/ }).click();
    await panel.getByRole("textbox", { name: "Summary" }).fill("Remember the last payment method per person");
    await panel.getByRole("textbox", { name: "Summary" }).press("Enter");
    await expect(panel.getByRole("button", { name: /^Summary: Remember the last payment method per person/ })).toBeVisible();
    await panel.getByRole("button", { name: "Add a description…" }).click();
    await panel.getByRole("textbox", { name: "Description" }).pressSequentially("Line one");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Line two");
    await page.keyboard.press("Control+Enter");
    await expect(panel.getByText("Line two")).toBeVisible();
    await panel.getByRole("combobox", { name: "Assignee" }).click();
    await page.getByRole("option", { name: "Lena Fischer" }).click();
    await expect(panel.getByRole("combobox", { name: "Assignee" })).toHaveText(/Lena Fischer/);
    await panel.getByRole("combobox", { name: "Priority" }).click();
    await page.getByRole("option", { name: "Highest" }).click();
    await panel.getByRole("button", { name: /^Story points:/ }).click();
    await panel.getByRole("textbox", { name: "Story points" }).fill("8");
    await panel.getByRole("textbox", { name: "Story points" }).press("Enter");
    await panel.getByRole("button", { name: /^Labels:/ }).click();
    await panel.getByRole("textbox", { name: "Labels" }).fill("payments, ux");
    await panel.getByRole("textbox", { name: "Labels" }).press("Enter");
    await panel.getByLabel("Due date").fill("2026-12-24");
    await expect.poll(async () => (await db()`select due_date::text as d from work_items w join spaces s on s.id = w.space_id where s.key = 'WEB' and w.number = 10`)[0].d).toBe("2026-12-24");
    await page.reload();
    const p2 = page.getByRole("region", { name: "WEB-10 details" });
    await expect(p2.getByRole("button", { name: /^Story points: 8/ })).toBeVisible();
    await expect(p2.getByRole("button", { name: /^Labels: payments, ux/ })).toBeVisible();
    await expect(p2.getByLabel("Due date")).toHaveValue("2026-12-24");
    await p2.getByRole("tab", { name: "History" }).click();
    for (const f of ["summary", "assignee", "priority", "story points", "due date"]) await expect(p2.getByText(new RegExp(`changed\\s+${f}`)).first()).toBeVisible();
  });

  test("F05-H2 a mention notifies the other person", async ({ page, browser }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-13");
    await page.getByLabel("Add a comment").fill("Can you pick this up? @Lena");
    await page.getByRole("option", { name: "Lena Fischer" }).click();
    await page.getByRole("button", { name: "Save comment" }).click();
    await expect(page.getByText("Can you pick this up?")).toBeVisible();
    const lena = await (await browser.newContext()).newPage();
    await signInAs(lena, "Lena Fischer");
    await lena.getByRole("button", { name: /Notifications, \d+ unread/ }).click();
    await expect(lena.getByText("mentioned you on WEB-13")).toBeVisible();
  });

  test("F05-E1 two tabs: the stale tab is told, the first edit is kept", async ({ page, context }) => {
    await signInAs(page, "Priya Raman");
    const b = await context.newPage();
    await page.goto("/browse/WEB-12"); await b.goto("/browse/WEB-12");
    await page.getByRole("button", { name: /^Summary:/ }).click();
    await page.getByRole("textbox", { name: "Summary" }).fill("Session expires while typing (tab A)");
    await page.getByRole("textbox", { name: "Summary" }).press("Enter");
    await expect(page.getByRole("button", { name: /tab A/ })).toBeVisible();
    await b.getByRole("button", { name: /^Summary:/ }).click();
    await b.getByRole("textbox", { name: "Summary" }).fill("Session expires while typing (tab B)");
    await b.getByRole("textbox", { name: "Summary" }).press("Enter");
    await expect(b.getByText(/Someone else just changed this item/)).toBeVisible();
    const [{ summary }] = await db()`select summary from work_items w join spaces s on s.id = w.space_id where s.key = 'WEB' and w.number = 12`;
    expect(summary).toBe("Session expires while typing (tab A)");
  });

  test("F05-E7 rich text: markdown shortcuts and toolbar survive a reload", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-14");
    await page.getByRole("button", { name: "Add a description…" }).click();
    const ed = page.getByRole("textbox", { name: "Description" });
    await expect(ed).toBeFocused();
    await a11y("S10 rich-text editor");
    await page.keyboard.type("## Steps to check");
    await page.keyboard.press("Enter");
    await page.keyboard.type("- open the help centre");
    await page.keyboard.press("Enter");
    await page.keyboard.type("search for refunds");
    await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Bold" }).click();
    await page.keyboard.type("Must not crash");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator(".rich-text").first().getByRole("heading", { name: "Steps to check" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.reload();
    const view = page.locator(".rich-text").first();
    await expect(view.getByRole("heading", { name: "Steps to check" })).toBeVisible();
    await expect(view.getByRole("listitem")).toHaveCount(2);
    await expect(view.locator("strong", { hasText: "Must not crash" })).toBeVisible();
    // search still finds words inside the rich text
    await page.goto("/search?q=refunds");
    await expect(page.getByRole("link", { name: /Group help articles by topic/ })).toBeVisible();
  });

  test("F05-E8 rich text: a javascript: link is refused", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-18");
    await page.getByRole("button", { name: "Add a description…" }).click();
    await expect(page.getByRole("textbox", { name: "Description" })).toBeFocused(); // the editor loads on demand
    await page.keyboard.type("click me");
    await page.keyboard.press("Shift+Home");
    await page.getByRole("button", { name: "Link", exact: true }).click();
    await page.getByLabel("Link address").fill("javascript:alert(document.cookie)");
    await page.getByRole("button", { name: "Apply" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await page.reload();
    const links = page.locator(".rich-text a");
    for (const a of await links.all()) expect(await a.getAttribute("href")).not.toMatch(/^javascript:/i);
  });

  test("F05-E2 Esc cancels an edit", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-15");
    const before = await page.getByRole("button", { name: /^Summary:/ }).innerText();
    await page.getByRole("button", { name: /^Summary:/ }).click();
    await page.getByRole("textbox", { name: "Summary" }).fill("Should not be saved");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /^Summary:/ })).toHaveText(before);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Summary:/ })).toHaveText(before);
  });

  test("F05-E3 refresh keeps the panel on the same item; E4 Back closes it", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog");
    await page.getByRole("link", { name: /Pay button hides/ }).first().click();
    await expect(page.getByRole("region", { name: "WEB-7 details" })).toBeVisible();
    await expect(page).toHaveURL(/item=WEB-7/); // the panel shows a preview before the address bar updates
    await page.reload();
    await expect(page.getByRole("region", { name: "WEB-7 details" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/s\/WEB\/backlog$/);
    await expect(page.getByRole("region", { name: "WEB-7 details" })).toHaveCount(0);
  });

  test("F05-E5 points must be a number", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-16");
    await page.getByRole("button", { name: /^Story points:/ }).click();
    await page.getByRole("textbox", { name: "Story points" }).fill("abc");
    await page.getByRole("textbox", { name: "Story points" }).press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: "Points must be a number." })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Story points" })).toBeVisible();
  });

  test("F05-E6 expired session gets a clear message", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-17");
    await page.context().clearCookies();
    await page.getByRole("combobox", { name: "Priority" }).click();
    await page.getByRole("option", { name: "Low", exact: true }).click();
    await expect(page.getByText("Your session ended. Sign in again.").first()).toBeVisible();
  });

  test("F05-N1 deleted item: link says not found, Undo restores", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog");
    await page.getByRole("button", { name: "Create item in Backlog" }).click();
    const s = unique("Delete me ");
    await page.getByLabel("New item in Backlog").fill(s);
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: s }).click();
    const key = (await page.getByRole("region", { name: /details/ }).getAttribute("aria-label"))!.replace(" details", "");
    const del = async () => {
      await page.getByRole("region", { name: `${key} details` }).getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await expect(page.getByText(`${key} deleted`).first()).toBeVisible();
    };
    await del();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("list", { name: "Backlog" }).getByText(s)).toBeVisible();
    await page.goto(`/s/WEB/backlog?item=${key}`);
    await del();
    await page.goto(`/browse/${key}`);
    await expect(page.getByText(`${key} doesn't exist`)).toBeVisible();
    await page.goto("/s/WEB/backlog");
    await expect(page.getByText(s)).toHaveCount(0);
  });

  test("F05-N2 viewer sees fields locked and no comment box", async ({ page }) => {
    await signInAs(page, "Kenji Mori");
    await page.goto("/browse/WEB-7");
    await expect(page.getByRole("combobox", { name: "Status" })).toBeDisabled();
    await expect(page.getByLabel("Add a comment")).toHaveCount(0);
    await expect(page.getByText("You have view-only access to this project.")).toBeVisible();
  });

  test("F05-N3 another team can't open an Acme item", async ({ page }) => {
    await signUpNew(page, "Outsider", `${unique("out")}@other.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill("Other Co");
    await page.getByLabel("First project").fill("Elsewhere");
    await page.getByRole("button", { name: "Create team and project" }).click();
    await page.waitForURL(/\/backlog/);
    await page.goto("/browse/WEB-4");
    await expect(page.getByText("WEB-4 doesn't exist")).toBeVisible();
    await expect(page.getByText("Let people reset their password")).toHaveCount(0);
    await page.goto("/s/WEB/board");
    await expect(page.getByText("We couldn’t find that page")).toBeVisible();
  });

  test("F05-E9 markdown source mode: write markdown, see it rendered, mode is remembered", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-16");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Add a description…" }).click();
    await page.getByRole("button", { name: "Markdown" }).click();
    const src = page.getByRole("textbox", { name: "Description (markdown)" });
    await expect(src).toBeFocused();
    await a11y("S10 markdown mode");
    await src.fill("## Plan\n\n- measure first\n- then fix\n\nSee [the guide](https://example.com/guide) and **ship it**.");
    await page.getByRole("button", { name: "Save" }).click();
    const view = page.locator(".rich-text").first();
    await expect(view.getByRole("heading", { name: "Plan" })).toBeVisible();
    await expect(view.getByRole("listitem")).toHaveCount(2);
    await expect(view.getByRole("link", { name: "the guide" })).toHaveAttribute("href", "https://example.com/guide");
    await expect(view.locator("strong", { hasText: "ship it" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.reload();
    await page.getByRole("region", { name: "Description" }).getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Description (markdown)" })).toHaveValue(/^## Plan/);
    await page.getByRole("button", { name: "Markdown" }).click(); // back to rich, and remembered
    await expect(page.getByRole("textbox", { name: "Description" }).getByRole("heading", { name: "Plan" })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("F05-E10 markdown mode can't sneak in a javascript: link", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-17");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Add a description…" }).click();
    await page.getByRole("button", { name: "Markdown" }).click();
    await page.getByRole("textbox", { name: "Description (markdown)" }).fill("[click](javascript:alert(document.cookie)) <img src=x onerror=alert(1)>");
    await page.getByRole("button", { name: "Save" }).click();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".rich-text a[href^='javascript']")).toHaveCount(0);
    await expect(page.locator("img[src='x']")).toHaveCount(0);
    await page.evaluate(() => localStorage.removeItem("editor-mode"));
  });

  test("F05-E11 (BUG-017) markdown the editor can't keep is flagged, not silently dropped", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-19");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Add a description…" }).click();
    await page.getByRole("button", { name: "Markdown" }).click();
    await page.getByRole("textbox", { name: "Description (markdown)" }).fill("Sizes below.\n\n| name | size |\n|---|---|\n| alpha | 2 |");
    await page.getByRole("button", { name: "Save" }).click();
    const warn = page.getByRole("alert").filter({ hasText: /can.t be kept/ });
    await expect(warn).toContainText("alpha");
    await expect(page.getByRole("textbox", { name: "Description (markdown)" })).toBeVisible(); // still editing, nothing saved
    await warn.getByRole("button", { name: "Keep editing" }).click();
    await page.getByRole("textbox", { name: "Description (markdown)" }).fill("Sizes below.\n\n- alpha: 2");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator(".rich-text").first().getByText("alpha: 2")).toBeVisible();
    await page.evaluate(() => localStorage.removeItem("editor-mode"));
  });
});
