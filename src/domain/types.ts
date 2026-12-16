export type Position = "defence" | "attack";
/** id undefined = new player (created on the server when a session starts). */
export interface PlayerRef {
  id?: number;
  name: string;
}
export type Slot = 0 | 1 | 2 | 3;
export const SLOTS: readonly Slot[] = [0, 1, 2, 3];
export type Slots = [PlayerRef | null, PlayerRef | null, PlayerRef | null, PlayerRef | null];
export type Lineup = [PlayerRef, PlayerRef, PlayerRef, PlayerRef];
export type Side = "red" | "blue";
export type Role = "D" | "A";
/** Request body member. */
export interface TeamEntry {
  name: string;
  position: Position;
}
/** Response member. */
export interface TeamPlayer {
  id: number;
  name: string;
  position: Position | null;
}
export interface PlayerListItem {
  id: number;
  name: string;
  lastPlayed: string | null;
}
/** [row][col], true = dark. */
export type QrMatrix = boolean[][];

export function emptySlots(): Slots {
  return [null, null, null, null];
}

export function sideOf(slot: Slot): Side {
  return slot < 2 ? "red" : "blue";
}

export function roleOf(slot: Slot): Role {
  return slot === 0 || slot === 3 ? "D" : "A";
}

export function positionOf(slot: Slot): Position {
  return roleOf(slot) === "D" ? "defence" : "attack";
}

/** Ids when both are set, else trimmed lower-case names. */
export function sameAs(a: PlayerRef, b: PlayerRef): boolean {
  if (a.id !== undefined && b.id !== undefined) return a.id === b.id;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

/** Trim and collapse whitespace runs. */
export function normalizePlayerName(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}
