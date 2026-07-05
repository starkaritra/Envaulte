import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
} from "@mui/material";

type RecoveryPhraseDialogProps = {
  phrase: string | null;
  onClose: () => void;
};

/**
 * Shown once, right after a vault is created. The 24-word phrase is the only
 * off-device secret that can recover the vault if every device is lost, so the
 * user must record it before continuing.
 */
export function RecoveryPhraseDialog({ phrase, onClose }: RecoveryPhraseDialogProps) {
  const words = phrase ? phrase.split(/\s+/) : [];

  return (
    <Dialog open={Boolean(phrase)} maxWidth="sm" fullWidth>
      <DialogTitle>Save your recovery phrase</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="warning" variant="outlined">
            Write these 24 words down and keep them offline. They can restore your entire vault on a
            new device. Anyone with them can access your data. This is shown only once.
          </Alert>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(3, 1fr)" },
              gap: 1,
            }}
          >
            {words.map((word, index) => (
              <Chip
                key={`${word}-${index}`}
                label={`${index + 1}. ${word}`}
                variant="outlined"
                sx={{ justifyContent: "flex-start", fontFamily: "monospace" }}
              />
            ))}
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={() => navigator.clipboard.writeText(phrase ?? "").catch(() => {})}
        >
          Copy
        </Button>
        <Button variant="contained" onClick={onClose}>
          I saved it securely
        </Button>
      </DialogActions>
    </Dialog>
  );
}
