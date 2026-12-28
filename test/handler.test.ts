import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createHandler } from "../src/handler";
import { fakeAi } from "./fake-ai";
import { fallbackUnits } from "../src/ai";
import { pindangItems, pindangPrices } from "./fixtures/pindang";

const KEY = "caller-key-for-tests";
const NOW = Date.UTC(2026, 11, 27, 4, 0);

async function sha256(t: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const jpeg = (n = 2000) => {
  const b = new Uint8Array(n);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};

function setup(opts: { now?: () => number; ok?: boolean; answers?: Record<string, unknown> } = {}) {
  const ai = fakeAi(opts.answers ?? {
    [env.READ_MODEL]: { is_menu: true, orientation: "upright", items: pindangItems },
    [env.CHECK_MODEL]: { prices: pindangPrices },
  });
  const handle = createHandler({
    ai: () => ai.run,
    verifyTurnstile: async (_e, token) => (opts.ok ?? true) && token === "good",
    now: opts.now ?? (() => NOW),
  });
  const post = (headers: Record<string, string>, body: BodyInit = jpeg(), type = "image/jpeg") =>
    handle(new Request("https://menu.test/api/read", { method: "POST", body, headers: { "content-type": type, ...headers } }), env);
  const asCaller = (extra: Record<string, string> = {}) => post({ authorization: `Bearer ${KEY}`, ...extra });
  const asPublic = (addr = "1.1.1.1") => post({ "x-turnstile-token": "good", "cf-connecting-ip": addr });
  return { ai, post, asCaller, asPublic };
}

beforeEach(async () => {
  await env.DB.prepare("INSERT INTO callers (key_hash, name) VALUES (?, 'cheap-eats')").bind(await sha256(KEY)).run();
});

describe("POST /api/read", () => {
  it("reads a photo for a caller key and writes one count-only trace", async () => {
    const t = setup();
    const res = await t.asCaller();
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.lines.filter((l: any) => l.ticked)).toHaveLength(7);
    // The page shows these two beside the list: units are the same figure the day's pool is charged.
    expect(body.units).toBe((await env.DB.prepare("SELECT units FROM daily").first<{ units: number }>())!.units);
    expect(body.seconds).toBeGreaterThanOrEqual(0);
    const trace: any = await env.DB.prepare("SELECT * FROM traces").first();
    expect(trace).toMatchObject({
      gen_ai_request_model: env.READ_MODEL, check_model: env.CHECK_MODEL, lines_found: 9, lines_confirmed: 7,
      gen_ai_usage_input_tokens: 2000, gen_ai_usage_output_tokens: 400, retried: 0, caller_kind: "caller", error_kind: null,
    });
    // 1000 in + 200 out on each model, at the pricing page's rates.
    expect(trace.units).toBe(Math.ceil((1000 * 9091 + 200 * 27273) / 1e6) + Math.ceil((1000 * 31876 + 200 * 50488) / 1e6));
    expect((await env.DB.prepare("SELECT units FROM daily").first<{ units: number }>())!.units).toBe(trace.units);
  });

  it("stores no photo, item or price text anywhere in D1", async () => {
    const t = setup();
    await t.asCaller();
    await t.asCaller({ "x-retry": "1" });
    const dump = JSON.stringify(
      await Promise.all(["callers", "daily", "visitors", "traces"].map((n) => env.DB.prepare(`SELECT * FROM ${n}`).all())),
    );
    expect(dump).not.toMatch(/PINDANG|25\.000|image\/jpeg|\/9j\//i);
  });

  it("refuses a missing or unknown key without a model call", async () => {
    const t = setup({ ok: false });
    expect((await t.post({})).status).toBe(401);
    expect((await t.post({ authorization: "Bearer nope" })).status).toBe(401);
    expect(t.ai.calls).toEqual([]);
  });

  it("refuses a revoked key", async () => {
    await env.DB.prepare("UPDATE callers SET revoked = 1").run();
    expect((await setup().asCaller()).status).toBe(401);
  });

  it("refuses photos over 1.5 MB, non-JPEG types and non-JPEG bytes with no model call", async () => {
    const t = setup();
    const h = { authorization: `Bearer ${KEY}` };
    expect((await t.post(h, jpeg(1_500_001))).status).toBe(413);
    expect((await t.post(h, jpeg(), "image/png")).status).toBe(415);
    expect((await t.post(h, new Uint8Array([1, 2, 3, 4]))).status).toBe(415);
    expect(t.ai.calls).toEqual([]);
    expect((await env.DB.prepare("SELECT units FROM daily").first())).toBeNull();
  });

  it("marks the retry in the trace and reads despite sideways text", async () => {
    const t = setup({ answers: {
      [env.READ_MODEL]: { is_menu: true, orientation: "rotated_ccw", items: pindangItems },
      [env.CHECK_MODEL]: { prices: pindangPrices },
    } });
    const first: any = await (await t.asCaller()).json();
    expect(first).toMatchObject({ turn: 90, lines: [] });
    const second: any = await (await t.asCaller({ "x-retry": "1" })).json();
    expect(second.lines).toHaveLength(9);
    const rows = (await env.DB.prepare("SELECT retried FROM traces ORDER BY id").all()).results;
    expect(rows.map((r: any) => r.retried)).toEqual([0, 1]);
  });

  it("answers 502 and traces the error kind when the read model fails", async () => {
    const t = setup({ answers: { [env.READ_MODEL]: new Error("down") } });
    expect((await t.asCaller()).status).toBe(502);
    // The model may have run, so its estimate (25 units for the read model) still leaves the pool.
    expect(await env.DB.prepare("SELECT error_kind, units FROM traces").first()).toEqual({ error_kind: "model_failed", units: 25 });
    expect((await env.DB.prepare("SELECT units FROM daily").first<{ units: number }>())!.units).toBe(25);
  });

  it.each([[{ is_menu: true, orientation: "upright", items: "none" }], [{ is_menu: true, orientation: "upright", items: [null] }]])(
    "charges the read estimate when a read answer is malformed: %j",
    async (answer) => {
      const t = setup({ answers: { [env.READ_MODEL]: answer } });
      expect((await t.asCaller()).status).toBe(502);
      expect((await env.DB.prepare("SELECT units FROM daily").first<{ units: number }>())!.units).toBe(25);
    },
  );

  it("charges an estimate for a check that fails", async () => {
    const t = setup({ answers: {
      [env.READ_MODEL]: { is_menu: true, orientation: "upright", items: pindangItems },
      [env.CHECK_MODEL]: new Error("down"),
    } });
    expect((await t.asCaller()).status).toBe(200);
    expect(await env.DB.prepare("SELECT error_kind, units FROM traces").first()).toEqual({ error_kind: "check_failed", units: Math.ceil((1000 * 9091 + 200 * 27273) / 1e6) + fallbackUnits(env.CHECK_MODEL) });
  });
});

describe("caps (5 a visitor, 7 public, 1,000-unit pool)", () => {
  it("lets one visitor read 5 photos a day and refuses the 6th without a model call", async () => {
    const t = setup();
    for (let i = 0; i < 5; i++) expect((await t.asPublic()).status).toBe(200);
    const calls = t.ai.calls.length;
    const res = await t.asPublic();
    expect(res.status).toBe(429);
    expect(((await res.json()) as any).error).toBe("visitor_limit");
    expect(t.ai.calls.length).toBe(calls);
    expect((await t.asPublic("2.2.2.2")).status).toBe(200);
  });

  it("stops the public at 7 photos while a caller key still reads", async () => {
    const t = setup();
    for (let i = 0; i < 7; i++) expect((await t.asPublic(`10.0.0.${i}`)).status).toBe(200);
    const res = await t.asPublic("10.0.1.1");
    expect(res.status).toBe(429);
    expect(((await res.json()) as any).error).toBe("public_limit");
    expect((await t.asCaller()).status).toBe(200);
  });

  it("shows the resting message once the pool is spent, for everyone", async () => {
    const t = setup();
    await env.DB.prepare("INSERT INTO daily (day, units) VALUES ('2026-12-27', 950)").run();
    for (const res of [await t.asCaller(), await t.asPublic()]) {
      expect(res.status).toBe(429);
      expect(((await res.json()) as any).message).toContain("8:00 AM Bali time");
    }
    expect(t.ai.calls).toEqual([]);
  });

  it("admits a photo only while 136 units of the 1,000 remain, the cost of a read cut off at 3,000 tokens plus a check", async () => {
    const t = setup();
    await env.DB.prepare("INSERT INTO daily (day, units) VALUES ('2026-12-27', 865)").run();
    expect((await t.asCaller()).status).toBe(429);
    await env.DB.prepare("UPDATE daily SET units = 864").run();
    expect((await t.asCaller()).status).toBe(200);
  });

  it("counts a new UTC day (8:00 AM Bali) afresh and drops old visitor hashes", async () => {
    let now = NOW;
    const t = setup({ now: () => now });
    for (let i = 0; i < 5; i++) await t.asPublic();
    expect((await t.asPublic()).status).toBe(429);
    now = Date.UTC(2026, 11, 28, 0, 0);
    expect((await t.asPublic()).status).toBe(200);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM visitors").first<{ n: number }>())!.n).toBe(1);
  });

  it("refuses a public visitor whose Turnstile token fails", async () => {
    const t = setup({ ok: false });
    expect((await t.post({ "x-turnstile-token": "bad" })).status).toBe(401);
  });

  it("answers 503, not a server crash, when Cloudflare's Turnstile verifier cannot be reached, and spends nothing", async () => {
    const ai = fakeAi({});
    const handle = createHandler({ ai: () => ai.run, verifyTurnstile: async () => { throw new Error("network"); }, now: () => NOW });
    const res = await handle(new Request("https://menu.test/api/read", { method: "POST", body: jpeg(), headers: { "content-type": "image/jpeg", "x-turnstile-token": "t" } }), env);
    expect(res.status).toBe(503);
    expect(((await res.json()) as any).error).toBe("turnstile_unavailable");
    expect(ai.calls).toEqual([]);
  });

  it("deletes traces older than 30 days", async () => {
    await env.DB.prepare("INSERT INTO traces (ts, caller_kind) VALUES (?, 'caller')").bind(NOW - 31 * 86_400_000).run();
    await setup().asCaller();
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM traces").first<{ n: number }>())!.n).toBe(1);
  });
});
