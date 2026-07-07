import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Core,
  generateRecoveryPhrase,
  type Group,
  type Item,
  type ProfileDoc,
} from "../lib/core";
import {
  appendChange,
  deleteProfile as deleteProfileRows,
  destroyAll,
  getChanges,
  getConfig,
  getLocalWrapped,
  getSyncCursors,
  getSyncUrl,
  hasVault,
  listProfiles,
  saveConfig,
  saveLocalWrapped,
  saveProfile,
  setSyncCursor,
  setSyncUrl as persistSyncUrl,
} from "../lib/vaultStore";
import { SyncClient } from "../lib/sync";

export type VaultStatus = "loading" | "empty" | "locked" | "unlocked";

type ProfileMeta = { id: string; name: string };

export function useVault() {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [core, setCore] = useState<Core | null>(null);
  const [profiles, setProfiles] = useState<ProfileMeta[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>("");
  const [snapshot, setSnapshot] = useState<ProfileDoc | null>(null);
  const [recoveryPhrase, setRecoveryPhrase] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const [syncUrl, setSyncUrl] = useState<string>("");
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    void (async () => {
      setStatus((await hasVault()) ? "locked" : "empty");
      setSyncUrl(await getSyncUrl());
    })();
  }, []);

  const refreshSnapshot = useCallback(
    (activeCore: Core, profileId: string) => {
      if (!profileId) {
        setSnapshot(null);
        return;
      }
      setSnapshot(activeCore.snapshot(profileId));
    },
    []
  );

  /** Open every stored profile into the given core and load its snapshot.
   *  Profiles that fail to open (e.g. left over from a different account) are
   *  skipped rather than breaking unlock. */
  const openAllProfiles = useCallback(
    async (activeCore: Core): Promise<ProfileMeta[]> => {
      const rows = await listProfiles();
      const opened: ProfileMeta[] = [];
      for (const row of rows) {
        try {
          const blobs = await getChanges(row.id);
          activeCore.openProfile(JSON.parse(row.wrappedDek), blobs);
          opened.push({ id: row.id, name: row.name });
        } catch {
          // Belongs to a different account / corrupt — skip it.
        }
      }
      setProfiles(opened);
      return opened;
    },
    []
  );

  const createVault = useCallback(
    async (masterPassword: string) => {
      setError("");
      const phrase = generateRecoveryPhrase();
      const activeCore = Core.fromPhrase(phrase);

      // Persist the master-password-wrapped root keys for daily unlock.
      await saveLocalWrapped(activeCore.wrapLocal(masterPassword));
      await saveConfig({
        version: 3,
        accountPublicKey: activeCore.accountPublicKeyHex(),
        createdAt: new Date().toISOString(),
      });

      // Seed a default profile so the user has somewhere to put items.
      const profileId = crypto.randomUUID();
      const created = activeCore.createProfile(profileId, "Personal");
      await saveProfile({
        id: profileId,
        name: "Personal",
        wrappedDek: JSON.stringify(created.wrappedDek),
        createdAt: new Date().toISOString(),
      });
      await appendChange(profileId, created.blob);

      setCore(activeCore);
      setProfiles([{ id: profileId, name: "Personal" }]);
      setActiveProfileId(profileId);
      refreshSnapshot(activeCore, profileId);
      setRecoveryPhrase(phrase);
      setStatus("unlocked");
    },
    [refreshSnapshot]
  );

  const unlock = useCallback(
    async (masterPassword: string) => {
      setError("");
      const localWrapped = await getLocalWrapped();
      if (!localWrapped) {
        setError("No vault on this device.");
        return;
      }
      let activeCore: Core;
      try {
        activeCore = Core.fromLocal(masterPassword, localWrapped);
      } catch {
        setError("Incorrect master password.");
        return;
      }
      const metas = await openAllProfiles(activeCore);
      setCore(activeCore);
      const first = metas[0]?.id ?? "";
      setActiveProfileId(first);
      refreshSnapshot(activeCore, first);
      setStatus("unlocked");
    },
    [openAllProfiles, refreshSnapshot]
  );

  const recover = useCallback(
    async (phrase: string, newMasterPassword: string) => {
      setError("");
      let activeCore: Core;
      try {
        activeCore = Core.fromPhrase(phrase.trim().toLowerCase());
      } catch {
        setError("Invalid recovery phrase.");
        return;
      }
      const config = await getConfig();
      if (config && activeCore.accountPublicKeyHex() !== config.accountPublicKey) {
        setError("That recovery phrase does not match this vault.");
        return;
      }
      // Re-wrap the root keys under the new master password.
      await saveLocalWrapped(activeCore.wrapLocal(newMasterPassword));
      await openAllProfiles(activeCore);
      setError("Master password reset. Unlock with your new password.");
      setStatus("locked");
    },
    [openAllProfiles]
  );

  /** Source device: generate a QR pairing bundle carrying the account keys,
   *  encrypted under a short PIN. Requires an unlocked vault. */
  const makePairingBundle = useCallback(
    (pin: string): string | null => {
      if (!core) {
        setError("Unlock the vault before pairing a device.");
        return null;
      }
      return core.makePairingBundle(pin);
    },
    [core]
  );

  /** New device: join the account from a scanned pairing bundle + PIN, then set
   *  a local master password. Data arrives on the next sync (relay). */
  const pairDevice = useCallback(
    async (bundleJson: string, pin: string, newMasterPassword: string) => {
      setError("");
      let activeCore: Core;
      try {
        activeCore = Core.fromPairing(bundleJson, pin);
      } catch {
        setError("Invalid pairing code or PIN.");
        return;
      }
      // Joining a (possibly different) account: clear any vault this device held
      // before, so old profiles that can't be decrypted by the new account don't
      // linger. The account's real data arrives on the next sync.
      await destroyAll();
      await saveLocalWrapped(activeCore.wrapLocal(newMasterPassword));
      await saveConfig({
        version: 3,
        accountPublicKey: activeCore.accountPublicKeyHex(),
        createdAt: new Date().toISOString(),
      });
      setError("Device paired. Unlock with your new password, then Sync to pull your data.");
      setStatus("locked");
    },
    []
  );

  const lock = useCallback(() => {    setCore(null);
    setSnapshot(null);
    setActiveProfileId("");
    setProfiles([]);
    setStatus("locked");
  }, []);

  const switchProfile = useCallback(
    (profileId: string) => {
      if (!core) return;
      setActiveProfileId(profileId);
      refreshSnapshot(core, profileId);
    },
    [core, refreshSnapshot]
  );

  const addProfile = useCallback(
    async (name: string) => {
      if (!core) return;
      const profileId = crypto.randomUUID();
      const created = core.createProfile(profileId, name);
      await saveProfile({
        id: profileId,
        name,
        wrappedDek: JSON.stringify(created.wrappedDek),
        createdAt: new Date().toISOString(),
      });
      await appendChange(profileId, created.blob);
      setProfiles((current) => [...current, { id: profileId, name }]);
      setActiveProfileId(profileId);
      refreshSnapshot(core, profileId);
    },
    [core, refreshSnapshot]
  );

  const removeProfile = useCallback(
    async (profileId: string) => {
      if (!core) return;
      await deleteProfileRows(profileId);
      const remaining = profiles.filter((p) => p.id !== profileId);
      setProfiles(remaining);
      const next = remaining[0]?.id ?? "";
      setActiveProfileId(next);
      refreshSnapshot(core, next);
    },
    [core, profiles, refreshSnapshot]
  );

  const saveGroup = useCallback(
    async (group: Group) => {
      if (!core || !activeProfileId) return;
      const blob = core.upsertGroup(activeProfileId, group);
      await appendChange(activeProfileId, blob);
      refreshSnapshot(core, activeProfileId);
    },
    [core, activeProfileId, refreshSnapshot]
  );

  const saveItem = useCallback(
    async (item: Item) => {
      if (!core || !activeProfileId) return;
      const blob = core.upsertItem(activeProfileId, item);
      await appendChange(activeProfileId, blob);
      refreshSnapshot(core, activeProfileId);
    },
    [core, activeProfileId, refreshSnapshot]
  );

  const removeGroup = useCallback(
    async (groupId: string) => {
      if (!core || !activeProfileId) return;
      const blob = core.deleteGroup(activeProfileId, groupId);
      await appendChange(activeProfileId, blob);
      refreshSnapshot(core, activeProfileId);
    },
    [core, activeProfileId, refreshSnapshot]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!core || !activeProfileId) return;
      const blob = core.deleteItem(activeProfileId, itemId);
      await appendChange(activeProfileId, blob);
      refreshSnapshot(core, activeProfileId);
    },
    [core, activeProfileId, refreshSnapshot]
  );

  const destroy = useCallback(async () => {
    await destroyAll();
    lock();
    setStatus("empty");
  }, [lock]);

  const configureSync = useCallback(async (url: string) => {
    await persistSyncUrl(url.trim());
    setSyncUrl(url.trim());
  }, []);

  /** Push all local changes and pull remote ones for every profile, adopting
   *  profiles created on other devices. Server sees only ciphertext. */
  const syncNow = useCallback(async () => {
    if (!core) return;
    const url = await getSyncUrl();
    if (!url) {
      setError("Set a sync server URL first.");
      return;
    }
    setSyncing(true);
    setError("");
    try {
      const client = new SyncClient(url);
      await client.authenticate(core);

      const localRows = await listProfiles();
      const localIds = new Set(localRows.map((r) => r.id));
      const cursors = await getSyncCursors();

      // Push local + pull remote for each known profile.
      for (const row of localRows) {
        await client.registerProfile(row.id, row.wrappedDek);
        const localBlobs = await getChanges(row.id);
        await client.pushChanges(row.id, localBlobs);

        const { cursor, changes } = await client.pullChanges(row.id, cursors[row.id] ?? 0);
        const known = new Set(localBlobs);
        for (const change of changes) {
          if (!known.has(change.blob)) {
            core.applyChange(row.id, change.blob);
            await appendChange(row.id, change.blob);
          }
        }
        await setSyncCursor(row.id, cursor);
      }

      // Adopt profiles created on other devices.
      let adopted = false;
      for (const remote of await client.listProfiles()) {
        if (localIds.has(remote.profileId)) continue;
        const { cursor, changes } = await client.pullChanges(remote.profileId, 0);
        const blobs = changes.map((c) => c.blob);
        core.openProfile(JSON.parse(remote.wrappedDek), blobs);
        const snap = core.snapshot(remote.profileId);
        await saveProfile({
          id: remote.profileId,
          name: snap.name || "Synced profile",
          wrappedDek: remote.wrappedDek,
          createdAt: new Date().toISOString(),
        });
        for (const blob of blobs) await appendChange(remote.profileId, blob);
        await setSyncCursor(remote.profileId, cursor);
        adopted = true;
      }
      if (adopted) {
        setProfiles((await listProfiles()).map((r) => ({ id: r.id, name: r.name })));
      }

      // If this device had no active profile (e.g. fresh device that just
      // adopted profiles), select the first one so the UI shows content.
      const finalRows = await listProfiles();
      const active = activeProfileId || finalRows[0]?.id || "";
      if (active) {
        setActiveProfileId(active);
        refreshSnapshot(core, active);
      }
      setError("Synced.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  }, [core, activeProfileId, refreshSnapshot]);

  const groups = useMemo(
    () =>
      snapshot
        ? Object.values(snapshot.groups).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        : [],
    [snapshot]
  );
  const items = useMemo(
    () =>
      snapshot
        ? Object.values(snapshot.items).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        : [],
    [snapshot]
  );

  return {
    status,
    error,
    profiles,
    activeProfileId,
    groups,
    items,
    recoveryPhrase,
    clearRecoveryPhrase: () => setRecoveryPhrase(null),
    syncUrl,
    syncing,
    configureSync,
    syncNow,
    createVault,
    unlock,
    recover,
    makePairingBundle,
    pairDevice,
    lock,
    switchProfile,
    addProfile,
    removeProfile,
    saveGroup,
    saveItem,
    removeGroup,
    removeItem,
    destroy,
  };
}
