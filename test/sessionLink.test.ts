import assert from "node:assert/strict";
import { encodeSessionLink, parseSessionLink, sessionLinkOf } from "../src/domain/sessionLink";

const p = (id: number, name: string) => ({ id, name });
const full = "tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=3:Peter";

{
  const l = parseSessionLink(full)!;
  assert.deepEqual(
    l.map((s) => s?.id),
    [2, 5, 8, 3],
  );
  assert.deepEqual(
    l.map((s) => s?.name),
    ["Roman", "Buko", "Laco", "Peter"],
  );
}

{
  assert.equal(encodeSessionLink([p(2, "Roman"), p(5, "Buko"), p(8, "Laco"), p(3, "Peter")]), full);
}

{
  assert.equal(encodeSessionLink([p(2, "Roman K"), null, null, null]), "tftimer://app/new-session?v=1&rd=2:Roman%20K");
}

{
  const slots = [p(2, "Roman K"), p(5, "a:b"), null, p(3, "Peter")];
  const enc = encodeSessionLink(slots);
  assert.ok(enc.startsWith("tftimer://app/new-session?v=1&"));
  assert.ok(!enc.includes("ba="));
  const l = parseSessionLink(enc)!;
  assert.equal(l.length, 4);
  assert.equal(l[0]!.name, "Roman K");
  assert.equal(l[1]!.name, "a:b");
  assert.equal(l[2], null);
  assert.equal(l[3]!.id, 3);
}

{
  assert.equal(parseSessionLink("/new-session?v=1&rd=2:a:b")![0]!.name, "a:b");
}

{
  assert.equal(parseSessionLink("  TFTIMER://APP/new-session?v=1&rd=2:Roman \n")![0]!.id, 2);
}

{
  const l = parseSessionLink("/new-session?v=1&rd=2:Roman")!;
  assert.equal(l[0]!.id, 2);
  assert.ok(l.slice(1).every((s) => s === null));
}

{
  for (const raw of [
    "tftimer://app/new-session?v=2&rd=2:R",
    "tftimer://app/new-session?rd=2:R",
    "tftimer://other/new-session?v=1&rd=2:R",
    "tftimer://app/other?v=1&rd=2:R",
    "/other?v=1&rd=2:R",
    "https://app/new-session?v=1&rd=2:R",
    "tftimer://app/new-session?v=1",
    "garbage",
    "//app/new-session?v=1&rd=2:R",
  ]) {
    assert.equal(parseSessionLink(raw), null, raw);
  }
}

{
  assert.equal(parseSessionLink("/new-session?v=1&rd=x:Roman"), null);
  assert.equal(parseSessionLink("/new-session?v=1&rd=0:Roman"), null);
  assert.equal(parseSessionLink("/new-session?v=1&rd=-1:Roman"), null);
  assert.equal(parseSessionLink("/new-session?v=1&rd=2:"), null);
  assert.equal(parseSessionLink("/new-session?v=1&rd=2:%20"), null);
  assert.equal(parseSessionLink("/new-session?v=1&rd=2"), null);
  const l = parseSessionLink("/new-session?v=1&rd=x:Roman&ra=5:Buko")!;
  assert.equal(l[0], null);
  assert.equal(l[1]!.id, 5);
}

{
  // extra: Dart int.tryParse forms (sign, hex, surrounding spaces) and last-wins duplicates
  assert.equal(parseSessionLink("/new-session?v=1&rd=+2:Roman")![0]!.id, 2);
  assert.equal(parseSessionLink("/new-session?v=1&rd=0x10:Roman")![0]!.id, 16);
  assert.equal(parseSessionLink("/new-session?v=1&rd=%202:Roman")![0]!.id, 2);
  assert.equal(parseSessionLink("/new-session?v=1&rd=2:Roman&rd=5:Buko")![0]!.id, 5);
}

{
  // extra: UTF-8 and special characters (Review Focus 1)
  assert.equal(
    encodeSessionLink([p(9, "Ľubomír"), p(4, "a&b+c"), p(6, "O'Neil (x)!"), null]),
    "tftimer://app/new-session?v=1&rd=9:%C4%BDubom%C3%ADr&ra=4:a%26b%2Bc&ba=6:O'Neil%20(x)!",
  );
  assert.equal(parseSessionLink(encodeSessionLink([null, p(4, "a&b+c"), null, null]))![1]!.name, "a&b+c");
}

{
  assert.equal(sessionLinkOf([p(2, "Roman"), { name: "Zoe" }, null, null]), null);
  assert.equal(sessionLinkOf([null, null, null, null]), null);
  assert.equal(
    sessionLinkOf([p(2, "Roman"), null, null, p(3, "Peter")]),
    "tftimer://app/new-session?v=1&rd=2:Roman&bd=3:Peter",
  );
}

console.log("sessionLink ok");
