import type { Slots } from "./types";
import type { IdPlayer } from "./teamCode";

/** Port of tftimer-mobile/lib/domain/session_link.dart. */

const SESSION_LINK_PATH = "/new-session";
const SCHEME = "tftimer";
const HOST = "app";
const VERSION = "1";
/** Query keys of the slots `[redDefense, redAttack, blueAttack, blueDefense]`. */
const KEYS = ["rd", "ra", "ba", "bd"] as const;

/** Full link `tftimer://app/new-session?v=1&…`; empty (null) slots are omitted. */
export function encodeSessionLink(slots: (IdPlayer | null)[]): string {
  const parts = [`v=${VERSION}`];
  for (let i = 0; i < KEYS.length && i < slots.length; i++) {
    const p = slots[i];
    if (!p) continue;
    parts.push(`${KEYS[i]}=${p.id}:${encodeURIComponent(p.name)}`);
  }
  return `${SCHEME}://${HOST}${SESSION_LINK_PATH}?${parts.join("&")}`;
}

/** Dart `int.tryParse`: trims, optional sign, decimal or 0x hex digits. */
function parseDartInt(s: string): number | null {
  const m = /^([+-]?)(?:0[xX]([0-9a-fA-F]+)|([0-9]+))$/.exec(s.trim());
  if (!m) return null;
  const n = m[2] !== undefined ? parseInt(m[2], 16) : parseInt(m[3]!, 10);
  if (!Number.isSafeInteger(n)) return null;
  return m[1] === "-" ? -n : n;
}

function parsePlayer(value: string | undefined): IdPlayer | null {
  if (value === undefined) return null;
  const i = value.indexOf(":");
  if (i < 0) return null;
  const id = parseDartInt(value.substring(0, i));
  const name = value.substring(i + 1).trim();
  if (id === null || id <= 0 || name === "") return null;
  return { id, name };
}

/**
 * Parses `tftimer://app/new-session?…` or a bare `/new-session?…`. Returns
 * the 4 slots (`null` = not in the link), or null when it is not a valid v1
 * link or no slot could be read.
 */
export function parseSessionLink(raw: string): (IdPlayer | null)[] | null {
  const s = raw.trim();
  // A protocol-relative `//host/...` has an authority, which Dart rejects.
  if (s.startsWith("//")) return null;
  let url: URL;
  try {
    url = new URL(s, `${SCHEME}://${HOST}`);
  } catch {
    return null;
  }
  if (url.protocol !== `${SCHEME}:`) return null;
  if (url.hostname.toLowerCase() !== HOST) return null;
  if (url.pathname !== SESSION_LINK_PATH) return null;

  const params = new URLSearchParams(url.search);
  // Dart keeps the last value of a repeated key.
  const last = (key: string): string | undefined => {
    const all = params.getAll(key);
    return all[all.length - 1];
  };
  if (last("v") !== VERSION) return null;
  const slots = KEYS.map((k) => parsePlayer(last(k)));
  if (slots.every((p) => p === null)) return null;
  return slots;
}

/** Link for the slots, or null when no slot is filled or a filled slot has no id. */
export function sessionLinkOf(slots: Slots): string | null {
  const players: (IdPlayer | null)[] = [];
  for (const s of slots) {
    if (!s) {
      players.push(null);
      continue;
    }
    if (s.id === undefined) return null;
    players.push({ id: s.id, name: s.name });
  }
  if (players.every((p) => p === null)) return null;
  return encodeSessionLink(players);
}
