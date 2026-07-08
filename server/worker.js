// Envaulte zero-knowledge sync relay (Cloudflare Worker + D1) — plain JS build.
//
// The server authenticates an account by verifying an Ed25519 signature over a
// one-time challenge (the account IS the public key — no email, no password).
// It then stores and serves opaque, client-encrypted CRDT change blobs and
// wrapped profile DEKs. It never sees plaintext, keys, or even the CRDT
// structure — every payload is ciphertext produced on the client.
//
// Requires a D1 binding named `DB` (Settings -> Bindings -> D1 database).

const CHALLENGE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    // Cheap per-IP rate limit to protect the free tier from abuse. The relay
    // only holds ciphertext, so this is a denial-of-service guard, not access
    // control (that's the Ed25519 challenge). ~120 requests/min/IP.
    const rl = await rateLimit(request, env);
    if (!rl.ok) {
      return json({ error: "rate limited" }, 429, { "retry-after": String(rl.retryAfter) });
    }
    await ensureSchema(env);
    try {
      return await route(request, env);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "error" }, 500);
    }
  },
};

const RL_WINDOW_MS = 60 * 1000; // 1 minute
const RL_MAX = 120; // requests per window per IP

// Fixed-window counter keyed by client IP, stored in D1. Best-effort: if the
// table write races, we fail open rather than block legitimate traffic.
async function rateLimit(request, env) {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For") ||
    "unknown";
  const now = Date.now();
  const windowStart = now - (now % RL_WINDOW_MS);
  const key = `${ip}:${windowStart}`;
  try {
    await env.DB.prepare(
      "INSERT INTO ratelimit (k, count, window_start) VALUES (?1, 1, ?2) " +
        "ON CONFLICT(k) DO UPDATE SET count = count + 1"
    )
      .bind(key, windowStart)
      .run();
    const row = await env.DB.prepare("SELECT count FROM ratelimit WHERE k = ?1")
      .bind(key)
      .first();
    const count = row?.count ?? 1;
    if (count > RL_MAX) {
      return { ok: false, retryAfter: Math.ceil((windowStart + RL_WINDOW_MS - now) / 1000) };
    }
    return { ok: true };
  } catch {
    return { ok: true }; // fail open
  }
}

async function route(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean); // e.g. ["v1","profiles","<id>","changes"]
  const { method } = request;

  if (parts[0] !== "v1") return json({ error: "not found" }, 404);

  if (method === "POST" && parts[1] === "challenge") return handleChallenge(request, env);
  if (method === "POST" && parts[1] === "auth") return handleAuth(request, env);

  // All routes below require a valid bearer token.
  const pubkey = await authenticate(request, env);
  if (!pubkey) return json({ error: "unauthorized" }, 401);

  if (parts[1] === "profiles" && parts.length === 2 && method === "GET") {
    return listProfiles(env, pubkey);
  }
  if (parts[1] === "profiles" && parts.length === 3 && method === "PUT") {
    return putProfile(request, env, pubkey, parts[2]);
  }
  if (parts[1] === "profiles" && parts[3] === "changes" && method === "POST") {
    return postChanges(request, env, pubkey, parts[2]);
  }
  if (parts[1] === "profiles" && parts[3] === "changes" && method === "GET") {
    return getChanges(env, pubkey, parts[2], url.searchParams.get("since"));
  }

  return json({ error: "not found" }, 404);
}

// --- Auth ------------------------------------------------------------------

async function handleChallenge(request, env) {
  const { pubkey } = await request.json();
  if (!isHex32(pubkey)) return json({ error: "bad pubkey" }, 400);

  const nonce = toBase64(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Date.now() + CHALLENGE_TTL_MS;
  await env.DB.prepare(
    "INSERT INTO challenges (pubkey, nonce, expires_at) VALUES (?1, ?2, ?3) " +
      "ON CONFLICT(pubkey) DO UPDATE SET nonce = ?2, expires_at = ?3"
  )
    .bind(pubkey, nonce, expires)
    .run();

  return json({ nonce });
}

async function handleAuth(request, env) {
  const { pubkey, signature } = await request.json();
  if (!isHex32(pubkey)) return json({ error: "bad pubkey" }, 400);

  const row = await env.DB.prepare(
    "SELECT nonce, expires_at FROM challenges WHERE pubkey = ?1"
  )
    .bind(pubkey)
    .first();
  if (!row || row.expires_at < Date.now()) return json({ error: "no valid challenge" }, 401);

  const ok = await verifyEd25519(pubkey, fromBase64(row.nonce), fromBase64(signature));
  if (!ok) return json({ error: "bad signature" }, 401);

  await env.DB.prepare("DELETE FROM challenges WHERE pubkey = ?1").bind(pubkey).run();

  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  await env.DB.prepare(
    "INSERT INTO tokens (token, pubkey, expires_at) VALUES (?1, ?2, ?3)"
  )
    .bind(token, pubkey, expiresAt)
    .run();

  return json({ token, expiresAt });
}

async function authenticate(request, env) {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const row = await env.DB.prepare(
    "SELECT pubkey, expires_at FROM tokens WHERE token = ?1"
  )
    .bind(token)
    .first();
  if (!row || row.expires_at < Date.now()) return null;
  return row.pubkey;
}

// --- Profiles + changes ----------------------------------------------------

async function listProfiles(env, pubkey) {
  const rows = await env.DB.prepare(
    "SELECT profile_id, wrapped_dek FROM profiles WHERE pubkey = ?1"
  )
    .bind(pubkey)
    .all();
  return json({
    profiles: (rows.results ?? []).map((r) => ({
      profileId: r.profile_id,
      wrappedDek: r.wrapped_dek,
    })),
  });
}

async function putProfile(request, env, pubkey, profileId) {
  const { wrappedDek } = await request.json();
  if (typeof wrappedDek !== "string") return json({ error: "bad body" }, 400);
  await env.DB.prepare(
    "INSERT INTO profiles (pubkey, profile_id, wrapped_dek) VALUES (?1, ?2, ?3) " +
      "ON CONFLICT(pubkey, profile_id) DO UPDATE SET wrapped_dek = ?3"
  )
    .bind(pubkey, profileId, wrappedDek)
    .run();
  return json({ ok: true });
}

async function postChanges(request, env, pubkey, profileId) {
  const { blobs } = await request.json();
  if (!Array.isArray(blobs)) return json({ error: "bad body" }, 400);

  let accepted = 0;
  for (const blob of blobs) {
    if (typeof blob !== "string") continue;
    const hash = await sha256hex(fromBase64(blob));
    const res = await env.DB.prepare(
      "INSERT OR IGNORE INTO changes (pubkey, profile_id, hash, blob) VALUES (?1, ?2, ?3, ?4)"
    )
      .bind(pubkey, profileId, hash, blob)
      .run();
    accepted += res.meta.changes ?? 0;
  }
  return json({ accepted });
}

async function getChanges(env, pubkey, profileId, since) {
  const cursor = Number(since ?? "0") || 0;
  const rows = await env.DB.prepare(
    "SELECT seq, blob FROM changes WHERE pubkey = ?1 AND profile_id = ?2 AND seq > ?3 ORDER BY seq"
  )
    .bind(pubkey, profileId, cursor)
    .all();
  const changes = rows.results ?? [];
  const nextCursor = changes.length ? changes[changes.length - 1].seq : cursor;
  return json({ cursor: nextCursor, changes });
}

// --- Schema ----------------------------------------------------------------

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS challenges (pubkey TEXT PRIMARY KEY, nonce TEXT NOT NULL, expires_at INTEGER NOT NULL)"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS tokens (token TEXT PRIMARY KEY, pubkey TEXT NOT NULL, expires_at INTEGER NOT NULL)"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS profiles (pubkey TEXT NOT NULL, profile_id TEXT NOT NULL, wrapped_dek TEXT NOT NULL, PRIMARY KEY (pubkey, profile_id))"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, pubkey TEXT NOT NULL, profile_id TEXT NOT NULL, hash TEXT NOT NULL, blob TEXT NOT NULL, UNIQUE(pubkey, profile_id, hash))"
    ),
    env.DB.prepare(
      "CREATE INDEX IF NOT EXISTS idx_changes_pull ON changes (pubkey, profile_id, seq)"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS ratelimit (k TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL)"
    ),
  ]);
  schemaReady = true;
}

// --- Helpers ---------------------------------------------------------------

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...corsHeaders(), ...extraHeaders },
  });
}

// Permissive CORS: the server holds only ciphertext and every request is
// authenticated by signature/token, so any origin may call it.
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "86400",
  };
}

function isHex32(s) {
  return typeof s === "string" && /^[0-9a-fA-F]{64}$/.test(s);
}

async function verifyEd25519(pubkeyHex, message, signature) {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      fromHex(pubkeyHex),
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    return await crypto.subtle.verify({ name: "Ed25519" }, key, signature, message);
  } catch {
    return false;
  }
}

async function sha256hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}

function toBase64(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
function fromBase64(s) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
