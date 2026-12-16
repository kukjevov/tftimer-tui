import assert from "node:assert/strict";
import { S } from "../src/strings";
assert.equal(S.selected(3), "3 selected");
assert.equal(S.addAsNew("Zoe"), "+ Add “Zoe” as new player");
assert.equal(S.closestSplit(46, 54), "Closest split · 46 % vs 54 %");
assert.equal(S.matchSaved(2), "Match 2 saved");
assert.deepEqual([...S.slotLabels], ["Red Defense", "Red Attack", "Blue Attack", "Blue Defense"]);
console.log("strings ok");
