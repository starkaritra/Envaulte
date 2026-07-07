// Desktop auto-update (EV-028).
//
// When Envaulte runs inside the Tauri desktop shell, this checks a signed
// `latest.json` on GitHub Releases and offers to download + install the update,
// then relaunches. In a plain browser or the PWA build there is no Tauri
// runtime, so every call is a safe no-op. Android uses a separate in-app APK
// check (not this module).

import type { Update } from "@tauri-apps/plugin-updater";
import { toast } from "sonner";

/**
 * Check for a newer signed desktop release and, if the user accepts, install it.
 * Fire-and-forget; failures are logged but never block app startup.
 */
export async function checkForUpdates(): Promise<void> {
  // Only meaningful inside the Tauri desktop shell.
  const { isTauri } = await import("@tauri-apps/api/core");
  if (!isTauri()) return;

  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) return; // already up to date

    toast(`Update available: v${update.version}`, {
      description: "A new version of Envaulte is ready to install.",
      duration: Infinity,
      action: {
        label: "Update & restart",
        onClick: () => void installUpdate(update),
      },
    });
  } catch (err) {
    console.warn("[envaulte-updater] update check failed:", err);
  }
}

async function installUpdate(update: Update): Promise<void> {
  const toastId = toast.loading("Downloading update…");
  try {
    await update.downloadAndInstall();
    toast.success("Update installed — restarting…", { id: toastId });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (err) {
    console.error("[envaulte-updater] install failed:", err);
    toast.error("Update failed. Please try again later.", { id: toastId });
  }
}
