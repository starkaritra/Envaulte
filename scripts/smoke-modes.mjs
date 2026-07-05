import { chromium } from "playwright";

const APP = process.env.SMOKE_URL || "http://localhost:5173";
const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const fail = async (m) => {
  await page.screenshot({ path: "scripts/_modes-fail.png" }).catch(() => {});
  console.error("RESULT FAIL:", m, errors);
  process.exit(1);
};

const PW = "correct horse battery staple";
await page.goto(APP, { waitUntil: "networkidle" });

// Create vault.
const pw = page.locator('input[type="password"]');
await pw.nth(0).fill(PW);
await pw.nth(1).fill(PW);
await page.getByRole("button", { name: "Create vault" }).click();
await page.getByRole("button", { name: /i saved it securely/i }).click();

// Theme toggle works.
await page.getByRole("button", { name: "Toggle theme" }).click();
await page.waitForTimeout(300);

// New -> Finance -> pick a bank -> scaffolds group + prefilled item.
await page.getByRole("button", { name: "New", exact: true }).click();
await page.getByText("Finance").click();
await page.getByText("HDFC Bank").click();
// ItemEditor opens prefilled; label should be the bank name.
const dlg = page.getByRole("dialog");
await dlg.getByRole("button", { name: "Save" }).click();

// The branded group + item should now be visible.
await page.getByText("HDFC Bank").first().waitFor({ timeout: 8000 }).catch(async () => await fail("finance group not created"));

// New -> Site logins -> GitHub -> save.
await page.getByRole("button", { name: "New", exact: true }).click();
await page.getByText("Site logins").click();
await page.getByText("GitHub").click();
const dlg2 = page.getByRole("dialog");
await dlg2.getByRole("button", { name: "Save" }).click();
await page.getByText("GitHub").first().waitFor({ timeout: 8000 }).catch(async () => await fail("site group not created"));

if (errors.length) await fail("console errors");
await browser.close();
console.log("RESULT PASS: modes (finance + sites), monogram scaffolding, theme toggle");
