import { normalizePlayerName, type PlayerListItem, type PlayerRef } from "./types";

/** Port of tftimer-mobile/lib/data/roster.dart (sort, filter, add-new rules). */

const MAX_NAME_LENGTH = 50;

function key(name: string): string {
  return normalizePlayerName(name).toLowerCase();
}

/** Last played newest first, never-played last, ties by lower-case name. */
export function sortRecent(players: PlayerListItem[]): PlayerListItem[] {
  return [...players].sort((a, b) => {
    if (a.lastPlayed !== b.lastPlayed) {
      if (a.lastPlayed === null) return 1;
      if (b.lastPlayed === null) return -1;
      return a.lastPlayed < b.lastPlayed ? 1 : -1;
    }
    const an = key(a.name);
    const bn = key(b.name);
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
}

/** Case-insensitive, whitespace-normalised "contains" search. Empty query matches all. */
export function filterPlayers<T extends PlayerRef>(players: T[], query: string): T[] {
  const q = key(query);
  return players.filter((p) => q === "" || key(p.name).includes(q));
}

/** True when `query` is a valid new name that no known player has (case-insensitive). */
export function needsAddRow(known: PlayerRef[], query: string): boolean {
  const q = normalizePlayerName(query);
  if (q === "" || q.length > MAX_NAME_LENGTH) return false;
  const k = q.toLowerCase();
  return !known.some((p) => key(p.name) === k);
}

/** The new player to offer for `query`, or null when no add row is needed. */
export function newPlayerFromQuery(known: PlayerRef[], query: string): PlayerRef | null {
  return needsAddRow(known, query) ? { name: normalizePlayerName(query) } : null;
}

/** Appends a normalised name unless it is empty or already in the list (case-insensitive). */
export function addNewPlayer(newPlayers: PlayerRef[], name: string): PlayerRef[] {
  const n = normalizePlayerName(name);
  if (n === "") return newPlayers;
  const k = n.toLowerCase();
  if (newPlayers.some((p) => key(p.name) === k)) return newPlayers;
  return [...newPlayers, { name: n }];
}
