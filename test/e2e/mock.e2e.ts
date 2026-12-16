import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { TftimerApi } from "../../src/api";
import { SessionService } from "../../src/session";
import { S } from "../../src/strings";
import { K, StubTerm, key, makeApp, text } from "../support/term";
import type { FakeApi } from "../support/fakeApi";

// Guard first: never talk to anything but a local mock server.
let url: URL;
try {
  url = new URL(process.env.TFTIMER_E2E_SERVER ?? "");
} catch {
  console.error("e2e needs TFTIMER_E2E_SERVER (a localhost URL)");
  process.exit(1);
}
if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
  console.error("e2e refuses non-local servers");
  process.exit(1);
}
const apiKey = process.env.TFTIMER_E2E_KEY;
if (!apiKey) {
  console.error("e2e needs TFTIMER_E2E_KEY (mock user key)");
  process.exit(1);
}

// only /_mock/* control endpoints
const post = (path: string, body: unknown) => fetch(new URL(path, url), { method: "POST", body: JSON.stringify(body) });
await post("/_mock/reset", {});

const server = url.origin;
const api = new TftimerApi({ server, apiKey, timeoutMs: 1000 });
const term = new StubTerm();
term.rows = 60;
term.cols = 120;
const { app } = makeApp({
  api: api as unknown as FakeApi,
  term,
  session: new SessionService(api, () => new Date()),
  now: () => new Date(),
});

const settle = async () => {
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => setTimeout(r, 25));
    if (!app.loading) {
      await new Promise((r) => setTimeout(r, 25));
      if (!app.loading) return;
    }
  }
  throw new Error("settle timeout");
};
const home = () => app.home;
const press = async (...names: string[]) => {
  for (const n of names) await app.onKey(n === "\r" ? K.enter : n === "\x1b" ? K.esc : n === "\t" ? K.tab : key(n));
};
const typeStr = async (s: string) => {
  for (const ch of s) await app.onKey(key(ch.toLowerCase(), { seq: ch }));
};
const score = async (a: string, b: string) => {
  await press("r");
  await typeStr(a);
  await press("\t");
  await typeStr(b);
  await press("\r");
};
const pick = async (name: string, slotKey: string) => {
  await press("/");
  await typeStr(name);
  await press("\r");
  const idx = home().table.rows().findIndex((p) => p.name === name);
  assert.ok(idx >= 0, `${name} not in table`);
  for (let i = 0; i < idx; i++) await press("j");
  await press(slotKey, "\x1b");
};

// 1. Tabbed home, no ongoing session in the fixtures
await app.home.enter();
await settle();
assert.equal(home().tab, 0);
assert.equal(home().live.active, false);
assert.ok(text(app).includes("1 New session"));
assert.ok(text(app).includes("Buko"));

// 2. Shared selection
await pick("Roman", "a");
await pick("Buko", "s");
await pick("Laco", "d");
await pick("Peter", "f");
assert.deepEqual(
  app.draft.slots.map((p) => p?.id),
  [2, 5, 8, 7],
);

// 3. QR tabs
await press("2", "\r");
assert.equal(home().qr.session.payload, "tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=7:Peter");
assert.ok(existsSync(home().qr.session.files!.png));
assert.ok(existsSync(home().qr.session.files!.svg));
assert.ok(text(app).includes("TFTIMER SESSION"));
await press("\x1b");
await press("3", "\r");
assert.equal(home().qr.red.payload, 'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}');
assert.ok(text(app).includes("TFTIMER TEAM"));
await press("\x1b");

// 4. Start a session → Live
await press("1", "\r");
await settle();
assert.ok(home().live.active);
assert.ok(text(app).includes("1 Live session"));
const id = home().live.state!.detail.session.id;

// 5. Record 10 : 8
await score("10", "8");
await settle();
assert.equal(app.status, S.matchSaved(1));
let d = await api.session(id);
assert.equal(d.matches.length, 1);
assert.deepEqual([d.matches[0].score?.team1, d.matches[0].score?.team2, d.matches[0].winner], [10, 8, 1]);
assert.equal(home().live.state!.deltas.size, 4);

// 6. Double-save guard: commit then hold the response 3 s, client timeout 1 s
await post("/_mock/fault", { mode: "commitThenTimeout", path: "/sessions/*/matches", times: 1, delay_ms: 3000 });
await score("7", "10");
await settle();
assert.equal(app.status, S.matchSaved(2));
d = await api.session(id);
assert.equal(d.matches.length, 2); // no duplicate

// 7. Anonymous second app sees the same live session, cannot record
const anon = new TftimerApi({ server, timeoutMs: 1000 });
const anonTerm = new StubTerm();
anonTerm.rows = 60;
anonTerm.cols = 120;
const { app: app2 } = makeApp({
  api: anon as unknown as FakeApi,
  term: anonTerm,
  session: new SessionService(anon, () => new Date()),
  now: () => new Date(),
});
const settle2 = async () => {
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => setTimeout(r, 25));
    if (!app2.loading) {
      await new Promise((r) => setTimeout(r, 25));
      if (!app2.loading) return;
    }
  }
  throw new Error("settle timeout");
};
await app2.home.enter();
await settle2();
assert.ok(app2.home.live.active);
assert.equal(app2.home.live.state!.detail.session.id, id);
await app2.onKey(key("r"));
assert.equal(app2.status, S.keyNeeded);

// 8. First app refreshes
await press("u");
await settle();
assert.ok(home().live.active);
assert.equal(home().live.state!.detail.matches.length, 2);

// 9. End the session
await press("e", "y");
await settle();
assert.equal(home().live.active, false);
assert.ok(app.status.startsWith("Session ended"));
d = await api.session(id);
assert.notEqual(d.session.duration, "Ongoing");

// 10. Anonymous app notices the end
await app2.onKey(key("u"));
await settle2();
assert.equal(app2.home.live.active, false);
assert.equal(app2.status, S.liveEnded);
console.log("e2e ok");
