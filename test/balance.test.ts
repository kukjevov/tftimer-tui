import assert from "node:assert/strict";
import {
  balanceLineup,
  candidateSplits,
  predictLineup,
  seedRoles,
  winChanceOf,
  type Predict,
} from "../src/domain/balance";
import type { PlayerRef } from "../src/domain/types";

const roman: PlayerRef = { id: 2, name: "Roman" };
const buko: PlayerRef = { id: 5, name: "Buko" };
const tomas: PlayerRef = { id: 6, name: "Tomas" };
const peter: PlayerRef = { id: 7, name: "Peter" };
const noro: PlayerRef = { id: 11, name: "Noro" };
const valer: PlayerRef = { id: 4, name: "Valer" };

{
  assert.deepEqual(winChanceOf(0.42773), { red: 43, blue: 57 });
  assert.deepEqual(winChanceOf(0.5), { red: 50, blue: 50 });
}

{
  const s = candidateSplits([tomas, valer, roman, buko]);
  assert.deepEqual(s, [
    [tomas, valer, roman, buko],
    [tomas, roman, valer, buko],
    [tomas, buko, valer, roman],
  ]);
}

{
  // Roles come from the previous slots: [red D, red A, blue A, blue D].
  assert.deepEqual(seedRoles([roman, buko], [peter, noro], [buko, roman, peter, noro]), [
    buko,
    roman,
    peter,
    noro,
  ]);
  // Previous role is read across teams: Roman was blue attack, Buko had none.
  const x = seedRoles([roman, buko], [peter, noro], [peter, noro, roman, { id: 9, name: "X" }]);
  assert.deepEqual([x[0], x[1]], [buko, roman]);
}

{
  // Each candidate split is seeded with seedRoles before it is predicted.
  const table: Record<string, number> = { "6,4|2,5": 0.7, "6,2|4,5": 0.46, "6,5|2,4": 0.6 };
  const calls: string[] = [];
  const predict: Predict = async (a, b) => {
    const k = `${a}|${b}`;
    calls.push(k);
    return table[k];
  };
  const r = await balanceLineup([tomas, valer, roman, buko], predict);
  assert.deepEqual(r, { lineup: [tomas, roman, valer, buko], chance: { red: 46, blue: 54 } });
  assert.deepEqual(calls, ["6,4|2,5", "6,2|4,5", "6,5|2,4"]);
}

{
  // Tie: the strict "<" keeps the earlier split (the current lineup).
  const tie = await balanceLineup([roman, buko, peter, noro], async () => 0.5);
  assert.deepEqual(tie?.lineup, [roman, buko, peter, noro]);
}

{
  // Missing id: no predict call, null result.
  let called = 0;
  const predict: Predict = async () => {
    called++;
    return 0.5;
  };
  const zoe: PlayerRef = { name: "Zoe" };
  assert.equal(await balanceLineup([tomas, zoe, roman, buko], predict), null);
  assert.equal(await predictLineup([tomas, zoe, roman, buko], predict), null);
  assert.equal(called, 0);
}

{
  // predictLineup: value mapped to win chance; a throwing predict gives null.
  assert.deepEqual(await predictLineup([roman, buko, peter, noro], async () => 0.42773), {
    red: 43,
    blue: 57,
  });
  assert.equal(
    await predictLineup([roman, buko, peter, noro], async () => {
      throw new Error("offline");
    }),
    null,
  );
}

{
  // balanceLineup: predict errors propagate.
  await assert.rejects(
    balanceLineup([roman, buko, peter, noro], async () => {
      throw new Error("offline");
    }),
    /offline/,
  );
}

console.log("balance ok");
