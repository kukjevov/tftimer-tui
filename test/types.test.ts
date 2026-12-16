import assert from "node:assert/strict";
import { SLOTS, emptySlots, sideOf, roleOf, positionOf, sameAs, normalizePlayerName } from "../src/domain/types";
assert.deepEqual(SLOTS.map(sideOf), ["red", "red", "blue", "blue"]);
assert.deepEqual(SLOTS.map(roleOf), ["D", "A", "A", "D"]);
assert.deepEqual(SLOTS.map(positionOf), ["defence", "attack", "attack", "defence"]);
assert.deepEqual(emptySlots(), [null, null, null, null]);
assert.equal(sameAs({ name: "Zoe " }, { name: "zoe" }), true);
assert.equal(sameAs({ id: 1, name: "A" }, { id: 2, name: "A" }), false);
assert.equal(sameAs({ id: 2, name: "Roman" }, { name: " roman" }), true); // one id missing → names
assert.equal(normalizePlayerName("  a \t b  "), "a b");
console.log("types ok");
