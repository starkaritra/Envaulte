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
import { X, Camera, CameraOff, Check } from "lucide-react";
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
  const [detected, setDetected] = useState(false);
  const [scanError, setScanError] = useState("");
  const [bundle, setBundle] = useState("");
  const [pin, setPin] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPaste, setShowPaste] = useState(false);

  function stopCamera() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }

  async function startCamera() {
    setScanError("");
    setDetected(false);
    setScanning(true);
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
      setScanError("Camera unavailable. Paste the pairing code below instead.");
    }
  }

  // Continuously decode downscaled frames; highlight + auto-capture on detection.
  function tick() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) {
      rafRef.current = requestAnimationFrame(tick);
      return;
    }
    // Decode at reduced resolution: faster and more reliable for on-screen QRs.
    const target = 520;
    const scale = Math.min(1, target / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
    if (found?.data) {
      setDetected(true);
      setBundle(found.data);
      // Brief green flash so the user sees it locked on, then stop.
      setTimeout(stopCamera, 450);
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }

  useEffect(() => {
    if (!open) {
      stopCamera();
      setDetected(false);
      setScanError("");
      setBundle("");
      setPin("");
      setNewPassword("");
      setShowPaste(false);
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
            On your other device open <strong>Add a device</strong>. Point the camera at its QR - the
            frame turns green when detected - then enter the PIN it shows.
          </Typography>

          <Box
            sx={{
              position: "relative",
              width: "100%",
              aspectRatio: "1 / 1",
              borderRadius: 3,
              overflow: "hidden",
              bgcolor: "black",
              display: scanning || detected ? "block" : "none",
              outline: (t) => `3px solid ${detected ? t.palette.success.main : "transparent"}`,
              outlineOffset: "-3px",
              transition: "outline-color .15s ease",
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                p: 1.5,
                pointerEvents: "none",
              }}
            >
              <Box
                sx={{
                  px: 1.5,
                  py: 0.5,
                  borderRadius: 2,
                  bgcolor: detected ? "success.main" : "rgba(0,0,0,0.55)",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  gap: 0.75,
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {detected ? <Check size={15} /> : null}
                {detected ? "QR detected" : "Searching for QR..."}
              </Box>
            </Box>
          </Box>
          <canvas ref={canvasRef} style={{ display: "none" }} />

          {hasCode ? (
            <Alert icon={<Check size={18} />} severity="success" sx={{ borderRadius: 3 }}>
              Pairing code captured. Enter the PIN below.
            </Alert>
          ) : !scanning ? (
            <Button variant="contained" size="large" startIcon={<Camera size={18} />} onClick={startCamera}>
              Scan QR with camera
            </Button>
          ) : (
            <Button variant="outlined" color="inherit" startIcon={<CameraOff size={18} />} onClick={stopCamera}>
              Stop camera
            </Button>
          )}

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
