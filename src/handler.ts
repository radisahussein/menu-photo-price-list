import { toBase64, type AiRun } from "./ai";
import type { Env } from "./env";
import { fallbackUnits } from "./ai";
import { readMenu } from "./reader";
import { pageResponse } from "./page";

export const MAX_PHOTO_BYTES = 1_500_000;
/** Units held back before a call: a read cut off at READ_MAX_TOKENS on Gemma 4 (about 87) plus the costliest measured Mistral check (49 units, on the 22-line menu). A photo that starts under the reserve can still pass the pool: a check that fails outright is charged its 84-unit estimate instead of the 49 held back, so by up to about 35 units. */
const RESERVE_UNITS = 136;
const TRACE_DAYS = 30;
const RESTING = "The free reader is resting until 8:00 AM Bali time. Try again then.";

export interface Deps {
  ai: (env: Env) => AiRun;
  verifyTurnstile: (env: Env, token: string, addr: string) => Promise<boolean>;
  now: () => number;
}

export const defaultDeps: Deps = {
  ai: (env) => (model, input) => env.AI.run(model as any, input as any),
  verifyTurnstile: async (env, token, addr) => {
    if (!env.TURNSTILE_SECRET || !token) return false;
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: addr }),
    });
    return res.ok && ((await res.json()) as { success?: boolean }).success === true;
  },
  now: () => Date.now(),
};

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface TraceRow {
  model?: string | null;
  checkModel?: string | null;
  seconds?: number;
  inputTokens?: number;
  outputTokens?: number;
  units?: number;
  found?: number;
  confirmed?: number;
  retried?: boolean;
  kind: "public" | "caller" | "none";
  error?: string | null;
}

async function trace(env: Env, now: number, t: TraceRow) {
  await env.DB.prepare(
    `INSERT INTO traces (ts, gen_ai_request_model, check_model, seconds, gen_ai_usage_input_tokens,
       gen_ai_usage_output_tokens, units, lines_found, lines_confirmed, retried, caller_kind, error_kind)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    now, t.model ?? null, t.checkModel ?? null, t.seconds ?? 0, t.inputTokens ?? 0, t.outputTokens ?? 0,
    t.units ?? 0, t.found ?? 0, t.confirmed ?? 0, t.retried ? 1 : 0, t.kind, t.error ?? null,
  ).run();
}

export function createHandler(overrides: Partial<Deps> = {}) {
  const deps = { ...defaultDeps, ...overrides };

  return async function handle(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD")) return pageResponse(env, req.method === "HEAD");
    if (url.pathname !== "/api/read") return json(404, { error: "not_found" });
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

    const now = deps.now();
    const day = new Date(now).toISOString().slice(0, 10);
    const addr = req.headers.get("cf-connecting-ip") ?? "unknown";

    // Who is calling: a caller key, or a public visitor with a Turnstile token.
    let kind: "public" | "caller";
    const bearer = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
    if (bearer) {
      const row = await env.DB.prepare("SELECT 1 FROM callers WHERE key_hash = ? AND revoked = 0")
        .bind(await sha256(bearer)).first();
      if (!row) return json(401, { error: "bad_key" });
      kind = "caller";
    } else {
      let ok: boolean;
      try {
        ok = await deps.verifyTurnstile(env, req.headers.get("x-turnstile-token") ?? "", addr);
      } catch {
        // Cloudflare's verifier being unreachable is not the visitor's failure.
        return json(503, { error: "turnstile_unavailable", message: "The human check is unavailable right now. Try again in a minute." });
      }
      if (!ok) return json(401, { error: "turnstile_failed" });
      kind = "public";
    }

    // Reject bad photos before any cap or model is touched.
    if (req.headers.get("content-type")?.split(";")[0].trim() !== "image/jpeg") return json(415, { error: "jpeg_only" });
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_PHOTO_BYTES) return json(413, { error: "photo_too_large" });
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length > MAX_PHOTO_BYTES) return json(413, { error: "photo_too_large" });
    if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return json(415, { error: "jpeg_only" });

    // Housekeeping: earlier days' visitor hashes and old traces are dropped here.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM visitors WHERE day < ?").bind(day),
      env.DB.prepare("DELETE FROM traces WHERE ts < ?").bind(now - TRACE_DAYS * 86_400_000),
      env.DB.prepare("DELETE FROM daily WHERE day < ?").bind(day),
      env.DB.prepare("INSERT OR IGNORE INTO daily (day) VALUES (?)").bind(day),
    ]);

    const pool = Number(env.POOL_UNITS);
    const spent = (await env.DB.prepare("SELECT units FROM daily WHERE day = ?").bind(day).first<{ units: number }>())!.units;
    if (spent + RESERVE_UNITS > pool) {
      await trace(env, now, { kind, error: "pool_empty" });
      return json(429, { error: "resting", message: RESTING });
    }

    if (kind === "public") {
      // Each claim is one conditional upsert, so concurrent photos cannot pass the cap together.
      const visitor = await env.DB.prepare(
        `INSERT INTO visitors (day, addr_hash, reads) VALUES (?, ?, 1)
         ON CONFLICT (day, addr_hash) DO UPDATE SET reads = reads + 1 WHERE reads < ?`,
      ).bind(day, await sha256(`${day}:${addr}`), Number(env.VISITOR_DAILY)).run();
      if (visitor.meta.changes === 0) {
        await trace(env, now, { kind, error: "visitor_cap" });
        return json(429, { error: "visitor_limit", message: "You have used today's photos. Try again tomorrow." });
      }
      const shared = await env.DB.prepare("UPDATE daily SET public_reads = public_reads + 1 WHERE day = ? AND public_reads < ?")
        .bind(day, Number(env.PUBLIC_DAILY)).run();
      if (shared.meta.changes === 0) {
        await trace(env, now, { kind, error: "public_cap" });
        return json(429, { error: "public_limit", message: "The public reader is full for today. Try again tomorrow." });
      }
    }

    const retried = req.headers.get("x-retry") === "1";
    const started = Date.now();
    let out;
    try {
      out = await readMenu(deps.ai(env), { read: env.READ_MODEL, check: env.CHECK_MODEL }, toBase64(bytes), retried);
    } catch {
      // The model may have run, so any failure after the call starts spends its estimate.
      const units = fallbackUnits(env.READ_MODEL);
      await env.DB.prepare("UPDATE daily SET units = units + ? WHERE day = ?").bind(units, day).run();
      await trace(env, now, { kind, model: env.READ_MODEL, seconds: (Date.now() - started) / 1000, units, retried, error: "model_failed" });
      return json(502, { error: "reader_failed", message: "The reader could not read this photo. Try again." });
    }
    await env.DB.prepare("UPDATE daily SET units = units + ? WHERE day = ?").bind(out.units, day).run();
    await trace(env, now, {
      kind, model: out.model, checkModel: out.checkModel, seconds: (Date.now() - started) / 1000,
      inputTokens: out.inputTokens, outputTokens: out.outputTokens, units: out.units, retried,
      found: out.result.lines.length, confirmed: out.result.lines.filter((l) => l.ticked).length,
      error: out.checkFailed ? "check_failed" : null,
    });
    // Seconds and units let the page show what the read cost; they say nothing about the photo.
    return json(200, { ...out.result, seconds: Math.round((Date.now() - started) / 100) / 10, units: out.units });
  };
}
