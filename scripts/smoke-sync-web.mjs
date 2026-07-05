import { chromium } from "playwright";

const APP = process.env.SMOKE_URL || "http://localhost:5173";
const browser = await chromium.launch();

function fail(msg, errors) {
  console.error("RESULT FAIL:", msg);
  if (errors) console.error(errors);
  process.exit(1);
}

const PW = "correct horse battery staple";
const PW2 = "new master password xyz";

// --- Device A: create, add item, sync up ---
const ctxA = await browser.newContext();
const a = await ctxA.newPage();
const errorsA = [];
a.on("pageerror", (e) => errorsA.push(e.message));
await a.goto(APP, { waitUntil: "networkidle" });

const pwA = a.locator('input[type="password"]');
await pwA.nth(0).fill(PW);
await pwA.nth(1).fill(PW);
await a.getByRole("button", { name: "Create vault" }).click();

await a.getByText(/save your recovery phrase/i).waitFor({ timeout: 15000 }).catch(() => fail("no phrase dialog"));
// Capture the 24 words from the chips ("1. word" -> "word").
const chipTexts = await a.getByRole("dialog").locator(".MuiChip-label").allInnerTexts();
const phrase = chipTexts.map((t) => t.replace(/^\d+\.\s*/, "").trim()).join(" ");
if (phrase.split(" ").length !== 24) fail("could not capture 24-word phrase");
await a.getByRole("button", { name: /i saved it securely/i }).click();

// Add a group + item.
await a.getByRole("button", { name: "Add", exact: true }).click();
let dlg = a.getByRole("dialog");
await dlg.getByLabel("Name").fill("Acme Bank");
await dlg.getByRole("button", { name: "Save" }).click();
await a.getByRole("heading", { name: "Acme Bank" }).waitFor();

await a.getByRole("button", { name: "Add item" }).click();
dlg = a.getByRole("dialog");
await dlg.getByLabel("Label").fill("Net banking");
await dlg.getByRole("button", { name: "Save" }).click();
await a.getByText("Net banking").waitFor();

// Sync up.
await a.getByRole("button", { name: "Sync" }).click();
dlg = a.getByRole("dialog");
await dlg.getByLabel("Sync server URL").fill("http://127.0.0.1:8787");
await dlg.getByRole("button", { name: "Sync now" }).click();
await a.getByText("Synced.").waitFor({ timeout: 15000 }).catch(() => fail("device A sync failed", errorsA));
if (errorsA.length) fail("device A console errors", errorsA);

// --- Device B: fresh storage, recover via phrase, sync down ---
const ctxB = await browser.newContext();
const b = await ctxB.newPage();
const errorsB = [];
b.on("pageerror", (e) => errorsB.push(e.message));
await b.goto(APP, { waitUntil: "networkidle" });

// Recover: enter phrase + new master password.
await b.getByLabel(/recovery phrase/i).fill(phrase);
await b.getByLabel("New master password").fill(PW2);
await b.getByRole("button", { name: /restore on this device|reset password/i }).click();
// After reset, unlock with the new password.
await b.getByRole("button", { name: "Unlock" }).waitFor({ timeout: 8000 });
await b.locator('input[type="password"]').first().fill(PW2);
await b.getByRole("button", { name: "Unlock" }).click();
await b.getByRole("button", { name: "Sync" }).waitFor({ timeout: 8000 }).catch(() => fail("device B did not unlock", errorsB));

// Sync down: should adopt the profile created on device A.
await b.getByRole("button", { name: "Sync" }).click();
dlg = b.getByRole("dialog");
await dlg.getByLabel("Sync server URL").fill("http://127.0.0.1:8787");
await dlg.getByRole("button", { name: "Sync now" }).click();
await b.getByText("Synced.").waitFor({ timeout: 15000 }).catch(() => fail("device B sync failed", errorsB));
await b.getByRole("button", { name: "Close" }).click();

// The item created on device A must now be visible on device B.
await b.getByText("Net banking").waitFor({ timeout: 10000 }).catch(() => fail("item did not sync to device B", errorsB));
if (errorsB.length) fail("device B console errors", errorsB);

await browser.close();
console.log("RESULT PASS: cross-device E2E sync in the browser (A creates -> B recovers + pulls)");
