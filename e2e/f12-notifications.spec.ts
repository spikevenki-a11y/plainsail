import { test, expect, signInAs } from "./fixtures";

test.describe("F12 notifications", () => {
  test("F12-H1 open a notification; H2 mark all read", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.getByRole("button", { name: /Notifications, \d+ unread/ }).click();
    await a11y("S20 notifications");
    await page.getByRole("button", { name: /mentioned you on WEB-7/ }).click();
    await page.waitForURL(/browse\/WEB-7/);
    await page.getByRole("button", { name: /Notifications/ }).click();
    await page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  });
  test("F12-E1 unsubscribe link with a forged token is refused", async ({ request }) => {
    const r = await request.get("/api/email/unsubscribe?t=00000000-0000-0000-0000-000000000000.forged");
    expect(r.status()).toBe(400);
  });
});
