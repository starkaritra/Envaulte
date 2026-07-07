import { createTheme, alpha, type Theme } from "@mui/material/styles";

export type ThemeMode = "dark" | "light";

// One accent (teal) carries the brand; everything else stays neutral for a calm,
// minimal "vault" feel. A second cool hue (indigo) is used only for subtle depth.
const TEAL = "#14c8b3";
const TEAL_DEEP = "#0c837a";
const INDIGO = "#6366f1";

// Surface tints used to fake frosted glass: a translucent panel color plus a
// hairline border, layered over the app's gradient backdrop with a backdrop blur.
const glass = (mode: ThemeMode) =>
  mode === "dark" ? "rgba(20, 27, 38, 0.62)" : "rgba(255, 255, 255, 0.72)";
const glassBorder = (mode: ThemeMode) =>
  mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.07)";

/** Deep-slate glass palette (dark) + calm frosted paper (light). */
export function makeTheme(mode: ThemeMode): Theme {
  const dark = mode === "dark";
  const primaryMain = dark ? TEAL : TEAL_DEEP;

  return createTheme({
    palette: {
      mode,
      primary: { main: primaryMain },
      secondary: { main: INDIGO },
      success: { main: "#22c55e" },
      warning: { main: "#f59e0b" },
      error: { main: "#f43f5e" },
      background: dark
        ? { default: "#070b11", paper: "#0f151d" }
        : { default: "#eef1f6", paper: "#ffffff" },
      divider: glassBorder(mode),
      text: dark
        ? { primary: "#eef3f8", secondary: "#93a1b1" }
        : { primary: "#0b1220", secondary: "#54637a" },
    },
    shape: { borderRadius: 16 },
    typography: {
      fontFamily: `"Inter Variable", "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif`,
      h2: { letterSpacing: -1.8, fontWeight: 800 },
      h3: { letterSpacing: -1.2, fontWeight: 800 },
      h4: { letterSpacing: -0.8, fontWeight: 800 },
      h5: { letterSpacing: -0.4, fontWeight: 750 },
      h6: { fontWeight: 700, letterSpacing: -0.2 },
      subtitle2: { fontWeight: 600 },
      button: { textTransform: "none", fontWeight: 650, letterSpacing: 0 },
      overline: { letterSpacing: 1.4, fontWeight: 700, fontSize: "0.66rem" },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            minHeight: "100vh",
            // Layered ambient glow: teal top-right, indigo bottom-left, over a
            // vertical base gradient. Fixed so it doesn't scroll with content.
            backgroundColor: dark ? "#070b11" : "#eef1f6",
            backgroundImage: dark
              ? `radial-gradient(1100px 640px at 100% -8%, ${alpha(TEAL, 0.16)}, transparent 55%),
                 radial-gradient(900px 620px at -6% 108%, ${alpha(INDIGO, 0.14)}, transparent 55%),
                 linear-gradient(180deg, #070b11 0%, #0a0f16 100%)`
              : `radial-gradient(1100px 640px at 100% -8%, ${alpha(TEAL_DEEP, 0.10)}, transparent 55%),
                 radial-gradient(900px 620px at -6% 108%, ${alpha(INDIGO, 0.08)}, transparent 55%),
                 linear-gradient(180deg, #eef1f6 0%, #e6ebf2 100%)`,
            backgroundAttachment: "fixed",
          },
          "*": {
            scrollbarWidth: "thin",
            scrollbarColor: dark
              ? "rgba(255,255,255,0.18) transparent"
              : "rgba(15,23,42,0.18) transparent",
          },
          "*::-webkit-scrollbar": { width: 10, height: 10 },
          "*::-webkit-scrollbar-thumb": {
            backgroundColor: dark ? "rgba(255,255,255,0.16)" : "rgba(15,23,42,0.16)",
            borderRadius: 8,
            border: "2px solid transparent",
            backgroundClip: "content-box",
          },
          "*::-webkit-scrollbar-thumb:hover": {
            backgroundColor: dark ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.28)",
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: "none" },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            backgroundColor: glass(mode),
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            border: `1px solid ${glassBorder(mode)}`,
            boxShadow: dark
              ? "0 18px 50px -12px rgba(0,0,0,0.6)"
              : "0 18px 50px -18px rgba(15,23,42,0.18)",
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 12,
            paddingInline: 18,
            transition: "transform .16s ease, box-shadow .16s ease, background .16s ease",
            "&:active": { transform: "translateY(1px)" },
          },
          contained: {
            backgroundImage: `linear-gradient(135deg, ${primaryMain}, ${dark ? INDIGO : "#3f45c9"})`,
            boxShadow: `0 8px 22px -8px ${alpha(primaryMain, 0.7)}`,
            "&:hover": {
              boxShadow: `0 12px 28px -8px ${alpha(primaryMain, 0.85)}`,
            },
          },
          outlined: {
            borderColor: glassBorder(mode),
            backdropFilter: "blur(8px)",
            "&:hover": { borderColor: alpha(primaryMain, 0.6), backgroundColor: alpha(primaryMain, 0.06) },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { fontWeight: 650, borderRadius: 9 },
        },
      },
      MuiTextField: {
        defaultProps: { variant: "outlined" },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            backgroundColor: dark ? "rgba(255,255,255,0.03)" : "rgba(15,23,42,0.02)",
            transition: "box-shadow .16s ease, border-color .16s ease",
            "&.Mui-focused": {
              boxShadow: `0 0 0 3px ${alpha(primaryMain, 0.22)}`,
            },
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 22,
            backgroundColor: dark ? "rgba(15, 21, 29, 0.86)" : "rgba(255,255,255,0.9)",
            backdropFilter: "blur(24px)",
            WebkitBackdropFilter: "blur(24px)",
            border: `1px solid ${glassBorder(mode)}`,
            backgroundImage: "none",
            // Full-screen dialogs on phones (via the `fullScreen` prop) should
            // sit flush and respect the safe-area insets (notch / gesture bar).
            "@media (max-width:600px)": {
              "&.MuiDialog-paperFullScreen": {
                borderRadius: 0,
                paddingTop: "env(safe-area-inset-top)",
                paddingBottom: "env(safe-area-inset-bottom)",
                paddingLeft: "env(safe-area-inset-left)",
                paddingRight: "env(safe-area-inset-right)",
              },
            },
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            "&.Mui-selected": {
              backgroundColor: alpha(primaryMain, dark ? 0.16 : 0.12),
              "&:hover": { backgroundColor: alpha(primaryMain, dark ? 0.22 : 0.16) },
            },
          },
        },
      },
      MuiAppBar: {
        styleOverrides: {
          root: {
            backgroundImage: "none",
            backdropFilter: "blur(18px)",
            WebkitBackdropFilter: "blur(18px)",
            backgroundColor: dark ? "rgba(9, 13, 19, 0.72)" : "rgba(255,255,255,0.72)",
            // Clear the status bar / notch on mobile (viewport-fit=cover).
            paddingTop: "env(safe-area-inset-top)",
            paddingLeft: "env(safe-area-inset-left)",
            paddingRight: "env(safe-area-inset-right)",
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: { borderRadius: 8, fontWeight: 600, backdropFilter: "blur(8px)" },
        },
      },
    },
  });
}
