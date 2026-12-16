import type { PlayerListItem } from "../../src/domain/types";
import type { SessionView } from "../../src/api";

export const P = {
  roman: { id: 2, name: "Roman" },
  buko: { id: 5, name: "Buko" },
  peter: { id: 7, name: "Peter" },
  laco: { id: 8, name: "Laco" },
  noro: { id: 11, name: "Noro" },
  tomas: { id: 6, name: "Tomas" },
  valer: { id: 4, name: "Valer" },
  adam: { id: 1, name: "Adam" },
};

/** Recent order: Buko, Laco, Peter, Roman, Noro, Tomas, Valer, Adam. */
export const players: PlayerListItem[] = [
  { ...P.adam, lastPlayed: null },
  { ...P.roman, lastPlayed: "2026-12-14 13:47:37" },
  { ...P.buko, lastPlayed: "2026-12-14 13:47:37" },
  { ...P.peter, lastPlayed: "2026-12-14 13:47:37" },
  { ...P.laco, lastPlayed: "2026-12-14 13:47:37" },
  { ...P.noro, lastPlayed: "2026-12-10 18:54:44" },
  { ...P.tomas, lastPlayed: "2026-12-01 10:00:00" },
  { ...P.valer, lastPlayed: "2026-12-01 10:00:00" },
];

const tp = (p: { id: number; name: string }) => ({ id: p.id, name: p.name, position: null });

export const lastSession: SessionView = {
  id: 274,
  startedAt: "2026-12-14 13:47:37",
  duration: "21m00s",
  durationS: 1260,
  team1: [tp(P.roman), tp(P.buko)],
  team2: [tp(P.peter), tp(P.laco)],
  lineup: { team1: [tp(P.roman), tp(P.buko)], team2: [tp(P.peter), tp(P.laco)] },
  matchCount: 3,
};

/** A fresh ongoing session (started 2026-12-16 08:18:37), 2 + 2 with positions. */
export function ongoingSession(over: Partial<SessionView> = {}): SessionView {
  const t1 = [{ ...tp(P.roman), position: "defence" as const }, { ...tp(P.buko), position: "attack" as const }];
  const t2 = [{ ...tp(P.laco), position: "attack" as const }, { ...tp(P.peter), position: "defence" as const }];
  return {
    id: 275,
    startedAt: "2026-12-16 08:18:37",
    duration: "Ongoing",
    durationS: null,
    team1: t1.map((p) => ({ ...p })),
    team2: t2.map((p) => ({ ...p })),
    lineup: { team1: t1.map((p) => ({ ...p })), team2: t2.map((p) => ({ ...p })) },
    matchCount: 0,
    ...over,
  };
}
