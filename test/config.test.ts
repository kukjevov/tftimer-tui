import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configDir, expandHome, loadConfig, resolveConfigPath } from "../src/config";

{
  const d = mkdtempSync(join(tmpdir(), "tft-cfg-"));
  const env = { HOME: "/h", XDG_CONFIG_HOME: d, XDG_DATA_HOME: "/data" };
  assert.equal(resolveConfigPath(env), join(d, "tftimer-tui", "config.yaml"));
  assert.equal(resolveConfigPath({ ...env, TFTIMER_TUI_CONFIG_FILE: "/x.yaml" }), "/x.yaml");
  assert.equal(resolveConfigPath({ HOME: "/h" }), "/h/.config/tftimer-tui/config.yaml");
  assert.equal(configDir({ HOME: "/h" }), "/h/.config/tftimer-tui");
  assert.deepEqual(loadConfig(env), {
    server: "https://tftimer.win",
    apiKey: undefined,
    qrDir: "/data/tftimer-tui/qr",
    configPath: resolveConfigPath(env),
  });
  assert.equal(loadConfig({ HOME: "/h" }).qrDir, "/h/.local/share/tftimer-tui/qr");

  mkdirSync(join(d, "tftimer-tui"), { recursive: true });
  writeFileSync(resolveConfigPath(env), "# c\nserver: 'http://localhost:8787/'\napi_key: abc123 # k\nqr_dir: ~/qr\n");
  const c = loadConfig(env);
  assert.equal(c.server, "http://localhost:8787"); // trailing slash stripped
  assert.equal(c.apiKey, "abc123"); // inline comment stripped
  assert.equal(c.qrDir, "/h/qr"); // ~ expanded

  const o = loadConfig({
    ...env,
    TFTIMER_SERVER: "http://127.0.0.1:9",
    TFTIMER_API_KEY: "envkey",
    TFTIMER_QR_DIR: "/q",
  });
  assert.deepEqual([o.server, o.apiKey, o.qrDir], ["http://127.0.0.1:9", "envkey", "/q"]);

  assert.equal(expandHome("/abs/~/x", env), "/abs/~/x");
  assert.equal(expandHome("~", env), "/h");

  writeFileSync(resolveConfigPath(env), "api_key: ''\n");
  assert.equal(loadConfig(env).apiKey, undefined); // empty = no key
}
console.log("config ok");
