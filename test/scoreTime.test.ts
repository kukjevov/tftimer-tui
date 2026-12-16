import assert from "node:assert/strict";
import { winnerFor, parseScore } from "../src/domain/score";
import { parseServerTime, formatClock, elapsedMs } from "../src/domain/time";

{
  assert.equal(winnerFor(10, 8), 1);
  assert.equal(winnerFor(8, 10), 2);
  assert.equal(winnerFor(9, 9), null);
}

{
  assert.equal(parseScore("7"), 7);
  assert.equal(parseScore("99"), 99);
  for (const t of ["", "100", "1a", "-1", "10-8"]) {
    assert.equal(parseScore(t), null, t);
  }
}

{
  assert.equal(formatClock((23 * 60 + 18) * 1000), "00:23:18");
  assert.equal(formatClock(-5000), "00:00:00");
  assert.equal(
    parseServerTime("2026-12-14 08:18:37").getTime(),
    new Date(2026, 11, 14, 8, 18, 37).getTime(),
  );
  assert.equal(formatClock(elapsedMs("2026-12-14 08:18:37", new Date(2026, 11, 14, 9, 0, 0))), "00:41:23");
}

console.log("scoreTime ok");
