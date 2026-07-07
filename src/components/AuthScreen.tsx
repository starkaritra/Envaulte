import { useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  CardContent,
  Collapse,
  Container,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { ShieldCheck, RotateCcw, Lock, ChevronDown, ChevronUp, Smartphone } from "lucide-react";
import { estimateStrength } from "../lib/security";
import type { VaultStatus } from "../hooks/useVault";
import { MotionBox, MotionCard, riseIn, stagger, staggerItem } from "../lib/motion";
import { PairScanDialog } from "./PairScanDialog";

type AuthScreenProps = {
  status: VaultStatus;
  error: string;
  onCreate: (masterPassword: string) => Promise<void>;
  onUnlock: (masterPassword: string) => Promise<void>;
  onRecover: (phrase: string, nextMasterPassword: string) => Promise<void>;
  onPair: (bundleJson: string, pin: string, newMasterPassword: string) => Promise<void>;
  onDestroy: () => void;
};

export function AuthScreen({
  status,
  error,
  onCreate,
  onUnlock,
  onRecover,
  onPair,
  onDestroy,
}: AuthScreenProps) {
  const hasVault = status === "locked";
  const [masterPassword, setMasterPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phrase, setPhrase] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [busy, setBusy] = useState<"primary" | "recover" | null>(null);
  const [showRecover, setShowRecover] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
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
    <Container
      maxWidth="xs"
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        py: 4,
      }}
    >
      <MotionBox variants={stagger} initial="hidden" animate="show">
        <Stack spacing={3} sx={{ alignItems: "center", textAlign: "center" }}>
          <MotionBox variants={riseIn}>
            <Stack spacing={1.75} sx={{ alignItems: "center" }}>
              <Box
                sx={{
                  width: 68,
                  height: 68,
                  borderRadius: 4,
                  display: "grid",
                  placeItems: "center",
                  color: "#fff",
                  background: (t) =>
                    `linear-gradient(135deg, ${t.palette.primary.main}, ${t.palette.secondary.main})`,
                  boxShadow: (t) => `0 16px 36px -10px ${t.palette.primary.main}`,
                }}
              >
                <ShieldCheck size={36} strokeWidth={2.2} />
              </Box>
              <Typography variant="h4" sx={{ fontWeight: 800, letterSpacing: -0.5 }}>
                Envaulte
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 320 }}>
                Your passwords, cards &amp; secrets — encrypted on your device, synced end-to-end.
              </Typography>
            </Stack>
          </MotionBox>

          {error ? (
            <MotionBox variants={riseIn} sx={{ width: "100%" }}>
              <Alert severity={error.includes("reset") ? "success" : "error"} sx={{ borderRadius: 3 }}>
                {error}
              </Alert>
            </MotionBox>
          ) : null}

          <MotionCard variants={staggerItem} sx={{ width: "100%" }}>
            <CardContent sx={{ p: { xs: 3, md: 4 } }}>
              <Typography variant="h6" sx={{ textAlign: "left" }}>
                {hasVault ? "Welcome back" : "Create your vault"}
              </Typography>
              <Typography color="text.secondary" variant="body2" sx={{ mb: 3, textAlign: "left" }}>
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
                    fullWidth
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
                        fullWidth
                        error={passwordMismatch}
                        helperText={passwordMismatch ? "Passwords do not match." : " "}
                      />
                    </>
                  ) : null}
                  <Button
                    type="submit"
                    size="large"
                    variant="contained"
                    fullWidth
                    startIcon={hasVault ? <Lock size={18} /> : <ShieldCheck size={18} />}
                    disabled={busy !== null || passwordMismatch}
                  >
                    {busy === "primary" ? "Working..." : hasVault ? "Unlock" : "Create vault"}
                  </Button>
                </Stack>
              </Box>
            </CardContent>
          </MotionCard>

          <MotionBox variants={staggerItem} sx={{ width: "100%" }}>
            <Button
              fullWidth
              variant="text"
              color="inherit"
              onClick={() => setShowRecover((s) => !s)}
              endIcon={showRecover ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              sx={{ color: "text.secondary" }}
            >
              {hasVault ? "Forgot password? Recover with phrase" : "Restore from a recovery phrase"}
            </Button>
            <Collapse in={showRecover}>
              <MotionCard sx={{ width: "100%", mt: 1.5 }}>
                <CardContent sx={{ p: { xs: 3, md: 4 } }}>
                  <Typography color="text.secondary" variant="body2" sx={{ mb: 2.5, textAlign: "left" }}>
                    Enter your 24-word recovery phrase to set a new master password.
                  </Typography>
                  <Box component="form" onSubmit={handleRecover}>
                    <Stack spacing={2.5}>
                      <TextField
                        label="Recovery phrase (24 words)"
                        value={phrase}
                        onChange={(event) => setPhrase(event.target.value)}
                        placeholder="word1 word2 word3 ..."
                        required
                        fullWidth
                        multiline
                        minRows={2}
                      />
                      <TextField
                        label="New master password"
                        type="password"
                        value={nextPassword}
                        onChange={(event) => setNextPassword(event.target.value)}
                        required
                        fullWidth
                        slotProps={{ htmlInput: { minLength: 8 } }}
                      />
                      <Button
                        type="submit"
                        size="large"
                        variant="outlined"
                        fullWidth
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
                </CardContent>
              </MotionCard>
            </Collapse>
          </MotionBox>

          {hasVault ? (
            <Button color="error" variant="text" size="small" onClick={onDestroy}>
              Clear all local vault data
            </Button>
          ) : null}

          <MotionBox variants={staggerItem} sx={{ width: "100%" }}>
            <Button
              fullWidth
              variant="outlined"
              startIcon={<Smartphone size={17} />}
              onClick={() => setScanOpen(true)}
            >
              Pair with another device
            </Button>
          </MotionBox>
        </Stack>
      </MotionBox>

      <PairScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onPair={onPair} />
    </Container>
  );
}
