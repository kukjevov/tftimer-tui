import {
  positionOf,
  sameAs,
  type Lineup,
  type PlayerRef,
  type Slot,
  type Slots,
  type TeamEntry,
  type TeamPlayer,
} from "./types";

/** Port of tftimer-mobile/lib/features/lineup/lineup_draft.dart (assign, shuffle) and lib/domain/lineup.dart. */

/**
 * Puts `p` into `slot`. A player already in another slot is moved there and
 * the occupant (if any) takes their old place. Tapping the slot the player
 * already occupies empties it.
 */
export function assign(slots: Slots, p: PlayerRef, slot: Slot): Slots {
  const out = [...slots] as Slots;
  const prev = out.findIndex((x) => x !== null && sameAs(x, p));
  if (prev !== -1) out[prev] = out[slot];
  out[slot] = prev === slot ? null : p;
  return out;
}

export function isComplete(slots: Slots): slots is Lineup {
  return slots.every((p) => p !== null);
}

export function selectedCount(slots: Slots): number {
  return slots.filter((p) => p !== null).length;
}

export function swapSlots<T extends Slots | Lineup>(s: T, a: Slot, b: Slot): T {
  const out = [...s] as (PlayerRef | null)[];
  [out[a], out[b]] = [out[b], out[a]];
  return out as unknown as T;
}

/**
 * Fisher–Yates shuffle. When the result equals the input order it is reversed
 * instead, so a shuffle always changes the lineup.
 */
export function shuffleLineup(l: Lineup, rng: () => number = Math.random): Lineup {
  const s = [...l] as Lineup;
  for (let j = s.length - 1; j > 0; j--) {
    const k = Math.floor(rng() * (j + 1));
    [s[k], s[j]] = [s[j], s[k]];
  }
  const unchanged = s.every((p, i) => p === l[i]);
  return unchanged ? ([...s].reverse() as Lineup) : s;
}

/** Red D ↔ A and Blue D ↔ A: [s1, s0, s3, s2]. */
export function switchRoles(l: Lineup): Lineup {
  return [l[1], l[0], l[3], l[2]];
}

/** Red ↔ Blue: [s3, s2, s1, s0]. */
export function swapSides(l: Lineup): Lineup {
  return [l[3], l[2], l[1], l[0]];
}

/** Request body team members: team1 = [s0, s1], team2 = [s2, s3]. */
export function teamEntries(l: Lineup): { team1: TeamEntry[]; team2: TeamEntry[] } {
  const entry = (slot: Slot): TeamEntry => ({ name: l[slot].name, position: positionOf(slot) });
  return {
    team1: [entry(0), entry(1)],
    team2: [entry(2), entry(3)],
  };
}

/**
 * Builds a lineup from a session. A team with exactly one defence and one
 * attack member uses those positions; otherwise server order is used
 * (team1: [0→slot0, 1→slot1], team2: [0→slot3, 1→slot2]). Null unless 2+2.
 */
export function lineupFromSession(lu: { team1: TeamPlayer[]; team2: TeamPlayer[] }): Lineup | null {
  if (lu.team1.length !== 2 || lu.team2.length !== 2) return null;
  const [red, blue] = [placeTeam(lu.team1, [0, 1]), placeTeam(lu.team2, [3, 2])];
  const out: (PlayerRef | null)[] = [null, null, null, null];
  for (const [slot, p] of [...red, ...blue]) out[slot] = p;
  return out as Lineup;
}

/**
 * Places a two-member team into its two slots. A team with exactly one
 * defence and one attack uses those positions; otherwise server order is used.
 * `fallback` is [defence slot, attack slot] for the team.
 */
function placeTeam(team: TeamPlayer[], fallback: [Slot, Slot]): [Slot, PlayerRef][] {
  const toRef = (p: TeamPlayer): PlayerRef => ({ id: p.id, name: p.name });
  const defs = team.filter((p) => p.position === "defence");
  const atts = team.filter((p) => p.position === "attack");
  if (defs.length === 1 && atts.length === 1) {
    return [
      [fallback[0], toRef(defs[0])],
      [fallback[1], toRef(atts[0])],
    ];
  }
  return team.map((p, i): [Slot, PlayerRef] => [fallback[i], toRef(p)]);
}

/** Names of non-null players that have no server id yet. */
export function missingIds(players: (PlayerRef | null)[]): string[] {
  return players.flatMap((p) => (p && p.id === undefined ? [p.name] : []));
}
