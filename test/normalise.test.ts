import { describe, expect, it } from "vitest";
import { suggestBand, parsePrice, formatLine } from "../src/normalise";

describe("parsePrice (rupiah forms Rp, dots, commas, ,-, rb, ribu, k)", () => {
  it.each([
    ["Rp. 25.000", 25000],
    ["Rp. 40.000,-", 40000],
    ["15rb", 15000],
    ["15 ribu", 15000],
    ["12,5rb", 12500],
    ["15k", 15000],
    ["25,000", 25000],
    ["25000", 25000],
    ["25", 25000], // a bare number under 1,000 counts as thousands
  ])("%s is %i", (written, value) => expect(parsePrice(written)).toBe(value));

  it.each(["081234567890", "0812-3456-7890", "+62 812 3456 7890", "Gratis", "", "Rp. 1.5", "0"])(
    "%j is not a price (phone numbers never count)",
    (written) => expect(parsePrice(written)).toBeNull(),
  );
});

describe("suggestBand (Cheap Eats lib/constants.ts PRICE_RANGES: <20k, 20-50k, 50-100k, >100k)", () => {
  it.each([
    [[10000, 15000, 18000], 1],
    [[19999], 1],
    [[20000], 2],
    [[45000], 2],
    [[49999], 2],
    [[50000], 3],
    [[90000], 3],
    [[100000], 4],
    [[120000, 150000], 4],
    [[25000, 40000, 70000], 2], // median 40 000
    [[40000, 70000], 3], // median 55 000
  ])("median of %j gives band %i", (prices, band) => expect(suggestBand(prices)).toBe(band));
  it("has no band without prices", () => expect(suggestBand([])).toBeNull());
});

it("formatLine keeps the price exactly as written after one space", () => {
  expect(formatLine("PINDANG PATIN", "Rp. 25.000")).toBe("PINDANG PATIN Rp. 25.000");
  expect(formatLine("PINDANG UDANG", null)).toBe("PINDANG UDANG");
});
