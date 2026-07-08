# Releasing & Updating Envaulte

The complete maintainer playbook for cutting a new release and shipping rolling updates. Envaulte
ships as a single codebase (one Rust core + one web UI) to **desktop** (Windows/macOS/Linux) and
**Android**, distributed **$0** via **GitHub Releases** (see `decisions.md` EV-028). This doc is the
authoritative how-to; the *why* lives in `decisions.md` (anchors `EV-NNN`).

> First-time setup (one-off) is in [§6](#6-one-time-setup-first-release-only). Routine releases are
> [§3](#3-cutting-a-release-routine). If a build fails, jump to [§7 Troubleshooting](#7-troubleshooting).

---

## 1. How updates reach users

| Platform | Channel | Update mechanism |
| --- | --- | --- |
| **Desktop** (Win/macOS/Linux) | GitHub Releases installers | **Silent auto-update** via `tauri-plugin-updater`. On launch the app reads the signed `latest.json` on the *latest* release; if newer, it downloads + verifies the minisign signature and installs, then relaunches. (`src/lib/updater.ts`) |
| **Android** | GitHub Releases `.apk` | **In-app update check**: on launch the app queries `api.github.com/.../releases/latest`, compares the installed version, and if newer shows a toast that opens the APK to sideload. No Google Play. (`src/lib/updater.ts`) |

Both are driven by the same **version number** and the **tagged GitHub Release** the CI produces.

---

## 2. Versioning

- **Semantic versioning**, tag-driven: tags look like `vMAJOR.MINOR.PATCH` (e.g. `v0.3.1`).
- The version string must match in **three files** before tagging:
  - `package.json` → `"version"`
  - `src-tauri/tauri.conf.json` → `"version"`  ← drives the desktop bundle version + updater compare
  - `src-tauri/Cargo.toml` → `version` (then refresh the lock: `cargo update -p envaulte-desktop`)
- The git **tag** (`vX.Y.Z`) must equal that version with a `v` prefix. The Android in-app check and
  the desktop updater both compare against it.
- **Always bump** for every release. Re-using a version silently breaks the updater compare.

---

## 3. Cutting a release (routine)

Once [§6 one-time setup](#6-one-time-setup-first-release-only) is done, a release is just:

1. **Bump the version** in the three files above (§2); commit.
   ```
   # after editing the three files:
   cd src-tauri && cargo update -p envaulte-desktop && cd ..
   git commit -am "chore(release): bump version to X.Y.Z"
   ```
2. **Push** `v3` to the remote (via GitHub Desktop as the repo owner, or `git push`).
3. **Create the release** on GitHub → **Releases → Draft a new release**:
   - **Choose a tag** → `vX.Y.Z` → *Create new tag on publish*.
   - **Target** → `v3` (the tag must point at the pushed commit).
   - Title `Envaulte vX.Y.Z`, add release notes, **Publish**.
4. **CI runs automatically** (`.github/workflows/release.yml`, triggered by the `v*` tag):
   - `release` job (Windows/macOS/Linux): builds the WASM core, then builds + **signs** the desktop
     installers and generates `latest.json`, uploading them to the release.
   - `android` job (after `release` succeeds): builds + **signs** the APK and uploads
     `Envaulte_vX.Y.Z_android.apk` to the release.
5. **Verify** the release page has: 3 desktop installer sets (+ `.sig`), `latest.json`, and the
   Android `.apk`. Existing installs will now auto-update (desktop) / prompt (Android).

> **Tip:** you can create the tag with GitHub Desktop instead (History → right-click commit → Create
> Tag → push). Publishing a release via the web is only one way to create the tag — any pushed `v*`
> tag triggers the workflow.

---

## 4. What the CI does (`.github/workflows/release.yml`)

- **Trigger:** push of a tag matching `v*` (also `workflow_dispatch` for manual runs).
- **`release` matrix** — `windows-latest`, `macos-latest`, `ubuntu-22.04`:
  installs Node + Rust (+ `wasm32-unknown-unknown`, and `aarch64-apple-darwin` on macOS), Linux
  system deps (webkit2gtk etc.), `wasm-pack`; runs `npm ci`, `npm run build:wasm`, then
  `tauri-apps/tauri-action` to build/sign/publish (draft release, `includeUpdaterJson: true`).
- **`android` job** (`needs: release`) — `ubuntu-22.04`:
  JDK 17 + Android SDK + NDK `26.1.10909125` + Rust android targets + WASM core; decodes the release
  keystore from secrets → writes `keystore.properties`; `tauri android build --apk`; renames to
  `Envaulte_<tag>_android.apk`; `gh release upload`.
- **`VITE_SYNC_URL`** is injected into both jobs from a secret so the sync relay URL is baked in
  (it is **not** in the repo).

> `android` runs only if **all** `release` matrix legs pass (a single leg failure marks the job
> failed and `needs` skips Android). Fix desktop first, then re-cut.

---

## 5. Secrets & signing keys (critical)

CI needs these **GitHub Actions secrets** (Settings → Secrets and variables → Actions):

| Secret | What it is |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | minisign private key that signs desktop updater artifacts (contents of `envaulte-updater.key`) |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | password for that key |
| `ANDROID_KEYSTORE_BASE64` | base64 of the Android release keystore (`envaulte-release.jks`) |
| `ANDROID_KEYSTORE_PASSWORD` | keystore store password |
| `ANDROID_KEY_ALIAS` | `envaulte` |
| `ANDROID_KEY_PASSWORD` | key password (same as store password as generated) |
| `VITE_SYNC_URL` | the deployed relay URL, e.g. `https://envaulte-sync.<sub>.workers.dev` |

> **⚠️ One-way door — back these keys up offline.** GitHub secrets are write-only (you can't read
> them back). The **only** readable copies of `envaulte-updater.key` and `envaulte-release.jks` are
> wherever you saved them. **If you lose the updater key**, existing desktop installs will reject all
> future updates (signature won't verify) — you'd have to ship a fresh installer out-of-band. **If you
> lose the Android keystore**, you can't publish an APK that updates over an existing install (Android
> refuses a different signer). Keep encrypted offline backups. Never commit them (they're gitignored).

**Regenerating a key** (only if starting fresh / after loss — accepts the break above):
- Updater: `npx tauri signer generate -w envaulte-updater.key` → put the **public** key in
  `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`.
- Android keystore: `keytool -genkeypair -v -keystore envaulte-release.jks -alias envaulte -keyalg RSA -keysize 2048 -validity 10000`.

---

## 6. One-time setup (first release only)

Already done for the current repo; documented for a fresh fork/clone.

1. **Updater signing key** — generate, set `pubkey` in `tauri.conf.json`, add the two
   `TAURI_SIGNING_*` secrets.
2. **Android release keystore** — generate `envaulte-release.jks`; the signing config in
   `src-tauri/gen/android/app/build.gradle.kts` reads a gitignored `keystore.properties`
   (`storeFile`/`storePassword`/`keyAlias`/`keyPassword`). Add the four `ANDROID_*` secrets
   (`ANDROID_KEYSTORE_BASE64` = `base64 -w0 envaulte-release.jks`).
3. **Sync relay** — deploy `server/worker.js` to a Cloudflare Worker with a **D1** database bound as
   `DB` (see [§9](#9-the-sync-relay)); set `VITE_SYNC_URL` locally in `.env.local` and as a CI secret.
4. **App identifier** is fixed at `io.github.starkaritra.envaulte` (one-way door for any store;
   EV-026). Don't change it.
5. (When the repo goes public) enable **Settings → Code security → Private vulnerability reporting**
   so the `SECURITY.md` link works (free only on public repos).

---

## 7. Troubleshooting

- **`error: target tuple in channel name 'stable-x86_64-pc-windows-msvc'` (Linux/macOS wasm build).**
  `rust-toolchain.toml` pinned a host-specific channel. It must be `channel = "stable"` (fixed in
  EV-032). Never commit a `stable-<triple>` channel.
- **Android job skipped.** It `needs: release`; a failed desktop leg skips it. Fix the desktop
  matrix and re-cut.
- **Windows Developer Mode error building Android locally** (`Creation symbolic link is not allowed`).
  Turn on Windows **Developer Mode** (Settings → For developers); Tauri symlinks the `.so` into the
  APK.
- **APK signed with the debug key.** `keystore.properties` was missing → Gradle fell back to debug.
  Ensure the four `ANDROID_*` secrets are set (CI) or the local `keystore.properties` exists. Verify
  with `apksigner verify --print-certs <apk>` → expect `CN=Envaulte`.
- **Desktop app won't auto-update.** The installed build's `pubkey` must match the key that signed
  `latest.json`; the update endpoint in `tauri.conf.json` must point at
  `.../releases/latest/download/latest.json`; the release must be **published** (not draft).
- **CSP blocks a request.** `connect-src` in `index.html` is intentionally narrow (relay origin +
  `api.github.com`, injected via `%SYNC_ORIGIN%`). Add new hosts there deliberately.

---

## 8. Local build recipes (for testing before tagging)

**Desktop (signed) — Windows:**
```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content path\to\envaulte-updater.key -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = Get-Content path\to\updater-password.txt -Raw
npx tauri build   # -> src-tauri/target/release/bundle/{msi,nsis}/...
```

**Android (signed release APK) — Windows, Developer Mode ON:**
```powershell
$env:JAVA_HOME="C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot"
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
$env:NDK_HOME="$env:ANDROID_HOME\ndk\26.1.10909125"; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
# with src-tauri/gen/android/keystore.properties present:
npx tauri android build --apk --target aarch64
# -> gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
adb install -r <that.apk>
```

**Verify an APK's signer:** `apksigner verify --print-certs <apk>` (expect `CN=Envaulte`).

---

## 9. The sync relay

- Code: `server/src/index.ts` (canonical TS) and `server/worker.js` (plain-JS build for the
  Cloudflare dashboard editor — paste this one into the Worker).
- It is **zero-knowledge**: stores only ciphertext keyed by the account public key; authenticates via
  an Ed25519-signed challenge; has a per-IP rate limit. It auto-creates its D1 tables on first
  request.
- **Deploy/update:** edit `server/worker.js` → paste into the Worker in the Cloudflare dashboard →
  **Deploy**. Ensure a **D1** database is bound as `DB` (Settings → Bindings). Keep
  `server/src/index.ts` in sync as the source of truth.
- The client default URL comes from `VITE_SYNC_URL` (`.env.local` locally, secret in CI); it's also
  injected into the CSP `connect-src` at build time. It is **not** hard-coded in the repo.

---

## 10. Rollback & housekeeping

- **Bad release?** Delete the release + tag on GitHub, fix, bump to the next patch, re-cut. Don't
  reuse a version. (Desktop clients only update *forward*; ship a higher version to supersede.)
- **Empty/failed releases** (e.g. a partial build) can be deleted from the Releases page.
- **Changelog:** summarize changes in the release notes; anchor deeper rationale to `decisions.md`.

---

## 11. Future distribution (optional, not yet done)

- **PWA** channel: deploy `dist/` as an installable PWA for instant web updates (complements native).
- **Google Play** (Android): one-time $25 account, review, privacy policy; would add an AAB build +
  Play publish step. The `applicationId` is already locked and Play-ready (EV-026).
- **F-Droid**: needs reproducible builds.

See `ROADMAP.md` for the phased plan and `decisions.md` (EV-023/028/032) for the rationale.
