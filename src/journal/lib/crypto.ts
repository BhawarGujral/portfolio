// All of the journal's secrecy lives in this file. The password never leaves
// the browser. It is stretched into two unrelated keys: one proves to the
// server that you know it, the other unlocks the random key that the entries
// are encrypted with. The server only ever gets the first.
//
//   password ─PBKDF2─▶ secret ─HKDF─┬▶ auth   (sent to sign in)
//                                   └▶ lock   (opens the journal key)

export type Box = { iv: string; data: string };
export type Lock = { salt: string; auth: string; wrapped: Box };
export type VaultKeys = { iterations: number; password: Lock; recovery: Lock };
export type SecretKind = "password" | "recovery";

export const ITERATIONS = 600_000;
export const MIN_PASSWORD_LENGTH = 14;

const utf8 = new TextEncoder();
const random = (bytes: number) => crypto.getRandomValues(new Uint8Array(bytes));

function toBase64(bytes: Uint8Array): string {
  let text = "";
  // In pieces: a long entry has more bytes than a function call can take arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function seal(key: CryptoKey, plain: Uint8Array, label: string): Promise<Box> {
  const iv = random(12);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8.encode(label) }, key, plain);
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

async function open(key: CryptoKey, box: Box, label: string): Promise<Uint8Array> {
  const algorithm = { name: "AES-GCM", iv: fromBase64(box.iv), additionalData: utf8.encode(label) };
  return new Uint8Array(await crypto.subtle.decrypt(algorithm, key, fromBase64(box.data)));
}

/** Turn a password or recovery code into the sign-in proof and the key that opens the journal key. */
export async function deriveKeys(secret: string, salt: string, iterations: number) {
  const base = await crypto.subtle.importKey("raw", utf8.encode(secret), "PBKDF2", false, ["deriveBits"]);
  const stretched = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromBase64(salt), iterations },
    base,
    256,
  );
  const hkdf = await crypto.subtle.importKey("raw", stretched, "HKDF", false, ["deriveBits", "deriveKey"]);
  const purpose = (info: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: new Uint8Array(32),
    info: utf8.encode(info),
  });
  const auth = await crypto.subtle.deriveBits(purpose("journal/v1/auth"), hkdf, 256);
  const lock = await crypto.subtle.deriveKey(purpose("journal/v1/lock"), hkdf, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  return { auth: toBase64(new Uint8Array(auth)), lock };
}

const KEY_LABEL = "journal/v1/key";

export const newJournalKey = () => random(32);
export const importJournalKey = (raw: Uint8Array) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
export const unwrapJournalKey = (lock: CryptoKey, wrapped: Box) => open(lock, wrapped, KEY_LABEL);

async function makeLock(secret: string, journalKey: Uint8Array): Promise<Lock> {
  const salt = toBase64(random(16));
  const { auth, lock } = await deriveKeys(secret, salt, ITERATIONS);
  return { salt, auth, wrapped: await seal(lock, journalKey, KEY_LABEL) };
}

/** Lock the same journal key twice: once with the password, once with the recovery code. */
export async function makeVaultKeys(password: string, recoveryCode: string, journalKey: Uint8Array): Promise<VaultKeys> {
  const [passwordLock, recoveryLock] = await Promise.all([
    makeLock(cleanSecret("password", password), journalKey),
    makeLock(cleanSecret("recovery", recoveryCode), journalKey),
  ]);
  return { iterations: ITERATIONS, password: passwordLock, recovery: recoveryLock };
}

export type Page = {
  text: string;
  writtenAt: string;
  editedAt: string;
  /** Words first kept on this day that the slip check should never flag again, on any day. */
  knownWords?: string[];
};

// The day is part of the seal, so the server can't pass one day off as another.
const pageLabel = (day: string) => `journal/v1/entry/${day}`;

export const sealPage = (key: CryptoKey, day: string, page: Page) =>
  seal(key, utf8.encode(JSON.stringify(page)), pageLabel(day));

export async function openPage(key: CryptoKey, day: string, box: Box): Promise<Page> {
  return JSON.parse(new TextDecoder().decode(await open(key, box, pageLabel(day)))) as Page;
}

// No I, L, O or U, so the code survives being written down and read back.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 24 characters, 120 random bits: far beyond guessing. */
export function newRecoveryCode(): string {
  const chars = Array.from(random(24), (byte) => ALPHABET[byte % 32]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

/** The same password can be typed as different bytes on different keyboards; a code can be typed with or without dashes. */
export function cleanSecret(kind: SecretKind, secret: string): string {
  if (kind === "password") return secret.normalize("NFKC");
  return secret.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
}
