import { build } from "esbuild";
import { existsSync } from "node:fs";

const entries = ["src/tui.ts", "src/action-open-ui.ts"].filter((f) => existsSync(f));

await build({
  entryPoints: entries,
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" },
});
