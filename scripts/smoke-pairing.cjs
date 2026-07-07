// Smoke test for QR device pairing (EV-030).
// Verifies: device 1 generates a PIN-encrypted pairing bundle; device 2 opens it
// with the correct PIN and derives the SAME account identity (so relay sync will
// share the same data); a wrong PIN fails.

const { Vault, generateRecoveryPhrase } = require("../core-wasm/pkg-node/envaulte_core_wasm.js");

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

// Device 1: create an account from a fresh recovery phrase.
const phrase = generateRecoveryPhrase();
const device1 = Vault.fromPhrase(phrase, "");
const pub1 = device1.accountPublicKeyHex();

// Device 1: make a pairing bundle under a PIN.
const pin = "739412";
const bundle = device1.makePairingBundle(pin);
assert(typeof bundle === "string" && bundle.length > 0, "bundle produced");
assert(!bundle.includes(phrase.split(" ")[0]), "bundle does not contain recovery words");

// Device 2: open the bundle with the correct PIN -> same account.
const device2 = Vault.fromPairing(bundle, pin);
const pub2 = device2.accountPublicKeyHex();
assert(pub1 === pub2, `paired device shares account identity (${pub1} === ${pub2})`);

// Wrong PIN must fail.
let wrongFailed = false;
try {
  Vault.fromPairing(bundle, "000000");
} catch {
  wrongFailed = true;
}
assert(wrongFailed, "wrong PIN is rejected");

// A different account must NOT match.
const other = Vault.fromPhrase(generateRecoveryPhrase(), "");
assert(other.accountPublicKeyHex() !== pub1, "a different account has a different identity");

console.log("RESULT: PASS — QR pairing derives the same account with the right PIN, rejects wrong PIN.");
