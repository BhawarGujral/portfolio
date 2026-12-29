import type { Box } from "./crypto.ts";

/** An encrypted day as kept on this device. `pending` means the server doesn't have it yet. */
export type StoredEntry = Box & { day: string; rev: number; pending: boolean };
/** What this device needs to unlock while the server is off. */
export type StoredVault = { iterations: number; salt: string; wrapped: Box };

export type Device = {
  /** False when nothing survives closing the page (some private windows). */
  readonly durable: boolean;
  vault(): Promise<StoredVault | undefined>;
  setVault(vault: StoredVault): Promise<void>;
  entries(): Promise<StoredEntry[]>;
  putEntry(entry: StoredEntry): Promise<void>;
};

export function memoryDevice(): Device {
  let vault: StoredVault | undefined;
  const entries = new Map<string, StoredEntry>();
  return {
    durable: false,
    vault: async () => vault,
    setVault: async (value) => void (vault = value),
    entries: async () => [...entries.values()],
    putEntry: async (entry) => void entries.set(entry.day, entry),
  };
}

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Keeps the encrypted entries in this browser, so writing works while the server is off. */
export async function openDevice(): Promise<Device> {
  try {
    const opening = indexedDB.open("journal", 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore("entries", { keyPath: "day" });
      opening.result.createObjectStore("meta");
    };
    const db = await done(opening);

    const write = (store: string, run: (s: IDBObjectStore) => void) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error);
        run(tx.objectStore(store));
      });

    return {
      durable: true,
      vault: () => done(db.transaction("meta").objectStore("meta").get("vault")),
      setVault: (vault) => write("meta", (s) => s.put(vault, "vault")),
      entries: () => done(db.transaction("entries").objectStore("entries").getAll()),
      putEntry: (entry) => write("entries", (s) => s.put(entry)),
    };
  } catch {
    return memoryDevice();
  }
}
