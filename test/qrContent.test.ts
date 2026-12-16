import assert from "node:assert/strict";
import type { Lineup } from "../src/domain/types";
import { qrCaption, qrCaptionLines, qrNames, qrPayload } from "../src/ui/qrContent";
import { P } from "./support/fixtures";

const L: Lineup = [P.roman, P.buko, P.laco, { id: 3, name: "Peter" }];
assert.equal(qrPayload("red", L), 'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}');
assert.equal(qrPayload("blue", L), 'tftimer-team:1:{"p":[{"id":3,"n":"Peter","r":"D"},{"id":8,"n":"Laco","r":"A"}]}');
assert.equal(qrPayload("session", L), "tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=3:Peter");
assert.equal(qrPayload("red", [P.roman, P.buko, null, null]), qrPayload("red", L));
assert.equal(qrPayload("blue", [P.roman, P.buko, null, null]), null);
assert.deepEqual(qrCaption("red", L), ["TFTIMER TEAM", "Roman · Defense", "Buko · Attack"]);
assert.deepEqual(qrCaption("blue", L), ["TFTIMER TEAM", "Peter · Defense", "Laco · Attack"]);
assert.deepEqual(qrCaption("session", L), [
  "TFTIMER SESSION", "Team Red", "Roman · Defense", "Buko · Attack", "Team Blue", "Laco · Attack", "Peter · Defense",
]);
assert.deepEqual(qrCaptionLines("session", L).map((l) => l.side ?? null), [null, "red", "red", "red", "blue", "blue", "blue"]);
assert.deepEqual(qrCaptionLines("session", L).map((l) => !!l.bold), [true, true, false, false, true, false, false]);
assert.deepEqual(qrNames("blue", L), ["Peter", "Laco"]);
assert.deepEqual(qrNames("session", L), ["Roman", "Buko", "Laco", "Peter"]);
console.log("qrContent ok");
