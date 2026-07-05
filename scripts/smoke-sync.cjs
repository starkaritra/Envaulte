// End-to-end sync test: two "devices" (same recovery phrase) sync a profile
// through the local zero-knowledge Worker.
const wasm = require("../core-wasm/pkg-node/envaulte_core_wasm.js");

const BASE = (process.env.SYNC_URL || "http://127.0.0.1:8787") + "/v1";

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

async function api(path, method, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  return { status: res.status, data };
}

async function authFor(vault) {
  const pubkey = vault.accountPublicKeyHex();
  const ch = await api("/challenge", "POST", { pubkey });
  assert(ch.status === 200 && ch.data.nonce, "challenge issued");
  const signature = vault.signChallenge(ch.data.nonce);
  const auth = await api("/auth", "POST", { pubkey, signature });
  assert(auth.status === 200 && auth.data.token, "auth returns token");
  return auth.data.token;
}

(async () => {
  const phrase = wasm.generateRecoveryPhrase();
  const profileId = crypto.randomUUID();

  // --- Device A: create, push ---
  const a = wasm.Vault.fromPhrase(phrase, "");
  const tokenA = await authFor(a);

  const created = JSON.parse(a.createProfile(profileId, "Personal"));
  const wrappedDekStr = JSON.stringify(created.wrappedDek);
  const put = await api(`/profiles/${profileId}`, "PUT", { wrappedDek: wrappedDekStr }, tokenA);
  assert(put.status === 200, "profile registered");

  const groupBlob = a.upsertGroup(
    profileId,
    JSON.stringify({
      id: "g1",
      name: "Acme Bank",
      website: "",
      color: "#0B5D55",
      notes: "",
      createdAt: "t0",
      updatedAt: "t0",
    })
  );
  const itemBlob = a.upsertItem(
    profileId,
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
  const push = await api(
    `/profiles/${profileId}/changes`,
    "POST",
    { blobs: [created.blob, groupBlob, itemBlob] },
    tokenA
  );
  assert(push.status === 200 && push.data.accepted === 3, "3 changes accepted");

  // Idempotency: pushing the same blobs again accepts 0.
  const push2 = await api(
    `/profiles/${profileId}/changes`,
    "POST",
    { blobs: [created.blob, groupBlob, itemBlob] },
    tokenA
  );
  assert(push2.data.accepted === 0, "duplicate push is idempotent");

  // --- Device B: same phrase, pull, decrypt, verify ---
  const b = wasm.Vault.fromPhrase(phrase, "");
  const tokenB = await authFor(b);

  const profiles = await api("/profiles", "GET", null, tokenB);
  assert(profiles.data.profiles.length === 1, "device B sees the profile");
  const remote = profiles.data.profiles[0];
  assert(remote.profileId === profileId, "same profile id");

  const pulled = await api(`/profiles/${profileId}/changes?since=0`, "GET", null, tokenB);
  assert(pulled.data.changes.length === 3, "device B pulls 3 changes");

  b.openProfile(
    remote.wrappedDek,
    pulled.data.changes.map((c) => c.blob)
  );
  const snap = JSON.parse(b.snapshot(profileId));
  assert(snap.name === "Personal", "profile name decrypted");
  assert(snap.items.i1 && snap.items.i1.fields[0].value === "s3cret", "secret synced + decrypted");

  // --- Auth rejects a bad signature (different key signs the challenge) ---
  const pubkey = a.accountPublicKeyHex();
  const ch = await api("/challenge", "POST", { pubkey });
  const other = wasm.Vault.fromPhrase(wasm.generateRecoveryPhrase(), "");
  const badSig = other.signChallenge(ch.data.nonce);
  const badAuth = await api("/auth", "POST", { pubkey, signature: badSig });
  assert(badAuth.status === 401, "forged signature rejected");

  // --- Unauthenticated request is rejected ---
  const noAuth = await api("/profiles", "GET", null, null);
  assert(noAuth.status === 401, "missing token rejected");

  console.log("RESULT PASS: zero-knowledge sync verified (push, pull, decrypt, auth)");
})();
