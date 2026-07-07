import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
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
import { X, Camera, CameraOff } from "lucide-react";
import jsQR from "jsqr";

type PairScanDialogProps = {
  open: boolean;
  onClose: () => void;
  onPair: (bundleJson: string, pin: string, newMasterPassword: string) => Promise<void>;
};

export function PairScanDialog({ open, onClose, onPair }: PairScanDialogProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [scanning, setScanning] = useState(false);
  const [camError, setCamError] = useState("");
  const [bundle, setBundle] = useState("");
  const [pin, setPin] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  function stopCamera() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }

  async function startCamera() {
    setCamError("");
    setScanning(true); // render the <video> first so frames can flow
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setScanning(false);
      setCamError("Camera unavailable. Paste the pairing code below instead.");
    }
  }

  // Decode frames until a QR is found, then stop the camera and fill the field.
  function tick() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) {
      rafRef.current = requestAnimationFrame(tick);
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
    if (found?.data) {
      setBundle(found.data);
      stopCamera();
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }

  // Reset + tear down when the dialog closes.
  useEffect(() => {
    if (!open) {
      stopCamera();
      setBundle("");
      setPin("");
      setNewPassword("");
      setCamError("");
    }
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
            On your other device open <strong>Add a device</strong>, then scan the QR here (or paste
            its pairing code) and enter the PIN it shows.
          </Typography>

          <Box
            sx={{
              position: "relative",
              width: "100%",
              aspectRatio: "1 / 1",
              borderRadius: 3,
              overflow: "hidden",
              bgcolor: "black",
              display: scanning ? "block" : "none",
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </Box>
          <canvas ref={canvasRef} style={{ display: "none" }} />

          {!scanning ? (
            <Button variant="outlined" startIcon={<Camera size={18} />} onClick={startCamera}>
              Scan QR with camera
            </Button>
          ) : (
            <Button variant="outlined" color="inherit" startIcon={<CameraOff size={18} />} onClick={stopCamera}>
              Stop camera
            </Button>
          )}

          {camError ? (
            <Alert severity="warning" sx={{ borderRadius: 3 }}>
              {camError}
            </Alert>
          ) : null}

          <TextField
            label="Pairing code"
            value={bundle}
            onChange={(e) => setBundle(e.target.value)}
            placeholder="Scan the QR, or paste the pairing code from the other device"
            multiline
            minRows={2}
            fullWidth
          />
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
            disabled={busy || !bundle.trim() || !pin.trim() || newPassword.length < 8}
          >
            {busy ? "Pairing…" : "Pair this device"}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
