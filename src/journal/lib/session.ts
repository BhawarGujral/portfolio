import { ApiError, Unreachable, type Api } from "./api.ts";
import {
  cleanSecret,
  deriveKeys,
  importJournalKey,
  makeVaultKeys,
  newJournalKey,
  unwrapJournalKey,
  type SecretKind,
  type VaultKeys,
} from "./crypto.ts";
import type { Device } from "./device.ts";
import { Journal } from "./journal.ts";

export type SessionView =
  | { phase: "loading" }
  /** No journal on the server, and no setup link used. */
  | { phase: "unset" }
  | { phase: "setup" }
  | { phase: "locked"; notice?: "password-changed" }
  /** Opened with the recovery code: choose a new password before going on. */
  | { phase: "new-password" }
  | { phase: "open"; journal: Journal };

export type Problem =
  | { kind: "wrong"; triesLeft?: number }
  | { kind: "wait"; minutes: number }
  | { kind: "unreachable" }
  | { kind: "other"; message: string };

function problemFrom(error: unknown): Problem {
  if (error instanceof Unreachable) return { kind: "unreachable" };
  if (error instanceof ApiError) {
    if (error.status === 429) return { kind: "wait", minutes: Math.ceil((error.body.retryAfterMs ?? 0) / 60_000) };
    if (error.status === 403 && error.body.triesLeft === 0) return { kind: "wait", minutes: 15 };
    if (error.status === 403) return { kind: "wrong", triesLeft: error.body.triesLeft };
    return { kind: "other", message: error.message };
  }
  console.error(error);
  return { kind: "other", message: "Something went wrong. Please try again." };
}

/** Locked or unlocked, and the way from one to the other. */
export class Session {
  private view: SessionView = { phase: "loading" };
  private listeners = new Set<() => void>();
  private recovered: { raw: Uint8Array; token: string } | null = null;
  private setupCode: string | null = null;
  private readonly api: Api;
  private readonly device: Device;

  constructor(api: Api, device: Device) {
    this.api = api;
    this.device = device;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.view;
  private show(view: SessionView) {
    this.view = view;
    this.listeners.forEach((listener) => listener());
  }

  async start(setupCode: string | null) {
    this.setupCode = setupCode;
    try {
      const { ready } = await this.api.params();
      this.show({ phase: ready ? "locked" : setupCode ? "setup" : "unset" });
    } catch {
      this.show({ phase: "locked" });
    }
  }

  async setUp(password: string, recoveryCode: string): Promise<Problem | null> {
    try {
      const raw = newJournalKey();
      const keys = await makeVaultKeys(password, recoveryCode, raw);
      const { token } = await this.api.setup(this.setupCode ?? "", keys);
      await this.enter(raw, keys, token);
      return null;
    } catch (error) {
      const problem = problemFrom(error);
      return problem.kind === "wrong" ? { kind: "other", message: (error as Error).message } : problem;
    }
  }

  async unlock(kind: SecretKind, typed: string): Promise<Problem | null> {
    const secret = cleanSecret(kind, typed);
    try {
      const params = await this.api.params();
      if (!params.ready) return { kind: "other", message: "This journal isn't set up yet." };
      const salt = kind === "password" ? params.passwordSalt : params.recoverySalt;
      const { auth, lock } = await deriveKeys(secret, salt, params.iterations);
      const { token, wrapped } = await this.api.signIn(kind, auth);
      const raw = await unwrapJournalKey(lock, wrapped);
      if (kind === "recovery") {
        this.recovered = { raw, token };
        this.show({ phase: "new-password" });
        return null;
      }
      await this.device.setVault({ iterations: params.iterations, salt, wrapped }).catch(() => {});
      await this.openWith(raw, { token, auth });
      return null;
    } catch (error) {
      if (error instanceof Unreachable && kind === "password") return this.unlockOffline(secret);
      return problemFrom(error);
    }
  }

  /** The server is off, but this device has opened the journal before. */
  private async unlockOffline(secret: string): Promise<Problem | null> {
    const vault = await this.device.vault().catch(() => undefined);
    if (!vault) return { kind: "unreachable" };
    const { auth, lock } = await deriveKeys(secret, vault.salt, vault.iterations);
    const raw = await unwrapJournalKey(lock, vault.wrapped).catch(() => null);
    if (!raw) return { kind: "wrong" };
    await this.openWith(raw, { token: null, auth });
    return null;
  }

  /** After the recovery code: same journal key, new password and new code. */
  async choosePassword(password: string, recoveryCode: string): Promise<Problem | null> {
    if (!this.recovered) return { kind: "other", message: "Unlock with the recovery code first." };
    try {
      const { raw, token } = this.recovered;
      const keys = await makeVaultKeys(password, recoveryCode, raw);
      const next = await this.api.changeKeys(token, keys);
      this.recovered = null;
      await this.enter(raw, keys, next.token);
      return null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        this.recovered = null;
        this.show({ phase: "locked" });
      }
      return problemFrom(error);
    }
  }

  private async enter(raw: Uint8Array, keys: VaultKeys, token: string) {
    const { salt, wrapped, auth } = keys.password;
    await this.device.setVault({ iterations: keys.iterations, salt, wrapped }).catch(() => {});
    await this.openWith(raw, { token, auth });
  }

  private async openWith(raw: Uint8Array, access: { token: string | null; auth: string }) {
    const journal = new Journal({
      api: this.api,
      device: this.device,
      key: await importJournalKey(raw),
      access,
      onRejected: () => this.lock("password-changed"),
    });
    raw.fill(0);
    this.show({ phase: "open", journal });
    void journal.load();
  }

  lock(notice?: "password-changed") {
    const { view } = this;
    if (view.phase !== "open") return;
    this.show({ phase: "locked", notice });
    if (!notice) void view.journal.close();
  }
}
