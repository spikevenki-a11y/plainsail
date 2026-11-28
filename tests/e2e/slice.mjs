// End-to-end click-through of the vertical slice. Run: node slice.mjs
import { chromium } from "playwright-core";
// Needs: the app running on BASE with DEV_LOGIN=1 and a freshly seeded database (npm run db:reset).
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const OUT = process.env.SHOTS_DIR ?? "test-results/screens";
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const log = (...a) => console.log("•", ...a);
const fail = (m) => { console.log("✗", m); process.exitCode = 1; };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
async function newPage(width = 1440, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${page.url()} :: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${page.url()} :: ${e.message}`));
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
const settle = (page) => page.waitForLoadState("networkidle").catch(() => {});

// ---------- S01 sign in as the demo owner
const p = await newPage();
await p.goto(`${BASE}/login`); await settle(p);
await shot(p, "S01");
await p.getByRole("button", { name: /Priya Raman/ }).click();
await p.waitForURL(`${BASE}/`); await settle(p);
await p.getByRole("heading", { name: /Priya/ }).waitFor();
await shot(p, "S03"); log("S01 → S03 signed in as owner");

// ---------- S07 backlog
await p.goto(`${BASE}/s/WEB/backlog`); await settle(p);
await p.getByRole("heading", { name: "Backlog", level: 1 }).waitFor();
await shot(p, "S07");
const sprintRows = await p.locator('ul[aria-label="WEB Sprint 2"] > li').count();
log(`S07 active sprint rows: ${sprintRows}`);

// quick create in the backlog section
await p.getByRole("button", { name: "Create item in Backlog" }).click();
await p.getByLabel("New item in Backlog").fill("Add a print stylesheet for invoices");
await p.keyboard.press("Enter");
await p.locator('ul[aria-label="Backlog"]').getByText("Add a print stylesheet for invoices").waitFor();
log("F02 inline create in backlog ok");

// move it into the future sprint with the row menu (keyboard-accessible path)
const row = p.locator('ul[aria-label="Backlog"] li', { hasText: "Add a print stylesheet for invoices" });
await row.getByRole("button", { name: /More actions for/ }).click();
await p.getByRole("menuitem", { name: "To WEB Sprint 3" }).click();
await p.locator('ul[aria-label="WEB Sprint 3"]').getByText("Add a print stylesheet for invoices").waitFor();
log("F03 move to sprint via menu ok");

// drag with the keyboard: focus the grip of the first backlog row, Space, ArrowUp x1, Space
const firstBacklog = p.locator('ul[aria-label="Backlog"] li').first();
const firstText = (await firstBacklog.innerText()).split("\n")[0];
await firstBacklog.getByRole("button", { name: /^Move / }).focus();
await p.keyboard.press("Space"); await p.waitForTimeout(150);
await p.keyboard.press("ArrowDown"); await p.waitForTimeout(150);
await p.keyboard.press("Space"); await p.waitForTimeout(800); await settle(p);
log(`F03 keyboard drag done (moved ${firstText})`);

// ---------- S10 open item in the side panel, edit summary, comment with mention
await p.goto(`${BASE}/s/WEB/backlog?item=WEB-7`); await settle(p);
const panel = p.locator('section[aria-label="WEB-7 details"]');
await panel.waitFor();
await panel.getByRole("button", { name: /^Summary:/ }).click();
const sum = panel.getByRole("textbox", { name: "Summary" });
await sum.fill("Pay button hides behind the footer on small phones (Chrome)");
await sum.press("Enter"); await settle(p);
await panel.getByRole("button", { name: /^Summary: Pay button hides behind the footer on small phones \(Chrome\)/ }).waitFor();
await panel.getByLabel("Add a comment").fill("Checked on my phone, looks fixed. @Sam");
await panel.getByRole("option", { name: "Sam Okafor" }).click();
await panel.getByRole("button", { name: "Save comment" }).click();
await panel.getByText("Checked on my phone, looks fixed.").waitFor();
await shot(p, "S10");
await panel.getByRole("tab", { name: "History" }).click();
await panel.getByText(/changed\s+summary/).first().waitFor();
log("F05 panel edit + mention + history ok");
await p.keyboard.press("Escape"); await p.waitForURL(/backlog$/);
log("S10 Esc closes panel");

// ---------- S06 board: move a card with the menu and with the mouse
await p.goto(`${BASE}/s/WEB/board`); await settle(p);
await p.getByRole("heading", { name: "WEB Sprint 2", level: 1 }).waitFor();
await shot(p, "S06");
const todo = p.locator('section[aria-label^="To Do"]');
const card = todo.locator("article", { hasText: "Cache shipping quotes" });
const cardKey = (await card.locator(".font-mono").first().innerText()).trim();
await card.hover();
await card.getByRole("button", { name: `Move ${cardKey}` }).click();
await p.getByRole("menuitem", { name: "In Review" }).click();
await p.locator('section[aria-label^="In Review"]').getByText(cardKey, { exact: true }).waitFor();
log(`F04 ${cardKey} moved to In Review via menu`);
// mouse drag from In Review to Done
const src = p.locator('section[aria-label^="In Review"] article', { hasText: cardKey });
const dst = p.locator('section[aria-label^="Done"]');
const a = await src.boundingBox(), b = await dst.boundingBox();
await p.mouse.move(a.x + 40, a.y + 20); await p.mouse.down();
await p.mouse.move(a.x + 60, a.y + 30, { steps: 5 });
await p.mouse.move(b.x + b.width / 2, b.y + 80, { steps: 15 });
await p.mouse.up(); await p.waitForTimeout(800); await settle(p);
const inDone = await p.locator('section[aria-label^="Done"]').getByText(cardKey, { exact: true }).count();
if (inDone) log(`F04 ${cardKey} dragged to Done with the mouse`); else fail(`mouse drag to Done failed for ${cardKey}`);

// WIP limit: In Progress allows 3
const wip = await p.locator('section[aria-label^="In Progress"]').getAttribute("aria-label");
log(`WIP column label: ${wip}`);

// ---------- S11 global create with the c shortcut
await p.locator("body").click({ position: { x: 5, y: 300 } });
await p.keyboard.press("c");
const dlg = p.getByRole("dialog", { name: "Create work item" });
await dlg.waitFor();
await dlg.getByRole("button", { name: "Create", exact: true }).click();
await dlg.getByText("Write a summary.").waitFor();
await dlg.getByLabel("Summary").fill("Alt text for product photos");
await shot(p, "S11");
await dlg.getByRole("button", { name: "Create", exact: true }).click();
await p.getByText(/WEB-\d+ created/).first().waitFor();
log("S11 create via shortcut, empty-summary error shown");

// ---------- S09 complete sprint: first blocked by an open sub-task under a done item
await p.goto(`${BASE}/browse/WEB-4`); await settle(p);
await p.getByRole("combobox", { name: "Status" }).click();
await p.getByRole("option", { name: "Done" }).click(); await settle(p);
await p.goto(`${BASE}/s/WEB/board`); await settle(p);
await p.getByRole("button", { name: "Complete sprint" }).click();
const cdlg = p.getByRole("dialog", { name: /Complete WEB Sprint 2/ });
await cdlg.getByText(/still have open sub-tasks/).waitFor();
await shot(p, "S09-blocked");
log("S09 blocked by open sub-task (WEB-6 under WEB-4)");
await cdlg.getByRole("button", { name: "Cancel" }).click();
await p.goto(`${BASE}/browse/WEB-6`); await settle(p);
await p.getByRole("combobox", { name: "Status" }).click();
await p.getByRole("option", { name: "Done" }).click(); await settle(p);
await p.goto(`${BASE}/s/WEB/board`); await settle(p);
await p.getByRole("button", { name: "Complete sprint" }).click();
await cdlg.getByText(/Move open items to/).waitFor();
await shot(p, "S09");
await cdlg.getByRole("button", { name: "Complete sprint" }).click();
await p.getByText(/WEB Sprint 2 completed/).first().waitFor();
log("F06 sprint completed, open items carried to WEB Sprint 3");
await p.getByRole("heading", { name: "No sprint is running" }).waitFor();
await shot(p, "S06-empty");

// ---------- S08 start next sprint
await p.goto(`${BASE}/s/WEB/backlog`); await settle(p);
await p.getByRole("button", { name: "Start sprint" }).first().click();
const sdlg = p.getByRole("dialog", { name: /Start WEB Sprint 3/ });
await sdlg.getByLabel("Sprint goal").fill("Finish password reset and the help centre search");
await shot(p, "S08");
await sdlg.getByRole("button", { name: "Start sprint" }).click();
await p.getByText(/WEB Sprint 3 started/).first().waitFor();
await p.goto(`${BASE}/s/WEB/board`); await settle(p);
await p.getByRole("heading", { name: "WEB Sprint 3", level: 1 }).waitFor();
log("F03 next sprint started, board shows it");

// ---------- other screens
for (const [path, id] of [["/spaces", "S04"], ["/s/WEB/list", "S12"], ["/search?q=" + encodeURIComponent('type:bug status:"to do"'), "S13"], ["/admin/people", "S21"], ["/s/MOB/board", "S06-kanban"], ["/s/OPS/backlog", "S07-empty"]]) {
  await p.goto(BASE + path); await settle(p); await p.locator("[aria-busy=true]").first().waitFor({ state: "detached", timeout: 10000 }).catch(() => {}); await p.waitForTimeout(300); await shot(p, id);
}
await p.goto(`${BASE}/search?q=colour:red`); await settle(p);
await p.getByText(/Unknown field “colour”/).waitFor(); log("S13 query error shown");
await p.goto(`${BASE}/spaces?new=1`); await settle(p);
const nd = p.getByRole("dialog", { name: "Create space" });
await nd.getByLabel("Name").fill("Web Platform"); // suggests WP
await nd.getByLabel("Key").fill("WEB");
await nd.getByText(/WEB is taken\. Try WEB2/).waitFor();
await shot(p, "S05"); log("S05 key collision suggestion ok");
await nd.getByLabel("Key").fill("WPL");
await nd.getByText(/Available/).waitFor();
await nd.getByRole("button", { name: "Create space" }).click();
await p.waitForURL(/\/s\/WPL\/backlog/); log("S05 created WPL space");
// not found + item not found
await p.goto(`${BASE}/s/NOPE/board`); await settle(p); await p.getByText("We couldn’t find that page").waitFor();
await p.goto(`${BASE}/browse/WEB-999`); await settle(p); await p.getByText("WEB-999 doesn't exist").waitFor();
log("not-found states ok");

// ---------- S20 notifications (Sam was mentioned)
const sam = await newPage();
await sam.goto(`${BASE}/login`); await settle(sam);
await sam.getByRole("button", { name: /Sam Okafor/ }).click(); await sam.waitForURL(`${BASE}/`);
await sam.getByRole("button", { name: /Notifications, \d+ unread/ }).click();
await sam.getByText(/mentioned you on WEB-7/).waitFor();
await shot(sam, "S20"); log("S20 Sam sees the mention");
await sam.getByText(/mentioned you on WEB-7/).click();
await sam.waitForURL(/browse\/WEB-7/); log("S20 notification opens the item");

// ---------- viewer (guest) is read-only on WEB
const ken = await newPage();
await ken.goto(`${BASE}/login`); await settle(ken);
await ken.getByRole("button", { name: /Kenji Mori/ }).click(); await ken.waitForURL(`${BASE}/`);
await ken.goto(`${BASE}/s/WEB/board?item=WEB-7`); await settle(ken);
await ken.getByText("View only").first().waitFor();
const disabled = await ken.getByRole("combobox", { name: "Status" }).isDisabled();
if (disabled) log("viewer: status locked, view-only badge shown"); else fail("viewer can change status");
await shot(ken, "S10-viewer");
await ken.goto(`${BASE}/s/MOB/board`); await settle(ken);
await ken.getByText("You don't have access to this space").or(ken.getByText("You don’t have access to this space")).waitFor();
log("guest blocked from MOB (no membership)");

// ---------- F01 brand-new user onboarding
const nu = await newPage();
await nu.goto(`${BASE}/login`); await settle(nu);
await nu.getByRole("button", { name: "Create an account" }).click();
await nu.getByLabel("Your name").fill("Rosa Delgado");
await nu.getByLabel("Work email").fill(`rosa${Date.now()}@example.test`);
await nu.getByRole("button", { name: "Create account" }).click();
await nu.waitForURL(/onboarding/); await settle(nu);
await nu.getByLabel("Team name").fill("Delgado Design");
await nu.getByLabel("First space").fill("Client Projects");
await shot(nu, "S02");
await nu.getByRole("button", { name: "Create team and space" }).click();
await nu.waitForURL(/\/s\/CP\/backlog/); await settle(nu);
await nu.getByText("The backlog is empty").waitFor();
log("F01 sign up → onboarding → empty backlog for CP");

// ---------- mobile widths
const m = await newPage(390, 844);
await m.goto(`${BASE}/login`); await settle(m);
await shot(m, "S01-390");
await m.getByRole("button", { name: /Priya Raman/ }).click(); await m.waitForURL(`${BASE}/`); await settle(m);
await m.getByRole("heading", { name: /Priya/ }).waitFor();
await shot(m, "S03-390");
for (const [path, id] of [["/s/WEB/backlog", "S07-390"], ["/s/WEB/board", "S06-390"], ["/s/WEB/backlog?item=WEB-4", "S10-390"], ["/spaces", "S04-390"]]) {
  await m.goto(BASE + path); await settle(m); await m.locator("[aria-busy=true]").first().waitFor({ state: "detached", timeout: 10000 }).catch(() => {}); await m.waitForTimeout(300); await shot(m, id);
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) fail(`${id}: page scrolls sideways by ${overflow}px`);
}

await browser.close();
console.log(errors.length ? `\nConsole errors (${errors.length}):\n` + [...new Set(errors)].join("\n") : "\nNo console errors.");
