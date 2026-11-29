import { test, expect, signInAs, db } from "./fixtures";

test.describe("F18 single-key actions (fewer clicks)", () => {
  test("F18-H1 status, assign to me, priority and sprint from the keyboard", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog?item=WEB-12");
    const panel = page.getByRole("region", { name: "WEB-12 details" });
    await expect(panel).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.locator("body").press("s");
    await page.getByRole("option", { name: "In Progress" }).click();
    await expect(panel.getByRole("combobox", { name: "Status" })).toHaveText(/In Progress/);
    await page.locator("body").press("i");
    await expect(page.getByText("WEB-12 assigned to you").first()).toBeVisible();
    await expect(panel.getByRole("combobox", { name: "Assignee" })).toHaveText(/Priya Raman/);
    await page.locator("body").press("p");
    await page.keyboard.press("Home"); await page.keyboard.press("Enter"); // first option: Highest
    await expect(panel.getByRole("combobox", { name: "Priority" })).toHaveText(/Highest/);
    await page.locator("body").press("m");
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    const [r] = await db()`select st.name, w.priority, p.email from work_items w join statuses st on st.id = w.status_id left join profiles p on p.id = w.assignee_id join spaces s on s.id = w.space_id where s.key = 'WEB' and w.number = 12`;
    expect(r).toMatchObject({ name: "In Progress", priority: 1, email: "priya@acme.test" });
  });

  test("F18-E1 keys type normally in text fields, and viewers get nothing", async ({ page, browser }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-13");
    await page.waitForLoadState("networkidle");
    const box = page.getByRole("textbox", { name: "Add a comment" });
    await box.click();
    await page.keyboard.type("sapim");
    await expect(box).toHaveValue("sapim");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    const kenji = await (await browser.newContext()).newPage();
    await signInAs(kenji, "Kenji Mori");
    await kenji.goto("/browse/WEB-13");
    await kenji.waitForLoadState("networkidle");
    await kenji.locator("body").press("s");
    await kenji.locator("body").press("i");
    await expect(kenji.getByRole("listbox")).toHaveCount(0);
    await expect(kenji.getByText(/assigned to you/)).toHaveCount(0);
  });

  test("F18-H2 ? lists the shortcuts", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board");
    await page.waitForLoadState("networkidle");
    await page.locator("body").press("?");
    const dlg = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dlg.getByText("Assign to me")).toBeVisible();
    await a11y("shortcuts dialog");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    await expect(dlg).toBeVisible();
  });
});
