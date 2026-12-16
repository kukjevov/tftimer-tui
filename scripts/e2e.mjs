// End-to-end smoke against the mobile mock server (NOT part of `npm test`).
// Required env: TFTIMER_E2E_SERVER (localhost/127.0.0.1 only), TFTIMER_E2E_KEY.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";

try {
  const h = new URL(process.env.TFTIMER_E2E_SERVER ?? "").hostname;
  if (!["localhost", "127.0.0.1"].includes(h)) {
    console.error("e2e refuses non-local servers");
    process.exit(1);
  }
} catch {
  // missing/invalid URL is reported below
}
const missing = ["TFTIMER_E2E_SERVER", "TFTIMER_E2E_KEY"].filter((n) => !process.env[n]);
if (missing.length) {
  console.error(`e2e: missing required env: ${missing.join(", ")}`);
  console.error("usage: TFTIMER_E2E_SERVER=http://localhost:8787 TFTIMER_E2E_KEY=$TFT_MOCK_USER_KEY npm run e2e");
  process.exit(2);
}
const out = "dist/test/mock.e2e.mjs";
await build({
  entryPoints: ["test/e2e/mock.e2e.ts"],
  outfile: out,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" },
  logLevel: "silent",
});
const r = spawnSync(process.execPath, [out], { stdio: "inherit" });
process.exit(r.status ?? 1);
