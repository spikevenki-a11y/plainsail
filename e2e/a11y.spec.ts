import { test, expect, signInAs } from "./fixtures";

// A11Y-1: axe on every built screen, desktop and phone.
const routes = ["/", "/projects", "/s/WEB/backlog", "/s/WEB/board", "/s/WEB/list", "/s/WEB/backlog?item=WEB-4", "/browse/WEB-7", "/search?q=checkout", "/admin/people", "/account", "/admin/billing", "/s/OPS/backlog", "/s/MOB/board", "/projects?new=1", "/s/WEB/timeline", "/s/WEB/summary", "/s/WEB/calendar", "/s/WEB/settings/workflow", "/s/WEB/board/settings"];

for (const width of [1440, 390]) {
  test.describe(`A11Y-1 at ${width}px`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width, height: width > 500 ? 900 : 844 }); });
    test("signed-out screens", async ({ page, a11y }, testInfo) => {
      // /nope is a deliberate 404: the browser logs the 404 status as a console error
      testInfo.annotations.push({ type: "allow-404", description: "/nope" });
      for (const r of ["/login", "/legal/privacy", "/nope"]) { await page.goto(r); await a11y(`${r} @${width}`); }
    });
    test("app screens", async ({ page, a11y }) => {
      test.setTimeout(150_000); // every screen, one after another
      await signInAs(page, "Priya Raman");
      for (const r of routes) {
        await page.goto(r);
        await page.locator("[aria-busy=true]").first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
        await a11y(`${r} @${width}`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${r} scrolls sideways at ${width}px`).toBeLessThanOrEqual(1);
      }
    });
  });
}
