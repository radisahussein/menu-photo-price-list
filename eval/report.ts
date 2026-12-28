import { readFileSync, writeFileSync } from "node:fs";
import { LOCAL_MODELS, OCR_CHECK, WORKERS_MODELS } from "./models";
import {
  add, exactRight, pct, pickCheck, pickLive, scorePhoto, zero,
  type CheckCall, type CheckMode, type CheckOption, type Counts, type Photo, type ReadCall,
} from "./score";
import { dir as evalDir, loadCall, readPhotos } from "./store";


export interface ModelReport {
  model: string;
  local: boolean;
  photos: number;
  /** Counts with no check: every priced line ticked. */
  none: Counts;
  byTag: Record<string, Counts>;
  /** Counts when another model's prices-only read decides the ticks, per check model. */
  withCheck: Record<string, Counts>;
  /** Units for one upright menu photo (read, plus the check when given): non-menus cost about half as much, so they are left out. */
  menuUnits: { none: number; withCheck: Record<string, number> };
  /** Checks left out of withCheck, each with the upright menu photos it has no saved answer for. */
  missingChecks: Record<string, string[]>;
}

function sum(photos: Photo[], f: (p: Photo) => Counts): Counts {
  return photos.reduce((acc, p) => add(acc, f(p)), zero());
}

export interface LengthRow {
  model: string;
  photo: string;
  /** Lines printed on the menu (labelled items, or the counted lines when not all are labelled). */
  lines: number;
  returned: number;
  outputTokens: number;
  units: number;
  error: string | null;
  truncated: boolean;
}

/** Every tag a photo carries, in the order first seen. */
export const tagsOf = (photos: Photo[]) => [...new Set(photos.flatMap((p) => p.tags))];

export function build(photos: Photo[], load = loadCall) {
  const TAGS = tagsOf(photos);
  const all = [...WORKERS_MODELS, ...LOCAL_MODELS];
  const reads = (m: string) => photos.flatMap((photo) => {
    const read = load<ReadCall["answer"]>(m, photo.id, "read") as ReadCall | undefined;
    return read ? [{ photo, read }] : [];
  });
  const checkOf = (m: string, id: string) => load<CheckCall["answer"]>(m, id, "check") as CheckCall | undefined;

  const models: ModelReport[] = [];
  for (const model of all) {
    const have = reads(model);
    if (have.length === 0) continue;
    const ps = have.map((h) => h.photo);
    const readOf = (p: Photo) => have.find((h) => h.photo.id === p.id)!.read;
    const run = (mode: CheckMode, check?: string) => (p: Photo) =>
      scorePhoto({ photo: p, read: readOf(p), check: check ? checkOf(check, p.id) : undefined }, mode);
    const byTag: Record<string, Counts> = {};
    for (const tag of TAGS) {
      const sel = ps.filter((p) => p.tags.includes(tag));
      if (sel.length) byTag[tag] = sum(sel, run("none"));
    }
    const menus = ps.filter((p) => p.is_menu && p.turn === 0);
    const perMenu = (mode: CheckMode, check?: string) =>
      menus.length ? menus.reduce((n, p) => n + run(mode, check)(p).units, 0) / menus.length : 0;
    const withCheck: Record<string, Counts> = {};
    const menuUnits: ModelReport["menuUnits"] = { none: perMenu("none"), withCheck: {} };
    const missingChecks: Record<string, string[]> = {};
    for (const check of [...WORKERS_MODELS, OCR_CHECK]) {
      if (check === model) continue;
      const lacking = menus.filter((p) => !checkOf(check, p.id)).map((p) => p.id);
      if (menus.length === 0 || lacking.length > 0) { missingChecks[check] = lacking; continue; }
      withCheck[check] = sum(ps, run("second_read", check));
      menuUnits.withCheck[check] = perMenu("second_read", check);
    }
    models.push({ model, local: LOCAL_MODELS.includes(model), photos: ps.length, none: sum(ps, run("none")), byTag, withCheck, menuUnits, missingChecks });
  }

  // Live choice: only Workers AI models can serve the Worker, and only ones scored on every photo.
  const full = Math.max(0, ...models.map((m) => m.photos));
  const candidates = models.filter((m) => !m.local && m.photos === full).map((m) => {
    const options: CheckOption[] = Object.entries(m.withCheck).filter(([check]) => check !== OCR_CHECK).map(([check, c]) => ({
      check,
      keptCorrectPct: pct(c.tickedRight, m.none.right),
      wrongLetThrough: c.wrong,
      units: m.menuUnits.withCheck[check] - m.menuUnits.none,
    }));
    const check = pickCheck(options);
    const readUnits = m.menuUnits.none;
    return { model: m.model, exact: exactRight(m.none) ?? 0, unitsPerPhoto: readUnits + (check?.units ?? 0), check, options };
  });
  const lengths: LengthRow[] = models.flatMap((m) =>
    photos.flatMap((photo) => {
      const read = load<ReadCall["answer"]>(m.model, photo.id, "read") as ReadCall | undefined;
      const lines = Math.max(photo.items.length, photo.lines ?? 0);
      if (!read || !photo.is_menu || photo.turn !== 0 || lines === 0) return [];
      const items = (read.answer as { items?: unknown[] } | undefined)?.items;
      return [{ model: m.model, photo: photo.id, lines, returned: Array.isArray(items) ? items.length : 0, outputTokens: read.outputTokens, units: read.units, error: read.error ?? null, truncated: read.truncated === true }];
    }),
  );
  const live = pickLive(candidates, 2, photoCostLimit());
  const chosen = candidates.find((c) => c.model === live?.model);
  const leftOut = WORKERS_MODELS.filter((m) => !candidates.some((c) => c.model === m));
  const unscoredChecks = chosen ? WORKERS_MODELS.filter((m) => m !== chosen.model && !chosen.options.some((o) => o.check === m)) : [];
  const rule = chosen?.check?.check ?? null;
  const configured = configuredCheck();
  const liveModel = live && models.find((m) => m.model === live.model);
  const kept = rule === null ? liveModel?.withCheck[configured] : undefined;
  const keptUnits = rule === null ? liveModel?.menuUnits.withCheck[configured] : undefined;
  return {
    tags: TAGS, models, lengths, photos: photos.length, scoredPhotos: full, leftOut,
    live: live && {
      read: live.model, check: rule ?? (kept ? configured : null), keptByChoice: rule === null && kept !== undefined,
      keptNumbers: kept && keptUnits !== undefined ? { tickedRight: kept.tickedRight, right: liveModel!.none.right, wrong: kept.wrong, invented: kept.invented, unitsPerPhoto: keptUnits } : null,
      exact: live.exact, unitsPerPhoto: keptUnits ?? live.unitsPerPhoto, readUnitsPerPhoto: liveModel!.menuUnits.none, unscoredChecks,
    },
  };
}

/** The photos a day the pool must hold: 7 public and 5 Cheap Eats. */
const PHOTOS_A_DAY = 12;
/** The most a menu photo may cost for PHOTOS_A_DAY photos to fit: the last photo starts only while the reserve is free, so the first PHOTOS_A_DAY - 1 must fit in the pool less the reserve. */
const photoCostLimit = () => Math.floor((poolUnits() - reserveUnits()) / (PHOTOS_A_DAY - 1));
const reserveUnits = () => Number(/RESERVE_UNITS = (\d+)/.exec(readFileSync(evalDir + "../src/handler.ts", "utf8"))![1]);
/** Read from the project's wrangler.jsonc, beside the eval folder (which --src names), when a scoreboard is built. */
const poolUnits = () => Number(/"POOL_UNITS":\s*"(\d+)"/.exec(readFileSync(evalDir + "../wrangler.jsonc", "utf8"))![1]);

/** The check the Worker runs, from the same wrangler.jsonc as the pool. */
const configuredCheck = () => /"CHECK_MODEL":\s*"([^"]+)"/.exec(readFileSync(evalDir + "../wrangler.jsonc", "utf8"))![1];

const short = (m: string) => m.replace(/^@cf\/[^/]+\//, "");
const f = (n: number | null) => (n === null ? "n/a" : `${n}%`);

export function markdown(r: ReturnType<typeof build>): string {
  const lines = [
    "# Scoreboard",
    "",
    `${r.scoredPhotos} of ${r.photos} test photos scored. These are this test set's measurements, not a benchmark.`,
    "Prices right: labelled prices the model read exactly, upright menus only. Wrong ticked: prices left ticked that are not the label's. Invented: ticked prices where none is written.",
    "",
    "## Without a check",
    "",
    "| Model | Photos | Prices right | Found items | Wrong ticked | Invented | Not-a-menu wrong | Failed reads | Turn hint right | Units per menu photo | Seconds per photo |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const m of r.models) {
    const c = m.none;
    lines.push(`| ${short(m.model)}${m.local ? " (local)" : ""} | ${m.photos} | ${c.right}/${c.priced} (${f(exactRight(c))}) | ${c.found}/${c.labelled} | ${c.wrong} | ${c.invented} | ${c.notMenuFalse}/${c.notMenu} | ${c.failed}/${m.photos} | ${c.turnRight}/${c.sideways} | ${m.local ? "n/a (local)" : m.menuUnits.none.toFixed(1)} | ${(c.seconds / c.calls).toFixed(1)} |`);
  }
  lines.push("", "## With the second read", "", "| Read model | Check model | Correct kept | Wrong ticked | Invented | Units per menu photo |", "|---|---|---|---|---|---|");
  for (const m of r.models) {
    for (const [check, c] of Object.entries(m.withCheck)) {
      lines.push(`| ${short(m.model)} | ${short(check)} | ${c.tickedRight}/${m.none.right} (${f(pct(c.tickedRight, m.none.right))}) | ${c.wrong} | ${c.invented} | ${m.local ? "n/a (local read)" : m.menuUnits.withCheck[check].toFixed(1)} |`);
    }
  }
  const gapLines: string[] = [];
  for (const m of r.models) {
    const gaps = Object.entries(m.missingChecks).filter(([, ids]) => ids.length > 0);
    if (gaps.length) gapLines.push(`- ${short(m.model)}: ${gaps.map(([check, ids]) => `${short(check)} lacks ${ids.join(", ")}`).join("; ")}`);
  }
  if (gapLines.length) lines.push("", "Checks left out of this table for lack of a saved answer on every upright menu photo:", "", ...gapLines);
  lines.push("", "Units were measured at a 1,500-token read limit, except Gemma 4's two longest menus, read again at 3,000; other reads that limit cut off cost more than shown (see Menu length).");
  lines.push("", "## Prices right by photo tag (no check)", "", `| Model | ${r.tags.join(" | ")} |`, `|---|${r.tags.map(() => "---").join("|")}|`);
  for (const m of r.models) {
    lines.push(`| ${short(m.model)} | ${r.tags.map((t) => (m.byTag[t] ? (m.byTag[t].priced ? `${m.byTag[t].right}/${m.byTag[t].priced}` : m.byTag[t].notMenu ? `${m.byTag[t].notMenuFalse}/${m.byTag[t].notMenu} wrong` : m.byTag[t].sideways ? `${m.byTag[t].turnRight}/${m.byTag[t].sideways} turned` : `${m.byTag[t].invented} invented`) : "–")).join(" | ")} |`);
  }
  lines.push("", "## Menu length", "", "Output tokens a read wrote per menu line it returned, on complete reads of menus with at least 10 lines. A read the token limit cut off is marked cut off: it kept only the lines it had finished, so its returned count is the most that limit holds. A failed read returned nothing usable.", "", "| Model | Menu | Lines | Returned | Output tokens | Tokens per line | Units | Result |", "|---|---|---|---|---|---|---|---|");
  for (const l of r.lengths) {
    lines.push(`| ${short(l.model)} | ${l.photo} | ${l.lines} | ${l.returned} | ${l.outputTokens} | ${l.returned >= 10 && !l.truncated ? (l.outputTokens / l.returned).toFixed(1) : "–"} | ${LOCAL_MODELS.includes(l.model) ? "n/a (local)" : l.units} | ${l.error ? "failed: " + l.error.slice(0, 40) : l.truncated ? "cut off" : "ok"} |`);
  }
  lines.push("", "## Live choice", "", r.live
    ? `Read with ${short(r.live.read)}${r.live.keptByChoice ? `, check with ${short(r.live.check!)}, kept by choice because no check keeps 80% of the correct prices${r.live.keptNumbers ? ` (it keeps ${r.live.keptNumbers.tickedRight}/${r.live.keptNumbers.right} correct prices, leaves ${r.live.keptNumbers.wrong} wrong ticked, costs ${r.live.keptNumbers.unitsPerPhoto.toFixed(1)} units a menu photo)` : ""}` : r.live.check ? `, check with ${short(r.live.check)}` : r.live.unscoredChecks.length ? `, no check chosen yet (not scored on every upright menu: ${r.live.unscoredChecks.map(short).join(", ")})` : ", no check qualifies"}: ${r.live.exact}% of prices right, about ${r.live.unitsPerPhoto.toFixed(1)} units a menu photo${r.live.check ? ` (the read alone is ${r.live.readUnitsPerPhoto.toFixed(1)})` : ""}. Rule: among models that cost at most ${photoCostLimit()} units a menu photo (the ${poolUnits()}-unit pool less the ${reserveUnits()}-unit reserve, over ${PHOTOS_A_DAY} photos), the cheapest within 2 points of the best prices-right score, then the check that lets through the fewest wrong prices among those keeping at least 80% of the correct ones.${r.leftOut.length ? ` Left out for not being scored on every photo: ${r.leftOut.map(short).join(", ")}.` : ""}`
    : `Not yet: no Workers AI model scored on every photo costs at most ${photoCostLimit()} units a menu photo.`);
  return lines.join("\n") + "\n";
}

export function report(dir: string) {
  const r = build(readPhotos());
  writeFileSync(dir + "results.json", JSON.stringify(r, null, 1) + "\n");
  writeFileSync(dir + "SCOREBOARD.md", markdown(r));
  console.log(markdown(r));
}
