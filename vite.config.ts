import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import wasm from "vite-plugin-wasm";
import topLevelAwait from "vite-plugin-top-level-await";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // The sync relay origin the CSP must allow. Kept in a gitignored `.env.local`
  // (VITE_SYNC_URL) so the deployer's personal relay is not baked into the repo.
  const syncOrigin = env.VITE_SYNC_URL ? new URL(env.VITE_SYNC_URL).origin : "";

  return {
    plugins: [
      react(),
      wasm(),
      topLevelAwait(),
      {
        // Inject the relay origin into the CSP connect-src at build time.
        name: "csp-sync-origin",
        transformIndexHtml(html: string) {
          return html.replace(/%SYNC_ORIGIN%/g, syncOrigin);
        },
      },
    ],
    // Tauri dev: don't clobber the Rust build log, use a fixed port, and never let
    // Vite's file watcher touch src-tauri/target (cargo locks build artifacts there,
    // which crashes the watcher with EBUSY on Windows).
    clearScreen: false,
    server: {
      port: 5173,
      strictPort: true,
      watch: {
        ignored: ["**/src-tauri/**"],
      },
    },
    build: {
      target: "esnext",
      rollupOptions: {
        output: {
          manualChunks: {
            react: ["react", "react-dom"],
            mui: ["@mui/material", "@mui/icons-material", "@emotion/react", "@emotion/styled"],
            dexie: ["dexie"],
          },
        },
      },
    },
  };
});
