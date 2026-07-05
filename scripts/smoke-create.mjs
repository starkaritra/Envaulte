import { chromium } from "playwright";

const URL = process.env.SMOKE_URL || "http://localhost:5173";

const browser = await chromium.launch();
const page = await browser.newPage();

const cspViolations = [];
const pageErrors = [];
page.on("console", (msg) => {
  const text = msg.text();
  if (/Content Security Policy|wasm|WebAssembly/i.test(text)) cspViolations.push(text);
});
page.on("pageerror", (err) => pageErrors.push(err.message));

await page.goto(URL, { waitUntil: "networkidle" });

// Fresh vault: fill master password + submit (button says "Create vault").
await page.getByLabel("Master password").first().fill("correct horse battery staple");
await page.getByRole("button", { name: /create vault/i }).click();

// Success => the recovery-key dialog appears.
let ok = false;
try {
  await page.getByText(/save your recovery key/i).waitFor({ timeout: 15000 });
  ok = true;
} catch {
  ok = false;
}

const toast = await page
  .locator(".MuiSnackbarContent-message")
  .first()
  .textContent()
  .catch(() => null);

console.log("recovery dialog shown:", ok);
console.log("toast:", toast);
console.log("csp/wasm console msgs:", cspViolations);
console.log("page errors:", pageErrors);

await browser.close();

if (!ok) {
  console.error("RESULT FAIL: vault was not created");
  process.exit(1);
}
console.log("RESULT PASS: vault created under strict CSP");
