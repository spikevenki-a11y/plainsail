import { test, expect, signUpNew, unique, db } from "./fixtures";

test.describe("F06 close the sprint", () => {
  test("F06-H1 + E1 + E2 complete a sprint in a fresh project", async ({ page, a11y }) => {
    const team = unique("Closers ");
    await signUpNew(page, "Sprint Closer", `${unique("sc")}@example.test`);
    await page.waitForURL(/onboarding/);
    await page.getByLabel("Team name").fill(team);
    await page.getByLabel("First project").fill("Close Out");
    await page.getByRole("button", { name: "Create team and project" }).click();
    await page.waitForURL(/\/s\/CO\/backlog/);
    await page.getByRole("button", { name: "Create item in CO Sprint 1" }).click();
    for (const s of ["Done story", "Open story"]) {
      await page.getByLabel("New item in CO Sprint 1").fill(s);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("list", { name: "CO Sprint 1" }).getByText(s)).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Start sprint" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Start sprint" }).click();
    await expect(page.getByText(/CO Sprint 1 started/).first()).toBeVisible();

    // "Done story" → Done, with an open sub-task → completion is blocked (E1)
    await page.goto("/s/CO/board");
    await page.getByRole("link", { name: /Done story/ }).click();
    const panel = page.getByRole("region", { name: /details/ });
    await panel.getByRole("button", { name: "Add sub-task" }).click();
    await panel.getByRole("textbox", { name: "Add sub-task" }).fill("Tiny follow-up");
    await panel.getByRole("textbox", { name: "Add sub-task" }).press("Enter");
    await expect(panel.getByRole("link", { name: "Tiny follow-up" })).toBeVisible();
    await panel.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Done" }).click();
    await page.getByRole("button", { name: "Complete sprint" }).click();
    const dlg = page.getByRole("dialog", { name: /Complete CO Sprint 1/ });
    await expect(dlg.getByText(/still have open sub-tasks: CO-1/)).toBeVisible();
    await expect(dlg.getByRole("button", { name: "Complete sprint" })).toBeDisabled();
    await a11y("S09 blocked");
    await dlg.getByRole("button", { name: "Cancel" }).click();

    // finish the sub-task, complete with 1 open → new sprint (H1)
    await page.goto("/browse/CO-3");
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Done" }).click();
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveText(/Done/);
    await page.goto("/s/CO/board");
    await page.getByRole("button", { name: "Complete sprint" }).click();
    await expect(dlg.getByText("1 item is done and 1 is still open.")).toBeVisible();
    await dlg.getByRole("combobox", { name: "Move open items to" }).click();
    await page.getByRole("option", { name: "A new sprint" }).click();
    await dlg.getByRole("button", { name: "Complete sprint" }).click();
    await expect(page.getByText(/1 done\. 1 open item moved to CO Sprint 2/).first()).toBeVisible();
    await page.getByRole("button", { name: "See the sprint report" }).click();
    await expect(page).toHaveURL(/\/s\/CO\/reports\?sprint=/);
    await expect(page.getByRole("heading", { name: "CO Sprint 1", level: 2 })).toBeVisible();
    await page.goBack();
    const rows = await db()`
      select w.summary, si.outcome, sp.name from sprint_items si join work_items w on w.id = si.work_item_id join sprints sp on sp.id = si.sprint_id
      join spaces s on s.id = w.space_id where s.key = 'CO' and sp.name = 'CO Sprint 1' and w.parent_id is null order by w.summary`;
    expect(rows.map((r) => `${r.summary}:${r.outcome}`)).toEqual(["Done story:completed", "Open story:carried_over"]);

    // E2: next sprint with everything done
    await page.goto("/s/CO/backlog");
    await page.getByRole("button", { name: "Start sprint" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Start sprint" }).click();
    await page.goto("/browse/CO-2");
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Done" }).click();
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveText(/Done/);
    await page.goto("/s/CO/board");
    await page.getByRole("button", { name: "Complete sprint" }).click();
    await expect(page.getByText("Everything in this sprint is done.")).toBeVisible();
  });
});
