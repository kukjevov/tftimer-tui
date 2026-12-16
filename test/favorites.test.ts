import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileFavorites } from "../src/favorites";

{
  const p = join(mkdtempSync(join(tmpdir(), "tft-fav-")), "nested", "favorites.json");
  const f = fileFavorites(p);
  assert.deepEqual([...f.ids()], []);
  assert.equal(f.toggle(5), true);
  assert.equal(f.toggle(2), true);
  assert.deepEqual(JSON.parse(readFileSync(p, "utf8")), [5, 2]);
  assert.equal(fileFavorites(p).toggle(5), false);
  assert.deepEqual([...fileFavorites(p).ids()], [2]);
  writeFileSync(p, "{oops");
  assert.deepEqual([...fileFavorites(p).ids()], []); // corrupt file = empty
}
console.log("favorites ok");
