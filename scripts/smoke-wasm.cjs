// Smoke test for the WASM core: exercises the full flow through the JS boundary,
// including two "devices" sharing an account + merging offline edits.
const wasm = require("../core-wasm/pkg-node/envaulte_core_wasm.js");

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

const phrase = wasm.generateRecoveryPhrase();
assert(phrase.split(" ").length === 24, "phrase should be 24 words");

// Device A: unlock, create a profile, add a group + item.
const a = wasm.Vault.fromPhrase(phrase, "");
const created = JSON.parse(a.createProfile("p1", "Personal"));
const wrappedDek = JSON.stringify(created.wrappedDek);
const initBlob = created.blob;

const groupBlob = a.upsertGroup(
  "p1",
  JSON.stringify({
    id: "g1",
    name: "Acme Bank",
    website: "acme.test",
    color: "#0B5D55",
    notes: "",
    createdAt: "t0",
    updatedAt: "t0",
  })
);
const itemBlobA = a.upsertItem(
  "p1",
  JSON.stringify({
    id: "i1",
    groupId: "g1",
    itemType: "login",
    label: "Net banking",
    fields: [{ key: "Password", value: "s3cret", secret: true }],
    website: "",
    notes: "",
    favorite: false,
    createdAt: "t0",
    updatedAt: "t0",
  })
);

const snapA = JSON.parse(a.snapshot("p1"));
assert(snapA.name === "Personal", "profile name");
assert(Object.keys(snapA.groups).length === 1, "one group");
assert(snapA.items.i1.fields[0].value === "s3cret", "secret round-trips");

// Device B: same phrase (same account + RMK), open the profile from blobs.
const b = wasm.Vault.fromPhrase(phrase, "");
assert(
  b.accountPublicKeyHex() === a.accountPublicKeyHex(),
  "same phrase => same account identity"
);
b.openProfile(wrappedDek, [initBlob, groupBlob, itemBlobA]);
const snapB = JSON.parse(b.snapshot("p1"));
assert(snapB.items.i1, "device B sees device A's item");

// Offline concurrent edits, then exchange blobs => conflict-free convergence.
const itemBlobB = b.upsertItem(
  "p1",
  JSON.stringify({
    id: "i2",
    groupId: "g1",
    itemType: "pin",
    label: "ATM PIN",
    fields: [{ key: "PIN", value: "4291", secret: true }],
    website: "",
    notes: "",
    favorite: false,
    createdAt: "t1",
    updatedAt: "t1",
  })
);
const itemBlobA2 = a.upsertItem(
  "p1",
  JSON.stringify({
    id: "i3",
    groupId: "g1",
    itemType: "secureNote",
    label: "Locker code",
    fields: [{ key: "Note", value: "12-8-31", secret: true }],
    website: "",
    notes: "",
    favorite: false,
    createdAt: "t1",
    updatedAt: "t1",
  })
);
a.applyChange("p1", itemBlobB);
b.applyChange("p1", itemBlobA2);

const finalA = JSON.parse(a.snapshot("p1"));
const finalB = JSON.parse(b.snapshot("p1"));
assert(Object.keys(finalA.items).length === 3, "device A has 3 items");
assert(Object.keys(finalB.items).length === 3, "device B has 3 items");

// Canonicalize (sort object keys recursively) before comparing, since map
// serialization order is not stable across devices.
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    return Object.keys(v)
      .sort()
      .reduce((acc, k) => {
        acc[k] = canon(v[k]);
        return acc;
      }, {});
  }
  return v;
}
assert(
  JSON.stringify(canon(finalA)) === JSON.stringify(canon(finalB)),
  "both devices converge to identical state"
);

// Wrong-account isolation: a different phrase cannot open the profile.
const other = wasm.Vault.fromPhrase(wasm.generateRecoveryPhrase(), "");
let rejected = false;
try {
  other.openProfile(wrappedDek, [initBlob]);
} catch (e) {
  rejected = true;
}
assert(rejected, "different account cannot unwrap the profile DEK");

// Local (master-password) unlock: wrap roots, reconstruct without the phrase.
const localWrapped = a.wrapLocal("master-pw-123");
const c = wasm.Vault.fromLocal("master-pw-123", localWrapped);
assert(
  c.accountPublicKeyHex() === a.accountPublicKeyHex(),
  "local unlock reconstructs the same account"
);
c.openProfile(wrappedDek, [initBlob, groupBlob, itemBlobA]);
assert(JSON.parse(c.snapshot("p1")).items.i1, "local-unlocked vault reads the profile");

let badPw = false;
try {
  wasm.Vault.fromLocal("wrong-pw", localWrapped);
} catch (e) {
  badPw = true;
}
assert(badPw, "wrong master password is rejected");

console.log("RESULT PASS: WASM core full flow + cross-device merge verified");
