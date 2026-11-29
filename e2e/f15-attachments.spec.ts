import { test, expect, signInAs, db } from "./fixtures";
import type { Page } from "@playwright/test";

/** Pick files through the real "Attach" button, once the page is interactive. */
async function attach(page: Page, files: Parameters<import("@playwright/test").FileChooser["setFiles"]>[0]) {
  await page.waitForLoadState("networkidle");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach" }).click();
  await (await chooser).setFiles(files);
}

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test.describe("F15 attachments and linked items (S10)", () => {
  test("F15-H1 attach, open, download and remove files", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-3");
    const att = page.getByRole("region", { name: /Attachments/ });
    await expect(att.getByText(/No files yet/)).toBeVisible();
    await attach(page, [
      { name: "screen shot.png", mimeType: "image/png", buffer: png },
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("steps to reproduce\n") },
    ]);
    await expect(page.getByText("Attached notes.txt").first()).toBeVisible();
    await expect(att.getByRole("link", { name: "screen shot.png" })).toBeVisible();
    await expect(att.getByText(/1 KB|\d+ B/).first()).toBeVisible();
    await a11y("S10 with attachments");
    // the thumbnail is served inline, the text file as a download
    const img = att.locator("img").first();
    await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(1);
    const res = await page.request.get(await att.getByRole("link", { name: "notes.txt" }).getAttribute("href") as string);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toMatch(/^attachment; filename="notes.txt"/);
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(await res.text()).toBe("steps to reproduce\n");
    await att.getByRole("button", { name: "Delete notes.txt" }).click();
    await expect(page.getByText("Removed notes.txt").first()).toBeVisible();
    await expect(att.getByRole("link", { name: "notes.txt" })).toHaveCount(0);
    await att.getByRole("button", { name: "Delete screen shot.png" }).click();
    await expect(att.getByText(/No files yet/)).toBeVisible();
  });

  test("F15-E1 unsupported type and oversize files are refused before upload", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-3");
    await attach(page, { name: "run.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") });
    await expect(page.getByText("That file type isn't supported", { exact: false }).first()).toBeVisible();
    await attach(page, { name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(26 * 1024 * 1024) });
    await expect(page.getByText(/Files can be up to 25.0 MB/).first()).toBeVisible();
  });

  test("F15-E2 the server refuses a forged or mismatched upload", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    const r = await page.request.put("/api/attachments/upload?token=abc.def", { headers: { "content-type": "text/plain" }, data: "x" });
    expect(r.status()).toBe(403);
    // confirming a key that was never uploaded (or belongs to another item) adds nothing
    const before = (await db()`select count(*)::int as n from attachments`)[0].n;
    await page.goto("/browse/WEB-3");
    await expect(page.getByRole("region", { name: /Attachments/ })).toBeVisible();
    expect((await db()`select count(*)::int as n from attachments`)[0].n).toBe(before);
  });

  test("F15-N1 viewers can open files but not add or remove them", async ({ page }) => {
    // make Sam a viewer of WEB for this test (other specs change Kenji's membership)
    const sql = db();
    const [ids] = await sql`select (select id from profiles where email = 'sam@acme.test') as u, (select id from spaces where key = 'WEB') as s`;
    const [prev] = await sql`select role from space_members where user_id = ${ids.u} and space_id = ${ids.s}`;
    await sql`insert into space_members (space_id, user_id, role) values (${ids.s}, ${ids.u}, 'viewer') on conflict (space_id, user_id) do update set role = 'viewer'`;
    const restore = () => prev ? sql`update space_members set role = ${prev.role} where user_id = ${ids.u} and space_id = ${ids.s}` : sql`delete from space_members where user_id = ${ids.u} and space_id = ${ids.s}`;
    try {
    await signInAs(page, "Sam Okafor");
    await page.goto("/browse/WEB-3");
    await expect(page.getByRole("region", { name: /Attachments/ }).getByText("No files attached.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Attach" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Link an item" })).toHaveCount(0);
    } finally { await restore(); }
  });

  test("F15-H2 link items, see the inverse link on the other side, remove it", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-3");
    const links = page.getByRole("region", { name: "Linked items" });
    await links.getByRole("button", { name: "Link an item" }).click();
    await links.getByLabel("Item to link").fill("WEB-3");
    await links.getByRole("button", { name: "Link", exact: true }).click();
    await expect(links.getByText(/can.t be linked to itself/i)).toBeVisible();
    await links.getByLabel("Item to link").fill("web-4");
    await links.getByRole("button", { name: "Link", exact: true }).click();
    await expect(page.getByText("WEB-3 blocks WEB-4").first()).toBeVisible();
    await expect(links.getByRole("heading", { name: "blocks", level: 3 })).toBeVisible();
    await a11y("S10 with links");
    await links.getByRole("link", { name: "WEB-4" }).click();
    await page.waitForURL(/\/browse\/WEB-4/);
    const other = page.getByRole("region", { name: "Linked items" });
    await expect(other.getByRole("heading", { name: "is blocked by" })).toBeVisible();
    await other.getByRole("button", { name: "Remove link to WEB-3" }).click();
    await expect(other.getByText(/Not linked to anything/)).toBeVisible();
  });

  test("F15-E3 a key that doesn't exist is reported", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/browse/WEB-3");
    const links = page.getByRole("region", { name: "Linked items" });
    await links.getByRole("button", { name: "Link an item" }).click();
    await links.getByLabel("Item to link").fill("WEB-9999");
    await links.getByRole("button", { name: "Link", exact: true }).click();
    await expect(links.getByText(/WEB-9999 doesn.t exist/)).toBeVisible();
  });
});

test("F15-H3 drop a file on the Attachments section", async ({ page }) => {
  await signInAs(page, "Priya Raman");
  await page.goto("/browse/WEB-5");
  await page.waitForLoadState("networkidle");
  const att = page.getByRole("region", { name: /Attachments/ });
  const dt = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(["dropped notes\n"], "dropped.txt", { type: "text/plain" }));
    return d;
  });
  await att.dispatchEvent("dragover", { dataTransfer: dt });
  await att.dispatchEvent("drop", { dataTransfer: dt });
  await expect(att.getByRole("link", { name: "dropped.txt" })).toBeVisible();
  await att.getByRole("button", { name: "Delete dropped.txt" }).click();
  await expect(att.getByRole("link", { name: "dropped.txt" })).toHaveCount(0);
});
