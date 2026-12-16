import assert from "node:assert/strict";
import { ApiError } from "../src/api";
import type { Lineup } from "../src/domain/types";
import { SessionService } from "../src/session";
import { S } from "../src/strings";
import { FakeApi } from "./support/fakeApi";
import { P } from "./support/fixtures";

const L: Lineup = [P.roman, P.buko, P.laco, P.peter];

{ // start sends slot positions, returns ids for new players
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const r = await svc.start([P.roman, { name: "Zoe" }, P.laco, P.peter]);
  assert.equal(r.id, 300);
  assert.equal(r.lineup[1].name, "Zoe");
  assert.ok(r.lineup[1].id! >= 100);
  assert.deepEqual(api.calls[0], {
    call: "POST /sessions",
    body: {
      team1: [
        { name: "Roman", position: "defence" },
        { name: "Zoe", position: "attack" },
      ],
      team2: [
        { name: "Laco", position: "attack" },
        { name: "Peter", position: "defence" },
      ],
    },
  });
}
{ // start: timeout after commit → finds own session, no second POST
  const api = new FakeApi();
  api.commitThenFail = (c) => (c === "POST /sessions" ? new ApiError("timeout", "t") : null);
  const r = await new SessionService(api, api.now).start(L);
  assert.equal(r.id, 300);
  assert.equal(api.calls.filter((c) => c.call === "POST /sessions").length, 1);
  assert.ok(api.calls.some((c) => c.call === "GET /sessions?limit=20"));
}
{ // start: timeout without commit → rethrows timeout
  const api = new FakeApi();
  api.failWith = (c) => (c === "POST /sessions" ? new ApiError("timeout", "t") : null);
  await assert.rejects(new SessionService(api, api.now).start(L), (e: any) => e.kind === "timeout");
}
{ // start: after a retryable failure the next start looks before posting
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  api.commitThenFail = (c) => (c === "POST /sessions" ? new ApiError("network", "n") : null);
  api.failWith = (c) => (c === "GET /sessions?limit=20" ? new ApiError("network", "n") : null);
  await assert.rejects(svc.start(L), (e: any) => e.kind === "network"); // committed, lookup failed
  api.failWith = () => null;
  api.commitThenFail = () => null;
  const r = await svc.start(L);
  assert.equal(r.id, 300);
  assert.equal(api.calls.filter((c) => c.call === "POST /sessions").length, 1);
}
{ // start: a stale or foreign ongoing session is not adopted
  const api = new FakeApi();
  api.commitThenFail = (c) => (c === "POST /sessions" ? new ApiError("timeout", "t") : null);
  api.now = () => new Date(2026, 11, 16, 9, 0, 0);
  const svc = new SessionService(api, () => new Date(2026, 11, 16, 9, 30, 0));
  await assert.rejects(svc.start(L), (e: any) => e.kind === "timeout");
}
{ // recordMatch winner derivation
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const { id } = await svc.start(L);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: true, matchId: 900 });
  await svc.recordMatch(id, L, 9, 9, new Set([900]));
  const posts = api.calls.filter((c) => c.call === `POST /sessions/${id}/matches`).map((c) => c.body as any);
  assert.equal(posts[0].winner, 1);
  assert.equal(posts[1].winner, null);
}
{ // timeout after commit → found by GET, Saved, no duplicate
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const { id } = await svc.start(L);
  api.commitThenFail = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  const o = await svc.recordMatch(id, L, 10, 8, new Set());
  assert.equal(o.ok, true);
  assert.equal((await api.session(id)).matches.length, 1);
}
{ // timeout without commit → retryable failure; retry with checkFirst looks before POSTing
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const { id } = await svc.start(L);
  api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: false, message: S.saveFailed, retryable: true });
  api.failWith = () => null;
  api.calls.length = 0;
  assert.equal((await svc.recordMatch(id, L, 10, 8, new Set(), true)).ok, true);
  assert.deepEqual(
    api.calls.map((c) => c.call),
    [`GET /sessions/${id}`, `POST /sessions/${id}/matches`],
  );
}
{ // checkFirst finds the committed match: no POST
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const { id } = await svc.start(L);
  await svc.recordMatch(id, L, 10, 8, new Set()); // committed as match 900
  api.calls.length = 0;
  const o = await svc.recordMatch(id, L, 10, 8, new Set(), true);
  assert.equal(o.ok, true);
  assert.deepEqual(api.calls.map((c) => c.call), [`GET /sessions/${id}`]);
}
{ // F5: 400 → not retryable, server message (userMessage)
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const { id } = await svc.start(L);
  api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("badRequest", "Bad score", 400) : null);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: false, message: "Bad score", retryable: false });
}
{ // F5: 401 → not retryable, key message; 500 → retryable S.saveFailed
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const { id } = await svc.start(L);
  api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("unauthorized", "nope", 401) : null);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: false, message: S.keyRejected, retryable: false });
  api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("server", "x", 500) : null);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: false, message: S.saveFailed, retryable: true });
}
{ // setLineup + end
  const api = new FakeApi();
  const svc = new SessionService(api, api.now);
  const { id } = await svc.start(L);
  assert.deepEqual(await svc.setLineup(id, [P.buko, P.roman, P.peter, P.laco]), [P.buko, P.roman, P.peter, P.laco]);
  assert.equal(api.calls.at(-1)!.call, `PUT /sessions/${id}/lineup`);
  assert.equal((await svc.end(id)).duration, "10m00s");
  assert.equal(api.calls.at(-1)!.call, `PATCH /sessions/${id}`);
}
{ // FakeApi: unknown session, hold
  const api = new FakeApi();
  await assert.rejects(api.session(1), (e: any) => e.kind === "notFound" && e.message === "Session #1 not found.");
  const release = api.hold("GET /players");
  let done = false;
  const p = api.players().then(() => (done = true));
  await Promise.resolve();
  assert.equal(done, false);
  release();
  await p;
  assert.equal(done, true);
}

console.log("session ok");
