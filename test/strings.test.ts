import assert from "node:assert/strict";
import { S } from "../src/strings";
assert.equal(S.matchSaved(2), "Match 2 saved");
assert.equal(S.earlier(3), "… 3 earlier");
assert.ok(S.helpTable("Start session", true).includes("⏎ Start session · u refresh"));
assert.deepEqual([...S.slotShort], ["RD", "RA", "BA", "BD"]);
console.log("strings ok");
