import { describe, expect, it } from "vitest";
import { askVision } from "../src/ai";
import { fakeAi } from "./fake-ai";
import { pindangItems } from "./fixtures/pindang";

const GEMMA = "@cf/google/gemma-4-26b-a4b-it";
const LLAMA = "@cf/meta/llama-3.2-11b-vision-instruct";

describe("askVision against the Workers AI model pages", () => {
  it("sends Gemma 4 the JSON schema with reasoning off", async () => {
    const ai = fakeAi({ [GEMMA]: { ok: 1 } });
    await askVision(ai.run, GEMMA, "x", "p", { type: "object" });
    expect(ai.inputs[0].response_format.type).toBe("json_schema");
    expect(ai.inputs[0].chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it("sends Llama 3.2 Vision no response_format, which its page does not list", async () => {
    const ai = fakeAi({ [LLAMA]: { ok: 1 } });
    await askVision(ai.run, LLAMA, "x", "p", { type: "object" });
    expect(ai.inputs[0]).not.toHaveProperty("response_format");
    expect(ai.inputs[0]).not.toHaveProperty("chat_template_kwargs");
  });

  it("reads JSON out of fences or prose in a plain-string answer", async () => {
    const fenced = 'Here you go:\n```json\n{"prices": ["Rp. 25.000"]}\n```';
    const ai = fakeAi({ [LLAMA]: fenced });
    expect((await askVision(ai.run, LLAMA, "x", "p", {})).value).toEqual({ prices: ["Rp. 25.000"] });
  });

  it("rejects an answer with no JSON object", async () => {
    const ai = fakeAi({ [LLAMA]: "I cannot read this." });
    await expect(askVision(ai.run, LLAMA, "x", "p", {})).rejects.toThrow();
  });

  it("charges the model's estimate when the answer reports no usage", async () => {
    const ai = fakeAi({ [LLAMA]: { prices: [] } }, { usage: false });
    expect((await askVision(ai.run, LLAMA, "x", "p", {})).units).toBe(80);
  });

  it("charges the reported tokens at the pricing page's rates", async () => {
    const ai = fakeAi({ [GEMMA]: { ok: 1 } });
    expect((await askVision(ai.run, GEMMA, "x", "p", {})).units).toBe(Math.ceil((1000 * 9091 + 200 * 27273) / 1e6));
  });

  it("keeps the complete items of a reply cut off mid-item and flags it truncated", async () => {
    const full = JSON.stringify({ is_menu: true, orientation: "upright", items: pindangItems }, null, 2);
    const cut = full.slice(0, full.indexOf("PINDANG BAUNG") + 20); // ends inside the third item
    const ai = fakeAi({ [GEMMA]: cut });
    const out = await askVision<{ items: { item: string }[] }>(ai.run, GEMMA, "x", "p", {});
    expect(out.truncated).toBe(true);
    expect(out.value.items.map((i) => i.item)).toEqual(["PINDANG PATIN", "PINDANG PATIN SUNGAI BADAN/BUNTUT"]);
  });

  it("keeps the prices already listed when a prices-only reply is cut off", async () => {
    const ai = fakeAi({ [LLAMA]: '{"prices": ["Rp. 25.000", "Rp. 70.000", "Rp. 5' });
    const out = await askVision<{ prices: string[] }>(ai.run, LLAMA, "x", "p", {});
    expect([out.truncated, out.value.prices]).toEqual([true, ["Rp. 25.000", "Rp. 70.000"]]);
  });

  it("does not flag a complete reply", async () => {
    const ai = fakeAi({ [GEMMA]: { is_menu: false, orientation: "upright", items: [] } });
    expect((await askVision(ai.run, GEMMA, "x", "p", {})).truncated).toBe(false);
  });
});
