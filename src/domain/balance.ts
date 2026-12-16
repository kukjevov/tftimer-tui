import { roleOf, sameAs, type Lineup, type PlayerRef, type Role } from "./types";

/** Port of tftimer-mobile/lib/domain/balance.dart (BalanceService, candidateSplits, seedLineup). */

/** Team1 win probability in 0..1. */
export type Predict = (team1: number[], team2: number[]) => Promise<number>;

/** Integer percents, sum 100. */
export interface WinChance {
  red: number;
  blue: number;
}

export function winChanceOf(p: number): WinChance {
  const red = Math.round(p * 100);
  return { red, blue: 100 - red };
}

/** The current lineup, then `{s0,s2 | s1,s3}`, then `{s0,s3 | s1,s2}`. */
export function candidateSplits(l: Lineup): Lineup[] {
  const [s0, s1, s2, s3] = l;
  return [
    l,
    [s0, s2, s1, s3],
    [s0, s3, s1, s2],
  ];
}

/** Role a player had in `previous` (slot 0/3 = D, 1/2 = A), or null. */
function previousRole(p: PlayerRef, previous: Lineup): Role | null {
  const i = previous.findIndex((x) => sameAs(x, p));
  return i === -1 ? null : roleOf(i as 0 | 1 | 2 | 3);
}

/**
 * Orders one team as [defender, attacker] from the previous roles. Both or
 * neither with a role keeps the given order.
 */
function orderTeam(team: [PlayerRef, PlayerRef], previous: Lineup): [PlayerRef, PlayerRef] {
  const [a, b] = team;
  const ra = previousRole(a, previous);
  const rb = previousRole(b, previous);
  if (ra !== null && rb === null) return ra === "D" ? [a, b] : [b, a];
  if (rb !== null && ra === null) return rb === "D" ? [b, a] : [a, b];
  if (ra !== null && rb !== null && ra !== rb) return ra === "D" ? [a, b] : [b, a];
  return [a, b];
}

/**
 * Seeds a lineup from two teams: D/A from the previous slots, result
 * `[red D, red A, blue A, blue D]`. Mobile `seedLineup` with no preferences.
 */
export function seedRoles(
  team1: [PlayerRef, PlayerRef],
  team2: [PlayerRef, PlayerRef],
  previous: Lineup,
): Lineup {
  const r = orderTeam(team1, previous);
  const b = orderTeam(team2, previous);
  return [r[0], r[1], b[1], b[0]];
}

function idsOf(l: Lineup): { team1: number[]; team2: number[] } | null {
  const ids: number[] = [];
  for (const p of l) {
    if (p.id === undefined) return null;
    ids.push(p.id);
  }
  return { team1: [ids[0], ids[1]], team2: [ids[2], ids[3]] };
}

/** Win chance of a lineup as it stands. Null when an id is missing or predict fails. */
export async function predictLineup(l: Lineup, predict: Predict): Promise<WinChance | null> {
  const ids = idsOf(l);
  if (!ids) return null;
  try {
    return winChanceOf(await predict(ids.team1, ids.team2));
  } catch {
    return null;
  }
}

/**
 * Tries the three splits, seeding roles for each, and keeps the one closest
 * to 50 %. Null (no predict call) when an id is missing. Predict errors propagate.
 */
export async function balanceLineup(
  l: Lineup,
  predict: Predict,
): Promise<{ lineup: Lineup; chance: WinChance } | null> {
  if (!idsOf(l)) return null;
  let best: Lineup | null = null;
  let bestP = 0.5;
  let bestDiff = Infinity;
  for (const c of candidateSplits(l)) {
    const seeded = seedRoles([c[0], c[1]], [c[2], c[3]], l);
    const ids = idsOf(seeded)!;
    const p = await predict(ids.team1, ids.team2);
    const diff = Math.abs(p - 0.5);
    if (diff < bestDiff) {
      best = seeded;
      bestP = p;
      bestDiff = diff;
    }
  }
  return { lineup: best!, chance: winChanceOf(bestP) };
}
