import { test, expect, signInAs } from "./fixtures";

test.describe("F13 roles and project settings (S19, S21)", () => {
  test("F13-H1 project admin makes a member a viewer, and it applies", async ({ page, browser, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/WEB/settings");
    await expect(page.getByRole("heading", { name: "Project settings", level: 1 })).toBeVisible();
    await a11y("S19 project settings");
    await page.getByRole("combobox", { name: "Role for Sam Okafor" }).click();
    await page.getByRole("option", { name: "Viewer" }).click();
    await expect(page.getByText("Sam Okafor is now viewer").first()).toBeVisible();
    const sam = await (await browser.newContext()).newPage();
    await signInAs(sam, "Sam Okafor");
    await sam.goto("/s/WEB/backlog");
    await expect(sam.getByText("View only").first()).toBeVisible();
    await page.getByRole("combobox", { name: "Role for Sam Okafor" }).click();
    await page.getByRole("option", { name: "Member" }).click();
    await expect(page.getByText("Sam Okafor is now member").first()).toBeVisible();
  });
  test("F13-H2 rename the project; team admins' roles are locked", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/s/OPS/settings");
    await page.getByLabel("Name").fill("Operations and Support");
    await page.getByRole("button", { name: "Save name" }).click();
    await expect(page.getByText("Name saved").first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Operations and Support project" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Role for Ana Silva" })).toHaveCount(0);
  });
  test("F13-N1 members see settings read-only", async ({ page }) => {
    await signInAs(page, "Lena Fischer");
    await page.goto("/s/WEB/settings");
    await expect(page.getByText("Only project admins can change these settings.")).toBeVisible();
    await expect(page.getByLabel("Name")).toBeDisabled();
    await expect(page.getByRole("combobox", { name: /Role for/ })).toHaveCount(0);
  });
  test("F13-H3 owner changes a team role; the only owner can't be demoted", async ({ page, a11y }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/admin/people");
    await a11y("S21 people with roles");
    await page.getByRole("combobox", { name: "Team role for Lena Fischer" }).click();
    await page.getByRole("option", { name: "Admin" }).click();
    await expect(page.getByText("Lena Fischer is now admin").first()).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Team role for Priya Raman" })).toHaveCount(0);
    await page.getByRole("combobox", { name: "Team role for Lena Fischer" }).click();
    await page.getByRole("option", { name: "Member" }).click();
    await expect(page.getByText("Lena Fischer is now member").first()).toBeVisible();
  });
  test("F13-H4 remove someone from the team, with confirmation", async ({ page }) => {
    await signInAs(page, "Priya Raman");
    await page.goto("/admin/people");
    await page.getByRole("button", { name: "Remove Kenji Mori from the team" }).click();
    const dlg = page.getByRole("dialog", { name: "Remove Kenji Mori?" });
    await dlg.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Kenji Mori removed from the team").first()).toBeVisible();
    await expect(page.getByRole("cell", { name: /Kenji Mori/ })).toHaveCount(0);
  });
  test("F13-N2 an admin can't touch the owner", async ({ page }) => {
    await signInAs(page, /^Ana S/); // F10 may have renamed her "Ana S."
    await page.goto("/admin/people");
    await expect(page.getByRole("combobox", { name: "Team role for Priya Raman" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Remove Priya Raman from the team" })).toHaveCount(0);
    await expect(page.getByRole("option", { name: "Owner" })).toHaveCount(0);
  });
});
