import { useMemo, useState } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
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
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  Search,
  LogOut,
  Trash2,
  Plus,
  Pencil,
  Copy,
  RefreshCw,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Users,
  KeyRound,
  Landmark,
  ShieldCheck,
} from "lucide-react";
import { AuthScreen } from "./components/AuthScreen";
import { GroupEditor } from "./components/GroupEditor";
import { ItemEditor } from "./components/ItemEditor";
import { ModePicker } from "./components/ModePicker";
import { BrandTile } from "./components/BrandTile";
import { RecoveryPhraseDialog } from "./components/RecoveryPhraseDialog";
import { useVault } from "./hooks/useVault";
import { useAutoLock } from "./hooks/useAutoLock";
import { useThemeMode } from "./ThemeModeProvider";
import { copyWithAutoClear } from "./lib/security";
import { ITEM_TYPE_LABELS } from "./lib/itemTypes";
import {
  MotionBox,
  MotionCard,
  MotionPaper,
  stagger,
  staggerItem,
  spring,
} from "./lib/motion";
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
  const muiTheme = useTheme();
  const isMobile = useMediaQuery(muiTheme.breakpoints.down("sm"));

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
      toast.success("Copied", { description: "Clipboard clears in 20 seconds." });
    } catch {
      toast.error("Copy failed");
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
        <Toolbar sx={{ justifyContent: "space-between", gap: 2, flexWrap: "wrap", py: 1 }}>
          <Stack direction="row" spacing={1.75} sx={{ alignItems: "center" }}>
            <Box
              sx={{
                width: 42,
                height: 42,
                borderRadius: 2.5,
                display: "grid",
                placeItems: "center",
                color: "#fff",
                background: (t) =>
                  `linear-gradient(135deg, ${t.palette.primary.main}, ${t.palette.secondary.main})`,
                boxShadow: (t) => `0 8px 22px -8px ${t.palette.primary.main}`,
              }}
            >
              <ShieldCheck size={24} strokeWidth={2.2} />
            </Box>
            <Box>
              <Typography variant="h6" sx={{ lineHeight: 1.1 }}>
                Envaulte
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
                Argon2id + AES-GCM · Rust core
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
            <TextField
              select
              size="small"
              value={v.activeProfileId}
              onChange={(event) => {
                if (event.target.value === "__add__") {
                  setNewProfileOpen(true);
                  return;
                }
                v.switchProfile(event.target.value);
              }}
              sx={{ minWidth: 170 }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <Users size={16} />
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
                      <Search size={16} />
                    </InputAdornment>
                  ),
                },
              }}
              sx={{ minWidth: { xs: 120, md: 210 }, flexGrow: { xs: 1, sm: 0 } }}
            />
            {isMobile ? (
              <>
                <Tooltip title="New item">
                  <IconButton color="primary" onClick={() => setModePickerOpen(true)} aria-label="New item">
                    <Plus size={20} />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Sync">
                  <IconButton
                    onClick={() => {
                      setUrlDraft(v.syncUrl);
                      setSyncOpen(true);
                    }}
                    aria-label="Sync"
                  >
                    <RefreshCw size={19} />
                  </IconButton>
                </Tooltip>
                <Tooltip title={themeMode === "dark" ? "Light mode" : "Dark mode"}>
                  <IconButton onClick={toggleTheme} aria-label="Toggle theme">
                    {themeMode === "dark" ? <Sun size={20} /> : <Moon size={20} />}
                  </IconButton>
                </Tooltip>
                <Tooltip title="Lock">
                  <IconButton onClick={v.lock} aria-label="Lock">
                    <LogOut size={19} />
                  </IconButton>
                </Tooltip>
              </>
            ) : (
              <>
                <Button startIcon={<Plus size={18} />} variant="contained" onClick={() => setModePickerOpen(true)}>
                  New
                </Button>
                <Button
                  startIcon={<RefreshCw size={17} />}
                  variant="outlined"
                  onClick={() => {
                    setUrlDraft(v.syncUrl);
                    setSyncOpen(true);
                  }}
                >
                  Sync
                </Button>
                <Tooltip title={themeMode === "dark" ? "Light mode" : "Dark mode"}>
                  <IconButton onClick={toggleTheme} aria-label="Toggle theme">
                    {themeMode === "dark" ? <Sun size={20} /> : <Moon size={20} />}
                  </IconButton>
                </Tooltip>
                <Button startIcon={<LogOut size={17} />} variant="outlined" onClick={v.lock}>
                  Lock
                </Button>
              </>
            )}
          </Stack>
        </Toolbar>
      </AppBar>

      <Container
        maxWidth="xl"
        sx={{ py: { xs: 2, md: 4 }, pb: { xs: "calc(16px + env(safe-area-inset-bottom))", md: 4 } }}
      >
        <MotionBox variants={stagger} initial="hidden" animate="show">
          <Stack spacing={3}>
            <Grid container spacing={3}>
              <Grid size={{ xs: 4, md: 4 }}>
                <SummaryCard label="Groups" value={String(v.groups.length)} icon={<Landmark size={22} />} />
              </Grid>
              <Grid size={{ xs: 4, md: 4 }}>
                <SummaryCard label="Items" value={String(v.items.length)} icon={<KeyRound size={22} />} />
              </Grid>
              <Grid size={{ xs: 4, md: 4 }}>
                <SummaryCard label="Profiles" value={String(v.profiles.length)} icon={<Users size={22} />} />
              </Grid>
            </Grid>

            <Grid container spacing={3}>
              <Grid size={{ xs: 12, lg: 4 }}>
                <MotionCard variants={staggerItem} sx={{ overflow: "hidden" }}>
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
                    <Typography variant="h6">Groups</Typography>
                    <Button
                      size="small"
                      startIcon={<Plus size={16} />}
                      onClick={() => setGroupEditor({ open: true, initial: null })}
                    >
                      Add
                    </Button>
                  </Box>
                  {filteredGroups.length === 0 ? (
                    <Box sx={{ p: 3 }}>
                      <Alert severity="info" sx={{ borderRadius: 3 }}>
                        No groups yet. Add one to get started.
                      </Alert>
                    </Box>
                  ) : (
                    <List sx={{ p: 1 }}>
                      {filteredGroups.map((group) => (
                        <ListItemButton
                          key={group.id}
                          selected={effectiveGroupId === group.id}
                          onClick={() => setSelectedGroupId(group.id)}
                          sx={{ py: 1.5, gap: 2, mb: 0.5 }}
                        >
                          <BrandTile name={group.name} color={group.color} size={42} />
                          <ListItemText
                            primary={group.name}
                            slotProps={{ primary: { sx: { fontWeight: 650 } } }}
                            secondary={`${v.items.filter((i) => i.groupId === group.id).length} items`}
                          />
                        </ListItemButton>
                      ))}
                    </List>
                  )}
                </MotionCard>
              </Grid>

              <Grid size={{ xs: 12, lg: 8 }}>
                <MotionCard variants={staggerItem}>
                  <CardContent>
                    {!selectedGroup ? (
                      <Alert severity="info" sx={{ borderRadius: 3 }}>
                        Select or create a group to view items.
                      </Alert>
                    ) : (
                      <Stack spacing={3}>
                        <Stack
                          direction={{ xs: "column", md: "row" }}
                          spacing={2}
                          sx={{ justifyContent: "space-between" }}
                        >
                          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                            <BrandTile name={selectedGroup.name} color={selectedGroup.color} size={48} />
                            <Box>
                              <Typography variant="h5">{selectedGroup.name}</Typography>
                              <Typography color="text.secondary">
                                {selectedGroup.website || "No website"}
                              </Typography>
                            </Box>
                          </Stack>
                          <Stack direction="row" spacing={1}>
                            <Button
                              variant="outlined"
                              startIcon={<Pencil size={16} />}
                              onClick={() => setGroupEditor({ open: true, initial: selectedGroup })}
                            >
                              Edit
                            </Button>
                            <Button
                              color="error"
                              variant="outlined"
                              startIcon={<Trash2 size={16} />}
                              onClick={async () => {
                                if (window.confirm("Delete this group and all its items?")) {
                                  await v.removeGroup(selectedGroup.id);
                                  toast.success("Group deleted");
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
                          <Typography variant="h6">Items</Typography>
                          <Button
                            variant="contained"
                            startIcon={<Plus size={18} />}
                            onClick={() => setItemEditor({ open: true, initial: null })}
                          >
                            Add item
                          </Button>
                        </Stack>

                        <Stack spacing={2}>
                          {selectedItems.length === 0 ? (
                            <Alert severity="info" sx={{ borderRadius: 3 }}>
                              No items in this group yet.
                            </Alert>
                          ) : (
                            <AnimatePresence mode="popLayout">
                              {selectedItems.map((item) => (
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
                                    toast.success("Item deleted");
                                  }}
                                />
                              ))}
                            </AnimatePresence>
                          )}
                        </Stack>
                      </Stack>
                    )}
                  </CardContent>
                </MotionCard>
              </Grid>
            </Grid>
          </Stack>
        </MotionBox>
      </Container>

      <GroupEditor
        open={groupEditor.open}
        initial={groupEditor.initial}
        onClose={() => setGroupEditor({ open: false, initial: null })}
        onSave={async (group) => {
          await v.saveGroup(group as CoreGroup);
          setSelectedGroupId(group.id);
          toast.success("Group saved");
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
            toast.success("Item saved");
          }}
        />
      ) : null}

      <RecoveryPhraseDialog phrase={v.recoveryPhrase} onClose={v.clearRecoveryPhrase} />

      <ModePicker open={modePickerOpen} onClose={() => setModePickerOpen(false)} onPick={handlePickMode} />

      <Dialog open={syncOpen} onClose={() => setSyncOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>End-to-end encrypted sync</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography color="text.secondary">
              Enter your sync server URL. Only encrypted data leaves this device; the server never
              sees your master password, keys, or plaintext.
            </Typography>
            {v.error ? (
              <Alert severity={v.error === "Synced." ? "success" : "error"} sx={{ borderRadius: 3 }}>
                {v.error}
              </Alert>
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
            startIcon={<RefreshCw size={17} />}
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
              toast.success("Profile created");
            }}
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function SummaryCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <MotionCard variants={staggerItem} whileHover={{ y: -4, transition: spring }}>
      <CardContent sx={{ p: { xs: 1.5, md: 3 }, "&:last-child": { pb: { xs: 1.5, md: 3 } } }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={{ xs: 0.5, sm: 0 }}
          sx={{ justifyContent: "space-between", alignItems: { xs: "flex-start", sm: "center" } }}
        >
          <Box>
            <Typography color="text.secondary" variant="body2" sx={{ fontSize: { xs: "0.72rem", sm: "0.875rem" } }}>
              {label}
            </Typography>
            <Typography variant="h4" sx={{ fontSize: { xs: "1.5rem", sm: "2.125rem" } }}>
              {value}
            </Typography>
          </Box>
          <Box
            sx={{
              width: { xs: 36, sm: 48 },
              height: { xs: 36, sm: 48 },
              borderRadius: 3,
              display: "grid",
              placeItems: "center",
              color: "primary.main",
              bgcolor: (t) =>
                t.palette.mode === "dark" ? "rgba(20,200,179,0.14)" : "rgba(12,131,122,0.10)",
            }}
          >
            {icon}
          </Box>
        </Stack>
      </CardContent>
    </MotionCard>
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
    <MotionPaper
      layout
      variant="outlined"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={spring}
      whileHover={{ y: -2 }}
      sx={{
        p: 2.5,
        borderRadius: 3,
        backgroundColor: (t) =>
          t.palette.mode === "dark" ? "rgba(255,255,255,0.02)" : "rgba(15,23,42,0.015)",
      }}
    >
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between" }}>
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography variant="h6">{item.label}</Typography>
              <Chip
                size="small"
                label={ITEM_TYPE_LABELS[item.itemType as VaultItemType] ?? item.itemType}
                variant="outlined"
              />
            </Stack>
            <Typography color="text.secondary">{item.website || "No website"}</Typography>
          </Box>
          <Stack direction="row" spacing={0.5}>
            <Tooltip title="Edit">
              <IconButton aria-label="Edit item" onClick={onEdit}>
                <Pencil size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete">
              <IconButton aria-label="Delete item" color="error" onClick={onDelete}>
                <Trash2 size={17} />
              </IconButton>
            </Tooltip>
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
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                    <Typography sx={{ wordBreak: "break-all", flex: 1 }}>{display}</Typography>
                    {field.secret ? (
                      <Tooltip title={revealed ? "Hide" : "Reveal"}>
                        <IconButton size="small" onClick={() => onToggleReveal(fieldId)}>
                          {revealed ? <EyeOff size={16} /> : <Eye size={16} />}
                        </IconButton>
                      </Tooltip>
                    ) : null}
                    {field.value ? (
                      <Tooltip title="Copy">
                        <IconButton aria-label={`Copy ${field.key}`} size="small" onClick={() => onCopy(field.value)}>
                          <Copy size={16} />
                        </IconButton>
                      </Tooltip>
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
    </MotionPaper>
  );
}

export default App;
