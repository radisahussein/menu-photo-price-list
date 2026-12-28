/** Rupiah value of a price as written, or null when it is not a price. */
export function parsePrice(written: string): number | null {
  let s = written.toLowerCase().replace(/\s+/g, "");
  s = s.replace(/^(rp|idr)\.?/, "").replace(/,?-+$/, "");
  const suffix = /(ribu|rb|k)$/.exec(s);
  if (suffix) s = s.slice(0, -suffix[0].length);
  if (!/^\d+([.,]\d+)*$/.test(s)) return null;
  // Nine digits or more is a phone number, not a menu price.
  if (s.replace(/[.,]/g, "").length >= 9) return null;

  let value: number;
  const parts = s.split(/[.,]/);
  const lastGroup = parts[parts.length - 1];
  if (suffix && parts.length === 2 && lastGroup.length <= 2) {
    value = Number(`${parts[0]}.${lastGroup}`) * 1000; // 12,5rb = 12 500
  } else if (parts.length > 1 && !parts.slice(1).every((p) => p.length === 3)) {
    return null; // "1.5" without rb/k is not a rupiah amount
  } else {
    value = Number(parts.join(""));
    if (suffix) value *= 1000;
  }
  if (!suffix && value < 1000) value *= 1000; // a bare "25" on a menu means 25 000
  value = Math.round(value);
  return value > 0 ? value : null;
}

/** Cheap Eats price bands (lib/constants.ts PRICE_RANGES: <20k, 20-50k, 50-100k, >100k), by the median food price in rupiah. A median on an edge goes to the higher band. */
export const BAND_EDGES = [20_000, 50_000, 100_000];

export function suggestBand(foodPrices: number[]): number | null {
  if (foodPrices.length === 0) return null;
  const s = [...foodPrices].sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return 1 + BAND_EDGES.filter((edge) => median >= edge).length;
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

/** The Cheap Eats price-list line: item, one space, the price exactly as written. */
export function formatLine(name: string, price: string | null): string {
  return price ? `${name} ${price.trim()}` : name;
}
