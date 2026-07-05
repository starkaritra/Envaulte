import { useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { VaultConfig } from "../types";
import { estimateStrength } from "../lib/security";

type AuthScreenProps = {
  hasVault: boolean;
  vaultConfig: VaultConfig | null;
  onUnlock: (masterPassword: string) => Promise<void>;
  onRecover: (recoveryKey: string, nextMasterPassword: string) => Promise<void>;
  onDestroy: () => Promise<void>;
};

export function AuthScreen({
  hasVault,
  vaultConfig,
  onUnlock,
  onRecover,
  onDestroy,
}: AuthScreenProps) {
  const [masterPassword, setMasterPassword] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [nextMasterPassword, setNextMasterPassword] = useState("");
  const [busy, setBusy] = useState<"unlock" | "recover" | null>(null);
  const strength = estimateStrength(masterPassword);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("unlock");
    try {
      await onUnlock(masterPassword);
      setMasterPassword("");
    } finally {
      setBusy(null);
    }
  }

  async function handleRecover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("recover");
    try {
      await onRecover(recoveryKey, nextMasterPassword);
      setRecoveryKey("");
      setNextMasterPassword("");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Container maxWidth="lg" sx={{ py: 6 }}>
      <Stack spacing={4}>
        <Box>
          <Chip label="Professional local vault" color="success" sx={{ mb: 2 }} />
          <Typography variant="h2" sx={{ fontWeight: 700 }} gutterBottom>
            Envaulte
          </Typography>
          <Typography variant="h6" color="text.secondary" sx={{ maxWidth: 760 }}>
            Local, heavily-encrypted vault for passwords, PINs, cards, and bank details.
            Data is stored only in your browser (IndexedDB), protected with Argon2id key
            derivation and AES-GCM, with a recovery-key based reset flow that is safer than
            personal facts like date of birth or home pincode.
          </Typography>
        </Box>

        <Alert severity="warning" variant="outlined">
          Date of birth and home pincode are low-entropy personal data and should not be used as a
          standalone reset secret. This build uses a generated recovery key instead.
        </Alert>

        <Stack direction={{ xs: "column", md: "row" }} spacing={3} sx={{ alignItems: "stretch" }}>
          <Card sx={{ flex: 1, borderRadius: 4 }}>
            <CardContent sx={{ p: 4 }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }} gutterBottom>
                {hasVault ? "Unlock existing vault" : "Create first vault"}
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 3 }}>
                {hasVault
                  ? "Use your current master password to access locally stored bank records."
                  : "Create a vault and receive a one-time recovery key for future password resets."}
              </Typography>

              <Box component="form" onSubmit={handleUnlock}>
                <Stack spacing={2.5}>
                  <TextField
                    label="Master password"
                    type="password"
                    value={masterPassword}
                    onChange={(event) => setMasterPassword(event.target.value)}
                    required
                    slotProps={{ htmlInput: { minLength: 8 } }}
                  />
                  {!hasVault && masterPassword ? (
                    <Box>
                      <LinearProgress
                        variant="determinate"
                        value={(strength.score / 4) * 100}
                        color={strength.score >= 3 ? "success" : strength.score >= 2 ? "warning" : "error"}
                        sx={{ borderRadius: 1, height: 8 }}
                      />
                      <Typography variant="caption" color="text.secondary">
                        Strength: {strength.label}
                      </Typography>
                    </Box>
                  ) : null}
                  <Button type="submit" size="large" variant="contained" disabled={busy !== null}>
                    {busy === "unlock"
                      ? "Working..."
                      : hasVault
                        ? "Unlock vault"
                        : "Create vault"}
                  </Button>
                </Stack>
              </Box>
            </CardContent>
          </Card>

          <Card sx={{ flex: 1, borderRadius: 4 }}>
            <CardContent sx={{ p: 4 }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }} gutterBottom>
                Reset master password
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 2.5 }}>
                Recover access with the generated recovery key. Vault hint:
                {" "}
                <strong>{vaultConfig?.recoveryKeyHint ?? "available after first setup"}</strong>
              </Typography>
              <Box component="form" onSubmit={handleRecover}>
                <Stack spacing={2.5}>
                  <TextField
                    label="Recovery key"
                    value={recoveryKey}
                    onChange={(event) => setRecoveryKey(event.target.value)}
                    placeholder="XXXXXX-XXXXXX-XXXXXX"
                    required
                    disabled={!hasVault}
                  />
                  <TextField
                    label="New master password"
                    type="password"
                    value={nextMasterPassword}
                    onChange={(event) => setNextMasterPassword(event.target.value)}
                    required
                    slotProps={{ htmlInput: { minLength: 8 } }}
                    disabled={!hasVault}
                  />
                  <Button
                    type="submit"
                    size="large"
                    variant="outlined"
                    disabled={!hasVault || busy !== null}
                  >
                    {busy === "recover" ? "Resetting..." : "Reset password"}
                  </Button>
                </Stack>
              </Box>

              <Divider sx={{ my: 3 }} />

              <Button color="error" variant="text" onClick={onDestroy} disabled={busy !== null}>
                Clear all local vault data
              </Button>
            </CardContent>
          </Card>
        </Stack>
      </Stack>
    </Container>
  );
}
