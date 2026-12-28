import { describe, expect, it } from "vitest";
import { readMenu } from "../src/reader";
import { fakeAi } from "./fake-ai";
import { pindangItems, pindangPrices } from "./fixtures/pindang";

const models = { read: "read-m", check: "check-m" };
const upright = { is_menu: true, orientation: "upright", items: pindangItems };

describe("readMenu (second price-only read ticks agreeing prices)", () => {
  it("ticks every price both reads hold and leaves unpriced items unticked", async () => {
    const ai = fakeAi({ "read-m": upright, "check-m": { prices: pindangPrices } });
    const { result } = await readMenu(ai.run, models, "x", false);
    expect(result.lines.map((l) => l.status)).toEqual([
      "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "no_price", "no_price",
    ]);
    expect(result.lines[0].text).toBe("PINDANG PATIN Rp. 25.000");
    expect(result.price_list.split("\n")).toHaveLength(7);
    expect(result.price_list_chars).toBe(result.price_list.length);
    expect(result.band).toBe(3); // median 50 000
  });

  it("leaves a price unticked when the check does not list it", async () => {
    const without70 = ["Rp. 25.000", "Rp. 70.000", "Rp. 50.000", "Rp. 50.000", "Rp. 40.000", "Rp. 70.000"]; // one 70.000 missing
    const ai = fakeAi({ "read-m": upright, "check-m": { prices: without70 } });
    const { result } = await readMenu(ai.run, models, "x", false);
    const unconfirmed = result.lines.filter((l) => l.status === "unconfirmed");
    expect(unconfirmed).toHaveLength(1);
    expect(unconfirmed[0].ticked).toBe(false);
    expect(result.lines.filter((l) => l.ticked)).toHaveLength(6);
  });

  it("never ticks a price the check lists differently", async () => {
    const ai = fakeAi({ "read-m": upright, "check-m": { prices: ["Rp. 99.000"] } });
    const { result } = await readMenu(ai.run, models, "x", false);
    expect(result.lines.some((l) => l.ticked)).toBe(false);
  });

  it("keeps all prices unticked, and still answers, when the check fails", async () => {
    const ai = fakeAi({ "read-m": upright, "check-m": new Error("boom") });
    const out = await readMenu(ai.run, models, "x", false);
    expect(out.checkFailed).toBe(true);
    expect(out.result.lines.filter((l) => l.status === "unconfirmed")).toHaveLength(7);
  });

  it.each([[["Rp. 25.000"]], [{ harga: ["Rp. 25.000"] }]])("counts a check answer without a prices array as failed: %j", async (answer) => {
    const ai = fakeAi({ "read-m": upright, "check-m": answer });
    const out = await readMenu(ai.run, models, "x", false);
    expect(out.checkFailed).toBe(true);
    expect(out.result.lines.some((l) => l.ticked)).toBe(false);
  });

  it("charges a check answer without a prices array once, at the check model's estimate", async () => {
    const gemma = "@cf/google/gemma-4-26b-a4b-it";
    const llama = "@cf/meta/llama-3.2-11b-vision-instruct";
    const ai = fakeAi({ [gemma]: upright, [llama]: { harga: [] } }, { usage: false });
    const out = await readMenu(ai.run, { read: gemma, check: llama }, "x", false);
    expect(out.checkFailed).toBe(true);
    expect(out.units).toBe(25 + 80);
  });

  it("tells the check model the answer shape, since Llama gets no schema", async () => {
    const ai = fakeAi({ "read-m": upright, "check-m": { prices: pindangPrices } });
    await readMenu(ai.run, models, "x", false);
    expect(ai.inputs[1].messages[0].content[0].text).toContain('"prices": ["Rp.');
  });

  it("answers a turn hint, with no lines and no check call, for sideways text", async () => {
    const ai = fakeAi({ "read-m": { ...upright, orientation: "rotated_cw" } });
    const out = await readMenu(ai.run, models, "x", false);
    expect(out.result).toMatchObject({ is_menu: true, turn: 270, lines: [] });
    expect(ai.calls).toEqual(["read-m"]);
  });

  it("reads on the retry even when the model still reports sideways text", async () => {
    const ai = fakeAi({ "read-m": { ...upright, orientation: "rotated_cw" }, "check-m": { prices: pindangPrices } });
    const out = await readMenu(ai.run, models, "x", true);
    expect(out.result.turn).toBe(0);
    expect(out.result.lines).toHaveLength(9);
  });

  it("returns not-a-menu without a check call", async () => {
    const ai = fakeAi({ "read-m": { is_menu: false, orientation: "upright", items: [] } });
    const out = await readMenu(ai.run, models, "x", false);
    expect(out.result.is_menu).toBe(false);
    expect(ai.calls).toEqual(["read-m"]);
  });

  it("drops a phone number given as a price", async () => {
    const items = [{ item: "Pesan antar", price: "0812-3456-7890", kind: "other" }];
    const ai = fakeAi({ "read-m": { is_menu: true, orientation: "upright", items } });
    const { result } = await readMenu(ai.run, models, "x", false);
    expect(result.lines[0]).toMatchObject({ price: null, status: "no_price", text: "Pesan antar" });
    expect(ai.calls).toEqual(["read-m"]);
  });

  // A menu longer than the token limit must come back with the lines read, not a 502.
  it("answers a read cut off by the token limit with its complete lines, flagged truncated", async () => {
    const full = JSON.stringify({ is_menu: true, orientation: "upright", items: pindangItems });
    const ai = fakeAi({ "read-m": full.slice(0, full.indexOf("PINDANG TAPA") + 15), "check-m": { prices: pindangPrices } });
    const { result } = await readMenu(ai.run, models, "x", false);
    expect(result.truncated).toBe(true);
    expect(result.lines.map((l) => l.item)).toEqual(["PINDANG PATIN", "PINDANG PATIN SUNGAI BADAN/BUNTUT", "PINDANG BAUNG BADAN/BUNTUT", "PINDANG GABUS BADAN/BUNTUT"]);
    expect(result.lines.every((l) => l.ticked)).toBe(true);
  });
});
