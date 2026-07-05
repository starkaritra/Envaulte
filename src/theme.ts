import { createTheme, type Theme } from "@mui/material/styles";

export type ThemeMode = "dark" | "light";

const TEAL = "#12b3a0";
const TEAL_DEEP = "#0b5d55";

// Deep-slate "vault" palette (dark) + a calm paper palette (light). One accent
// (teal) carries brand; everything else stays neutral for a minimal feel.
export function makeTheme(mode: ThemeMode): Theme {
  const dark = mode === "dark";

  return createTheme({
    palette: {
      mode,
      primary: { main: dark ? TEAL : TEAL_DEEP },
      secondary: { main: "#6b7a99" },
      background: dark
        ? { default: "#0b0f14", paper: "#141a22" }
        : { default: "#f5f7f9", paper: "#ffffff" },
      divider: dark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)",
      text: dark
        ? { primary: "#e6edf3", secondary: "#9aa7b4" }
        : { primary: "#0f172a", secondary: "#5b6b7b" },
    },
    shape: { borderRadius: 14 },
    typography: {
      fontFamily: `"Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif`,
      h2: { letterSpacing: -1.4, fontWeight: 800 },
      h4: { letterSpacing: -0.6, fontWeight: 700 },
      h5: { letterSpacing: -0.3, fontWeight: 700 },
      h6: { fontWeight: 700 },
      button: { textTransform: "none", fontWeight: 600 },
      overline: { letterSpacing: 1, fontWeight: 600 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundImage: dark
              ? "radial-gradient(1200px 600px at 100% -10%, rgba(18,179,160,0.10), transparent 60%)"
              : "radial-gradient(1200px 600px at 100% -10%, rgba(11,93,85,0.06), transparent 60%)",
            backgroundAttachment: "fixed",
          },
          "*": { scrollbarWidth: "thin" },
        },
      },
      MuiPaper: {
        styleOverrides: { root: { backgroundImage: "none" } },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            border: `1px solid ${dark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.06)"}`,
            boxShadow: dark
              ? "0 10px 40px rgba(0,0,0,0.35)"
              : "0 12px 40px rgba(15,23,42,0.06)",
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { borderRadius: 12 } },
      },
      MuiChip: {
        styleOverrides: { root: { fontWeight: 600 } },
      },
      MuiDialog: {
        styleOverrides: { paper: { borderRadius: 18 } },
      },
      MuiAppBar: {
        styleOverrides: {
          root: {
            backdropFilter: "blur(10px)",
            backgroundColor: dark ? "rgba(20,26,34,0.7)" : "rgba(255,255,255,0.7)",
          },
        },
      },
    },
  });
}
