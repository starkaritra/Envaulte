import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@fontsource-variable/inter";
import "./styles.css";
import { ThemeModeProvider } from "./ThemeModeProvider";

if (import.meta.env.DEV) {
  // Boot-time integrity check that the Rust WASM core loaded and round-trips.
  void import("./lib/core").then(({ coreSelfCheck }) => {
    console.info("[envaulte-core] WASM self-check:", coreSelfCheck() ? "PASS" : "FAIL");
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeModeProvider>
      <App />
    </ThemeModeProvider>
  </React.StrictMode>
);

// Desktop auto-update check (no-op in the browser / PWA build).
void import("./lib/updater").then(({ checkForUpdates }) => checkForUpdates());
