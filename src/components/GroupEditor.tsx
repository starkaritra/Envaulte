import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { VaultGroup } from "../types";

type GroupEditorProps = {
  open: boolean;
  initial: VaultGroup | null;
  onClose: () => void;
  onSave: (group: VaultGroup) => void;
};

export function GroupEditor({ open, initial, onClose, onSave }: GroupEditorProps) {
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [color, setColor] = useState("#0B5D55");
  const [notes, setNotes] = useState("");
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? "");
    setWebsite(initial?.website ?? "");
    setColor(initial?.color ?? "#0B5D55");
    setNotes(initial?.notes ?? "");
  }, [open, initial]);

  function handleSave() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    onSave({
      id: initial?.id ?? crypto.randomUUID(),
      name: trimmed,
      website: website.trim(),
      color,
      notes: notes.trim(),
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    });
    onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth fullScreen={isMobile}>
      <DialogTitle>{initial ? "Edit group" : "Add group"}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <TextField
            label="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
          <TextField
            label="Website or app"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
          <TextField
            label="Color"
            type="color"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Notes"
            multiline
            minRows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={!name.trim()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
