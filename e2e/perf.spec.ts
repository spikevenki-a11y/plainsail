import { test, expect, signInAs } from "./fixtures";

/*
 * Speed budget (replica/fixes.md #1). Runs only with PERF=1 against the scaled data:
 *   npm run db:reset && npm run db:seed-scale && npm run build && npm run test:perf
 * Budgets are for a production build on one machine with a local database; they
 * guard against regressions, they aren't a promise about every network.
 */
const BUDGET = {
  serverP95Ms: Number(process.env.BUDGET_SERVER_P95 ?? 200),   // full HTML response, board/backlog/list/item
  firstLoadJsKb: Number(process.env.BUDGET_JS_KB ?? 150),      // compressed JS on a cold board load (104 KB on 2026-11-30)
  openItemP95Ms: Number(process.env.BUDGET_OPEN_ITEM ?? 100),  // click a card → its panel is on screen (summary, status, assignee)
  itemCompleteP95Ms: Number(process.env.BUDGET_ITEM_COMPLETE ?? 300), // …and fully loaded (fields, comments, history)
};
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
const results: Record<string, number> = {};

test.describe("speed budget", () => {
  test.skip(!process.env.PERF, "set PERF=1 (with the scaled seed) to run the speed budget");
  test.afterAll(() => { console.log("\nSPEED " + JSON.stringify(results)); });

  test("server responds within budget on the scaled space", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    for (const path of ["/s/WEB/board", "/s/WEB/backlog", "/s/WEB/list", "/browse/WEB-10"]) {
      for (let i = 0; i < 3; i++) await page.request.get(path); // warm up
      const times: number[] = [];
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now();
        const r = await page.request.get(path);
        await r.body();
        times.push(performance.now() - t0);
        expect(r.status()).toBe(200);
      }
      results[`server_p95_ms ${path}`] = Math.round(p95(times));
    }
    for (const [k, v] of Object.entries(results)) expect(v, k).toBeLessThanOrEqual(BUDGET.serverP95Ms);
  });

  test("first load of the board ships little JavaScript", async ({ browser }) => {
    const fresh = await browser.newContext();
    const p = await fresh.newPage();
    await signInAs(p, "Priya Raman");
    const scripts: Promise<number>[] = [];
    p.on("requestfinished", (req) => { if (req.resourceType() === "script") scripts.push(req.sizes().then((s) => s.responseBodySize)); });
    await p.goto("/s/WEB/board", { waitUntil: "networkidle" });
    const kb = Math.round((await Promise.all(scripts)).reduce((a, b) => a + b, 0) / 1024);
    results["first_load_js_kb /s/WEB/board"] = kb;
    expect(kb).toBeLessThanOrEqual(BUDGET.firstLoadJsKb);
  });

  test("opening an item from the board is quick", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/board", { waitUntil: "networkidle" });
    const keys = await page.getByRole("article").locator("a[href*='?item=']").evaluateAll((as) => as.slice(0, 21).map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get("item")!));
    const shown: number[] = [], complete: number[] = [];
    for (const [n, key] of keys.entries()) {
      const t = await page.evaluate(async (k) => {
        const a = document.querySelector<HTMLAnchorElement>(`a[href$='?item=${k}']`)!;
        const t0 = performance.now();
        a.click();
        const until = (sel: string) => new Promise<number>((res) => {
          const check = () => (document.querySelector(sel) ? res(performance.now() - t0) : requestAnimationFrame(check));
          check();
        });
        const visible = await until(`[aria-label="${k} details"]`);
        const done = await until(`[aria-label="${k} details"]:not([aria-busy]) [aria-label="Details"]`);
        return [visible, done];
      }, key);
      if (n === 0) continue; // the first open loads code once; budgets are for steady use
      shown.push(t[0]); complete.push(t[1]);
    }
    results["open_item_p95_ms board"] = Math.round(p95(shown));
    results["item_complete_p95_ms board"] = Math.round(p95(complete));
    results["item_complete_median_ms board"] = Math.round([...complete].sort((a, b) => a - b)[Math.floor(complete.length / 2)]);
    expect(results["open_item_p95_ms board"]).toBeLessThanOrEqual(BUDGET.openItemP95Ms);
    expect(results["item_complete_p95_ms board"]).toBeLessThanOrEqual(BUDGET.itemCompleteP95Ms);
  });
});
