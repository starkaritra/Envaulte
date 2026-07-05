import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import type { VaultPayload } from "../types";
import { exportVault, importVault } from "../lib/backup";

type BackupDialogProps = {
  open: boolean;
  payload: VaultPayload;
  onClose: () => void;
  onImported: (payload: VaultPayload) => Promise<void>;
};

export function BackupDialog({ open, payload, onClose, onImported }: BackupDialogProps) {
  const [tab, setTab] = useState(0);
  const [passphrase, setPassphrase] = useState("");
  const [importText, setImportText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setPassphrase("");
    setImportText("");
    setError("");
    setBusy(false);
  }

  async function handleExport() {
    if (passphrase.length < 8) {
      setError("Use a backup passphrase of at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const contents = await exportVault(payload, passphrase);
      const blob = new Blob([contents], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `envaulte-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      reset();
      onClose();
    } catch {
      setError("Export failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file: File) {
    setImportText(await file.text());
  }

  async function handleImport() {
    setBusy(true);
    setError("");
    try {
      const imported = await importVault(importText, passphrase);
      await onImported(imported);
      reset();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Encrypted backup</DialogTitle>
      <DialogContent>
        <Tabs value={tab} onChange={(_, next) => setTab(next)} sx={{ mb: 2 }}>
          <Tab label="Export" />
          <Tab label="Import" />
        </Tabs>
        <Stack spacing={2}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          {tab === 0 ? (
            <>
              <Typography color="text.secondary">
                Your vault is serialized and encrypted with a passphrase you choose here
                (Argon2id + AES-GCM), then downloaded as a file.
              </Typography>
              <TextField
                label="Backup passphrase"
                type="password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
              />
            </>
          ) : (
            <>
              <Typography color="text.secondary">
                Importing merges the backup contents into this vault.
              </Typography>
              <Button variant="outlined" component="label">
                Choose backup file
                <input
                  type="file"
                  accept="application/json"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleFile(file);
                  }}
                />
              </Button>
              <TextField
                label="Backup passphrase"
                type="password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
              />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        {tab === 0 ? (
          <Button variant="contained" onClick={handleExport} disabled={busy}>
            {busy ? "Exporting..." : "Export"}
          </Button>
        ) : (
          <Button
            variant="contained"
            onClick={handleImport}
            disabled={busy || !importText}
          >
            {busy ? "Importing..." : "Import"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
