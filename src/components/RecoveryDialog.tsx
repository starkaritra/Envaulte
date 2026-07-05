import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

type RecoveryDialogProps = {
  recoveryKey: string | null;
  onClose: () => void;
};

export function RecoveryDialog({ recoveryKey, onClose }: RecoveryDialogProps) {
  return (
    <Dialog open={Boolean(recoveryKey)} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Save your recovery key</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography color="text.secondary">
            This key is shown once when the vault is created. Keep it offline somewhere safe. It
            can reset your master password without exposing your bank data.
          </Typography>
          <TextField
            value={recoveryKey ?? ""}
            fullWidth
            slotProps={{ input: { readOnly: true } }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} variant="contained">
          I saved it
        </Button>
      </DialogActions>
    </Dialog>
  );
}
