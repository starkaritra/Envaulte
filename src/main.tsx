import React from "react";
import ReactDOM from "react-dom/client";
import { CssBaseline, ThemeProvider } from "@mui/material";
import App from "./App";
import "./styles.css";
import { appTheme } from "./theme";

if (import.meta.env.DEV) {
  // Boot-time integrity check that the Rust WASM core loaded and round-trips.
  void import("./lib/core").then(({ coreSelfCheck }) => {
    console.info("[envaulte-core] WASM self-check:", coreSelfCheck() ? "PASS" : "FAIL");
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider theme={appTheme}>
      <CssBaseline />
      <App />
    </ThemeProvider>
  </React.StrictMode>
);
