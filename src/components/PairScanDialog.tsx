import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Collapse,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { X, Camera, Check } from "lucide-react";
import jsQR from "jsqr";

type PairScanDialogProps = {
  open: boolean;
  onClose: () => void;
  onPair: (bundleJson: string, pin: string, newMasterPassword: string) => Promise<void>;
};

export function PairScanDialog({ open, onClose, onPair }: PairScanDialogProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const fileRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [bundle, setBundle] = useState("");
  const [pin, setPin] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanError, setScanError] = useState("");
  const [showPaste, setShowPaste] = useState(false);

  useEffect(() => {
    if (!open) {
      setBundle("");
      setPin("");
      setNewPassword("");
      setScanError("");
      setShowPaste(false);
    }
  }, [open]);

  // Decode a QR from a captured photo (native camera) or picked image.
  async function decodeFile(file: File) {
    setScanError("");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = canvasRef.current ?? document.createElement("canvas");
      const maxSide = 1400;
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
      if (found?.data) {
        setBundle(found.data);
      } else {
        setScanError("No QR found in that photo. Try again, holding steady, or paste the code.");
      }
    } catch {
      setScanError("Couldn't read that image. Try again or paste the code.");
    }
  }

  async function handlePair() {
    if (!bundle.trim() || !pin.trim() || newPassword.length < 8) return;
    setBusy(true);
    try {
      await onPair(bundle.trim(), pin.trim(), newPassword);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const hasCode = bundle.trim().length > 0;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth fullScreen={isMobile}>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Box component="span" sx={{ flexGrow: 1 }}>
          Pair with another device
        </Box>
        <IconButton size="small" onClick={onClose} aria-label="Close" edge="end">
          <X size={18} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            On your other device open <strong>Add a device</strong>. Photograph its QR code here, then
            enter the PIN it shows.
          </Typography>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void decodeFile(file);
              e.target.value = "";
            }}
          />
          <canvas ref={canvasRef} style={{ display: "none" }} />

          <Button
            variant={hasCode ? "outlined" : "contained"}
            size="large"
            startIcon={hasCode ? <Check size={18} /> : <Camera size={18} />}
            color={hasCode ? "success" : "primary"}
            onClick={() => fileRef.current?.click()}
          >
            {hasCode ? "QR captured - retake" : "Scan QR with camera"}
          </Button>

          {scanError ? (
            <Alert severity="warning" sx={{ borderRadius: 3 }}>
              {scanError}
            </Alert>
          ) : null}

          {!hasCode ? (
            <Button size="small" variant="text" color="inherit" onClick={() => setShowPaste((s) => !s)}>
              {showPaste ? "Hide manual entry" : "No camera? Paste the code instead"}
            </Button>
          ) : null}
          <Collapse in={showPaste && !hasCode}>
            <TextField
              label="Pairing code"
              value={bundle}
              onChange={(e) => setBundle(e.target.value)}
              placeholder="Paste the pairing code from the other device"
              multiline
              minRows={2}
              fullWidth
            />
          </Collapse>

          <TextField
            label="Pairing PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="6-digit PIN shown on the other device"
            inputMode="numeric"
            fullWidth
          />
          <TextField
            label="New master password (for this device)"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            helperText="At least 8 characters. Used to unlock the vault on this device."
            fullWidth
          />
          <Button
            variant="contained"
            size="large"
            onClick={handlePair}
            disabled={busy || !hasCode || !pin.trim() || newPassword.length < 8}
          >
            {busy ? "Pairing..." : "Pair this device"}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
