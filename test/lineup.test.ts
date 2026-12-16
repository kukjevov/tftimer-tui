import assert from "node:assert/strict";
import {
  assign,
  isComplete,
  selectedCount,
  swapSlots,
  shuffleLineup,
  switchRoles,
  swapSides,
  teamEntries,
  lineupFromSession,
  missingIds,
} from "../src/domain/lineup";
import { emptySlots, type Lineup, type PlayerRef, type Position } from "../src/domain/types";

/** Deterministic LCG returning numbers in [0, 1). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const roman: PlayerRef = { id: 2, name: "Roman" };
const buko: PlayerRef = { id: 5, name: "Buko" };
const peter: PlayerRef = { id: 7, name: "Peter" };
const noro: PlayerRef = { id: 11, name: "Noro" };

{
  // assign: replaces occupant, moves, swaps with occupant, toggles off
  let s = assign(emptySlots(), roman, 0);
  s = assign(s, buko, 0);
  assert.deepEqual(s, [buko, null, null, null]);
  s = assign(s, buko, 3);
  assert.deepEqual(s, [null, null, null, buko]);
  s = assign(s, peter, 0);
  s = assign(s, peter, 3);
  assert.deepEqual(s, [buko, null, null, peter]);
  s = assign(s, peter, 3);
  assert.equal(s[3], null);
}

{
  // assign does not mutate its input
  const before = emptySlots();
  assign(before, roman, 1);
  assert.deepEqual(before, [null, null, null, null]);
}

{
  // ready only with 4 players
  const three = assign(assign(assign(emptySlots(), roman, 0), buko, 1), peter, 2);
  assert.equal(isComplete(three), false);
  assert.equal(selectedCount(three), 3);
  const four = assign(three, noro, 3);
  assert.equal(isComplete(four), true);
  assert.equal(selectedCount(four), 4);
}

{
  // swapSlots exchanges two slots
  assert.deepEqual(swapSlots([roman, buko, peter, noro], 0, 2), [peter, buko, roman, noro]);
}

{
  // shuffle: identical result → reversed
  assert.deepEqual(shuffleLineup([roman, buko, peter, noro], () => 0.9999), [noro, peter, buko, roman]);
}

{
  // shuffle: real permutation, input untouched
  const input: Lineup = [roman, buko, peter, noro];
  const sh = shuffleLineup(input, seeded(1));
  assert.notDeepEqual(sh, [roman, buko, peter, noro]);
  assert.deepEqual(new Set(sh), new Set([roman, buko, peter, noro]));
  assert.deepEqual(input, [roman, buko, peter, noro]);
}

{
  assert.deepEqual(switchRoles([roman, buko, peter, noro]), [buko, roman, noro, peter]);
  assert.deepEqual(swapSides([roman, buko, peter, noro]), [noro, peter, buko, roman]);
}

{
  assert.deepEqual(teamEntries([roman, buko, peter, noro]), {
    team1: [
      { name: "Roman", position: "defence" },
      { name: "Buko", position: "attack" },
    ],
    team2: [
      { name: "Peter", position: "attack" },
      { name: "Noro", position: "defence" },
    ],
  });
}

{
  const tp = (id: number, name: string, position: Position | null = null) => ({ id, name, position });
  // no positions: team1 [t0→slot0, t1→slot1], team2 [t0→slot3, t1→slot2]
  assert.deepEqual(
    lineupFromSession({ team1: [tp(2, "Roman"), tp(5, "Buko")], team2: [tp(7, "Peter"), tp(8, "Laco")] }),
    [roman, buko, { id: 8, name: "Laco" }, peter],
  );
  // one defence + one attack per team: positions are used
  assert.deepEqual(
    lineupFromSession({
      team1: [tp(2, "Roman", "attack"), tp(5, "Buko", "defence")],
      team2: [tp(7, "Peter", "attack"), tp(11, "Noro", "defence")],
    }),
    [buko, roman, peter, noro],
  );
  assert.equal(lineupFromSession({ team1: [tp(2, "Roman")], team2: [] }), null);
}

{
  assert.deepEqual(missingIds([roman, { name: "Zoe" }, null, { name: "Ann" }]), ["Zoe", "Ann"]);
}

console.log("lineup ok");
