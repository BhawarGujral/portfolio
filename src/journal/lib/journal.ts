import { ApiError, Unreachable, type Api, type RemoteEntry } from "./api.ts";
import { openPage, sealPage, type Page } from "./crypto.ts";
import type { Device } from "./device.ts";
import { mergeTexts } from "./merge.ts";

export type Entry = Page & {
  /** The server revision this text is based on. */
  rev: number;
  /** Changed since it was last written to this device. */
  dirty: boolean;
  /** On this device, but not on the server yet. */
  pending: boolean;
};

export type SyncState =
  | "saved"
  | "saving"
  /** Safe on this device, waiting for the server. */
  | "offline"
  /** Only on this page: the server is off and this browser can't store anything. */
  | "unsaved";

export type JournalView = {
  entries: ReadonlyMap<string, Entry>;
  sync: SyncState;
  /** False until earlier entries have been read, from this device or the server. */
  ready: boolean;
};

export type Access = { token: string | null; auth: string };

const SAVE_DELAY_MS = 600;
const RETRY_MS = 15_000;

/** An unlocked journal: the readable entries, and the work of keeping them saved. */
export class Journal {
  private entries = new Map<string, Entry>();
  private view: JournalView = { entries: this.entries, sync: "saved", ready: false };
  private listeners = new Set<() => void>();
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private work: Promise<void> = Promise.resolve();
  private closed = false;
  private ready = false;
  private deviceWorks: boolean;

  private readonly api: Api;
  private readonly device: Device;
  private readonly key: CryptoKey;
  private readonly access: Access;
  private readonly onRejected: () => void;

  constructor(options: {
    api: Api;
    device: Device;
    key: CryptoKey;
    access: Access;
    /** The password was changed somewhere else. */
    onRejected: () => void;
  }) {
    this.api = options.api;
    this.device = options.device;
    this.key = options.key;
    this.access = options.access;
    this.onRejected = options.onRejected;
    this.deviceWorks = options.device.durable;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.view;

  private emit(sync: SyncState = this.view.sync) {
    this.view = { entries: new Map(this.entries), sync, ready: this.ready };
    this.listeners.forEach((listener) => listener());
  }

  /** Read what this device has, then catch up with the server. */
  async load() {
    const stored = await this.device.entries().catch(() => []);
    await Promise.all(
      stored.map(async ({ day, rev, pending, ...box }) => {
        // Entries sealed with an older journal's key can't be read; leave them alone.
        const page = await openPage(this.key, day, box).catch(() => null);
        if (page && !this.entries.has(day)) this.entries.set(day, { ...page, rev, pending, dirty: false });
      }),
    );
    this.ready = this.entries.size > 0;
    this.emit(this.waiting() ? "saving" : "saved");
    await this.sync();
    this.ready = true;
    this.emit();
  }

  write(day: string, text: string, now = new Date()) {
    const old = this.entries.get(day);
    if (!old && !text.trim()) return;
    const at = now.toISOString();
    // A day that was emptied and written again counts as newly written.
    const writtenAt = old?.text.trim() ? old.writtenAt : at;
    this.change(day, { ...old, text, writtenAt, editedAt: at, rev: old?.rev ?? 0 });
  }

  /** The words every slip check should leave alone. They travel inside the entries, so they stay just as private. */
  knownWords = () => [...new Set([...this.entries.values()].flatMap((entry) => entry.knownWords ?? []))];

  addKnownWord(day: string, word: string) {
    const entry = this.entries.get(day);
    if (!entry || this.knownWords().includes(word)) return;
    this.change(day, { ...entry, knownWords: [...(entry.knownWords ?? []), word] });
  }

  removeKnownWord(day: string, word: string) {
    const entry = this.entries.get(day);
    if (!entry?.knownWords?.includes(word)) return;
    this.change(day, { ...entry, knownWords: entry.knownWords.filter((known) => known !== word) });
  }

  private change(day: string, entry: Page & { rev: number }) {
    this.entries.set(day, { ...entry, dirty: true, pending: true });
    // While the server is off, keep saying so instead of flickering on every key.
    this.emit(this.view.sync === "offline" ? "offline" : "saving");
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  hasUnsaved = () => [...this.entries.values()].some((e) => e.dirty) || (this.waiting() && !this.deviceWorks);
  private waiting = () => [...this.entries.values()].some((e) => e.pending);

  /** Save now instead of after the usual pause. */
  flush() {
    clearTimeout(this.saveTimer);
    return this.run(async () => {
      await this.keepOnDevice();
      await this.push();
    });
  }

  /** Fetch changes made on other devices and send ours. */
  sync() {
    return this.run(async () => {
      await this.keepOnDevice();
      await this.pull();
      await this.push();
    });
  }

  /** Stop showing anything, but finish sending what was just written. */
  async close() {
    this.closed = true;
    this.listeners.clear();
    clearTimeout(this.retryTimer);
    await this.flush();
    clearTimeout(this.retryTimer);
    this.entries.clear();
    if (this.access.token) await this.api.signOut(this.access.token).catch(() => {});
    this.access.token = null;
    this.access.auth = "";
  }

  // One job at a time, so a save never races a refresh.
  private run(job: () => Promise<void>) {
    this.work = this.work.then(async () => {
      try {
        await job();
        this.settle(this.waiting() ? "saving" : "saved");
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) return this.onRejected();
        if (!(error instanceof Unreachable) && !(error instanceof ApiError)) console.error(error);
        this.settle(this.waiting() ? (this.deviceWorks ? "offline" : "unsaved") : "saved");
        this.retryLater();
      }
    });
    return this.work;
  }

  private settle(sync: SyncState) {
    // Typing continued during the save: its own save is already on the way.
    const typing = [...this.entries.values()].some((e) => e.dirty);
    this.emit(typing && sync === "saved" ? "saving" : sync);
  }

  private retryLater() {
    clearTimeout(this.retryTimer);
    if (!this.closed) this.retryTimer = setTimeout(() => void this.sync(), RETRY_MS);
  }

  private async keep(day: string, entry: Entry) {
    const box = await sealPage(this.key, day, pageOf(entry));
    await this.device.putEntry({ day, ...box, rev: entry.rev, pending: entry.pending });
    return box;
  }

  private async keepOnDevice() {
    for (const [day, entry] of [...this.entries]) {
      if (!entry.dirty) continue;
      try {
        await this.keep(day, entry);
      } catch (error) {
        console.error("Couldn't save on this device:", error);
        this.deviceWorks = false;
        continue; // stays dirty; the server may still take it
      }
      if (this.entries.get(day) === entry) this.entries.set(day, { ...entry, dirty: false });
    }
  }

  private async pull() {
    const { entries: remote } = await this.signedIn((token) => this.api.entries(token));
    const onServer = new Set<string>();
    await Promise.all(
      remote.map(async (r) => {
        onServer.add(r.day);
        const mine = this.entries.get(r.day);
        if (mine?.pending || mine?.rev === r.rev) return;
        if (mine && mine.rev > r.rev) return this.markPending(r.day, mine); // server was restored from an older backup
        await this.adopt(r, mine);
      }),
    );
    for (const [day, entry] of [...this.entries]) if (!onServer.has(day)) this.markPending(day, entry);
  }

  private markPending(day: string, entry: Entry) {
    this.entries.set(day, { ...entry, pending: true });
  }

  private async adopt(remote: RemoteEntry, seen: Entry | undefined) {
    const page = await openPage(this.key, remote.day, remote).catch(() => null);
    if (!page) return console.error(`The entry for ${remote.day} can't be opened.`); // don't hold up the others
    // Typed on while that was being decrypted? Then the save will merge instead.
    if (this.entries.get(remote.day) !== seen) return;
    this.entries.set(remote.day, { ...page, rev: remote.rev, pending: false, dirty: false });
    await this.device
      .putEntry({ day: remote.day, iv: remote.iv, data: remote.data, rev: remote.rev, pending: false })
      .catch(() => {});
  }

  private async push() {
    for (const day of [...this.entries.keys()]) {
      // More than one round only when the day changes underneath us.
      for (let round = 0; round < 5 && this.entries.get(day)?.pending; round++) await this.pushDay(day);
    }
  }

  private async pushDay(day: string) {
    const sent = this.entries.get(day)!;
    const box = await sealPage(this.key, day, pageOf(sent));
    try {
      const { rev } = await this.signedIn((token) => this.api.save(token, day, box, sent.rev));
      const now = this.entries.get(day)!;
      const next = now === sent ? { ...sent, rev, pending: false, dirty: false } : { ...now, rev };
      this.entries.set(day, next);
      await this.device.putEntry({ day, ...box, rev, pending: false }).catch(() => {});
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      const theirs = error.body.entry;
      const page = theirs ? await openPage(this.key, day, theirs) : null;
      const now = this.entries.get(day)!;
      const text = page ? mergeTexts(page.text, now.text) : now.text;
      const writtenAt = page && page.text.trim() && page.writtenAt < now.writtenAt ? page.writtenAt : now.writtenAt;
      const knownWords = [...new Set([...(page?.knownWords ?? []), ...(now.knownWords ?? [])])];
      const next = { ...now, text, writtenAt, knownWords, rev: theirs?.rev ?? 0, pending: true, dirty: true };
      this.entries.set(day, next);
      this.emit();
      await this.keepOnDevice();
    }
  }

  /** Run a request, signing in again if the server restarted or the session ran out. */
  private async signedIn<T>(request: (token: string) => Promise<T>): Promise<T> {
    if (this.access.token) {
      try {
        return await request(this.access.token);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
      }
    }
    const { token } = await this.api.signIn("password", this.access.auth);
    this.access.token = token;
    return request(token);
  }
}

const pageOf = ({ text, writtenAt, editedAt, knownWords }: Entry): Page => ({
  text,
  writtenAt,
  editedAt,
  ...(knownWords?.length && { knownWords }),
});
