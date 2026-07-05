import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import LockIcon from "@mui/icons-material/Lock";
import LogoutIcon from "@mui/icons-material/Logout";
import DeleteIcon from "@mui/icons-material/Delete";
import AddCircleIcon from "@mui/icons-material/AddCircle";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import StorageOutlinedIcon from "@mui/icons-material/StorageOutlined";
import AccountBalanceOutlinedIcon from "@mui/icons-material/AccountBalanceOutlined";
import { AuthScreen } from "./components/AuthScreen";
import { RecoveryDialog } from "./components/RecoveryDialog";
import {
  createVault,
  deleteBank,
  deleteCredential,
  destroyVault,
  getVaultConfig,
  resetMasterPassword,
  saveBank,
  saveCredential,
  unlockVault,
  vaultExists,
} from "./lib/repository";
import type { Bank, Credential, VaultConfig, VaultPayload, VaultSession } from "./types";

function App() {
  const [session, setSession] = useState<VaultSession | null>(null);
  const [vault, setVault] = useState<VaultPayload>({ banks: [], credentials: [] });
  const [vaultConfig, setVaultConfig] = useState<VaultConfig | null>(null);
  const [hasVault, setHasVault] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedBankId, setSelectedBankId] = useState("");
  const [toast, setToast] = useState("");
  const [revealMap, setRevealMap] = useState<Record<string, boolean>>({});
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [bankDraft, setBankDraft] = useState({
    name: "",
    website: "",
    color: "#0B5D55",
    notes: "",
  });
  const [credentialDraft, setCredentialDraft] = useState({
    bankId: "",
    label: "",
    username: "",
    secret: "",
    website: "",
    notes: "",
  });

  useEffect(() => {
    void initializeMeta();
  }, []);

  useEffect(() => {
    if (!selectedBankId && vault.banks[0]) {
      setSelectedBankId(vault.banks[0].id);
    }
  }, [selectedBankId, vault.banks]);

  useEffect(() => {
    if (!credentialDraft.bankId && vault.banks[0]) {
      setCredentialDraft((current) => ({ ...current, bankId: vault.banks[0].id }));
    }
  }, [credentialDraft.bankId, vault.banks]);

  const filteredBanks = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return vault.banks;
    }

    return vault.banks.filter((bank) => {
      const bankText = `${bank.name} ${bank.website} ${bank.notes}`.toLowerCase();
      const credentialText = vault.credentials
        .filter((credential) => credential.bankId === bank.id)
        .map((credential) => `${credential.label} ${credential.username} ${credential.website}`)
        .join(" ")
        .toLowerCase();

      return `${bankText} ${credentialText}`.includes(query);
    });
  }, [search, vault.banks, vault.credentials]);

  const selectedBank = useMemo(
    () => filteredBanks.find((bank) => bank.id === selectedBankId) ?? vault.banks.find((bank) => bank.id === selectedBankId) ?? null,
    [filteredBanks, selectedBankId, vault.banks]
  );
  const selectedCredentials = useMemo(
    () =>
      selectedBank
        ? vault.credentials.filter((credential) => credential.bankId === selectedBank.id)
        : [],
    [selectedBank, vault.credentials]
  );

  function showToast(text: string) {
    setToast(text);
  }

  async function initializeMeta() {
    const [exists, config] = await Promise.all([vaultExists(), getVaultConfig()]);
    setHasVault(exists);
    setVaultConfig(config);
  }

  async function handleUnlock(password: string) {
    if (password.length < 8) {
      showToast("Choose a master password with at least 8 characters.");
      return;
    }

    try {
      if (!hasVault) {
        const created = await createVault(password);
        setSession(created.result.session);
        setVault(created.result.payload);
        setRecoveryKey(created.recoveryKey);
        showToast("Vault created with IndexedDB storage.");
      } else {
        const unlocked = await unlockVault(password);
        setSession(unlocked.session);
        setVault(unlocked.payload);
        showToast("Vault unlocked.");
      }
      await initializeMeta();
    } catch (error) {
      console.error(error);
      showToast("Unable to unlock. Check your master password.");
    }
  }

  async function handleRecover(recoverySecret: string, nextMasterPassword: string) {
    if (nextMasterPassword.length < 8) {
      showToast("New master password must be at least 8 characters.");
      return;
    }

    try {
      await resetMasterPassword(recoverySecret.trim(), nextMasterPassword);
      showToast("Master password reset. You can unlock with the new password now.");
    } catch (error) {
      console.error(error);
      showToast("Recovery failed. Check the recovery key and try again.");
    }
  }

  async function handleAddBank() {
    if (!session || !bankDraft.name.trim()) {
      return;
    }

    const bank: Bank = {
      id: crypto.randomUUID(),
      name: bankDraft.name.trim(),
      website: bankDraft.website.trim(),
      color: bankDraft.color,
      notes: bankDraft.notes.trim(),
      updatedAt: new Date().toISOString(),
    };

    await saveBank(session.vaultKey, bank);
    const nextVault = {
      ...vault,
      banks: [bank, ...vault.banks].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    };
    setVault(nextVault);
    setBankDraft({ name: "", website: "", color: "#0B5D55", notes: "" });
    setSelectedBankId(bank.id);
    showToast("Bank added.");
  }

  async function handleAddCredential() {
    if (!session || !credentialDraft.bankId || !credentialDraft.label.trim()) {
      return;
    }

    const credential: Credential = {
      id: crypto.randomUUID(),
      bankId: credentialDraft.bankId,
      label: credentialDraft.label.trim(),
      username: credentialDraft.username.trim(),
      secret: credentialDraft.secret.trim(),
      website: credentialDraft.website.trim(),
      notes: credentialDraft.notes.trim(),
      updatedAt: new Date().toISOString(),
    };

    await saveCredential(session.vaultKey, credential);
    setVault((current) => ({
      ...current,
      credentials: [credential, ...current.credentials].sort((left, right) =>
        right.updatedAt.localeCompare(left.updatedAt)
      ),
      banks: current.banks.map((bank) =>
        bank.id === credential.bankId
          ? { ...bank, updatedAt: new Date().toISOString() }
          : bank
      ),
    }));
    setCredentialDraft((current) => ({
      ...current,
      label: "",
      username: "",
      secret: "",
      website: "",
      notes: "",
    }));
    showToast("Credential added.");
  }

  async function handleDeleteBank(bankId: string) {
    const confirmed = window.confirm(
      "This will remove the bank and every credential stored under it. Continue?"
    );

    if (!confirmed) {
      return;
    }

    await deleteBank(bankId);
    const nextBanks = vault.banks.filter((bank) => bank.id !== bankId);
    const nextCredentials = vault.credentials.filter((credential) => credential.bankId !== bankId);
    setVault({ banks: nextBanks, credentials: nextCredentials });
    if (selectedBankId === bankId) {
      setSelectedBankId(nextBanks[0]?.id ?? "");
    }
    showToast("Bank deleted.");
  }

  async function handleDeleteCredential(bankId: string, credentialId: string) {
    await deleteCredential(credentialId);
    setVault((current) => ({
      banks: current.banks.map((bank) =>
        bank.id === bankId ? { ...bank, updatedAt: new Date().toISOString() } : bank
      ),
      credentials: current.credentials.filter((credential) => credential.id !== credentialId),
    }));
    showToast("Credential deleted.");
  }

  async function handleDestroyVault() {
    await destroyVault();
    setSession(null);
    setVault({ banks: [], credentials: [] });
    setHasVault(false);
    setVaultConfig(null);
    setSelectedBankId("");
    setRecoveryKey(null);
    setConfirmResetOpen(false);
    showToast("Stored vault data was removed.");
  }

  function handleLockVault() {
    setSession(null);
    setVault({ banks: [], credentials: [] });
    setSearch("");
    setSelectedBankId("");
    setRevealMap({});
    showToast("Vault locked.");
  }

  return (
    <>
      {!session ? (
        <AuthScreen
          hasVault={hasVault}
          vaultConfig={vaultConfig}
          onUnlock={handleUnlock}
          onRecover={handleRecover}
          onDestroy={async () => setConfirmResetOpen(true)}
        />
      ) : (
        <>
          <AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: "divider" }}>
            <Toolbar sx={{ justifyContent: "space-between", gap: 2 }}>
              <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                <Avatar sx={{ bgcolor: "primary.main" }}>
                  <LockIcon />
                </Avatar>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    Bank Vault Dashboard
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Local IndexedDB vault with encrypted bank and credential records
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                <TextField
                  size="small"
                  placeholder="Search banks or credentials"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{ minWidth: { xs: 180, md: 300 } }}
                />
                <Button startIcon={<LogoutIcon />} variant="outlined" onClick={handleLockVault}>
                  Lock
                </Button>
              </Stack>
            </Toolbar>
          </AppBar>

          <Container maxWidth="xl" sx={{ py: 4 }}>
            <Stack spacing={3}>
              <Grid container spacing={3}>
                <Grid size={{ xs: 12, md: 4 }}>
                  <Card sx={{ borderRadius: 4 }}>
                    <CardContent>
                      <Stack
                        direction="row"
                        sx={{ justifyContent: "space-between", alignItems: "center" }}
                      >
                        <Box>
                          <Typography color="text.secondary">Banks</Typography>
                          <Typography variant="h4">{vault.banks.length}</Typography>
                        </Box>
                        <Avatar sx={{ bgcolor: "primary.light", color: "primary.main" }}>
                          <AccountBalanceOutlinedIcon />
                        </Avatar>
                      </Stack>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                  <Card sx={{ borderRadius: 4 }}>
                    <CardContent>
                      <Stack
                        direction="row"
                        sx={{ justifyContent: "space-between", alignItems: "center" }}
                      >
                        <Box>
                          <Typography color="text.secondary">Credentials</Typography>
                          <Typography variant="h4">{vault.credentials.length}</Typography>
                        </Box>
                        <Avatar sx={{ bgcolor: "secondary.light", color: "secondary.main" }}>
                          <KeyOutlinedIcon />
                        </Avatar>
                      </Stack>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                  <Card sx={{ borderRadius: 4 }}>
                    <CardContent>
                      <Stack
                        direction="row"
                        sx={{ justifyContent: "space-between", alignItems: "center" }}
                      >
                        <Box>
                          <Typography color="text.secondary">Storage</Typography>
                          <Typography variant="h4">IndexedDB</Typography>
                        </Box>
                        <Avatar sx={{ bgcolor: "#e6f4ea", color: "success.main" }}>
                          <StorageOutlinedIcon />
                        </Avatar>
                      </Stack>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>

              <Grid container spacing={3}>
                <Grid size={{ xs: 12, lg: 4 }}>
                  <Stack spacing={3}>
                    <Card sx={{ borderRadius: 4 }}>
                      <CardContent>
                        <Stack spacing={2.5}>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Add bank
                          </Typography>
                          <TextField
                            label="Bank name"
                            value={bankDraft.name}
                            onChange={(event) =>
                              setBankDraft((current) => ({ ...current, name: event.target.value }))
                            }
                          />
                          <TextField
                            label="Website or app"
                            value={bankDraft.website}
                            onChange={(event) =>
                              setBankDraft((current) => ({ ...current, website: event.target.value }))
                            }
                          />
                          <TextField
                            label="Brand color"
                            type="color"
                            value={bankDraft.color}
                            onChange={(event) =>
                              setBankDraft((current) => ({ ...current, color: event.target.value }))
                            }
                            slotProps={{ inputLabel: { shrink: true } }}
                          />
                          <TextField
                            label="Notes"
                            multiline
                            minRows={3}
                            value={bankDraft.notes}
                            onChange={(event) =>
                              setBankDraft((current) => ({ ...current, notes: event.target.value }))
                            }
                          />
                          <Button startIcon={<AddCircleIcon />} variant="contained" onClick={handleAddBank}>
                            Save bank
                          </Button>
                        </Stack>
                      </CardContent>
                    </Card>

                    <Card sx={{ borderRadius: 4 }}>
                      <CardContent>
                        <Stack spacing={2.5}>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Add credential
                          </Typography>
                          <TextField
                            select
                            label="Bank"
                            value={credentialDraft.bankId}
                            onChange={(event) =>
                              setCredentialDraft((current) => ({ ...current, bankId: event.target.value }))
                            }
                          >
                            <MenuItem value="">Choose a bank</MenuItem>
                            {vault.banks.map((bank) => (
                              <MenuItem key={bank.id} value={bank.id}>
                                {bank.name}
                              </MenuItem>
                            ))}
                          </TextField>
                          <TextField
                            label="Credential label"
                            value={credentialDraft.label}
                            onChange={(event) =>
                              setCredentialDraft((current) => ({ ...current, label: event.target.value }))
                            }
                          />
                          <TextField
                            label="Username / customer ID"
                            value={credentialDraft.username}
                            onChange={(event) =>
                              setCredentialDraft((current) => ({ ...current, username: event.target.value }))
                            }
                          />
                          <TextField
                            label="Secret"
                            type="password"
                            value={credentialDraft.secret}
                            onChange={(event) =>
                              setCredentialDraft((current) => ({ ...current, secret: event.target.value }))
                            }
                          />
                          <TextField
                            label="Website or app"
                            value={credentialDraft.website}
                            onChange={(event) =>
                              setCredentialDraft((current) => ({ ...current, website: event.target.value }))
                            }
                          />
                          <TextField
                            label="Notes"
                            multiline
                            minRows={3}
                            value={credentialDraft.notes}
                            onChange={(event) =>
                              setCredentialDraft((current) => ({ ...current, notes: event.target.value }))
                            }
                          />
                          <Button variant="contained" onClick={handleAddCredential}>
                            Save credential
                          </Button>
                        </Stack>
                      </CardContent>
                    </Card>

                    <Card sx={{ borderRadius: 4 }}>
                      <CardContent>
                        <Stack spacing={1.5}>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Upgrade line
                          </Typography>
                          <Typography color="text.secondary">
                            Ready for future packaging as a desktop app, encrypted export/import,
                            audit history, and optional cloud sync behind a proper backend.
                          </Typography>
                          <Chip label="Publishing-ready structure" color="primary" variant="outlined" />
                        </Stack>
                      </CardContent>
                    </Card>
                  </Stack>
                </Grid>

                <Grid size={{ xs: 12, lg: 8 }}>
                  <Stack spacing={3}>
                    <Paper sx={{ borderRadius: 4, overflow: "hidden" }}>
                      <Box sx={{ p: 2.5, borderBottom: 1, borderColor: "divider" }}>
                        <Typography variant="h6" sx={{ fontWeight: 700 }}>
                          Banks
                        </Typography>
                        <Typography color="text.secondary">
                          Select a bank to view or manage all credentials stored under it.
                        </Typography>
                      </Box>
                      {filteredBanks.length === 0 ? (
                        <Box sx={{ p: 3 }}>
                          <Alert severity="info">No matching banks found in the local database.</Alert>
                        </Box>
                      ) : (
                        <List disablePadding>
                          {filteredBanks.map((bank, index) => (
                            <Box key={bank.id}>
                              <ListItemButton
                                selected={selectedBankId === bank.id}
                                onClick={() => setSelectedBankId(bank.id)}
                                sx={{ py: 2 }}
                              >
                                <Avatar
                                  variant="rounded"
                                  sx={{
                                    mr: 2,
                                    bgcolor: bank.color,
                                    width: 42,
                                    height: 42,
                                  }}
                                >
                                  {bank.name.slice(0, 1).toUpperCase()}
                                </Avatar>
                                <ListItemText
                                  primary={bank.name}
                                  secondary={`${vault.credentials.filter((credential) => credential.bankId === bank.id).length} credentials`}
                                />
                              </ListItemButton>
                              {index < filteredBanks.length - 1 ? <Divider /> : null}
                            </Box>
                          ))}
                        </List>
                      )}
                    </Paper>

                    <Card sx={{ borderRadius: 4 }}>
                      <CardContent>
                        {!selectedBank ? (
                          <Alert severity="info">Select a bank to view saved credentials.</Alert>
                        ) : (
                          <Stack spacing={3}>
                            <Stack
                              direction={{ xs: "column", md: "row" }}
                              spacing={2}
                              sx={{ justifyContent: "space-between" }}
                            >
                              <Box>
                                <Stack
                                  direction="row"
                                  spacing={1.5}
                                  sx={{ mb: 1, alignItems: "center" }}
                                >
                                  <Avatar sx={{ bgcolor: selectedBank.color }}>
                                    {selectedBank.name.slice(0, 1).toUpperCase()}
                                  </Avatar>
                                  <Box>
                                    <Typography variant="h5" sx={{ fontWeight: 700 }}>
                                      {selectedBank.name}
                                    </Typography>
                                    <Typography color="text.secondary">
                                      {selectedBank.website || "No website"} • updated {new Date(selectedBank.updatedAt).toLocaleString()}
                                    </Typography>
                                  </Box>
                                </Stack>
                                {selectedBank.notes ? (
                                  <Typography color="text.secondary">{selectedBank.notes}</Typography>
                                ) : null}
                              </Box>
                              <Button
                                color="error"
                                variant="outlined"
                                startIcon={<DeleteIcon />}
                                onClick={() => handleDeleteBank(selectedBank.id)}
                              >
                                Delete bank
                              </Button>
                            </Stack>

                            <Divider />

                            <Stack spacing={2}>
                              {selectedCredentials.length === 0 ? (
                                <Alert severity="info">No credentials saved for this bank yet.</Alert>
                              ) : (
                                selectedCredentials.map((credential) => {
                                  const isRevealed = revealMap[credential.id] === true;

                                  return (
                                    <Paper key={credential.id} variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
                                      <Stack spacing={2}>
                                        <Stack
                                          direction={{ xs: "column", md: "row" }}
                                          spacing={2}
                                          sx={{ justifyContent: "space-between" }}
                                        >
                                          <Box>
                                            <Typography variant="h6" sx={{ fontWeight: 700 }}>
                                              {credential.label}
                                            </Typography>
                                            <Typography color="text.secondary">
                                              {credential.website || "No website"} • updated{" "}
                                              {new Date(credential.updatedAt).toLocaleString()}
                                            </Typography>
                                          </Box>
                                          <Button
                                            color="error"
                                            variant="text"
                                            onClick={() =>
                                              handleDeleteCredential(selectedBank.id, credential.id)
                                            }
                                          >
                                            Delete
                                          </Button>
                                        </Stack>
                                        <Grid container spacing={2}>
                                          <Grid size={{ xs: 12, md: 4 }}>
                                            <Typography variant="overline" color="text.secondary">
                                              Username
                                            </Typography>
                                            <Typography>{credential.username || "Not set"}</Typography>
                                          </Grid>
                                          <Grid size={{ xs: 12, md: 4 }}>
                                            <Typography variant="overline" color="text.secondary">
                                              Secret
                                            </Typography>
                                            <Stack
                                              direction="row"
                                              spacing={1}
                                              sx={{ alignItems: "center" }}
                                            >
                                              <Typography>
                                                {isRevealed ? credential.secret : "••••••••"}
                                              </Typography>
                                              <Button
                                                size="small"
                                                variant="outlined"
                                                onClick={() =>
                                                  setRevealMap((current) => ({
                                                    ...current,
                                                    [credential.id]: !current[credential.id],
                                                  }))
                                                }
                                              >
                                                {isRevealed ? "Hide" : "Reveal"}
                                              </Button>
                                            </Stack>
                                          </Grid>
                                          <Grid size={{ xs: 12, md: 4 }}>
                                            <Typography variant="overline" color="text.secondary">
                                              Notes
                                            </Typography>
                                            <Typography>{credential.notes || "No notes"}</Typography>
                                          </Grid>
                                        </Grid>
                                      </Stack>
                                    </Paper>
                                  );
                                })
                              )}
                            </Stack>
                          </Stack>
                        )}
                      </CardContent>
                    </Card>
                  </Stack>
                </Grid>
              </Grid>
            </Stack>
          </Container>
        </>
      )}

      <RecoveryDialog recoveryKey={recoveryKey} onClose={() => setRecoveryKey(null)} />

      <Dialog open={confirmResetOpen} onClose={() => setConfirmResetOpen(false)}>
        <DialogTitle>Clear local vault data?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">
            This deletes all local IndexedDB records, settings, banks, and credentials from this
            browser profile.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmResetOpen(false)}>Cancel</Button>
          <Button color="error" onClick={handleDestroyVault}>
            Delete everything
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={2500}
        onClose={() => setToast("")}
        message={toast}
      />
    </>
  );
}

export default App;
