import { test, expect, signInAs, db, unique } from "./fixtures";
import type { Page } from "@playwright/test";

const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test.describe("F16 edges across the gap-round screens", () => {
  test("F16-E1 new screens at 390px: no sideways scroll, no axe violations", async ({ page, a11y }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAs(page, "Priya Raman");
    for (const [path, label] of [["/s/WEB/settings", "S19 at 390"], ["/admin/people", "S21 at 390"], ["/search?q=type:bug", "S12 search + saved at 390"], ["/browse/WEB-10", "S10 at 390"]] as const) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await noSideScroll(page);
      await a11y(label);
    }
  });

  test("F16-E2 a 255-character file name stays inside its card", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-6");
    await page.waitForLoadState("networkidle");
    const name = "q".repeat(240) + "-final.txt";
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Attach" }).click();
    await (await chooser).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from("x") });
    const link = page.getByRole("link", { name });
    await expect(link).toBeVisible();
    const box = await link.boundingBox(), card = await page.getByRole("region", { name: /Attachments/ }).boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(card!.x + card!.width);
    await page.setViewportSize({ width: 390, height: 844 });
    await noSideScroll(page);
    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await expect(link).toHaveCount(0);
  });

  test("F16-E3 file names with dots and accents upload", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-6");
    await page.waitForLoadState("networkidle");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Attach" }).click();
    await (await chooser).setFiles({ name: "Résumé v1..2 — final.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(page.getByRole("link", { name: "Résumé v1..2 — final.txt" })).toBeVisible();
    await page.getByRole("button", { name: "Delete Résumé v1..2 — final.txt" }).click();
  });

  test("F16-E4 double-clicking Link creates one link", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-7");
    const links = page.getByRole("region", { name: "Linked items" });
    await links.getByRole("button", { name: "Link an item" }).click();
    await links.getByLabel("Item to link").fill("WEB-8");
    await links.getByRole("button", { name: "Link", exact: true }).dblclick();
    await expect(links.getByRole("link", { name: "WEB-8" })).toHaveCount(1);
    await expect(page.getByText(/already linked/)).toHaveCount(0);
    const [{ n }] = await db()`select count(*)::int n from item_links l join work_items w on w.id=l.source_id join spaces s on s.id=w.space_id where s.key='WEB' and w.number=7`;
    expect(n).toBe(1);
    await links.getByRole("button", { name: "Remove link to WEB-8" }).click();
  });

  test("F16-E5 keyboard only: link an item, attach button reachable", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-7");
    await page.waitForLoadState("networkidle");
    const linkBtn = page.getByRole("button", { name: "Link an item" });
    await linkBtn.focus(); await page.keyboard.press("Enter");
    await expect(page.getByLabel("Item to link")).toBeFocused();
    await page.keyboard.type("WEB-9"); await page.keyboard.press("Enter");
    const links = page.getByRole("region", { name: "Linked items" });
    await expect(links.getByRole("link", { name: "WEB-9" })).toBeVisible();
    await links.getByRole("button", { name: "Remove link to WEB-9" }).focus(); await page.keyboard.press("Enter");
    await expect(links.getByRole("link", { name: "WEB-9" })).toHaveCount(0);
    await page.getByRole("button", { name: "Attach" }).focus();
    await expect(page.getByRole("button", { name: "Attach" })).toBeFocused();
  });

  test("F16-E6 saving the same filter name twice, and double-click Save", async ({ page }) => {
    await signInAs(page, "Sam Okafor");
    await page.goto("/search?q=type:bug");
    const name = unique("Bugs ");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Save this search" }).click();
    await page.getByLabel("Filter name").fill(name);
    await page.getByRole("button", { name: "Save", exact: true }).dblclick();
    await expect(page.getByRole("list", { name: "Saved filters" }).getByRole("link", { name })).toBeVisible();
    await expect(page.getByText(/already have a filter/)).toHaveCount(0);
    const [{ n }] = await db()`select count(*)::int n from saved_filters where name = ${name}`;
    expect(n).toBe(1);
  });
});
