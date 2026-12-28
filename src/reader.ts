import { askVision, CHECK_PROMPT, CHECK_SCHEMA, fallbackUnits, READ_PROMPT, READ_SCHEMA, type AiRun } from "./ai";
import { confirmPrices } from "./check";
import { cleanName, formatLine, parsePrice, suggestBand } from "./normalise";

export type Orientation = "upright" | "rotated_cw" | "rotated_ccw" | "upside_down";
export interface ReadAnswer {
  is_menu: boolean;
  orientation?: Orientation;
  items?: { item?: unknown; price?: unknown; kind?: unknown }[];
}

export type LineStatus = "confirmed" | "unconfirmed" | "no_price";
export interface Line {
  text: string;
  item: string;
  price: string | null;
  value: number | null;
  kind: "food" | "drink" | "other";
  status: LineStatus;
  ticked: boolean;
}

export interface ReadResult {
  is_menu: boolean;
  /** Clockwise degrees the page must turn the photo to make the text upright; 0 when it already is. */
  turn: 0 | 90 | 180 | 270;
  lines: Line[];
  band: number | null;
  price_list: string;
  price_list_chars: number;
  /** The read ran into the token limit, so the list ends early: the lines shown are real, later ones are missing. */
  truncated: boolean;
}

export interface ReadOutcome {
  result: ReadResult;
  model: string;
  checkModel: string | null;
  inputTokens: number;
  outputTokens: number;
  units: number;
  checkFailed: boolean;
}

export interface Row {
  item: string;
  price: string | null;
  value: number | null;
  kind: "food" | "drink" | "other";
}

/** The read model's items as clean rows; a price that does not parse as rupiah becomes no price. */
export function rowsFrom(items: ReadAnswer["items"]): Row[] {
  return (items ?? []).flatMap((it) => {
    const item = typeof it.item === "string" ? cleanName(it.item) : "";
    if (!item) return [];
    const written = typeof it.price === "string" && it.price.trim() ? it.price.trim() : null;
    const value = written === null ? null : parsePrice(written);
    const kind = it.kind === "drink" || it.kind === "other" ? it.kind : "food";
    return [{ item, price: value === null ? null : written, value, kind } as const];
  });
}

/** Lines with their status; confirmed[i] says the check also saw row i's price. */
export function linesFrom(rows: Row[], confirmed: boolean[]): Line[] {
  return rows.map((r, i) => {
    const status: LineStatus = r.value === null ? "no_price" : confirmed[i] ? "confirmed" : "unconfirmed";
    return {
      text: formatLine(r.item, r.price), item: r.item, price: r.price, value: r.value,
      kind: r.kind, status, ticked: status === "confirmed",
    };
  });
}

export const TURN: Record<Orientation, ReadResult["turn"]> = { upright: 0, rotated_cw: 270, rotated_ccw: 90, upside_down: 180 };

function empty(is_menu: boolean, turn: ReadResult["turn"] = 0): ReadResult {
  return { is_menu, turn, lines: [], band: null, price_list: "", price_list_chars: 0, truncated: false };
}

/**
 * Reads one photo. When the first read reports sideways text and this is not already the retry,
 * it answers with the turn hint alone and spends no check call.
 */
export async function readMenu(
  run: AiRun,
  models: { read: string; check: string },
  imageBase64: string,
  retried: boolean,
): Promise<ReadOutcome> {
  const first = await askVision<ReadAnswer>(run, models.read, imageBase64, READ_PROMPT, READ_SCHEMA);
  let inputTokens = first.inputTokens;
  let outputTokens = first.outputTokens;
  let units = first.units;
  const base = { model: models.read, checkModel: null, checkFailed: false };
  const done = (result: ReadResult, extra: Partial<ReadOutcome> = {}): ReadOutcome => ({
    ...base, result, inputTokens, outputTokens, units, ...extra,
  });

  const answer = first.value;
  if (!answer.is_menu) return done(empty(false));
  const orientation = answer.orientation && answer.orientation in TURN ? answer.orientation : "upright";
  if (!retried && orientation !== "upright") return done(empty(true, TURN[orientation]));

  const rows = rowsFrom(answer.items);

  let confirmed = rows.map(() => false);
  let checkFailed = false;
  let checkModel: string | null = null;
  if (rows.some((r) => r.value !== null)) {
    checkModel = models.check;
    let answered = false;
    try {
      const second = await askVision<{ prices?: unknown }>(run, models.check, imageBase64, CHECK_PROMPT, CHECK_SCHEMA);
      inputTokens += second.inputTokens;
      outputTokens += second.outputTokens;
      units += second.units;
      answered = true;
      if (!Array.isArray(second.value.prices)) throw new Error("check answer has no prices array");
      const listed = second.value.prices.filter((p): p is string => typeof p === "string");
      confirmed = confirmPrices(rows.map((r) => r.value), listed);
    } catch {
      checkFailed = true;
      // An answer already charged its own units; only a call that failed outright is estimated.
      if (!answered) units += fallbackUnits(models.check);
    }
  }

  const lines = linesFrom(rows, confirmed);
  const priceList = lines.filter((l) => l.ticked).map((l) => l.text).join("\n");
  const foodValues = lines.flatMap((l) => (l.kind === "food" && l.value !== null ? [l.value] : []));
  return done(
    { is_menu: true, turn: 0, lines, band: suggestBand(foodValues), price_list: priceList, price_list_chars: priceList.length, truncated: first.truncated },
    { checkModel, checkFailed },
  );
}
