// App update checks (EV-028).
//
// Desktop uses tauri-plugin-updater against a signed `latest.json` on GitHub
// Releases and can download+install silently. Android can't (no updater on
// mobile), so it does an in-app check: compare the installed version to the
// latest GitHub Release and, if newer, offer to open the APK for the user to
// install (sideload). In a plain browser/PWA both are safe no-ops.

import type { Update } from "@tauri-apps/plugin-updater";
import { toast } from "sonner";

const GITHUB_REPO = "starkaritra/Envaulte";
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

/** Entry point called at startup. Routes to the right per-platform check. */
export async function checkForUpdates(): Promise<void> {
  const { isTauri } = await import("@tauri-apps/api/core");
  if (!isTauri()) return; // plain browser / PWA - nothing to update here

  if (isAndroid()) {
    await checkAndroidUpdate();
  } else {
    await checkDesktopUpdate();
  }
}

function isAndroid(): boolean {
  return /android/i.test(navigator.userAgent);
}

// --- Desktop (silent, signed) ----------------------------------------------

async function checkDesktopUpdate(): Promise<void> {
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) return;

    toast(`Update available: v${update.version}`, {
      description: "A new version of Envaulte is ready to install.",
      duration: Infinity,
      action: {
        label: "Update & restart",
        onClick: () => void installDesktopUpdate(update),
      },
    });
  } catch (err) {
    console.warn("[envaulte-updater] desktop update check failed:", err);
  }
}

async function installDesktopUpdate(update: Update): Promise<void> {
  const toastId = toast.loading("Downloading update...");
  try {
    await update.downloadAndInstall();
    toast.success("Update installed - restarting...", { id: toastId });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (err) {
    console.error("[envaulte-updater] desktop install failed:", err);
    toast.error("Update failed. Please try again later.", { id: toastId });
  }
}

// --- Android (in-app check -> open APK to sideload) -------------------------

async function checkAndroidUpdate(): Promise<void> {
  try {
    const { getVersion } = await import("@tauri-apps/api/app");
    const installed = await getVersion();

    const res = await fetch(LATEST_RELEASE_API, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return;
    const release = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: { name: string; browser_download_url: string }[];
    };

    const latest = (release.tag_name ?? "").replace(/^v/, "");
    if (!latest || compareSemver(latest, installed) <= 0) return; // up to date

    // Prefer a direct APK asset; fall back to the release page.
    const apk = release.assets?.find((a) => a.name.toLowerCase().endsWith(".apk"));
    const downloadUrl = apk?.browser_download_url ?? release.html_url;
    if (!downloadUrl) return;

    toast(`Update available: v${latest}`, {
      description: "Tap to download the new version, then open it to install.",
      duration: Infinity,
      action: {
        label: "Download",
        onClick: () =>
          void import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl(downloadUrl)),
      },
    });
  } catch (err) {
    console.warn("[envaulte-updater] android update check failed:", err);
  }
}

/** Compare dotted numeric versions. Returns >0 if a>b, <0 if a<b, 0 if equal. */
function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
