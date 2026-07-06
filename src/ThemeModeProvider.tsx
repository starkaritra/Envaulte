import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { Toaster } from "sonner";
import { makeTheme, type ThemeMode } from "./theme";

type ThemeModeContextValue = { mode: ThemeMode; toggle: () => void };

const ThemeModeContext = createContext<ThemeModeContextValue>({
  mode: "dark",
  toggle: () => {},
});

const STORAGE_KEY = "envaulte-theme-mode";

function initialMode(): ThemeMode {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  // System-aware default, biased to dark for a vault app.
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function ThemeModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(initialMode);

  const toggle = useCallback(() => {
    setMode((current) => {
      const next: ThemeMode = current === "dark" ? "light" : "dark";
      localStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  }, []);

  const theme = useMemo(() => makeTheme(mode), [mode]);
  const value = useMemo(() => ({ mode, toggle }), [mode, toggle]);

  return (
    <ThemeModeContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
        <Toaster
          theme={mode}
          position="bottom-center"
          richColors
          closeButton
          toastOptions={{
            style: {
              borderRadius: "12px",
              backdropFilter: "blur(12px)",
              fontFamily: `"Inter Variable", "Inter", "Segoe UI", sans-serif`,
            },
          }}
        />
      </ThemeProvider>
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode(): ThemeModeContextValue {
  return useContext(ThemeModeContext);
}
