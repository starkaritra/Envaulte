import { chromium } from "playwright";

const URL = process.env.SMOKE_URL || "http://localhost:5173";
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

function fail(msg) {
  console.error("RESULT FAIL:", msg);
  console.error("page errors:", errors);
  process.exit(1);
}

await page.goto(URL, { waitUntil: "networkidle" });

// --- Create vault ---
const pw = page.locator('input[type="password"]');
await pw.nth(0).fill("correct horse battery staple");
await pw.nth(1).fill("correct horse battery staple");
await page.getByRole("button", { name: "Create vault" }).click();

// --- Recovery phrase shown once ---
await page.getByText(/save your recovery phrase/i).waitFor({ timeout: 15000 }).catch(() => fail("no recovery phrase dialog"));
await page.getByRole("button", { name: /i saved it securely/i }).click();

// --- Add a group ---
await page.getByRole("button", { name: "Add", exact: true }).click();
const groupDialog = page.getByRole("dialog");
await groupDialog.getByLabel("Name").fill("Acme Bank");
await groupDialog.getByRole("button", { name: "Save" }).click();
await page.getByRole("heading", { name: "Acme Bank" }).waitFor({ timeout: 5000 }).catch(() => fail("group not shown"));

// --- Add an item ---
await page.getByRole("button", { name: "Add item" }).click();
const itemDialog = page.getByRole("dialog");
await itemDialog.getByLabel("Label").fill("Net banking");
await itemDialog.getByRole("button", { name: "Save" }).click();
await page.getByText("Net banking").waitFor({ timeout: 5000 }).catch(() => fail("item not shown"));

// --- Lock, then unlock; data must persist (IndexedDB) ---
await page.getByRole("button", { name: "Lock" }).click();
await page.getByRole("button", { name: "Unlock" }).waitFor({ timeout: 5000 }).catch(() => fail("did not return to lock screen"));
await page.locator('input[type="password"]').first().fill("correct horse battery staple");
await page.getByRole("button", { name: "Unlock" }).click();

await page.getByText("Net banking").waitFor({ timeout: 8000 }).catch(() => fail("item did not persist across lock/unlock"));

if (errors.length) fail("console/page errors present");

await browser.close();
console.log("RESULT PASS: v3 UI create -> phrase -> group -> item -> lock -> unlock -> persisted");
