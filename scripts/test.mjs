import { build } from "esbuild";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const filter = process.argv[2];
// F3: a filter ending in ".test" (or ".test.ts") is an exact file name; otherwise substring.
const matches = (f) => {
  if (!filter) return true;
  if (/\.test(\.ts)?$/.test(filter)) return f === (filter.endsWith(".ts") ? filter : `${filter}.ts`);
  return f.includes(filter);
};
const files = readdirSync("test")
  .filter((f) => f.endsWith(".test.ts") && matches(f))
  .sort();
let failed = 0;
for (const f of files) {
  const name = f.replace(/\.ts$/, "");
  const out = `dist/test/${name}.mjs`;
  await build({
    entryPoints: [`test/${f}`],
    outfile: out,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node18",
    banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" },
    logLevel: "silent",
  }).catch((e) => {
    console.error(e.message);
    failed++;
  });
  const r = spawnSync(process.execPath, [out], { stdio: "inherit" });
  if (r.status === 0) console.log(`PASS ${f}`);
  else {
    console.log(`FAIL ${f}`);
    failed++;
  }
}
if (!files.length) console.log("no tests found");
process.exit(failed ? 1 : 0);
