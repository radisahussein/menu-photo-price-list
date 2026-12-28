// Runs the scoreboard CLI in eval/run.ts: node scripts/eval.mjs read|check <model> | workers | report
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../eval/.bundle.mjs", import.meta.url));
await build({ entryPoints: [fileURLToPath(new URL("../eval/run.ts", import.meta.url))], bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "error" });
const r = spawnSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: "inherit" });
process.exit(r.status ?? 1);
