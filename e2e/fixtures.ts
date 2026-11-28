/* eslint-disable react-hooks/rules-of-hooks -- Playwright fixtures name their callback `use` */
import { test as base, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import postgres from "postgres";

/*
 * Shared rules for every spec:
 *  - any console error or uncaught page error fails the test
 *  - any 5xx response fails the test
 *  - a11y(page) runs axe (WCAG 2.1 A + AA) and fails on any violation
 */
type Fixtures = { guard: void; a11y: (label: string) => Promise<void> };

export const test = base.extend<Fixtures>({
  guard: [async ({ page }, use, testInfo) => {
    const problems: string[] = [];
    const watch = (p: Page) => {
      p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource: net::ERR_INTERNET_DISCONNECTED|ERR_INTERNET_DISCONNECTED/.test(m.text())) problems.push(`console: ${m.text().slice(0, 300)}`); });
      p.on("pageerror", (e) => problems.push(`pageerror: ${e.message.slice(0, 300)}`));
      p.on("response", (r) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
    };
    watch(page);
    page.context().on("page", watch);
    await use();
    if (testInfo.annotations.some((a) => a.type === "allow-errors")) return;
    const allow404 = testInfo.annotations.some((a) => a.type === "allow-404");
    expect(problems.filter((p) => !(allow404 && /status of 404/.test(p))), "console errors / 5xx during the test").toEqual([]);
  }, { auto: true }],
  a11y: async ({ page }, use) => {
    await use(async (label: string) => {
      await page.waitForLoadState("networkidle").catch(() => {});
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const summary = r.violations.map((v) => `${v.id} (${v.impact}) ×${v.nodes.length}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(summary, `axe violations on ${label}`).toEqual([]);
    });
  },
});
export { expect };

export async function signInAs(page: Page, name: RegExp | string) {
  await page.goto("/login");
  await page.getByRole("button", { name: typeof name === "string" ? new RegExp(name) : name }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
export async function signUpNew(page: Page, name: string, email: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Create account" }).click();
}
export const unique = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

let _sql: postgres.Sql | null = null;
/** Direct DB access for assertions (as the table owner). */
export function db() {
  _sql ??= postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
  return _sql;
}
