import { test, expect, signInAs } from "./fixtures";

test.describe("F11 billing", () => {
  test("F11-H1 owner sees plan and upgrade", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/admin/billing");
    await expect(page.getByRole("heading", { name: "Free plan" })).toBeVisible();
    await expect(page.getByText(/of 10 people used/)).toBeVisible();
    await a11y("billing");
  });
  test("F11-E1 payment provider unreachable → readable error", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/admin/billing");
    await page.getByRole("button", { name: "Upgrade to Team" }).click();
    await page.waitForURL(/error=stripe/);
    await expect(page.getByText("We couldn’t reach the payment provider. Try again in a minute.")).toBeVisible();
  });
  test("F11-N1 member is told to ask the owner", async ({ page }) => {
    await signInAs(page, "Sam Okafor");
    await page.goto("/admin/billing");
    await expect(page.getByText("Ask the team owner to change the plan.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Upgrade to Team" })).toHaveCount(0);
  });
  test("F11-N2 forged webhooks are rejected", async ({ request }) => {
    const body = JSON.stringify({ id: "evt_forged", type: "customer.subscription.updated", data: { object: {} } });
    expect((await request.post("/api/webhooks/stripe", { data: body })).status()).toBe(400);
    expect((await request.post("/api/webhooks/stripe", { data: body, headers: { "stripe-signature": "t=1,v1=deadbeef" } })).status()).toBe(400);
  });
});
