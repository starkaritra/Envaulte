import { Box } from "@mui/material";
import { findBrandIcon } from "../lib/brandIcons";
import { Monogram } from "./Monogram";

type BrandTileProps = {
  name: string;
  color: string;
  size?: number;
};

// Darken/lighten a hex color by percent for a subtle gradient (mirrors Monogram).
function shade(hex: string, percent: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, v));
  const amt = Math.round(2.55 * percent);
  const r = clamp((n >> 16) + amt);
  const g = clamp(((n >> 8) & 0xff) + amt);
  const b = clamp((n & 0xff) + amt);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/**
 * A brand-colored rounded tile showing the real (offline-bundled) logo when we
 * have one, otherwise a monogram. Keeps the same shape/shadow as Monogram so the
 * two are visually interchangeable in lists and grids.
 */
export function BrandTile({ name, color, size = 44 }: BrandTileProps) {
  const icon = findBrandIcon(name);
  if (!icon) return <Monogram name={name} color={color} size={size} />;

  return (
    <Box
      sx={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: size * 0.32,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        background: `linear-gradient(135deg, ${shade(color, 12)}, ${shade(color, -22)})`,
        boxShadow: `0 8px 20px ${color}55, inset 0 1px 0 rgba(255,255,255,0.25)`,
        "&::after": {
          content: '""',
          position: "absolute",
          inset: 0,
          borderRadius: "inherit",
          border: "1px solid rgba(255,255,255,0.18)",
          background: "linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 45%)",
          pointerEvents: "none",
        },
      }}
    >
      <Box
        component="svg"
        viewBox="0 0 24 24"
        role="img"
        aria-label={icon.title}
        sx={{ width: size * 0.56, height: size * 0.56, position: "relative", zIndex: 1 }}
      >
        <path d={icon.path} fill="#fff" />
      </Box>
    </Box>
  );
}
