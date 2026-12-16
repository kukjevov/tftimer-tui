import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { guardTerminal, keyDecoder, pad, stripAnsi, styleHelp, truncate, visibleWidth } from "../src/term";
import { teamBg, teamColor } from "../src/ui/theme";

assert.equal(visibleWidth("▀▄█"), 3);
assert.equal(visibleWidth("\x1b[31mab\x1b[0m"), 2);
assert.equal(stripAnsi(truncate("abcdef", 4)), "abc…");
assert.equal(visibleWidth(pad("ab", 5)), 5);
assert.ok(stripAnsi(styleHelp("⏎ save · esc cancel")) === "⏎ save · esc cancel");
assert.equal(teamColor("red", { COLORTERM: "truecolor" }), "\x1b[38;2;255;100;116m");
assert.equal(teamColor("blue", { COLORTERM: "24bit" }), "\x1b[38;2;98;170;255m");
assert.equal(teamColor("red", {}), "\x1b[38;5;204m");
assert.equal(teamColor("blue", {}), "\x1b[38;5;75m");
assert.equal(teamBg("red", { COLORTERM: "truecolor" }), "\x1b[48;2;255;100;116m");
assert.equal(teamBg("blue", {}), "\x1b[48;5;75m");

for (const [ev, code] of [["SIGTERM", 143], ["SIGHUP", 129], ["SIGINT", 130], ["uncaughtException", 1], ["unhandledRejection", 1]] as const) {
  const proc = new EventEmitter() as EventEmitter & { exit: (c?: number) => void; code?: number };
  proc.exit = (c) => {
    proc.code = c;
    proc.emit("exit");
  };
  let stops = 0;
  const err: string[] = [];
  guardTerminal(() => stops++, proc, (s) => err.push(s));
  proc.emit(ev, new Error("boom"));
  assert.equal(stops, 1, ev);
  assert.equal(proc.code, code, ev);
  if (code === 1) assert.ok(err.join("").includes("boom"));
}
{
  // plain quit: exit event alone restores once
  const proc = new EventEmitter() as EventEmitter & { exit: (c?: number) => void };
  proc.exit = () => {};
  let stops = 0;
  guardTerminal(() => stops++, proc, () => {});
  proc.emit("exit");
  proc.emit("exit");
  assert.equal(stops, 1);
}

{
  // bracketed paste -> one paste key
  const keys: any[] = [];
  const h = keyDecoder((k) => keys.push(k));
  h(undefined, { name: "paste-start", sequence: "\x1b[200~" });
  for (const c of "Joey") h(c, { name: c, sequence: c });
  h("\r", { name: "return", sequence: "\r" });
  h(undefined, { name: "paste-end", sequence: "\x1b[201~" });
  h("q", { name: "q", sequence: "q" });
  assert.equal(keys.length, 2);
  assert.deepEqual([keys[0].name, keys[0].seq], ["paste", "Joey\r"]);
  assert.equal(keys[1].name, "q");
}
{
  // stop() throwing must not prevent exit
  for (const ev of ["SIGTERM", "uncaughtException"]) {
    const proc = new EventEmitter() as EventEmitter & { exit: (c?: number) => void; code?: number };
    proc.exit = (c) => { proc.code = c; };
    guardTerminal(() => { throw new Error("stop failed"); }, proc, () => {});
    try { proc.emit(ev, new Error("x")); } catch { /* the stop error propagates */ }
    assert.ok(proc.code !== undefined, ev);
  }
}
// Node readline reports a lone ESC as { name: "escape", meta: true }; screens drop meta keys, so the
// decoder must hand esc on as a plain key. Alt+letter keeps meta.
{
  const keys: { name: string; meta: boolean }[] = [];
  const h = keyDecoder((k) => keys.push(k));
  h(undefined, { name: "escape", meta: true, ctrl: false, shift: false, sequence: "\x1b" });
  h("a", { name: "a", meta: true, ctrl: false, shift: false, sequence: "\x1ba" });
  assert.deepEqual(keys.map((k) => [k.name, k.meta]), [["escape", false], ["a", true]]);
}
console.log("term ok");
