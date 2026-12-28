import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { slug, WORKERS_MODELS } from "./models";
import type { Call, Photo } from "./score";

/** Photos and labels live here: the folder after --src when given, else this folder. A copy of the bundle run from elsewhere needs --src. */
const srcFlag = process.argv.indexOf("--src");
export const dir = srcFlag > 0 ? process.argv[srcFlag + 1].replace(/\/?$/, "/") : fileURLToPath(new URL("./", import.meta.url));
/** Where saved answers and the run log go: the folder after --out when given, else this folder. */
const outFlag = process.argv.indexOf("--out");
export const out = outFlag > 0 ? process.argv[outFlag + 1].replace(/\/?$/, "/") : dir;
export const readPhotos = (): Photo[] => JSON.parse(readFileSync(dir + "photos.json", "utf8"));
/** Folders holding saved answers: this one, and the --out folder when it is another. */
const roots = out === dir ? [dir] : [dir, out];
export const callPath = (model: string, id: string, kind: "read" | "check") => `${out}runs/${slug(model)}/${id}.${kind}.json`;
const savedAt = (model: string, id: string, kind: "read" | "check") =>
  roots.map((r) => `${r}runs/${slug(model)}/${id}.${kind}.json`).find(existsSync);
export const isSaved = (model: string, id: string, kind: "read" | "check") => savedAt(model, id, kind) !== undefined;
export function loadCall<T>(model: string, id: string, kind: "read" | "check"): Call<T> | undefined {
  const p = savedAt(model, id, kind);
  return p ? (JSON.parse(readFileSync(p, "utf8")) as Call<T>) : undefined;
}

/** Units the saved Workers AI calls spent on a UTC day (YYYY-MM-DD). */
export function spentOn(day: string): number {
  let total = 0;
  for (const model of WORKERS_MODELS) {
    for (const root of roots) {
      const folder = `${root}runs/${slug(model)}`;
      if (!existsSync(folder)) continue;
      for (const f of readdirSync(folder)) {
        const call = JSON.parse(readFileSync(`${folder}/${f}`, "utf8")) as Call<unknown>;
        if (call.at?.startsWith(day)) total += call.units;
      }
    }
  }
  return total;
}
