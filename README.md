# Bank Vault

Structured local-first bank credential organizer with a professional React dashboard, IndexedDB
storage, and client-side encryption.

## Current stack

- React 18
- TypeScript
- Vite
- Material UI
- Dexie over IndexedDB for the local database
- Web Crypto API for client-side encryption

## Architecture

- `src/App.tsx`: dashboard orchestration, session state, and CRUD flows
- `src/components/AuthScreen.tsx`: vault creation, unlock, and recovery UI
- `src/components/RecoveryDialog.tsx`: one-time recovery key handoff
- `src/lib/db.ts`: local IndexedDB schema
- `src/lib/repository.ts`: local database operations and vault lifecycle
- `src/lib/crypto.ts`: key wrapping and record encryption helpers
- `src/theme.ts`: application theme and design system settings
- `src/types.ts`: shared domain and persistence types

## Security model

- Banks and credentials are stored in a local IndexedDB database.
- Each bank and credential record is encrypted before it is written to IndexedDB.
- A random vault key protects the data records.
- The vault key is wrapped by the master password.
- A generated recovery key can re-wrap the vault key and reset the master password.

## Recovery note

This project does not use date of birth and home pincode as a standalone recovery secret.
Those are low-entropy personal facts and would materially weaken the vault. The implemented
recovery flow uses a generated recovery key instead.

## Getting started

1. Install dependencies with `npm install`
2. Start the dev server with `npm run dev`
3. Build a production bundle with `npm run build`
4. Open the local Vite URL in your browser

## Publishing and upgrade path

- Ready to publish as a static web app for local browser use
- Easy to package as a desktop app later with Tauri or Electron
- Clear room for encrypted export/import, audit history, and role-based sync features
- Professional component library already in place for future design scaling

## Limitations

- This is still a lightweight local app, not a hardened password manager.
- Data remains tied to the current browser profile on the current device.
- Clearing browser storage removes the local database.
- Losing both the master password and recovery key means the vault cannot be recovered.
