import { chromium } from "playwright";

const URL = process.env.SMOKE_URL || "http://localhost:5173";
const browser = await chromium.launch();
const page = await browser.newPage();

const messages = [];
const errors = [];
page.on("console", (msg) => messages.push(msg.text()));
page.on("pageerror", (err) => errors.push(err.message));

await page.goto(URL, { waitUntil: "networkidle" });
// Give the dev-only async self-check a moment to run.
await page.waitForTimeout(2500);

const selfCheck = messages.find((m) => m.includes("[envaulte-core] WASM self-check"));
console.log("self-check log:", selfCheck ?? "(not found)");
const wasmErrors = messages.filter((m) => /Content Security Policy|WebAssembly/i.test(m));
console.log("csp/wasm errors:", wasmErrors);
console.log("page errors:", errors);

await browser.close();

if (!selfCheck || !selfCheck.includes("PASS")) {
  console.error("RESULT FAIL: WASM core did not self-check PASS in the browser");
  process.exit(1);
}
console.log("RESULT PASS: WASM core loaded + round-tripped in the browser via Vite");
