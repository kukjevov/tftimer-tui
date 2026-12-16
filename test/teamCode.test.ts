import assert from "node:assert/strict";
import { encodeTeamCode, parseTeamCode, teamCodeOf } from "../src/domain/teamCode";

const roman = { id: 2, name: "Roman" };
const buko = { id: 5, name: "Buko" };

{
  assert.equal(
    encodeTeamCode({ defense: roman, attack: buko }),
    'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}',
  );
}

{
  assert.deepEqual(
    parseTeamCode('  tftimer-team:1:{"p":[{"id":5,"n":"Buko","r":"A"},{"id":2,"n":"Roman","r":"D"}]}\n'),
    { defense: roman, attack: buko },
  );
}

{
  for (const raw of [
    "tft_abc",
    "https://tftimer.win",
    'tftimer-team:2:{"p":[]}',
    "tftimer-team:1:not json",
    'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"}]}',
    'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"D"}]}',
    'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":2,"n":"Roman","r":"A"}]}',
    'tftimer-team:1:{"p":[{"id":"2","n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}',
    'tftimer-team:1:{"p":[{"id":2,"n":" ","r":"D"},{"id":5,"n":"Buko","r":"A"}]}',
    'tftimer-team:1:{"p":[{"id":0,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}',
  ]) {
    assert.equal(parseTeamCode(raw), null, raw);
  }
}

{
  const long = { defense: { id: 9, name: "Ľubomír Šťastný" }, attack: { id: 10, name: "x".repeat(50) } };
  assert.deepEqual(parseTeamCode(encodeTeamCode(long)), long);
}

{
  // extra: escaping and UTF-8 names (Review Focus 1)
  assert.equal(
    encodeTeamCode({ defense: { id: 3, name: 'Ro"man ⚽' }, attack: buko }),
    'tftimer-team:1:{"p":[{"id":3,"n":"Ro\\"man ⚽","r":"D"},{"id":5,"n":"Buko","r":"A"}]}',
  );
}

{
  const peter = { id: 7, name: "Peter" };
  const noro = { id: 11, name: "Noro" };
  assert.deepEqual(teamCodeOf([roman, buko, peter, noro], "blue"), { defense: noro, attack: peter });
  assert.deepEqual(teamCodeOf([roman, buko, peter, noro], "red"), { defense: roman, attack: buko });
  assert.equal(teamCodeOf([{ name: "New" }, buko, roman, roman], "red"), null);
}

console.log("teamCode ok");
