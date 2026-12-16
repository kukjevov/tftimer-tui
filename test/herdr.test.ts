import assert from "node:assert/strict";
import { buildOpenArgs, parseOpenedPane, refocusCommand } from "../src/herdr";

{
  assert.deepEqual(buildOpenArgs("community.tftimer", true), [
    "plugin",
    "pane",
    "open",
    "--plugin",
    "community.tftimer",
    "--entrypoint",
    "ui",
    "--placement",
    "tab",
    "--focus",
  ]);
  assert.ok(!buildOpenArgs("p", false).includes("--focus"));
}

{
  assert.deepEqual(
    parseOpenedPane(JSON.stringify({ result: { plugin_pane: { pane: { pane_id: "w:p2", tab_id: "w:t3" } } } })),
    { paneId: "w:p2", tabId: "w:t3" },
  );
  assert.deepEqual(parseOpenedPane("garbage"), {});
  assert.deepEqual(parseOpenedPane(""), {});
}

{
  assert.equal(refocusCommand("/bin/herdr", "w:t1"), "sleep 0.3; '/bin/herdr' tab focus 'w:t1'");
  assert.equal(refocusCommand("h", "a'b"), `sleep 0.3; 'h' tab focus 'a'\\''b'`);
}

console.log("herdr ok");
