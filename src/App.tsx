import { useMemo, useState } from "react";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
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
import EditIcon from "@mui/icons-material/Edit";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import SyncIcon from "@mui/icons-material/Sync";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import AccountBalanceOutlinedIcon from "@mui/icons-material/AccountBalanceOutlined";
import PeopleOutlineIcon from "@mui/icons-material/PeopleAltOutlined";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import { AuthScreen } from "./components/AuthScreen";
import { GroupEditor } from "./components/GroupEditor";
import { ItemEditor } from "./components/ItemEditor";
import { ModePicker } from "./components/ModePicker";
import { Monogram } from "./components/Monogram";
import { RecoveryPhraseDialog } from "./components/RecoveryPhraseDialog";
import { useVault } from "./hooks/useVault";
import { useAutoLock } from "./hooks/useAutoLock";
import { useThemeMode } from "./ThemeModeProvider";
import { copyWithAutoClear } from "./lib/security";
import { ITEM_TYPE_LABELS } from "./lib/itemTypes";
import type { CatalogMode, CatalogPreset } from "./lib/catalog";
import type { Group as CoreGroup, Item as CoreItem } from "./lib/core";
import type { VaultGroup, VaultItem, VaultItemType } from "./types";

// Editors use the v2 `VaultItem` shape (field `type`); the core uses `itemType`.
function toCoreItem(item: VaultItem): CoreItem {
  const { type, ...rest } = item;
  return { ...rest, itemType: type };
}
function toEditorItem(item: CoreItem): VaultItem {
  const { itemType, ...rest } = item;
  return { ...rest, type: itemType as VaultItemType };
}

function App() {
  const v = useVault();
  const [search, setSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [toast, setToast] = useState("");
  const [revealMap, setRevealMap] = useState<Record<string, boolean>>({});
  const [confirmDestroy, setConfirmDestroy] = useState(false);
  const [groupEditor, setGroupEditor] = useState<{ open: boolean; initial: VaultGroup | null }>({
    open: false,
    initial: null,
  });
  const [itemEditor, setItemEditor] = useState<{ open: boolean; initial: VaultItem | null }>({
    open: false,
    initial: null,
  });
  const [newProfileOpen, setNewProfileOpen] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const [syncOpen, setSyncOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [modePickerOpen, setModePickerOpen] = useState(false);
  const { mode: themeMode, toggle: toggleTheme } = useThemeMode();

  // Clear the in-memory keys after 5 minutes of inactivity.
  useAutoLock(v.status === "unlocked", v.lock);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return v.groups;
    return v.groups.filter((group) => {
      const groupText = `${group.name} ${group.website} ${group.notes}`.toLowerCase();
      const itemText = v.items
        .filter((item) => item.groupId === group.id)
        .map((item) => `${item.label} ${item.website} ${item.fields.map((f) => f.key).join(" ")}`)
        .join(" ")
        .toLowerCase();
      return `${groupText} ${itemText}`.includes(query);
    });
  }, [search, v.groups, v.items]);

  const effectiveGroupId =
    selectedGroupId && v.groups.some((g) => g.id === selectedGroupId)
      ? selectedGroupId
      : filteredGroups[0]?.id ?? "";

  const selectedGroup = v.groups.find((g) => g.id === effectiveGroupId) ?? null;
  const selectedItems = selectedGroup
    ? v.items.filter((item) => item.groupId === selectedGroup.id)
    : [];

  async function handleCopy(value: string) {
    try {
      await copyWithAutoClear(value);
      setToast("Copied. Clipboard clears in 20s.");
    } catch {
      setToast("Copy failed.");
    }
  }

  // Ensure a brand-colored group exists for a catalog pick, reusing one by name.
  async function ensureGroupForPick(mode: CatalogMode, preset: CatalogPreset | null) {
    const name = preset ? preset.name : mode.groupName ?? mode.label;
    const existing = v.groups.find((g) => g.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setSelectedGroupId(existing.id);
      return existing;
    }
    const now = new Date().toISOString();
    const group: CoreGroup = {
      id: crypto.randomUUID(),
      name,
      website: preset?.domain ?? "",
      color: preset?.color ?? mode.color,
      notes: "",
      createdAt: now,
      updatedAt: now,
    };
    await v.saveGroup(group);
    setSelectedGroupId(group.id);
    return group;
  }

  async function handlePickMode(mode: CatalogMode, preset: CatalogPreset | null) {
    setModePickerOpen(false);
    const group = await ensureGroupForPick(mode, preset);
    const now = new Date().toISOString();
    const prefilled: VaultItem = {
      id: crypto.randomUUID(),
      groupId: group.id,
      type: mode.itemType,
      label: preset?.name ?? "",
      fields: mode.fields(),
      website: preset?.domain ?? "",
      notes: "",
      favorite: false,
      createdAt: now,
      updatedAt: now,
    };
    setItemEditor({ open: true, initial: prefilled });
  }

  if (v.status === "loading") {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh" }}>
        <CircularProgress />
      </Box>
    );
  }

  if (v.status !== "unlocked") {
    return (
      <>
        <AuthScreen
          status={v.status}
          error={v.error}
          onCreate={v.createVault}
          onUnlock={v.unlock}
          onRecover={v.recover}
          onDestroy={() => setConfirmDestroy(true)}
        />
        <Dialog open={confirmDestroy} onClose={() => setConfirmDestroy(false)}>
          <DialogTitle>Clear all local vault data?</DialogTitle>
          <DialogContent>
            <Typography color="text.secondary">
              This deletes every profile, item, and the wrapped keys from this device. If you have
              your recovery phrase you can restore later; otherwise this is irreversible.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConfirmDestroy(false)}>Cancel</Button>
            <Button
              color="error"
              onClick={async () => {
                await v.destroy();
                setConfirmDestroy(false);
              }}
            >
              Delete everything
            </Button>
          </DialogActions>
        </Dialog>
      </>
    );
  }

  return (
    <>
      <AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Toolbar sx={{ justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
            <Avatar sx={{ bgcolor: "primary.main" }}>
              <LockIcon />
            </Avatar>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Envaulte
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Local encrypted vault · Argon2id + AES-GCM · Rust core
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <TextField
              select
              size="small"
              label="Profile"
              value={v.activeProfileId}
              onChange={(event) => {
                if (event.target.value === "__add__") {
                  setNewProfileOpen(true);
                  return;
                }
                v.switchProfile(event.target.value);
              }}
              sx={{ minWidth: 180 }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <PeopleOutlineIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            >
              {v.profiles.map((profile) => (
                <MenuItem key={profile.id} value={profile.id}>
                  {profile.name}
                </MenuItem>
              ))}
              <MenuItem value="__add__">+ New profile…</MenuItem>
            </TextField>
            <TextField
              size="small"
              placeholder="Search"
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
              sx={{ minWidth: { xs: 140, md: 220 } }}
            />
            <Button
              startIcon={<AddCircleIcon />}
              variant="contained"
              onClick={() => setModePickerOpen(true)}
            >
              New
            </Button>
            <Button
              startIcon={<SyncIcon />}
              variant="outlined"
              onClick={() => {
                setUrlDraft(v.syncUrl);
                setSyncOpen(true);
              }}
            >
              Sync
            </Button>
            <IconButton onClick={toggleTheme} aria-label="Toggle theme">
              {themeMode === "dark" ? (
                <LightModeOutlinedIcon />
              ) : (
                <DarkModeOutlinedIcon />
              )}
            </IconButton>
            <Button startIcon={<LogoutIcon />} variant="outlined" onClick={v.lock}>
              Lock
            </Button>
          </Stack>
        </Toolbar>
      </AppBar>

      <Container maxWidth="xl" sx={{ py: 4 }}>
        <Stack spacing={3}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, md: 4 }}>
              <SummaryCard label="Groups" value={String(v.groups.length)} icon={<AccountBalanceOutlinedIcon />} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <SummaryCard label="Items" value={String(v.items.length)} icon={<KeyOutlinedIcon />} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <SummaryCard label="Profiles" value={String(v.profiles.length)} icon={<PeopleOutlineIcon />} />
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
                          selected={effectiveGroupId === group.id}
                          onClick={() => setSelectedGroupId(group.id)}
                          sx={{ py: 2, gap: 2 }}
                        >
                          <Monogram name={group.name} color={group.color} size={42} />
                          <ListItemText
                            primary={group.name}
                            secondary={`${v.items.filter((i) => i.groupId === group.id).length} items`}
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
                    <Alert severity="info">Select or create a group to view items.</Alert>
                  ) : (
                    <Stack spacing={3}>
                      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between" }}>
                        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                          <Monogram name={selectedGroup.name} color={selectedGroup.color} size={44} />
                          <Box>
                            <Typography variant="h5" sx={{ fontWeight: 700 }}>
                              {selectedGroup.name}
                            </Typography>
                            <Typography color="text.secondary">
                              {selectedGroup.website || "No website"}
                            </Typography>
                          </Box>
                        </Stack>
                        <Stack direction="row" spacing={1}>
                          <Button
                            variant="outlined"
                            startIcon={<EditIcon />}
                            onClick={() => setGroupEditor({ open: true, initial: selectedGroup })}
                          >
                            Edit
                          </Button>
                          <Button
                            color="error"
                            variant="outlined"
                            startIcon={<DeleteIcon />}
                            onClick={async () => {
                              if (window.confirm("Delete this group and all its items?")) {
                                await v.removeGroup(selectedGroup.id);
                                setToast("Group deleted.");
                              }
                            }}
                          >
                            Delete
                          </Button>
                        </Stack>
                      </Stack>

                      {selectedGroup.notes ? (
                        <Typography color="text.secondary">{selectedGroup.notes}</Typography>
                      ) : null}

                      <Divider />

                      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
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
                          <Alert severity="info">No items in this group yet.</Alert>
                        ) : (
                          selectedItems.map((item) => (
                            <ItemCard
                              key={item.id}
                              item={item}
                              revealMap={revealMap}
                              onToggleReveal={(fieldId) =>
                                setRevealMap((current) => ({ ...current, [fieldId]: !current[fieldId] }))
                              }
                              onCopy={handleCopy}
                              onEdit={() => setItemEditor({ open: true, initial: toEditorItem(item) })}
                              onDelete={async () => {
                                await v.removeItem(item.id);
                                setToast("Item deleted.");
                              }}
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

      <GroupEditor
        open={groupEditor.open}
        initial={groupEditor.initial}
        onClose={() => setGroupEditor({ open: false, initial: null })}
        onSave={async (group) => {
          await v.saveGroup(group as CoreGroup);
          setSelectedGroupId(group.id);
          setToast("Group saved.");
        }}
      />

      {selectedGroup ? (
        <ItemEditor
          open={itemEditor.open}
          groupId={selectedGroup.id}
          initial={itemEditor.initial}
          onClose={() => setItemEditor({ open: false, initial: null })}
          onSave={async (item) => {
            await v.saveItem(toCoreItem(item));
            setToast("Item saved.");
          }}
        />
      ) : null}

      <RecoveryPhraseDialog phrase={v.recoveryPhrase} onClose={v.clearRecoveryPhrase} />

      <ModePicker
        open={modePickerOpen}
        onClose={() => setModePickerOpen(false)}
        onPick={handlePickMode}
      />

      <Dialog open={syncOpen} onClose={() => setSyncOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>End-to-end encrypted sync</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography color="text.secondary">
              Enter your sync server URL. Only encrypted data leaves this device; the server never
              sees your master password, keys, or plaintext.
            </Typography>
            {v.error ? (
              <Alert severity={v.error === "Synced." ? "success" : "error"}>{v.error}</Alert>
            ) : null}
            <TextField
              label="Sync server URL"
              placeholder="http://127.0.0.1:8787"
              value={urlDraft}
              onChange={(event) => setUrlDraft(event.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSyncOpen(false)}>Close</Button>
          <Button onClick={async () => v.configureSync(urlDraft)}>Save URL</Button>
          <Button
            variant="contained"
            disabled={v.syncing || !urlDraft.trim()}
            onClick={async () => {
              await v.configureSync(urlDraft);
              await v.syncNow();
            }}
          >
            {v.syncing ? "Syncing..." : "Sync now"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={newProfileOpen} onClose={() => setNewProfileOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>New profile</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            label="Profile name"
            value={newProfileName}
            onChange={(event) => setNewProfileName(event.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNewProfileOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!newProfileName.trim()}
            onClick={async () => {
              await v.addProfile(newProfileName.trim());
              setNewProfileName("");
              setNewProfileOpen(false);
              setToast("Profile created.");
            }}
          >
            Create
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

function SummaryCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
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
  item: CoreItem;
  revealMap: Record<string, boolean>;
  onToggleReveal: (fieldId: string) => void;
  onCopy: (value: string) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between" }}>
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {item.label}
              </Typography>
              <Chip
                size="small"
                label={ITEM_TYPE_LABELS[item.itemType as VaultItemType] ?? item.itemType}
                variant="outlined"
              />
            </Stack>
            <Typography color="text.secondary">{item.website || "No website"}</Typography>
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
                      <IconButton aria-label={`Copy ${field.key}`} size="small" onClick={() => onCopy(field.value)}>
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
