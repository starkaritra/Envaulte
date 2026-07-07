import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { X, Copy, RefreshCw } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";

type PairDeviceDialogProps = {
  open: boolean;
  onClose: () => void;
  makePairingBundle: (pin: string) => string | null;
};

// A short numeric PIN that protects the QR payload. A photographed QR alone is
// useless without this PIN (the account keys inside are AEAD-encrypted under it).
function randomPin(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return n.toString().padStart(6, "0");
}

export function PairDeviceDialog({ open, onClose, makePairingBundle }: PairDeviceDialogProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [pin, setPin] = useState("");
  const [bundle, setBundle] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const generatedRef = useRef(false);

  function generate() {
    const nextPin = randomPin();
    const nextBundle = makePairingBundle(nextPin);
    if (!nextBundle) {
      onClose();
      return;
    }
    setPin(nextPin);
    setBundle(nextBundle);
    QRCode.toDataURL(nextBundle, { errorCorrectionLevel: "M", margin: 4, width: 512 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }

  // Generate a fresh bundle + PIN each time the dialog opens.
  useEffect(() => {
    if (open && !generatedRef.current) {
      generatedRef.current = true;
      generate();
    }
    if (!open) {
      generatedRef.current = false;
      setPin("");
      setBundle("");
      setQrDataUrl("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth fullScreen={isMobile}>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Box component="span" sx={{ flexGrow: 1 }}>
          Add a device
        </Box>
        <IconButton size="small" onClick={onClose} aria-label="Close" edge="end">
          <X size={18} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center", pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            On your other device, choose <strong>Pair with another device</strong> and scan this code,
            then enter the PIN below.
          </Typography>

          {qrDataUrl ? (
            <Box
              sx={{
                bgcolor: "#fff",
                borderRadius: 3,
                p: 1.5,
                width: "100%",
                maxWidth: 300,
                display: "flex",
                justifyContent: "center",
              }}
            >
              <Box
                component="img"
                src={qrDataUrl}
                alt="Pairing QR code"
                sx={{ width: "100%", height: "auto", display: "block", imageRendering: "pixelated" }}
              />
            </Box>
          ) : (
            <Box sx={{ width: 260, height: 260, display: "grid", placeItems: "center" }}>
              <Typography color="text.secondary">Generating…</Typography>
            </Box>
          )}

          <Box>
            <Typography variant="overline" color="text.secondary">
              Pairing PIN
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 800, letterSpacing: 6 }}>
              {pin}
            </Typography>
          </Box>

          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<Copy size={15} />}
              onClick={async () => {
                await navigator.clipboard.writeText(bundle);
                toast.success("Pairing code copied");
              }}
            >
              Copy code
            </Button>
            <Button size="small" variant="outlined" startIcon={<RefreshCw size={15} />} onClick={generate}>
              Regenerate
            </Button>
          </Stack>

          <Typography variant="caption" color="text.secondary">
            This code carries your account keys, encrypted under the PIN — it never contains your
            recovery phrase. It expires when you close this dialog.
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
