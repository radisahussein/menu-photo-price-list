import { parsePrice } from "./normalise";

/**
 * A price is confirmed when the price-only read lists the same rupiah value.
 * Each listed price confirms one line, so two lines at one price need two listings.
 */
export function confirmPrices(lineValues: (number | null)[], checkPrices: string[]): boolean[] {
  const pool = new Map<number, number>();
  for (const written of checkPrices) {
    const v = parsePrice(written);
    if (v !== null) pool.set(v, (pool.get(v) ?? 0) + 1);
  }
  return lineValues.map((v) => {
    if (v === null) return false;
    const left = pool.get(v) ?? 0;
    if (left === 0) return false;
    pool.set(v, left - 1);
    return true;
  });
}
