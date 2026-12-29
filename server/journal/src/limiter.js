import { isIPv6 } from "node:net";

export const MAX_TRIES = 5;
export const WAIT_MS = 15 * 60 * 1000;
const MAX_NETWORKS = 10_000;

// One home or phone gets a whole /64 of IPv6 addresses, so count it as one.
export function network(ip) {
  if (!isIPv6(ip) || ip.startsWith("::ffff:")) return ip;
  const [head, tail = ""] = ip.split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail.split(":").filter(Boolean);
  const full = ip.includes("::") ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
  return full.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(":");
}

/** Five wrong tries per network, then a 15-minute wait. */
export function createLimiter(now) {
  const seen = new Map();

  const current = (key) => {
    const entry = seen.get(key);
    if (entry && now() >= entry.until) {
      seen.delete(key);
      return undefined;
    }
    return entry;
  };

  return {
    /** Milliseconds left to wait, or 0 if another try is allowed. */
    waitFor(ip) {
      const entry = current(network(ip));
      return entry && entry.fails >= MAX_TRIES ? entry.until - now() : 0;
    },
    /** Returns how many tries are left. */
    fail(ip) {
      const key = network(ip);
      const fails = (current(key)?.fails ?? 0) + 1;
      seen.delete(key);
      if (seen.size >= MAX_NETWORKS) seen.delete(seen.keys().next().value);
      seen.set(key, { fails, until: now() + WAIT_MS });
      return Math.max(0, MAX_TRIES - fails);
    },
    reset: (ip) => seen.delete(network(ip)),
  };
}
