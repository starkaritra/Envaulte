import { useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  CardContent,
  Chip,
  Container,
  Divider,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { ShieldCheck, KeyRound, Cloud, RotateCcw, Lock } from "lucide-react";
import { estimateStrength } from "../lib/security";
import type { VaultStatus } from "../hooks/useVault";
import { MotionBox, MotionCard, riseIn, stagger, staggerItem } from "../lib/motion";

type AuthScreenProps = {
  status: VaultStatus;
  error: string;
  onCreate: (masterPassword: string) => Promise<void>;
  onUnlock: (masterPassword: string) => Promise<void>;
  onRecover: (phrase: string, nextMasterPassword: string) => Promise<void>;
  onDestroy: () => void;
};

const FEATURES = [
  { icon: Lock, text: "Argon2id + AES-256-GCM, encrypted on your device" },
  { icon: Cloud, text: "End-to-end encrypted sync across your devices" },
  { icon: KeyRound, text: "24-word recovery phrase restores a lost device" },
];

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
    <Container maxWidth="lg" sx={{ py: { xs: 3, md: 9 } }}>
      <MotionBox variants={stagger} initial="hidden" animate="show">
        <Stack spacing={{ xs: 3, md: 5 }}>
          <MotionBox variants={riseIn}>
            <Stack
              spacing={2.5}
              sx={{
                alignItems: { xs: "center", md: "flex-start" },
                textAlign: { xs: "center", md: "left" },
                maxWidth: 820,
                mx: { xs: "auto", md: 0 },
              }}
            >
              <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                <Box
                  sx={{
                    width: { xs: 48, md: 56 },
                    height: { xs: 48, md: 56 },
                    borderRadius: 3.5,
                    display: "grid",
                    placeItems: "center",
                    color: "#fff",
                    background: (t) =>
                      `linear-gradient(135deg, ${t.palette.primary.main}, ${t.palette.secondary.main})`,
                    boxShadow: (t) => `0 12px 30px -8px ${t.palette.primary.main}99`,
                  }}
                >
                  <ShieldCheck size={28} strokeWidth={2.2} />
                </Box>
                <Typography variant="h4" sx={{ display: { xs: "block", md: "none" }, fontWeight: 800 }}>
                  Envaulte
                </Typography>
                <Chip
                  label="Local-first · zero-knowledge · multi-device"
                  color="success"
                  variant="outlined"
                  sx={{ fontWeight: 700, display: { xs: "none", md: "flex" } }}
                />
              </Stack>
              <Typography
                variant="h2"
                sx={{ lineHeight: 1.02, fontSize: { xs: "2.1rem", sm: "3rem", md: "3.75rem" } }}
              >
                Your secrets,
                <Box
                  component="span"
                  sx={{
                    display: "block",
                    background: (t) =>
                      `linear-gradient(120deg, ${t.palette.primary.main}, ${t.palette.secondary.main})`,
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                  }}
                >
                  sealed in your vault.
                </Box>
              </Typography>
              <Typography
                variant="h6"
                color="text.secondary"
                sx={{ fontWeight: 500, maxWidth: 760, fontSize: { xs: "0.95rem", sm: "1.25rem" } }}
              >
                A heavily-encrypted vault for passwords, PINs, cards, and bank details — encrypted on
                your device, organized into profiles, synced end-to-end.
              </Typography>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={{ xs: 1, sm: 3 }}
                sx={{ pt: 0.5, display: { xs: "none", sm: "flex" } }}
              >
                {FEATURES.map(({ icon: Icon, text }) => (
                  <Stack key={text} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Box sx={{ color: "primary.main", display: "grid", placeItems: "center" }}>
                      <Icon size={18} strokeWidth={2.2} />
                    </Box>
                    <Typography variant="body2" color="text.secondary">
                      {text}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Stack>
          </MotionBox>

          {error ? (
            <MotionBox variants={riseIn}>
              <Alert severity={error.includes("reset") ? "success" : "error"} sx={{ borderRadius: 3 }}>
                {error}
              </Alert>
            </MotionBox>
          ) : null}

          <Stack direction={{ xs: "column", md: "row" }} spacing={3} sx={{ alignItems: "stretch" }}>
            <MotionCard variants={staggerItem} sx={{ flex: 1 }}>
              <CardContent sx={{ p: { xs: 3, md: 4 } }}>
                <Typography variant="h5" gutterBottom>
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
                      autoFocus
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
                              sx={{ borderRadius: 2, height: 8 }}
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
                      startIcon={hasVault ? <Lock size={18} /> : <ShieldCheck size={18} />}
                      disabled={busy !== null || passwordMismatch}
                    >
                      {busy === "primary" ? "Working..." : hasVault ? "Unlock" : "Create vault"}
                    </Button>
                  </Stack>
                </Box>
              </CardContent>
            </MotionCard>

            <MotionCard variants={staggerItem} sx={{ flex: 1 }}>
              <CardContent sx={{ p: { xs: 3, md: 4 } }}>
                <Typography variant="h5" gutterBottom>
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
                    />
                    <TextField
                      label="New master password"
                      type="password"
                      value={nextPassword}
                      onChange={(event) => setNextPassword(event.target.value)}
                      required
                      slotProps={{ htmlInput: { minLength: 8 } }}
                    />
                    <Button
                      type="submit"
                      size="large"
                      variant="outlined"
                      startIcon={<RotateCcw size={18} />}
                      disabled={busy !== null}
                    >
                      {busy === "recover"
                        ? "Restoring..."
                        : hasVault
                        ? "Reset password"
                        : "Restore on this device"}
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
            </MotionCard>
          </Stack>
        </Stack>
      </MotionBox>
    </Container>
  );
}
