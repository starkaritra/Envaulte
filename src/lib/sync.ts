// Sync client for the zero-knowledge relay. Authenticates by signing a
// server-issued challenge with the account key (via the core), then pushes and
// pulls opaque encrypted change blobs. The server never receives plaintext.

import type { Core } from "./core";

type RemoteProfile = { profileId: string; wrappedDek: string };
type RemoteChange = { seq: number; blob: string };

export class SyncClient {
  constructor(private readonly baseUrl: string, private token: string | null = null) {}

  private url(path: string): string {
    return `${this.baseUrl.replace(/\/$/, "")}/v1${path}`;
  }

  private async request<T>(path: string, method: string, body?: unknown): Promise<T> {
    const res = await fetch(this.url(path), {
      method,
      headers: {
        "content-type": "application/json",
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      throw new Error(`Sync ${method} ${path} failed: ${res.status}`);
    }
    return (await res.json()) as T;
  }

  /** Authenticate the account by signing a fresh challenge. */
  async authenticate(core: Core): Promise<void> {
    const pubkey = core.accountPublicKeyHex();
    const { nonce } = await this.request<{ nonce: string }>("/challenge", "POST", { pubkey });
    const signature = core.signChallenge(nonce);
    const { token } = await this.request<{ token: string }>("/auth", "POST", { pubkey, signature });
    this.token = token;
  }

  async registerProfile(profileId: string, wrappedDek: string): Promise<void> {
    await this.request(`/profiles/${profileId}`, "PUT", { wrappedDek });
  }

  async listProfiles(): Promise<RemoteProfile[]> {
    const { profiles } = await this.request<{ profiles: RemoteProfile[] }>("/profiles", "GET");
    return profiles;
  }

  async pushChanges(profileId: string, blobs: string[]): Promise<number> {
    if (blobs.length === 0) return 0;
    const { accepted } = await this.request<{ accepted: number }>(
      `/profiles/${profileId}/changes`,
      "POST",
      { blobs }
    );
    return accepted;
  }

  async pullChanges(
    profileId: string,
    since: number
  ): Promise<{ cursor: number; changes: RemoteChange[] }> {
    return this.request(`/profiles/${profileId}/changes?since=${since}`, "GET");
  }
}
