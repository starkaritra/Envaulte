import { Box } from "@mui/material";
import { monogram } from "../lib/catalog";

type MonogramProps = {
  name: string;
  color: string;
  size?: number;
};

/** A brand-colored rounded tile showing 1–2 initials. Replaces external logos
 *  (privacy + no network + no copyright) while staying visually distinct. */
export function Monogram({ name, color, size = 44 }: MonogramProps) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        fontWeight: 700,
        fontSize: size * 0.36,
        letterSpacing: 0.5,
        background: `linear-gradient(135deg, ${color}, ${shade(color, -18)})`,
        boxShadow: `0 6px 18px ${color}44`,
      }}
    >
      {monogram(name)}
    </Box>
  );
}

// Darken/lighten a hex color by percent for a subtle gradient.
function shade(hex: string, percent: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, v));
  const amt = Math.round(2.55 * percent);
  const r = clamp((n >> 16) + amt);
  const g = clamp(((n >> 8) & 0xff) + amt);
  const b = clamp((n & 0xff) + amt);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}
