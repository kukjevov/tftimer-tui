import assert from "node:assert/strict";
import {
  sortRecent,
  filterPlayers,
  needsAddRow,
  newPlayerFromQuery,
  addNewPlayer,
} from "../src/domain/roster";
import type { PlayerRef } from "../src/domain/types";

{
  const items = [
    { id: 1, name: "Adam", lastPlayed: null },
    { id: 2, name: "Roman", lastPlayed: "2026-12-14 13:47:37" },
    { id: 5, name: "Buko", lastPlayed: "2026-12-14 13:47:37" },
    { id: 6, name: "Tomas", lastPlayed: "2026-12-10 18:00:00" },
  ];
  assert.deepEqual(sortRecent(items).map((p) => p.name), ["Buko", "Roman", "Tomas", "Adam"]);
}

const r: PlayerRef[] = [
  { id: 2, name: "Roman" },
  { id: 11, name: "Noro" },
  { id: 5, name: "Buko" },
];

{
  assert.deepEqual(filterPlayers(r, "  RO ").map((p) => p.name), ["Roman", "Noro"]);
  assert.deepEqual(filterPlayers(r, "").length, 3);
}

{
  assert.equal(needsAddRow(r, "  roman "), false);
  assert.equal(needsAddRow(r, "Zoe"), true);
  assert.equal(needsAddRow([...r, { name: "Zoe" }], "zoe"), false);
  assert.equal(needsAddRow(r, "   "), false);
  assert.equal(needsAddRow(r, "x".repeat(51)), false);
  assert.equal(needsAddRow(r, "x".repeat(50)), true);
  assert.equal(needsAddRow([...r, { name: "Zoe Ann" }], " zoe  ann "), false);
}

{
  assert.equal(newPlayerFromQuery(r, "  Zoe   Ann ")?.name, "Zoe Ann");
  assert.equal(newPlayerFromQuery(r, " roman "), null);
}

{
  let np = addNewPlayer([], "  Zoe   Q ");
  np = addNewPlayer(np, "zoe q");
  np = addNewPlayer(np, "   ");
  assert.deepEqual(np, [{ name: "Zoe Q" }]);
}

console.log("roster ok");
