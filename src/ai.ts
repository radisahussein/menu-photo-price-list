export type AiRun = (model: string, input: unknown) => Promise<unknown>;

export const READ_PROMPT = `This is a photo taken at an Indonesian food stall (warung).
If it shows a menu or price list, list every menu item you can read.
For each item give:
- "item": the item name as written (keep the original language and spelling)
- "price": the price exactly as written next to that item (for example "Rp. 25.000" or "15rb"), or null if no price is written for that item
- "kind": "food", "drink" or "other"
Also give "orientation": "upright" when the text reads normally, "rotated_cw" when the text runs top to bottom (the photo needs a quarter turn counter-clockwise), "rotated_ccw" when it runs bottom to top, "upside_down" when it is turned half way round.
Never guess a price. If the photo is not a menu, return is_menu false and no items.
Answer only with JSON.`;

export const READ_SCHEMA = {
  type: "object",
  properties: {
    is_menu: { type: "boolean" },
    orientation: { type: "string", enum: ["upright", "rotated_cw", "rotated_ccw", "upside_down"] },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          item: { type: "string" },
          price: { type: ["string", "null"] },
          kind: { type: "string", enum: ["food", "drink", "other"] },
        },
        required: ["item", "price", "kind"],
      },
    },
  },
  required: ["is_menu", "orientation", "items"],
};

export const CHECK_PROMPT = `List every price written on this photo, exactly as written, one entry per price.
Do not list item names. Do not list phone numbers. Answer only with JSON in exactly this shape: {"prices": ["Rp. 25.000", "15rb"]}. Use {"prices": []} when none are written.`;

export const CHECK_SCHEMA = {
  type: "object",
  properties: { prices: { type: "array", items: { type: "string" } } },
  required: ["prices"],
};

interface ModelInfo {
  /** Free units per million input and output tokens, from the Workers AI pricing page. */
  rates: [number, number];
  /** Units charged when the answer reports no usage or the call fails after it may have run. */
  fallbackUnits: number;
  /** False when the model's page lists no response_format input. */
  takesSchema: boolean;
  /** True when reasoning is on by default and must be switched off so it cannot eat max_tokens. */
  reasoningByDefault: boolean;
  /** Moondream takes {task, image, question}, not chat messages, and answers in `answer`. */
  style?: "moondream";
}

const MODELS: Record<string, ModelInfo> = {
  "@cf/google/gemma-4-26b-a4b-it": { rates: [9091, 27273], fallbackUnits: 25, takesSchema: true, reasoningByDefault: true },
  "@cf/meta/llama-3.2-11b-vision-instruct": { rates: [4410, 61493], fallbackUnits: 80, takesSchema: false, reasoningByDefault: false },
  "@cf/meta/llama-4-scout-17b-16e-instruct": { rates: [24545, 77273], fallbackUnits: 116, takesSchema: true, reasoningByDefault: false },
  "@cf/mistralai/mistral-small-3.1-24b-instruct": { rates: [31876, 50488], fallbackUnits: 84, takesSchema: true, reasoningByDefault: false },
  "@cf/moondream/moondream3.1-9B-A2B": { rates: [27273, 90909], fallbackUnits: 80, takesSchema: false, reasoningByDefault: false, style: "moondream" },
};
const UNKNOWN_MODEL: ModelInfo = { rates: [9091, 61493], fallbackUnits: 40, takesSchema: true, reasoningByDefault: false };
const info = (model: string) => MODELS[model] ?? UNKNOWN_MODEL;

export function unitsFor(model: string, inputTokens: number, outputTokens: number): number {
  const [inRate, outRate] = info(model).rates;
  return Math.ceil((inputTokens * inRate + outputTokens * outRate) / 1_000_000);
}

export function fallbackUnits(model: string): number {
  return info(model).fallbackUnits;
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export interface ModelAnswer<T> {
  value: T;
  /** Units for this call: from the reported tokens, or the model's estimate when the answer reports none. */
  units: number;
  inputTokens: number;
  outputTokens: number;
  /** The reply was cut off by the token limit and only its complete items were kept. */
  truncated: boolean;
}

/**
 * A reply cut off by max_tokens is not valid JSON. The items already written are still good lines,
 * so close the list after the last complete one rather than throw the whole read away.
 */
function closeAfterLastCompleteItem(text: string): unknown | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let tries = 0;
  for (let at = text.length - 1; at > start && tries < 300; at--) {
    if (text[at] !== "}" && text[at] !== ",") continue;
    tries++;
    const head = text.slice(start, text[at] === "}" ? at + 1 : at);
    for (const tail of ["]}", "}"]) {
      try {
        const v = JSON.parse(head + tail);
        if (v && typeof v === "object") return v;
      } catch { /* try the next cut */ }
    }
  }
  return null;
}

/** A model that answers in prose or fences still counts if its first JSON object parses. */
function parseJson(body: unknown): { value: unknown; truncated: boolean } {
  if (typeof body !== "string") return { value: body, truncated: false };
  const start = body.indexOf("{");
  if (start < 0) throw new Error("model answer has no JSON object");
  const end = body.lastIndexOf("}");
  try {
    if (end < start) throw new Error("model answer is cut off");
    return { value: JSON.parse(body.slice(start, end + 1)), truncated: false };
  } catch (e) {
    const value = closeAfterLastCompleteItem(body);
    if (value === null) throw e;
    return { value, truncated: true };
  }
}

/** Tokens a read may write. Gemma 4 wrote 23 to 45 tokens per menu line on the labelled photos; 1,500 cut off the 44- and 61-line menus after about 40 lines, and 3,000 holds a 61-line menu with room to spare. */
export const READ_MAX_TOKENS = 3000;

export interface VisionOptions {
  maxTokens?: number;
  /** Leaves response_format out even for a model that takes one; the eval retries this way when a model refuses the schema. */
  noSchema?: boolean;
}

/** One vision call asked to answer with JSON; accepts both Workers AI answer shapes. */
export async function askVision<T>(
  run: AiRun,
  model: string,
  imageBase64: string,
  prompt: string,
  schema: object,
  opts: VisionOptions = {},
): Promise<ModelAnswer<T>> {
  const m = info(model);
  const maxTokens = opts.maxTokens ?? READ_MAX_TOKENS;
  const input = m.style === "moondream"
    ? { task: "query", image: `data:image/jpeg;base64,${imageBase64}`, question: prompt, reasoning: false, temperature: 0, max_tokens: maxTokens }
    : {
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${imageBase64}` } },
            ],
          },
        ],
        ...(m.takesSchema && !opts.noSchema ? { response_format: { type: "json_schema", json_schema: { name: "answer", schema } } } : {}),
        ...(m.reasoningByDefault ? { chat_template_kwargs: { enable_thinking: false } } : {}),
        temperature: 0,
        max_tokens: maxTokens,
      };
  const raw = (await run(model, input)) as any;
  const { value, truncated } = parseJson(raw?.choices?.[0]?.message?.content ?? raw?.response ?? raw?.answer);
  if (value === null || typeof value !== "object") throw new Error("model answer is not JSON");
  const usage = raw?.usage ?? raw?.metrics;
  const inTok = usage?.prompt_tokens ?? usage?.input_tokens;
  const outTok = usage?.completion_tokens ?? usage?.output_tokens;
  const reported = typeof inTok === "number" && typeof outTok === "number";
  return {
    value: value as T,
    units: reported ? unitsFor(model, inTok, outTok) : fallbackUnits(model),
    inputTokens: inTok ?? 0,
    outputTokens: outTok ?? 0,
    truncated,
  };
}
