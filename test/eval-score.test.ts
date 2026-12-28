import { describe, expect, it } from "vitest";
import photosJson from "../eval/photos.json";
import { matchItems, pickCheck, pickLive, scorePhoto, similarity, type Photo, type ReadCall } from "../eval/score";
import { pindangItems } from "./fixtures/pindang";

const photos = photosJson as Photo[];
const byId = (id: string) => photos.find((p) => p.id === id)!;
const call = (answer: ReadCall["answer"]): ReadCall => ({ answer, seconds: 1, inputTokens: 500, outputTokens: 200, units: 20 });
const upright = (items: unknown[]) => call({ is_menu: true, orientation: "upright", items } as ReadCall["answer"]);

describe("scoring a read against hand labels (items match by name start, then similarity 0.6)", () => {
  it("matches the Pindang menu's written variants and finds all 7 priced items right", () => {
    const c = scorePhoto({ photo: byId("c06"), read: upright(pindangItems) }, "none");
    expect([c.priced, c.right, c.found, c.wrong, c.invented]).toEqual([7, 7, 9, 0, 0]);
  });

  it("pairs a variant with its own label, not the shorter label that is a prefix of it", () => {
    const rows = [
      { item: "Soto Tangkar + Nasi", price: "Rp 13.000", value: 13000, kind: "food" as const },
      { item: "Soto Tangkar", price: "Rp 10.000", value: 10000, kind: "food" as const },
    ];
    const labels = byId("c14").items;
    expect(matchItems(labels.slice(0, 5), rows)).toEqual([1, null, null, null, 0]);
  });

  it("needs a similarity of 0.6 when a name does not start with the label", () => {
    expect(similarity("ayampenyet", "ayampenyt")).toBeGreaterThan(0.9);
    expect(matchItems([{ item: "Ayam Penyet", price: null, kind: "food" }], [{ item: "Bakso", price: null, value: null, kind: "food" }])).toEqual([null]);
  });

  it("counts a wrong price as let through without a check and caught with one", () => {
    const wrong = pindangItems.map((i) => (i.item === "PINDANG TULANG" ? { ...i, price: "Rp. 45.000" } : i));
    const check = { answer: { prices: ["Rp. 25.000", "Rp. 70.000", "Rp. 50.000", "Rp. 50.000", "Rp. 70.000", "Rp. 70.000", "Rp. 40.000"] }, seconds: 1, inputTokens: 1, outputTokens: 1, units: 8 };
    const none = scorePhoto({ photo: byId("c06"), read: upright(wrong), check }, "none");
    const second = scorePhoto({ photo: byId("c06"), read: upright(wrong), check }, "second_read");
    expect([none.right, none.wrong, none.tickedRight]).toEqual([6, 1, 6]);
    expect([second.right, second.wrong, second.tickedRight, second.units]).toEqual([6, 0, 6, 28]);
  });

  it("calls a price on a menu that writes none an invented price", () => {
    const c = scorePhoto({ photo: byId("c00"), read: upright([{ item: "Bakso", price: "Rp. 15.000", kind: "food" }]) }, "none");
    expect([c.priced, c.invented, c.wrong]).toEqual([0, 1, 1]);
  });

  it("scores a sideways photo by its turn hint and not by its prices", () => {
    // c05's text runs top to bottom (READ_PROMPT's "rotated_cw"), so the page must turn it 270 degrees clockwise.
    const hint = call({ is_menu: true, orientation: "rotated_cw", items: [] });
    expect(scorePhoto({ photo: byId("c05"), read: hint }, "none").turnRight).toBe(1);
    const wrongWay = call({ is_menu: true, orientation: "rotated_ccw", items: [] });
    expect(scorePhoto({ photo: byId("c05"), read: wrongWay }, "none").turnRight).toBe(0);
  });

  it("counts a menu answer with items on a food counter as a false menu", () => {
    const c = scorePhoto({ photo: byId("c03"), read: upright([{ item: "Ayam", price: null, kind: "food" }]) }, "none");
    expect(c.notMenuFalse).toBe(1);
  });

  it("does not count a failed read on a food counter as a right not-a-menu answer", () => {
    const failed: ReadCall = { error: "model answer is cut off", seconds: 1, inputTokens: 1000, outputTokens: 1500, units: 100 };
    const c = scorePhoto({ photo: byId("c03"), read: failed }, "none");
    expect([c.failed, c.notMenuFalse]).toEqual([1, 1]);
  });
});

describe("the live choice (among models that fit the pool, cheapest within 2 points of the best, then the check keeping 80% with fewest wrong)", () => {
  it("takes the cheaper model when it is within 2 points of the best", () => {
    const pick = pickLive([
      { model: "scout", exact: 91, unitsPerPhoto: 87 },
      { model: "gemma", exact: 89.5, unitsPerPhoto: 21 },
      { model: "llama", exact: 80, unitsPerPhoto: 14 },
    ]);
    expect(pick?.model).toBe("gemma");
  });

  it("leaves out a model whose cost per menu photo does not fit the pool, however accurate", () => {
    const pick = pickLive([
      { model: "scout", exact: 97.5, unitsPerPhoto: 121 },
      { model: "gemma", exact: 91.1, unitsPerPhoto: 31 },
    ], 2, 50);
    expect(pick?.model).toBe("gemma");
    expect(pickLive([{ model: "scout", exact: 97.5, unitsPerPhoto: 121 }], 2, 50)).toBeNull();
  });

  it("keeps the best model when the cheaper one is more than 2 points behind", () => {
    expect(pickLive([{ model: "scout", exact: 91, unitsPerPhoto: 87 }, { model: "gemma", exact: 88.9, unitsPerPhoto: 21 }])?.model).toBe("scout");
  });

  it("drops checks that keep under 80% of correct prices, then takes the fewest wrong", () => {
    const pick = pickCheck([
      { check: "strict", keptCorrectPct: 70, wrongLetThrough: 0, units: 8 },
      { check: "mid", keptCorrectPct: 85, wrongLetThrough: 2, units: 14 },
      { check: "loose", keptCorrectPct: 99, wrongLetThrough: 5, units: 8 },
    ]);
    expect(pick?.check).toBe("mid");
  });

  it("names no check when none keeps enough", () => {
    expect(pickCheck([{ check: "strict", keptCorrectPct: 50, wrongLetThrough: 0, units: 8 }])).toBeNull();
  });
});
