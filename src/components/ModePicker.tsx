import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { AnimatePresence } from "framer-motion";
import { ArrowLeft, Search, X } from "lucide-react";
import { BrandTile } from "./BrandTile";
import { MODES, type CatalogMode, type CatalogPreset } from "../lib/catalog";
import { MotionBox, stagger, staggerItem, spring } from "../lib/motion";

type ModePickerProps = {
  open: boolean;
  onClose: () => void;
  onPick: (mode: CatalogMode, preset: CatalogPreset | null) => void;
};

export function ModePicker({ open, onClose, onPick }: ModePickerProps) {
  const [mode, setMode] = useState<CatalogMode | null>(null);
  const [query, setQuery] = useState("");
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  // Reset to the mode grid whenever the dialog is closed (including after a pick).
  useEffect(() => {
    if (!open) {
      setMode(null);
      setQuery("");
    }
  }, [open]);

  function reset() {
    setMode(null);
    setQuery("");
  }

  function close() {
    reset();
    onClose();
  }

  const filtered = useMemo(() => {
    if (!mode?.presets) return [];
    const q = query.trim().toLowerCase();
    return q ? mode.presets.filter((p) => p.name.toLowerCase().includes(q)) : mode.presets;
  }, [mode, query]);

  return (
    <Dialog open={open} onClose={close} maxWidth="md" fullWidth fullScreen={isMobile}>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {mode ? (
          <IconButton size="small" onClick={() => reset()} aria-label="Back">
            <ArrowLeft size={18} />
          </IconButton>
        ) : null}
        <Box component="span" sx={{ flexGrow: 1 }}>
          {mode ? mode.label : "Add to your vault"}
        </Box>
        <IconButton size="small" onClick={close} aria-label="Close" edge="end">
          <X size={18} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <AnimatePresence mode="wait" initial={false}>
          {!mode ? (
            <MotionBox
              key="modes"
              variants={stagger}
              initial="hidden"
              animate="show"
              exit={{ opacity: 0, y: -8 }}
            >
              <Grid container spacing={2} sx={{ pt: 1 }}>
                {MODES.map((m) => (
                  <Grid size={{ xs: 12, sm: 6 }} key={m.id}>
                    <MotionBox
                      variants={staggerItem}
                      whileHover={{ y: -3, transition: spring }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => (m.presets ? setMode(m) : onPick(m, null))}
                      sx={{
                        p: 2,
                        borderRadius: 3,
                        border: 1,
                        borderColor: "divider",
                        cursor: "pointer",
                        display: "flex",
                        gap: 2,
                        alignItems: "center",
                        transition: "border-color .16s ease, background .16s ease",
                        "&:hover": {
                          borderColor: "primary.main",
                          bgcolor: (t) =>
                            t.palette.mode === "dark" ? "rgba(20,200,179,0.06)" : "rgba(12,131,122,0.05)",
                        },
                      }}
                    >
                      <Box
                        sx={{
                          width: 46,
                          height: 46,
                          borderRadius: 2.5,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 24,
                          bgcolor: `${m.color}22`,
                        }}
                      >
                        {m.glyph}
                      </Box>
                      <Box>
                        <Typography sx={{ fontWeight: 700 }}>{m.label}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {m.description}
                        </Typography>
                      </Box>
                    </MotionBox>
                  </Grid>
                ))}
              </Grid>
            </MotionBox>
          ) : (
            <MotionBox key="presets" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <TextField
                  size="small"
                  autoFocus
                  placeholder={`Search ${mode.label.toLowerCase()}…`}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Search size={16} />
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                <MotionBox variants={stagger} initial="hidden" animate="show">
                  <Grid container spacing={1.5}>
                    {filtered.map((preset) => (
                      <Grid size={{ xs: 6, sm: 4, md: 3 }} key={preset.name}>
                        <MotionBox
                          variants={staggerItem}
                          whileHover={{ y: -3, transition: spring }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => onPick(mode, preset)}
                          sx={{
                            p: 1.5,
                            borderRadius: 3,
                            border: 1,
                            borderColor: "divider",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: 1,
                            textAlign: "center",
                            transition: "border-color .16s ease",
                            "&:hover": { borderColor: "primary.main" },
                          }}
                        >
                          <BrandTile name={preset.name} color={preset.color} />
                          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                            {preset.name}
                          </Typography>
                        </MotionBox>
                      </Grid>
                    ))}
                    <Grid size={{ xs: 6, sm: 4, md: 3 }}>
                      <MotionBox
                        variants={staggerItem}
                        whileHover={{ y: -3, transition: spring }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => onPick(mode, null)}
                        sx={{
                          p: 1.5,
                          borderRadius: 3,
                          border: 1,
                          borderStyle: "dashed",
                          borderColor: "divider",
                          cursor: "pointer",
                          height: "100%",
                          minHeight: 96,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          "&:hover": { borderColor: "primary.main" },
                        }}
                      >
                        <Typography variant="body2" color="text.secondary">
                          + Custom
                        </Typography>
                      </MotionBox>
                    </Grid>
                  </Grid>
                </MotionBox>
              </Stack>
            </MotionBox>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}
