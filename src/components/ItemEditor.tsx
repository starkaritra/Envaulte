import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import AddIcon from "@mui/icons-material/Add";
import type { VaultField, VaultItem, VaultItemType } from "../types";
import { ITEM_TYPE_LABELS, templateFields } from "../lib/itemTypes";

type ItemEditorProps = {
  open: boolean;
  groupId: string;
  initial: VaultItem | null;
  onClose: () => void;
  onSave: (item: VaultItem) => void;
};

const emptyField = (): VaultField => ({ key: "", value: "", secret: false });

export function ItemEditor({ open, groupId, initial, onClose, onSave }: ItemEditorProps) {
  const [type, setType] = useState<VaultItemType>("login");
  const [label, setLabel] = useState("");
  const [website, setWebsite] = useState("");
  const [notes, setNotes] = useState("");
  const [fields, setFields] = useState<VaultField[]>(templateFields("login"));
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setType(initial.type);
      setLabel(initial.label);
      setWebsite(initial.website);
      setNotes(initial.notes);
      setFields(initial.fields.length ? initial.fields.map((f) => ({ ...f })) : []);
    } else {
      setType("login");
      setLabel("");
      setWebsite("");
      setNotes("");
      setFields(templateFields("login"));
    }
  }, [open, initial]);

  function handleTypeChange(next: VaultItemType) {
    setType(next);
    // Only reset field skeleton when creating a new item.
    if (!initial) setFields(templateFields(next));
  }

  function updateField(index: number, patch: Partial<VaultField>) {
    setFields((current) =>
      current.map((field, i) => (i === index ? { ...field, ...patch } : field))
    );
  }

  function handleSave() {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) return;
    const now = new Date().toISOString();
    const cleanFields = fields
      .map((f) => ({ ...f, key: f.key.trim(), value: f.value }))
      .filter((f) => f.key || f.value);

    onSave({
      id: initial?.id ?? crypto.randomUUID(),
      groupId,
      type,
      label: trimmedLabel,
      fields: cleanFields,
      website: website.trim(),
      notes: notes.trim(),
      favorite: initial?.favorite ?? false,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    });
    onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth fullScreen={isMobile}>
      <DialogTitle>{initial ? "Edit item" : "Add item"}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <TextField
            select
            label="Type"
            value={type}
            onChange={(event) => handleTypeChange(event.target.value as VaultItemType)}
          >
            {Object.entries(ITEM_TYPE_LABELS).map(([value, text]) => (
              <MenuItem key={value} value={value}>
                {text}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            required
          />
          <TextField
            label="Website or app"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />

          <Typography variant="subtitle2" color="text.secondary">
            Fields
          </Typography>
          {fields.map((field, index) => (
            <Stack
              key={index}
              direction={{ xs: "column", sm: "row" }}
              spacing={1}
              sx={{
                alignItems: { xs: "stretch", sm: "center" },
                border: { xs: 1, sm: 0 },
                borderColor: "divider",
                borderRadius: { xs: 2, sm: 0 },
                p: { xs: 1.25, sm: 0 },
              }}
            >
              <TextField
                label="Name"
                value={field.key}
                onChange={(event) => updateField(index, { key: event.target.value })}
                sx={{ flex: 1 }}
                size="small"
              />
              <TextField
                label="Value"
                type={field.secret ? "password" : "text"}
                value={field.value}
                onChange={(event) => updateField(index, { value: event.target.value })}
                sx={{ flex: 2 }}
                size="small"
              />
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "flex-end" }}>
                <Button
                  size="small"
                  variant={field.secret ? "contained" : "outlined"}
                  onClick={() => updateField(index, { secret: !field.secret })}
                  sx={{ flexShrink: 0 }}
                >
                  {field.secret ? "Secret" : "Plain"}
                </Button>
                <IconButton
                  aria-label="Remove field"
                  onClick={() => setFields((c) => c.filter((_, i) => i !== index))}
                >
                  <DeleteOutlinedIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Stack>
          ))}
          <Button
            startIcon={<AddIcon />}
            onClick={() => setFields((c) => [...c, emptyField()])}
            variant="text"
            sx={{ alignSelf: "flex-start" }}
          >
            Add field
          </Button>

          <TextField
            label="Notes"
            multiline
            minRows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={!label.trim()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
