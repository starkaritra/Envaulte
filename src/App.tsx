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
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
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
import EditIcon from "@mui/icons-material/Edit";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import BackupOutlinedIcon from "@mui/icons-material/BackupOutlined";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import StorageOutlinedIcon from "@mui/icons-material/StorageOutlined";
import AccountBalanceOutlinedIcon from "@mui/icons-material/AccountBalanceOutlined";
import { AuthScreen } from "./components/AuthScreen";
import { RecoveryDialog } from "./components/RecoveryDialog";
import { GroupEditor } from "./components/GroupEditor";
import { ItemEditor } from "./components/ItemEditor";
import { BackupDialog } from "./components/BackupDialog";
import { useAutoLock } from "./hooks/useAutoLock";
import { copyWithAutoClear } from "./lib/security";
import { ITEM_TYPE_LABELS } from "./lib/itemTypes";
import {
  createVault,
  deleteGroup,
  deleteItem,
  destroyVault,
  getVaultConfig,
  resetMasterPassword,
  saveGroup,
  saveItem,
  unlockVault,
  vaultExists,
} from "./lib/repository";
import type {
  VaultConfig,
  VaultGroup,
  VaultItem,
  VaultPayload,
  VaultSession,
} from "./types";

function App() {
  const [session, setSession] = useState<VaultSession | null>(null);
  const [vault, setVault] = useState<VaultPayload>({ groups: [], items: [] });
  const [vaultConfig, setVaultConfig] = useState<VaultConfig | null>(null);
  const [hasVault, setHasVault] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [toast, setToast] = useState("");
  const [revealMap, setRevealMap] = useState<Record<string, boolean>>({});
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [groupEditor, setGroupEditor] = useState<{ open: boolean; initial: VaultGroup | null }>({
    open: false,
    initial: null,
  });
  const [itemEditor, setItemEditor] = useState<{ open: boolean; initial: VaultItem | null }>({
    open: false,
    initial: null,
  });
  const [backupOpen, setBackupOpen] = useState(false);

  useEffect(() => {
    void initializeMeta();
  }, []);

  useEffect(() => {
    if (!selectedGroupId && vault.groups[0]) {
      setSelectedGroupId(vault.groups[0].id);
    }
  }, [selectedGroupId, vault.groups]);

  useAutoLock(Boolean(session), () => handleLockVault("Vault auto-locked after inactivity."));

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return vault.groups;

    return vault.groups.filter((group) => {
      const groupText = `${group.name} ${group.website} ${group.notes}`.toLowerCase();
      const itemText = vault.items
        .filter((item) => item.groupId === group.id)
        .map((item) => `${item.label} ${item.website} ${item.fields.map((f) => f.key).join(" ")}`)
        .join(" ")
        .toLowerCase();
      return `${groupText} ${itemText}`.includes(query);
    });
  }, [search, vault.groups, vault.items]);

  const selectedGroup = useMemo(
    () =>
      filteredGroups.find((group) => group.id === selectedGroupId) ??
      vault.groups.find((group) => group.id === selectedGroupId) ??
      null,
    [filteredGroups, selectedGroupId, vault.groups]
  );

  const selectedItems = useMemo(
    () => (selectedGroup ? vault.items.filter((item) => item.groupId === selectedGroup.id) : []),
    [selectedGroup, vault.items]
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
        showToast("Vault created.");
      } else {
        const unlocked = await unlockVault(password);
        setSession(unlocked.session);
        setVault(unlocked.payload);
        showToast("Vault unlocked.");
      }
      await initializeMeta();
    } catch (error) {
      console.error(error);
      const detail = error instanceof Error ? error.message : String(error);
      // On create, a failure is not a wrong password — surface the real cause.
      showToast(
        hasVault
          ? "Unable to unlock. Check your master password."
          : `Vault creation failed: ${detail}`
      );
    }
  }

  async function handleRecover(recoverySecret: string, nextMasterPassword: string) {
    if (nextMasterPassword.length < 8) {
      showToast("New master password must be at least 8 characters.");
      return;
    }
    try {
      await resetMasterPassword(recoverySecret.trim(), nextMasterPassword);
      showToast("Master password reset. Unlock with the new password now.");
    } catch (error) {
      console.error(error);
      showToast("Recovery failed. Check the recovery key and try again.");
    }
  }

  async function handleSaveGroup(group: VaultGroup) {
    if (!session) return;
    await saveGroup(session.vaultKey, group);
    setVault((current) => {
      const exists = current.groups.some((g) => g.id === group.id);
      const groups = (exists
        ? current.groups.map((g) => (g.id === group.id ? group : g))
        : [group, ...current.groups]
      ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { ...current, groups };
    });
    setSelectedGroupId(group.id);
    showToast("Group saved.");
  }

  async function handleSaveItem(item: VaultItem) {
    if (!session) return;
    await saveItem(session.vaultKey, item);
    setVault((current) => {
      const exists = current.items.some((i) => i.id === item.id);
      const items = (exists
        ? current.items.map((i) => (i.id === item.id ? item : i))
        : [item, ...current.items]
      ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { ...current, items };
    });
    showToast("Item saved.");
  }

  async function handleDeleteGroup(groupId: string) {
    const confirmed = window.confirm(
      "This will remove the group and every item stored under it. Continue?"
    );
    if (!confirmed) return;

    await deleteGroup(groupId);
    const groups = vault.groups.filter((group) => group.id !== groupId);
    const items = vault.items.filter((item) => item.groupId !== groupId);
    setVault({ groups, items });
    if (selectedGroupId === groupId) setSelectedGroupId(groups[0]?.id ?? "");
    showToast("Group deleted.");
  }

  async function handleDeleteItem(itemId: string) {
    await deleteItem(itemId);
    setVault((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== itemId),
    }));
    showToast("Item deleted.");
  }

  async function handleImported(imported: VaultPayload) {
    if (!session) return;
    await Promise.all([
      ...imported.groups.map((group) => saveGroup(session.vaultKey, group)),
      ...imported.items.map((item) => saveItem(session.vaultKey, item)),
    ]);
    // Merge imported records into in-memory state (imported wins on id clash).
    setVault((current) => {
      const groupMap = new Map(current.groups.map((g) => [g.id, g]));
      imported.groups.forEach((g) => groupMap.set(g.id, g));
      const itemMap = new Map(current.items.map((i) => [i.id, i]));
      imported.items.forEach((i) => itemMap.set(i.id, i));
      return {
        groups: [...groupMap.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        items: [...itemMap.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      };
    });
    showToast("Backup imported.");
  }

  async function handleDestroyVault() {
    await destroyVault();
    setSession(null);
    setVault({ groups: [], items: [] });
    setHasVault(false);
    setVaultConfig(null);
    setSelectedGroupId("");
    setRecoveryKey(null);
    setConfirmResetOpen(false);
    showToast("Stored vault data was removed.");
  }

  function handleLockVault(message = "Vault locked.") {
    setSession(null);
    setVault({ groups: [], items: [] });
    setSearch("");
    setSelectedGroupId("");
    setRevealMap({});
    showToast(message);
  }

  async function handleCopy(value: string) {
    try {
      await copyWithAutoClear(value);
      showToast("Copied. Clipboard clears in 20s.");
    } catch {
      showToast("Copy failed.");
    }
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
          <AppBar
            position="sticky"
            color="inherit"
            elevation={0}
            sx={{ borderBottom: 1, borderColor: "divider" }}
          >
            <Toolbar sx={{ justifyContent: "space-between", gap: 2 }}>
              <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                <Avatar sx={{ bgcolor: "primary.main" }}>
                  <LockIcon />
                </Avatar>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    Envaulte
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Local encrypted vault • Argon2id + AES-GCM
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                <TextField
                  size="small"
                  placeholder="Search groups or items"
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
                  sx={{ minWidth: { xs: 160, md: 280 } }}
                />
                <Button
                  startIcon={<BackupOutlinedIcon />}
                  variant="outlined"
                  onClick={() => setBackupOpen(true)}
                >
                  Backup
                </Button>
                <Button startIcon={<LogoutIcon />} variant="outlined" onClick={() => handleLockVault()}>
                  Lock
                </Button>
              </Stack>
            </Toolbar>
          </AppBar>

          <Container maxWidth="xl" sx={{ py: 4 }}>
            <Stack spacing={3}>
              <Grid container spacing={3}>
                <Grid size={{ xs: 12, md: 4 }}>
                  <SummaryCard
                    label="Groups"
                    value={String(vault.groups.length)}
                    icon={<AccountBalanceOutlinedIcon />}
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                  <SummaryCard
                    label="Items"
                    value={String(vault.items.length)}
                    icon={<KeyOutlinedIcon />}
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                  <SummaryCard label="Storage" value="IndexedDB" icon={<StorageOutlinedIcon />} />
                </Grid>
              </Grid>

              <Grid container spacing={3}>
                <Grid size={{ xs: 12, lg: 4 }}>
                  <Paper sx={{ borderRadius: 4, overflow: "hidden" }}>
                    <Box
                      sx={{
                        p: 2.5,
                        borderBottom: 1,
                        borderColor: "divider",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <Typography variant="h6" sx={{ fontWeight: 700 }}>
                        Groups
                      </Typography>
                      <Button
                        size="small"
                        startIcon={<AddCircleIcon />}
                        onClick={() => setGroupEditor({ open: true, initial: null })}
                      >
                        Add
                      </Button>
                    </Box>
                    {filteredGroups.length === 0 ? (
                      <Box sx={{ p: 3 }}>
                        <Alert severity="info">No groups yet. Add one to get started.</Alert>
                      </Box>
                    ) : (
                      <List disablePadding>
                        {filteredGroups.map((group, index) => (
                          <Box key={group.id}>
                            <ListItemButton
                              selected={selectedGroupId === group.id}
                              onClick={() => setSelectedGroupId(group.id)}
                              sx={{ py: 2 }}
                            >
                              <Avatar
                                variant="rounded"
                                sx={{ mr: 2, bgcolor: group.color, width: 42, height: 42 }}
                              >
                                {group.name.slice(0, 1).toUpperCase()}
                              </Avatar>
                              <ListItemText
                                primary={group.name}
                                secondary={`${vault.items.filter((i) => i.groupId === group.id).length} items`}
                              />
                            </ListItemButton>
                            {index < filteredGroups.length - 1 ? <Divider /> : null}
                          </Box>
                        ))}
                      </List>
                    )}
                  </Paper>
                </Grid>

                <Grid size={{ xs: 12, lg: 8 }}>
                  <Card sx={{ borderRadius: 4 }}>
                    <CardContent>
                      {!selectedGroup ? (
                        <Alert severity="info">Select a group to view saved items.</Alert>
                      ) : (
                        <Stack spacing={3}>
                          <Stack
                            direction={{ xs: "column", md: "row" }}
                            spacing={2}
                            sx={{ justifyContent: "space-between" }}
                          >
                            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                              <Avatar sx={{ bgcolor: selectedGroup.color }}>
                                {selectedGroup.name.slice(0, 1).toUpperCase()}
                              </Avatar>
                              <Box>
                                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                                  {selectedGroup.name}
                                </Typography>
                                <Typography color="text.secondary">
                                  {selectedGroup.website || "No website"} • updated{" "}
                                  {new Date(selectedGroup.updatedAt).toLocaleString()}
                                </Typography>
                              </Box>
                            </Stack>
                            <Stack direction="row" spacing={1}>
                              <Button
                                variant="outlined"
                                startIcon={<EditIcon />}
                                onClick={() =>
                                  setGroupEditor({ open: true, initial: selectedGroup })
                                }
                              >
                                Edit
                              </Button>
                              <Button
                                color="error"
                                variant="outlined"
                                startIcon={<DeleteIcon />}
                                onClick={() => handleDeleteGroup(selectedGroup.id)}
                              >
                                Delete
                              </Button>
                            </Stack>
                          </Stack>

                          {selectedGroup.notes ? (
                            <Typography color="text.secondary">{selectedGroup.notes}</Typography>
                          ) : null}

                          <Divider />

                          <Stack
                            direction="row"
                            sx={{ justifyContent: "space-between", alignItems: "center" }}
                          >
                            <Typography variant="h6" sx={{ fontWeight: 700 }}>
                              Items
                            </Typography>
                            <Button
                              variant="contained"
                              startIcon={<AddCircleIcon />}
                              onClick={() => setItemEditor({ open: true, initial: null })}
                            >
                              Add item
                            </Button>
                          </Stack>

                          <Stack spacing={2}>
                            {selectedItems.length === 0 ? (
                              <Alert severity="info">No items saved in this group yet.</Alert>
                            ) : (
                              selectedItems.map((item) => (
                                <ItemCard
                                  key={item.id}
                                  item={item}
                                  revealMap={revealMap}
                                  onToggleReveal={(fieldId) =>
                                    setRevealMap((current) => ({
                                      ...current,
                                      [fieldId]: !current[fieldId],
                                    }))
                                  }
                                  onCopy={handleCopy}
                                  onEdit={() => setItemEditor({ open: true, initial: item })}
                                  onDelete={() => handleDeleteItem(item.id)}
                                />
                              ))
                            )}
                          </Stack>
                        </Stack>
                      )}
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>
            </Stack>
          </Container>
        </>
      )}

      <RecoveryDialog recoveryKey={recoveryKey} onClose={() => setRecoveryKey(null)} />

      <GroupEditor
        open={groupEditor.open}
        initial={groupEditor.initial}
        onClose={() => setGroupEditor({ open: false, initial: null })}
        onSave={handleSaveGroup}
      />

      {selectedGroup ? (
        <ItemEditor
          open={itemEditor.open}
          groupId={selectedGroup.id}
          initial={itemEditor.initial}
          onClose={() => setItemEditor({ open: false, initial: null })}
          onSave={handleSaveItem}
        />
      ) : null}

      {session ? (
        <BackupDialog
          open={backupOpen}
          payload={vault}
          onClose={() => setBackupOpen(false)}
          onImported={handleImported}
        />
      ) : null}

      <Dialog open={confirmResetOpen} onClose={() => setConfirmResetOpen(false)}>
        <DialogTitle>Clear local vault data?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">
            This deletes all local IndexedDB records, settings, groups, and items from this
            browser profile. This cannot be undone.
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
        autoHideDuration={4000}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </>
  );
}

function SummaryCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <Card sx={{ borderRadius: 4 }}>
      <CardContent>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
          <Box>
            <Typography color="text.secondary">{label}</Typography>
            <Typography variant="h4">{value}</Typography>
          </Box>
          <Avatar sx={{ bgcolor: "primary.light", color: "primary.main" }}>{icon}</Avatar>
        </Stack>
      </CardContent>
    </Card>
  );
}

function ItemCard({
  item,
  revealMap,
  onToggleReveal,
  onCopy,
  onEdit,
  onDelete,
}: {
  item: VaultItem;
  revealMap: Record<string, boolean>;
  onToggleReveal: (fieldId: string) => void;
  onCopy: (value: string) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
      <Stack spacing={2}>
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={2}
          sx={{ justifyContent: "space-between" }}
        >
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {item.label}
              </Typography>
              <Chip size="small" label={ITEM_TYPE_LABELS[item.type]} variant="outlined" />
            </Stack>
            <Typography color="text.secondary">
              {item.website || "No website"} • updated {new Date(item.updatedAt).toLocaleString()}
            </Typography>
          </Box>
          <Stack direction="row" spacing={0.5}>
            <IconButton aria-label="Edit item" onClick={onEdit}>
              <EditIcon fontSize="small" />
            </IconButton>
            <IconButton aria-label="Delete item" color="error" onClick={onDelete}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Stack>

        {item.fields.length ? (
          <Grid container spacing={2}>
            {item.fields.map((field, index) => {
              const fieldId = `${item.id}:${index}`;
              const revealed = revealMap[fieldId] === true;
              const display = field.secret && !revealed ? "••••••••" : field.value || "Not set";
              return (
                <Grid size={{ xs: 12, md: 6 }} key={fieldId}>
                  <Typography variant="overline" color="text.secondary">
                    {field.key}
                  </Typography>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Typography sx={{ wordBreak: "break-all" }}>{display}</Typography>
                    {field.secret ? (
                      <Button size="small" variant="text" onClick={() => onToggleReveal(fieldId)}>
                        {revealed ? "Hide" : "Reveal"}
                      </Button>
                    ) : null}
                    {field.value ? (
                      <IconButton
                        aria-label={`Copy ${field.key}`}
                        size="small"
                        onClick={() => onCopy(field.value)}
                      >
                        <ContentCopyIcon fontSize="inherit" />
                      </IconButton>
                    ) : null}
                  </Stack>
                </Grid>
              );
            })}
          </Grid>
        ) : null}

        {item.notes ? (
          <Box>
            <Typography variant="overline" color="text.secondary">
              Notes
            </Typography>
            <Typography sx={{ whiteSpace: "pre-wrap" }}>{item.notes}</Typography>
          </Box>
        ) : null}
      </Stack>
    </Paper>
  );
}

export default App;
