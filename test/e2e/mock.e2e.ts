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
  rng: Math.random,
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
const score = async (a: string, b: string) => {
  await app.onKey(key("m"));
  for (const ch of a) await app.onKey(key(ch));
  await app.onKey(K.tab);
  for (const ch of b) await app.onKey(key(ch));
  await app.onKey(K.enter);
};

// Home → Start session → Picker
await app.navigate("home");
await app.onKey(K.enter);
await settle();
assert.equal(app.view, "picker");
assert.ok(text(app).includes("Buko"));
await app.onKey(key("l"));
assert.deepEqual(
  app.draft.slots.map((p) => p?.id),
  [2, 5, 8, 7],
); // fixture session 274: Roman,Buko vs Peter,Laco
await app.onKey(K.enter);
await settle();
await (app.screens.teams as unknown as { chanceReady: Promise<void> }).chanceReady;
assert.ok(/\d+ %/.test(text(app))); // live predict from the mock

// Session QR
await app.onKey(key("o"));
const qr = app.screens.qr as unknown as { payload: string; files: { png: string; svg: string } };
assert.equal(qr.payload, "tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=7:Peter");
assert.ok(existsSync(qr.files.png));
assert.ok(existsSync(qr.files.svg));
await app.onKey(K.esc);

// Start session → Live → record 10:8
await app.onKey(K.enter);
await settle();
assert.equal(app.view, "live");
const id = app.live!.sessionId;
await score("10", "8");
await settle();
assert.equal(app.status, S.matchSaved(1));
let d = await api.session(id);
assert.equal(d.matches.length, 1);
assert.deepEqual([d.matches[0].score?.team1, d.matches[0].score?.team2, d.matches[0].winner], [10, 8, 1]);

// switch roles → server lineup positions follow
await app.onKey(key("w"));
await settle();
d = await api.session(id);
assert.equal(d.session.lineup.team1.find((p) => p.name === "Buko")!.position, "defence");

// double-save guard: commit then hold the response 3 s, client timeout 1 s
await post("/_mock/fault", { mode: "commitThenTimeout", path: "/sessions/*/matches", times: 1, delay_ms: 3000 });
await score("7", "10");
await settle();
assert.equal(app.status, S.matchSaved(2));
d = await api.session(id);
assert.equal(d.matches.length, 2); // no duplicate

// end
await app.onKey(key("e"));
await app.onKey(key("y"));
await settle();
assert.equal(app.view, "home");
assert.ok(app.status.startsWith("Session ended"));
d = await api.session(id);
assert.notEqual(d.session.duration, "Ongoing");
console.log("e2e ok");
