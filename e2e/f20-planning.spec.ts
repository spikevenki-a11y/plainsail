import { test, expect, signInAs, db } from "./fixtures";
import type { Page } from "@playwright/test";

const itemRow = async (key: string) => { const [s, n] = key.split("-"); return (await db()`select w.start_date::text as start, w.due_date::text as due from work_items w join spaces s on s.id = w.space_id where s.key = ${s} and w.number = ${Number(n)}`)[0]; };
const setDates = async (n: number, start: string | null, due: string | null) => { await db()`update work_items set start_date = ${start}, due_date = ${due} where number = ${n} and space_id = (select id from spaces where key = 'WEB')`; };
const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 }); await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}
const centre = async (l: ReturnType<Page["locator"]>) => { await l.scrollIntoViewIfNeeded(); const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

test.describe("F20 summary, calendar and timeline (S03b, S15, S14)", () => {
  test("F20-H1 summary shows counts, due work and activity", async ({ page, a11y }) => {
    await setDates(16, null, day(-3));
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/summary");
    await expect(page.getByRole("heading", { name: "Work by status" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Due soon" }).getByText(/Overdue/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Recent activity" }).getByRole("listitem").first()).toBeVisible();
    await a11y("S03b summary");
    await page.goto("/s/OPS/summary");
    await expect(page.getByText("Nothing to sum up yet")).toBeVisible();
    await setDates(16, null, null);
  });

  test("F20-H2 drag an item to another day, by mouse and by keyboard", async ({ page, a11y }) => {
    const month = day(0).slice(0, 7), a = `${month}-10`, b = `${month}-12`;
    await setDates(15, null, a);
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/calendar");
    const chip = page.locator(`[data-day="${a}"]`).getByRole("link", { name: /WEB-15/ });
    await expect(chip).toBeVisible();
    await a11y("S15 calendar");
    await dragTo(page, await centre(chip), await centre(page.locator(`[data-day="${b}"]`)));
    await expect(page.getByText(/WEB-15 is due/).first()).toBeVisible();
    expect((await itemRow("WEB-15")).due).toBe(b);
    const moved = page.locator(`[data-day="${b}"]`).getByRole("link", { name: /WEB-15/ });
    await moved.focus();
    await page.keyboard.press("Space"); await page.waitForTimeout(150);
    await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(150);
    await page.keyboard.press("Space");
    await expect.poll(async () => (await itemRow("WEB-15")).due).toBe(`${month}-11`);
    await page.locator(`[data-day="${month}-11"]`).getByRole("link", { name: /WEB-15/ }).click();
    await expect(page.getByRole("region", { name: "WEB-15 details" })).toBeVisible();
    await setDates(15, null, null);
  });

  test("F20-H3 plan epics: set dates, drag, resize and connect", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/timeline");
    await page.getByRole("button", { name: "Set dates for WEB-1" }).click();
    const dlg = page.getByRole("dialog", { name: "WEB-1 dates" });
    await dlg.getByLabel("Start date").fill(day(20)); await dlg.getByLabel("Due date").fill(day(10));
    await dlg.getByRole("button", { name: "Save dates" }).click();
    await expect(dlg.getByText(/on or before the due date/)).toBeVisible();
    await dlg.getByLabel("Start date").fill(day(0));
    await a11y("S14 dates dialog");
    await dlg.getByRole("button", { name: "Save dates" }).click();
    await expect.poll(async () => itemRow("WEB-1")).toEqual({ start: day(0), due: day(10) });
    await setDates(2, day(14), day(24)); await page.reload();

    const bar = (k: string) => page.getByRole("button", { name: new RegExp(`^${k},`) });
    const p = await centre(bar("WEB-1"));
    await dragTo(page, p, { x: p.x + 40, y: p.y }); // 2 days at 20px a day
    await expect.poll(async () => itemRow("WEB-1")).toEqual({ start: day(2), due: day(12) });
    const end = (await bar("WEB-1").boundingBox())!;
    await dragTo(page, { x: end.x + end.width - 3, y: end.y + 12 }, { x: end.x + end.width - 23, y: end.y + 12 });
    await expect.poll(async () => itemRow("WEB-1")).toEqual({ start: day(2), due: day(11) });
    await expect(page.getByRole("dialog")).toHaveCount(0); // dragging isn't a click

    await dragTo(page, await centre(page.locator("[data-wire=WEB-1]")), await centre(bar("WEB-2")));
    await expect(bar("WEB-2")).toHaveAccessibleName(/waits for WEB-1/);
    await dragTo(page, await centre(page.locator("[data-wire=WEB-2]")), await centre(bar("WEB-1")));
    await expect(page.getByText("That would go round in a circle").first()).toBeVisible();
    await a11y("S14 timeline");
    await bar("WEB-2").click();
    await page.getByRole("button", { name: "Stop waiting for WEB-1" }).click();
    await expect(page.getByText("Nothing. This epic can start any time.")).toBeVisible();
    await setDates(1, null, null); await setDates(2, null, null);
  });

  test("F20-N1 viewers can look but not plan", async ({ page }) => {
    // make Sam a viewer of WEB for this test (F13 removes Kenji, the seeded viewer, from the team)
    const sql = db();
    const [ids] = await sql`select (select id from profiles where email = 'sam@acme.test') as u, (select id from spaces where key = 'WEB') as s`;
    const [prev] = await sql`select role from space_members where user_id = ${ids.u} and space_id = ${ids.s}`;
    await sql`insert into space_members (space_id, user_id, role) values (${ids.s}, ${ids.u}, 'viewer') on conflict (space_id, user_id) do update set role = 'viewer'`;
    const restore = () => prev ? sql`update space_members set role = ${prev.role} where user_id = ${ids.u} and space_id = ${ids.s}` : sql`delete from space_members where user_id = ${ids.u} and space_id = ${ids.s}`;
    try {
      await setDates(1, day(0), day(10));
      await signInAs(page, "Sam Okafor");
      await page.goto("/s/WEB/timeline");
      await expect(page.getByRole("button", { name: /^WEB-1,/ })).toBeDisabled();
      await expect(page.getByRole("button", { name: /Set dates/ })).toHaveCount(0);
      await page.goto("/s/WEB/settings/workflow");
      await expect(page.getByText("Only project admins can change these settings.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Add status" })).toHaveCount(0);
    } finally { await restore(); await setDates(1, null, null); }
  });
});

test.describe("F21 workflow and board settings (S18, S17)", () => {
  test("F21-H1 add a status, give it a column, restrict moves, then delete it", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/MOB/settings");
    await page.getByRole("link", { name: "Workflow" }).click();
    await page.getByRole("textbox", { name: "New status" }).fill("Testing");
    await page.getByRole("button", { name: "Add status" }).click();
    await expect(page.getByRole("button", { name: "Name of Testing: Testing" })).toBeVisible();
    await page.getByRole("checkbox", { name: "Only allow the moves ticked below" }).click();
    await page.getByRole("checkbox", { name: "To Do to Done", exact: true }).click();
    await page.getByRole("button", { name: "Save moves" }).click();
    await expect(page.getByText("Allowed moves saved").first()).toBeVisible();
    await a11y("S18 workflow");

    await page.getByRole("link", { name: "Board settings" }).click();
    await page.getByRole("textbox", { name: "New column" }).fill("Testing");
    await page.getByRole("button", { name: "Add column" }).click();
    await expect(page.getByRole("button", { name: "Name of Testing: Testing" })).toBeVisible();
    await page.getByRole("combobox", { name: "Column for Testing" }).click();
    await page.getByRole("option", { name: "Testing", exact: true }).click();
    await expect(page.getByText("Testing now shows in Testing").first()).toBeVisible();
    await page.getByRole("button", { name: /^Limit for Testing/ }).click();
    await page.getByRole("textbox", { name: "Limit for Testing" }).fill("0"); await page.keyboard.press("Enter");
    await expect(page.getByText(/whole number from 1 to 999/)).toBeVisible();
    await page.getByRole("textbox", { name: "Limit for Testing" }).fill("4"); await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Limit for Testing: 4" })).toBeVisible();
    await a11y("S17 board settings");

    // the item's status menu only offers allowed moves
    const [todo] = await db()`select 'MOB-' || w.number as key from work_items w join spaces s on s.id = w.space_id join statuses st on st.id = w.status_id where s.key = 'MOB' and st.name = 'To Do' and w.deleted_at is null limit 1`;
    await page.goto(`/browse/${todo.key}`);
    await page.getByRole("combobox", { name: "Status" }).click();
    await expect(page.getByRole("option", { name: "Testing" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Done", exact: true })).toHaveCount(0);
    await page.getByRole("option", { name: "Testing" }).click();
    await page.goto("/s/MOB/board");
    await expect(page.getByRole("listitem", { name: /^Testing, 1 item/ })).toBeVisible();

    await page.goto("/s/MOB/settings/workflow");
    await page.getByRole("button", { name: "Delete Testing" }).click();
    const dlg = page.getByRole("dialog", { name: "Delete Testing?" });
    await dlg.getByRole("combobox", { name: "Move items to" }).click();
    await page.getByRole("option", { name: "To Do" }).click();
    await dlg.getByRole("button", { name: "Delete status" }).click();
    await expect(page.getByText("Testing deleted").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Name of Testing: Testing" })).toHaveCount(0); // the page has caught up
    await page.getByRole("checkbox", { name: "Only allow the moves ticked below" }).click();
    await page.getByRole("button", { name: "Save moves" }).click();
    await expect(page.getByText("Any move is allowed").first()).toBeVisible();
    await page.goto("/s/MOB/board/settings");
    await page.getByRole("button", { name: "Delete Testing" }).click();
    await expect(page.getByRole("button", { name: "Name of Testing: Testing" })).toHaveCount(0);
  });
});
