import type { Lineup, Side } from "./types";

/** Port of tftimer-mobile/lib/domain/team_code.dart. */

const VERSION_PREFIX = "tftimer-team:1:";

export interface IdPlayer {
  id: number;
  name: string;
}

export interface TeamCode {
  defense: IdPlayer;
  attack: IdPlayer;
}

export function encodeTeamCode(c: TeamCode): string {
  return (
    VERSION_PREFIX +
    JSON.stringify({
      p: [
        { id: c.defense.id, n: c.defense.name, r: "D" },
        { id: c.attack.id, n: c.attack.name, r: "A" },
      ],
    })
  );
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function parseTeamCode(raw: string): TeamCode | null {
  const s = raw.trim();
  if (!s.startsWith(VERSION_PREFIX)) return null;
  let json: unknown;
  try {
    json = JSON.parse(s.substring(VERSION_PREFIX.length));
  } catch {
    return null;
  }
  if (!isObject(json)) return null;
  const p = json.p;
  if (!Array.isArray(p) || p.length !== 2) return null;
  let defense: IdPlayer | undefined;
  let attack: IdPlayer | undefined;
  for (const e of p) {
    if (!isObject(e)) return null;
    const { id, n, r } = e;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
    if (typeof n !== "string" || n.trim() === "") return null;
    const ref: IdPlayer = { id, name: n };
    if (r === "D" && defense === undefined) defense = ref;
    else if (r === "A" && attack === undefined) attack = ref;
    else return null;
  }
  if (defense === undefined || attack === undefined || defense.id === attack.id) return null;
  return { defense, attack };
}

/** red: D = slot 0, A = slot 1; blue: D = slot 3, A = slot 2. */
export function teamCodeOf(l: Lineup, side: Side): TeamCode | null {
  const [d, a] = side === "red" ? [l[0], l[1]] : [l[3], l[2]];
  if (d.id === undefined || a.id === undefined) return null;
  return { defense: { id: d.id, name: d.name }, attack: { id: a.id, name: a.name } };
}
