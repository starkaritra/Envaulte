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
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import SearchIcon from "@mui/icons-material/Search";
import { Monogram } from "./Monogram";
import { MODES, type CatalogMode, type CatalogPreset } from "../lib/catalog";

type ModePickerProps = {
  open: boolean;
  onClose: () => void;
  onPick: (mode: CatalogMode, preset: CatalogPreset | null) => void;
};

export function ModePicker({ open, onClose, onPick }: ModePickerProps) {
  const [mode, setMode] = useState<CatalogMode | null>(null);
  const [query, setQuery] = useState("");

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
    <Dialog open={open} onClose={close} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {mode ? (
          <IconButton size="small" onClick={() => reset()} aria-label="Back">
            <ArrowBackIcon fontSize="small" />
          </IconButton>
        ) : null}
        {mode ? mode.label : "Add to your vault"}
      </DialogTitle>
      <DialogContent>
        {!mode ? (
          <Grid container spacing={2} sx={{ pt: 1 }}>
            {MODES.map((m) => (
              <Grid size={{ xs: 12, sm: 6 }} key={m.id}>
                <Box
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
                    transition: "transform .12s ease, border-color .12s ease",
                    "&:hover": { transform: "translateY(-2px)", borderColor: "primary.main" },
                  }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2,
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
                </Box>
              </Grid>
            ))}
          </Grid>
        ) : (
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
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Grid container spacing={1.5}>
              {filtered.map((preset) => (
                <Grid size={{ xs: 6, sm: 4, md: 3 }} key={preset.name}>
                  <Box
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
                      transition: "transform .12s ease, border-color .12s ease",
                      "&:hover": { transform: "translateY(-2px)", borderColor: "primary.main" },
                    }}
                  >
                    <Monogram name={preset.name} color={preset.color} />
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {preset.name}
                    </Typography>
                  </Box>
                </Grid>
              ))}
              <Grid size={{ xs: 6, sm: 4, md: 3 }}>
                <Box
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
                </Box>
              </Grid>
            </Grid>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
}
