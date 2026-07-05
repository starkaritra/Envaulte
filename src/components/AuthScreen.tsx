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
import { estimateStrength } from "../lib/security";
import type { VaultStatus } from "../hooks/useVault";

type AuthScreenProps = {
  status: VaultStatus;
  error: string;
  onCreate: (masterPassword: string) => Promise<void>;
  onUnlock: (masterPassword: string) => Promise<void>;
  onRecover: (phrase: string, nextMasterPassword: string) => Promise<void>;
  onDestroy: () => void;
};

export function AuthScreen({
  status,
  error,
  onCreate,
  onUnlock,
  onRecover,
  onDestroy,
}: AuthScreenProps) {
  const hasVault = status === "locked";
  const [masterPassword, setMasterPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phrase, setPhrase] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [busy, setBusy] = useState<"primary" | "recover" | null>(null);
  const strength = estimateStrength(masterPassword);

  async function handlePrimary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("primary");
    try {
      if (hasVault) {
        await onUnlock(masterPassword);
      } else {
        if (masterPassword !== confirmPassword) return;
        await onCreate(masterPassword);
      }
      setMasterPassword("");
      setConfirmPassword("");
    } finally {
      setBusy(null);
    }
  }

  async function handleRecover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("recover");
    try {
      await onRecover(phrase, nextPassword);
      setPhrase("");
      setNextPassword("");
    } finally {
      setBusy(null);
    }
  }

  const passwordMismatch =
    !hasVault && confirmPassword.length > 0 && masterPassword !== confirmPassword;

  return (
    <Container maxWidth="lg" sx={{ py: 6 }}>
      <Stack spacing={4}>
        <Box>
          <Chip label="Local-first · zero-knowledge · multi-device" color="success" sx={{ mb: 2 }} />
          <Typography variant="h2" sx={{ fontWeight: 700 }} gutterBottom>
            Envaulte
          </Typography>
          <Typography variant="h6" color="text.secondary" sx={{ maxWidth: 780 }}>
            A heavily-encrypted vault for passwords, PINs, cards, and bank details. Data is encrypted
            on your device (Argon2id + AES-GCM), organized into profiles, and can sync across devices
            end-to-end encrypted. A 24-word recovery phrase restores everything if a device is lost.
          </Typography>
        </Box>

        {error ? <Alert severity={error.includes("reset") ? "success" : "error"}>{error}</Alert> : null}

        <Stack direction={{ xs: "column", md: "row" }} spacing={3} sx={{ alignItems: "stretch" }}>
          <Card sx={{ flex: 1, borderRadius: 4 }}>
            <CardContent sx={{ p: 4 }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }} gutterBottom>
                {hasVault ? "Unlock your vault" : "Create your vault"}
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 3 }}>
                {hasVault
                  ? "Enter your master password to unlock this device."
                  : "Choose a strong master password. You'll get a one-time recovery phrase next."}
              </Typography>

              <Box component="form" onSubmit={handlePrimary}>
                <Stack spacing={2.5}>
                  <TextField
                    label="Master password"
                    type="password"
                    value={masterPassword}
                    onChange={(event) => setMasterPassword(event.target.value)}
                    required
                    slotProps={{ htmlInput: { minLength: 8 } }}
                  />
                  {!hasVault ? (
                    <>
                      {masterPassword ? (
                        <Box>
                          <LinearProgress
                            variant="determinate"
                            value={(strength.score / 4) * 100}
                            color={
                              strength.score >= 3 ? "success" : strength.score >= 2 ? "warning" : "error"
                            }
                            sx={{ borderRadius: 1, height: 8 }}
                          />
                          <Typography variant="caption" color="text.secondary">
                            Strength: {strength.label}
                          </Typography>
                        </Box>
                      ) : null}
                      <TextField
                        label="Confirm master password"
                        type="password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        required
                        error={passwordMismatch}
                        helperText={passwordMismatch ? "Passwords do not match." : " "}
                      />
                    </>
                  ) : null}
                  <Button
                    type="submit"
                    size="large"
                    variant="contained"
                    disabled={busy !== null || passwordMismatch}
                  >
                    {busy === "primary" ? "Working..." : hasVault ? "Unlock" : "Create vault"}
                  </Button>
                </Stack>
              </Box>
            </CardContent>
          </Card>

          <Card sx={{ flex: 1, borderRadius: 4 }}>
            <CardContent sx={{ p: 4 }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }} gutterBottom>
                Recover with your phrase
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 2.5 }}>
                Lost your master password? Enter your 24-word recovery phrase to set a new one.
              </Typography>
              <Box component="form" onSubmit={handleRecover}>
                <Stack spacing={2.5}>
                  <TextField
                    label="Recovery phrase (24 words)"
                    value={phrase}
                    onChange={(event) => setPhrase(event.target.value)}
                    placeholder="word1 word2 word3 ..."
                    required
                    multiline
                    minRows={2}
                    disabled={!hasVault}
                  />
                  <TextField
                    label="New master password"
                    type="password"
                    value={nextPassword}
                    onChange={(event) => setNextPassword(event.target.value)}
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

              {hasVault ? (
                <>
                  <Divider sx={{ my: 3 }} />
                  <Button color="error" variant="text" onClick={onDestroy}>
                    Clear all local vault data
                  </Button>
                </>
              ) : null}
            </CardContent>
          </Card>
        </Stack>
      </Stack>
    </Container>
  );
}
