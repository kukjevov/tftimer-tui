import assert from "node:assert/strict";
import { formatEloDelta, isLive, isOngoing, sessionEloDeltas } from "../src/domain/liveSession";

assert.equal(isOngoing({ duration: "Ongoing" }), true);
assert.equal(isOngoing({ duration: "21m00s" }), false);
const at9 = new Date(2026, 11, 16, 9, 0, 0);
assert.equal(isLive({ duration: "Ongoing", startedAt: "2026-12-16 08:18:37" }, at9), true);
assert.equal(isLive({ duration: "Ongoing", startedAt: "2026-12-16 03:00:00" }, at9), true);  // exactly 6 h
assert.equal(isLive({ duration: "Ongoing", startedAt: "2026-12-16 02:59:59" }, at9), false); // stale
assert.equal(isLive({ duration: "21m00s", startedAt: "2026-12-16 08:18:37" }, at9), false);

const r = (matchId: number, id: number, rating: number, ratingBefore: number) =>
  ({ matchId, player: { id, name: `p${id}` }, rating, ratingBefore });
// inserted newest first on purpose: the function must sort match ids ascending
const ratings = new Map([
  [902, [r(902, 2, 1012.0, 1010.5), r(902, 8, 990.0, 991.0)]],
  [901, [r(901, 2, 1010.5, 1008.8), r(901, 8, 991.0, 990.6), r(901, 5, 1000, 1000)]],
]);
const d = sessionEloDeltas(ratings);
assert.ok(Math.abs(d.get(2)! - 3.2) < 1e-9);
assert.ok(Math.abs(d.get(8)! + 0.6) < 1e-9);
assert.equal(d.get(5), 0);
assert.equal(d.has(7), false);
assert.equal(sessionEloDeltas(new Map()).size, 0);

const M = "\u2212";
assert.equal(formatEloDelta(1.2), "+1.2");
assert.equal(formatEloDelta(-1.2), `${M}1.2`);
assert.equal(formatEloDelta(0), "0.0");
assert.equal(formatEloDelta(0.04), "0.0");
assert.equal(formatEloDelta(-0.04), "0.0");
assert.equal(formatEloDelta(-0.05), `${M}0.1`);   // Review Focus: away from zero like Dart
assert.equal(formatEloDelta(1.25), "+1.3");
assert.equal(formatEloDelta(-1.25), `${M}1.3`);
assert.equal(formatEloDelta(3), "+3.0");
console.log("liveSession ok");
