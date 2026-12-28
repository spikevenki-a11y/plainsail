import { test, expect, signInAs, signUpNew, unique } from "./fixtures";

test.describe("F03 plan a sprint", () => {
  test("F03-H1 move to a sprint with the row menu, persists", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog");
    const row = page.getByRole("list", { name: "Backlog" }).getByRole("listitem").first();
    const key = (await row.locator(".font-mono").first().innerText()).trim();
    await row.getByRole("button", { name: `More actions for ${key}` }).click();
    await page.getByRole("menuitem", { name: "To WEB Sprint 3" }).click();
    await expect(page.getByRole("list", { name: "WEB Sprint 3" }).getByText(key, { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("list", { name: "WEB Sprint 3" }).getByText(key, { exact: true })).toBeVisible();
  });

  test("F03-H2 keyboard drag reorders and persists", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog");
    const list = page.getByRole("list", { name: "Backlog" });
    const keys = async () => (await list.locator("li .font-mono").allInnerTexts()).map((s) => s.trim());
    await expect(list.getByRole("listitem").first()).toBeVisible();
    const before = await keys();
    await list.getByRole("button", { name: `Move ${before[0]}` }).focus();
    await page.keyboard.press("Space"); await page.waitForTimeout(200);
    await page.keyboard.press("ArrowDown"); await page.waitForTimeout(200);
    await page.keyboard.press("Space");
    await expect.poll(keys).toEqual([before[1], before[0], ...before.slice(2)]);
    await page.waitForTimeout(500);
    await page.reload();
    await expect.poll(keys).toEqual([before[1], before[0], ...before.slice(2)]);
  });

  test("F03-H3 + E2 + E3 start a sprint in a new project", async ({ page, a11y }) => {
    await signUpNew(page, "Sprint Starter", `${unique("ss")}@example.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill("Sprinters");
    await page.getByLabel("First project").fill("Race Track");
    await page.getByRole("button", { name: "Create team and project" }).click();
    await page.waitForURL(/\/s\/RT\/backlog/);
    // E3: empty sprint can't start
    await expect(page.getByRole("button", { name: "Start sprint" })).toBeDisabled();
    await page.getByRole("button", { name: "Create item in RT Sprint 1" }).click();
    await page.getByLabel("New item in RT Sprint 1").fill("First lap");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("list", { name: "RT Sprint 1" }).getByText("First lap")).toBeVisible();
    await page.getByRole("button", { name: "Start sprint" }).click();
    const dlg = page.getByRole("dialog", { name: /Start RT Sprint 1/ });
    await a11y("S08 start sprint");
    // E2: end before start
    await dlg.getByLabel("End date").fill("2020-01-01");
    await expect(dlg.getByText("The end date must be after the start date.")).toBeVisible();
    await expect(dlg.getByRole("button", { name: "Start sprint" })).toBeDisabled();
    await dlg.getByRole("combobox", { name: "Duration" }).click();
    await page.getByRole("option", { name: "1 week" }).click();
    await dlg.getByLabel("Sprint goal").fill("Finish the first lap");
    await dlg.getByRole("button", { name: "Start sprint" }).click();
    await expect(page.getByText(/RT Sprint 1 started/).first()).toBeVisible();
    await page.goto("/s/RT/board");
    await expect(page.getByRole("heading", { name: "RT Sprint 1", level: 1 })).toBeVisible();
    await expect(page.getByText("Goal: Finish the first lap")).toBeVisible();
  });

  test("F03-E1 can't start while another sprint runs", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/backlog");
    await expect(page.getByRole("button", { name: "Start sprint" })).toBeDisabled();
  });

  test("F03-N1 member can't start or complete", async ({ page }) => {
    await signInAs(page, "Sam Okafor");
    await page.goto("/s/WEB/backlog");
    await expect(page.getByRole("button", { name: "Complete sprint" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Start sprint" })).toBeDisabled();
  });
});
