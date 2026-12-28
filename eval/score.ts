import { confirmPrices } from "../src/check";
import { parsePrice } from "../src/normalise";
import { rowsFrom, TURN, type ReadAnswer, type Row } from "../src/reader";

export interface LabelItem { item: string; price: string | null; kind: "food" | "drink" | "other" }
export interface Photo {
  id: string;
  file: string;
  source: { kind: "commons"; commons: string } | { kind: "owner" };
  is_menu: boolean;
  /** Clockwise degrees the photo must be turned to read upright. */
  turn: 0 | 90 | 180 | 270;
  tags: string[];
  /** Printed lines on a menu whose items are not all labelled; used for length measurement only. */
  lines?: number;
  items: LabelItem[];
}

/** One saved model call: the parsed answer, or why there is none. */
export interface Call<T> {
  answer?: T;
  error?: string;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
  units: number;
  /** The reply was cut off by the token limit and only its complete items were kept. */
  truncated?: boolean;
  /** When the call was made (ISO), so a day's spend can be counted from the saved calls. */
  at?: string;
  /** The model's reply text as received, so scores can be redone without a new call. */
  rawText?: string;
}
export type ReadCall = Call<ReadAnswer>;
export type CheckCall = Call<{ prices?: unknown }>;
export type CheckMode = "none" | "second_read";

export interface Counts {
  /** Labelled prices on upright menus. */
  priced: number;
  /** Labelled items the model's list contains, priced or not. */
  labelled: number;
  found: number;
  /** Model prices equal to the label, before any check. */
  right: number;
  /** Prices left ticked by the check mode. */
  ticked: number;
  tickedRight: number;
  /** Ticked prices that are not the label's. */
  wrong: number;
  /** Ticked prices on an item or photo with no price written. */
  invented: number;
  /** Upright menus the model called not a menu, or answered with no usable JSON. */
  menuMissed: number;
  /** Photos that are not menus, but got a menu answer with items or no usable answer: neither is a right "not a menu". */
  notMenuFalse: number;
  notMenu: number;
  /** Sideways photos, and the ones whose turn the model named right. */
  sideways: number;
  turnRight: number;
  /** Upright menus the model wanted turned. */
  falseTurn: number;
  /** Photos with no usable answer. */
  failed: number;
  units: number;
  seconds: number;
  calls: number;
}

export const zero = (): Counts => ({
  priced: 0, labelled: 0, found: 0, right: 0, ticked: 0, tickedRight: 0, wrong: 0, invented: 0, menuMissed: 0,
  notMenuFalse: 0, notMenu: 0, sideways: 0, turnRight: 0, falseTurn: 0, failed: 0, units: 0, seconds: 0, calls: 0,
});

export function add(a: Counts, b: Counts): Counts {
  const out = zero();
  for (const k of Object.keys(out) as (keyof Counts)[]) out[k] = a[k] + b[k];
  return out;
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Share of matching characters between two strings, by repeated longest common block (Ratcliff/Obershelp, as Python's difflib). */
export function similarity(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const matches = (x: string, y: string): number => {
    let best = 0, bi = 0, bj = 0;
    for (let i = 0; i < x.length; i++) {
      for (let j = 0; j < y.length; j++) {
        let k = 0;
        while (i + k < x.length && j + k < y.length && x[i + k] === y[j + k]) k++;
        if (k > best) { best = k; bi = i; bj = j; }
      }
    }
    if (best === 0) return 0;
    return best + matches(x.slice(0, bi), y.slice(0, bj)) + matches(x.slice(bi + best), y.slice(bj + best));
  };
  return (2 * matches(a, b)) / (a.length + b.length);
}

/**
 * Pairs each labelled item, in board order, with the most similar unused reading.
 * A reading that equals the label's name wins outright; one that only starts with it (a written variant such as
 * "Badan/Buntut" may follow) comes next; otherwise a similarity of 0.6 or more is needed.
 */
export function matchItems(labels: LabelItem[], rows: Row[]): (number | null)[] {
  const used = new Set<number>();
  return labels.map((label) => {
    const want = letters(label.item);
    let best = 0, at: number | null = null;
    rows.forEach((r, i) => {
      if (used.has(i)) return;
      const got = letters(r.item);
      const score = got === want ? 2 : got.startsWith(want) ? 1 + similarity(got, want) / 10 : similarity(got, want);
      if (score > best) { best = score; at = i; }
    });
    if (at === null || best < 0.6) return null;
    used.add(at);
    return at;
  });
}

export interface PhotoInput {
  photo: Photo;
  read?: ReadCall;
  check?: CheckCall;
}

export function scorePhoto({ photo, read, check }: PhotoInput, mode: CheckMode): Counts {
  const c = zero();
  const sideways = photo.turn !== 0;
  if (!photo.is_menu) c.notMenu = 1;
  if (sideways) c.sideways = 1;
  c.calls = 1;
  c.units = (read?.units ?? 0) + (mode === "second_read" ? check?.units ?? 0 : 0);
  c.seconds = (read?.seconds ?? 0) + (mode === "second_read" ? check?.seconds ?? 0 : 0);

  const priced = photo.items.filter((i) => i.price !== null);
  const countPriced = photo.is_menu && !sideways;
  if (countPriced) { c.priced = priced.length; c.labelled = photo.items.length; }

  const answer = read?.answer;
  if (!answer || typeof answer !== "object") {
    c.failed = 1;
    if (!photo.is_menu) c.notMenuFalse = 1;
    if (photo.is_menu && !sideways) c.menuMissed = 1;
    return c;
  }
  if (!photo.is_menu) {
    if (answer.is_menu === true && (answer.items ?? []).length > 0) c.notMenuFalse = 1;
    return c;
  }
  if (answer.is_menu !== true) {
    if (!sideways) c.menuMissed = 1;
    return c;
  }
  const turn = answer.orientation && answer.orientation in TURN ? TURN[answer.orientation] : 0;
  if (sideways) {
    if (turn === photo.turn) c.turnRight = 1;
    return c;
  }
  if (turn !== 0) { c.falseTurn = 1; return c; }

  const rows = rowsFrom(answer.items);
  const listed = Array.isArray(check?.answer?.prices) ? (check!.answer!.prices as unknown[]).filter((p): p is string => typeof p === "string") : [];
  const confirmed = mode === "second_read"
    ? confirmPrices(rows.map((r) => r.value), listed)
    : rows.map((r) => r.value !== null);
  const matched = matchItems(photo.items, rows);
  const claimed = new Set<number>();
  photo.items.forEach((label, k) => {
    const at = matched[k];
    if (at === null) return;
    claimed.add(at);
    c.found++;
    const truth = label.price === null ? null : parsePrice(label.price);
    const row = rows[at];
    if (truth !== null && row.value === truth) c.right++;
    if (row.value !== null && confirmed[at]) {
      c.ticked++;
      if (truth !== null && row.value === truth) c.tickedRight++;
      else { c.wrong++; if (truth === null) c.invented++; }
    }
  });
  // A priced reading that pairs with no label is a price on something the photo does not show.
  rows.forEach((r, i) => {
    if (claimed.has(i) || r.value === null || !confirmed[i]) return;
    c.ticked++; c.wrong++; c.invented++;
  });
  return c;
}

export const pct = (n: number, d: number) => (d === 0 ? null : Math.round((1000 * n) / d) / 10);

/** Share of labelled prices the model read exactly right (no check applied), in percent. */
export const exactRight = (c: Counts) => pct(c.right, c.priced);

export interface Candidate {
  model: string;
  /** Units for one photo: its read plus the check chosen for fewest wrong prices, averaged over scored photos. */
  unitsPerPhoto: number;
  exact: number;
}

/** Only models whose units per menu photo fit maxUnits (the daily pool split over the photos a day) can win; of those, the cheapest within margin points of the best. */
export function pickLive(all: Candidate[], margin = 2, maxUnits = Infinity): Candidate | null {
  const cands = all.filter((c) => c.unitsPerPhoto <= maxUnits);
  if (cands.length === 0) return null;
  const best = Math.max(...cands.map((c) => c.exact));
  const near = cands.filter((c) => c.exact >= best - margin);
  return near.reduce((a, b) => (b.unitsPerPhoto < a.unitsPerPhoto ? b : a));
}

export interface CheckOption {
  check: string;
  /** Correct prices still ticked, as a share of those the read had right. */
  keptCorrectPct: number | null;
  wrongLetThrough: number;
  units: number;
}

/** Among checks that keep at least `keep` percent of the correct prices, the one letting through the fewest wrong ones; the cheaper wins a tie. */
export function pickCheck(options: CheckOption[], keep = 80): CheckOption | null {
  const ok = options.filter((o) => o.keptCorrectPct !== null && o.keptCorrectPct >= keep);
  if (ok.length === 0) return null;
  return ok.reduce((a, b) => (b.wrongLetThrough < a.wrongLetThrough || (b.wrongLetThrough === a.wrongLetThrough && b.units < a.units) ? b : a));
}
