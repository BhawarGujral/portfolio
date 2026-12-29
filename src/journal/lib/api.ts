import type { Box, SecretKind, VaultKeys } from "./crypto.ts";

export type Params =
  | { ready: false }
  | { ready: true; iterations: number; passwordSalt: string; recoverySalt: string };
export type RemoteEntry = Box & { day: string; rev: number; updatedAt: string };

/** The server answered, and the answer was no. */
export class ApiError extends Error {
  readonly status: number;
  readonly body: { triesLeft?: number; retryAfterMs?: number; entry?: RemoteEntry | null };
  constructor(status: number, body: ApiError["body"] & { error?: string }) {
    super(body.error ?? "Something went wrong.");
    this.status = status;
    this.body = body;
  }
}

/** The server is off, or this device is offline. Trying again later is worth it. */
export class Unreachable extends Error {}

const TIMEOUT_MS = 12_000;

export function createApi(base: string) {
  async function request<T>(method: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<T> {
    let res: Response;
    let body: unknown;
    try {
      res = await fetch(`${base}/api/journal${path}`, {
        method,
        headers: {
          ...(options.body !== undefined && { "Content-Type": "application/json" }),
          ...(options.token && { Authorization: `Bearer ${options.token}` }),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = await res.json();
    } catch {
      throw new Unreachable("Can't reach the journal.");
    }
    // Cloudflare answers 5xx for the phone when the phone is off.
    if (res.status >= 500) throw new Unreachable("The journal is having trouble.");
    if (!res.ok) throw new ApiError(res.status, body as ApiError["body"]);
    return body as T;
  }

  return {
    params: () => request<Params>("GET", "/params"),
    setup: (setupCode: string, keys: VaultKeys) =>
      request<{ token: string }>("POST", "/setup", { body: { setupCode, ...keys } }),
    signIn: (kind: SecretKind, auth: string) =>
      request<{ token: string; wrapped: Box }>("POST", "/session", { body: { kind, auth } }),
    signOut: (token: string) => request<unknown>("DELETE", "/session", { token }),
    changeKeys: (token: string, keys: VaultKeys) =>
      request<{ token: string }>("PUT", "/keys", { token, body: keys }),
    entries: (token: string) => request<{ entries: RemoteEntry[] }>("GET", "/entries", { token }),
    save: (token: string, day: string, box: Box, baseRev: number) =>
      request<{ rev: number; updatedAt: string }>("PUT", `/entries/${day}`, { token, body: { ...box, baseRev } }),
  };
}

export type Api = ReturnType<typeof createApi>;
