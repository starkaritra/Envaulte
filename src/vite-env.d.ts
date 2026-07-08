/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Default zero-knowledge sync relay URL, injected at build time (EV-030).
   * Set it in a gitignored `.env.local` so the deployer's personal relay is not
   * hard-coded in the public repo. Falls back to empty (user enters a URL).
   */
  readonly VITE_SYNC_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
