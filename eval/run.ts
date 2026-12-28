// Scoreboard runner. Usage (through scripts/eval.mjs):
//   read   <model> [--budget UNITS] [--only ids]   save each photo's read for a model
//   check  <model> [--budget UNITS] [--only ids]   save each upright menu's prices-only read
//   workers [--budget UNITS] [--checks-first]       every Workers AI model: reads, then checks (or the reverse), under one budget
//   report                                          score every saved call into eval/results.json and eval/SCOREBOARD.md
// --src FOLDER names the eval folder holding photos.json and photos/ when this file runs from a copy elsewhere.
// read, check and workers also take --out FOLDER: new answers and the log go there instead of eval/. Answers already in
// eval/runs or FOLDER are skipped and count toward the day's unit cap; report also reads FOLDER but always writes into eval/.
// Workers AI models need CLOUDFLARE_API_TOKEN (and optionally CLOUDFLARE_ACCOUNT_ID). Local models need Ollama on port 11434.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { askVision, CHECK_PROMPT, CHECK_SCHEMA, fallbackUnits, READ_PROMPT, READ_SCHEMA, toBase64, unitsFor, type AiRun } from "../src/ai";
import { type ReadAnswer } from "../src/reader";
import { LOCAL_MODELS, slug, WORKERS_MODELS } from "./models";
import { report } from "./report";
import type { Call } from "./score";
import { callPath, dir, isSaved, out, readPhotos, spentOn } from "./store";


async function workersRun(): Promise<AiRun> {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error("CLOUDFLARE_API_TOKEN is not set");
  let account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  if (!account) {
    const res = await fetch("https://api.cloudflare.com/client/v4/accounts", { headers });
    const body = (await res.json()) as { result?: { id: string }[] };
    account = body.result?.[0]?.id;
    if (!account) throw new Error("no Cloudflare account found for this token");
  }
  return async (model, input) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
      method: "POST", headers, body: JSON.stringify(input),
    });
    const body = (await res.json()) as { success?: boolean; result?: unknown; errors?: { message?: string }[] };
    if (!res.ok || body.success === false) throw Object.assign(new Error(`HTTP ${res.status}: ${body.errors?.map((e) => e.message).join("; ") ?? "failed"}`), { status: res.status });
    return body.result;
  };
}

/** Ollama behind the Workers AI chat shape, so local models run the same prompts through the same code. */
function ollamaRun(): AiRun {
  return async (model, input: any) => {
    const parts = input.messages[0].content as { type: string; text?: string; image_url?: { url: string } }[];
    const text = parts.find((p) => p.type === "text")!.text!;
    const image = parts.find((p) => p.type === "image_url")!.image_url!.url.replace(/^data:image\/jpeg;base64,/, "");
    const res = await fetch("http://localhost:11434/api/chat", {
      method: "POST",
      body: JSON.stringify({
        model, stream: false, think: false,
        ...(input.response_format ? { format: input.response_format.json_schema.schema } : {}),
        options: { temperature: 0, num_ctx: 8192, num_predict: input.max_tokens },
        messages: [{ role: "user", content: text, images: [image] }],
      }),
    });
    const body = (await res.json()) as any;
    if (!res.ok) throw Object.assign(new Error(`ollama ${res.status}: ${body.error ?? ""}`), { status: res.status });
    return {
      choices: [{ message: { content: body.message?.content ?? "" } }],
      usage: { prompt_tokens: body.prompt_eval_count, completion_tokens: body.eval_count },
    };
  };
}

/** The run cannot go on and nothing is saved, so a later run retries the photo: no network, a refused sign-in (401, 403), a route or account the service cannot find (404), the allowance used up, 429 or a 5xx. */
class TransportError extends Error {}
/** The service refused this one request (another 4xx): it is saved as that photo's error, unbilled. */
class Rejected extends Error {}

function classify(e: unknown): Error {
  const status = (e as { status?: number }).status;
  const message = String((e as Error).message);
  const stop = status === undefined || status === 401 || status === 403 || status === 404 || status === 429 || status >= 500 || /allocation|allowance|neurons|quota/i.test(message);
  return stop ? new TransportError(message) : new Rejected(message);
}

async function callOnce<T>(
  run: AiRun, model: string, imageBase64: string, prompt: string, schema: object, maxTokens?: number,
): Promise<Call<T>> {
  let rawText: string | undefined;
  let usage: any;
  const started = Date.now();
  const spy: AiRun = async (m, input) => {
    let out: any;
    try {
      out = await run(m, input);
    } catch (e) {
      throw classify(e);
    }
    rawText = JSON.stringify(out?.choices?.[0]?.message?.content ?? out?.response ?? out?.answer ?? out).slice(0, 20000);
    usage = out?.usage ?? out?.metrics;
    return out;
  };
  const attempt = (noSchema: boolean) => askVision<T>(spy, model, imageBase64, prompt, schema, { noSchema, maxTokens });
  const stamp = () => new Date().toISOString();
  try {
    let a;
    try {
      a = await attempt(false);
    } catch (e) {
      // Some models refuse a response_format; the live Worker would be configured without it, so retry that way.
      if (!(e instanceof Rejected) || !/response_format|json_schema|schema/i.test(e.message)) throw e;
      a = await attempt(true);
    }
    return { answer: a.value, truncated: a.truncated, at: stamp(), seconds: (Date.now() - started) / 1000, inputTokens: a.inputTokens, outputTokens: a.outputTokens, units: a.units, rawText };
  } catch (e) {
    if (e instanceof TransportError) throw e;
    const base = { error: String((e as Error).message).slice(0, 300), at: stamp(), seconds: (Date.now() - started) / 1000, rawText };
    if (e instanceof Rejected) return { ...base, inputTokens: 0, outputTokens: 0, units: 0 };
    // The model ran and was billed; only its reply was unusable.
    const inTok = usage?.prompt_tokens ?? usage?.input_tokens ?? 0;
    const outTok = usage?.completion_tokens ?? usage?.output_tokens ?? 0;
    return { ...base, inputTokens: inTok, outputTokens: outTok, units: inTok > 0 ? unitsFor(model, inTok, outTok) : fallbackUnits(model) };
  }
}

/** Printed, and kept in .last-run.log of the --out folder (else eval/), emptied when a run starts, for runs whose output is not on a terminal. */
function log(line: string) {
  appendFileSync(out + ".last-run.log", line + "\n");
  console.log(line);
}

/** Free Workers AI units the scoreboard may use in one UTC day. */
const DAILY_CAP = 4000;

/** Units still allowed in this invocation, shared by every collect() of one `workers` run. */
interface Budget { left: number }

async function collect(kind: "read" | "check", model: string, flags: Map<string, string>, shared?: Budget) {
  const local = LOCAL_MODELS.includes(model);
  if (!local && !WORKERS_MODELS.includes(model)) throw new Error(`unknown model ${model}`);
  const run = local ? ollamaRun() : await workersRun();
  const budget = shared ?? { left: flags.has("budget") ? Number(flags.get("budget")) : Infinity };
  // Today's units already spent on Workers AI count against the cap, whichever invocation spent them.
  const today = () => DAILY_CAP - spentOn(new Date().toISOString().slice(0, 10));
  // A call's price is known only after it, so one is skipped when its estimate (padded by half) would cross a limit.
  const estimate = Math.ceil(fallbackUnits(model) * 1.5);
  const only = flags.get("only")?.split(",");
  let spent = 0, done = 0;
  mkdirSync(`${out}runs/${slug(model)}`, { recursive: true });
  for (const photo of readPhotos()) {
    if (only && !only.includes(photo.id)) continue;
    if (kind === "check" && (!photo.is_menu || photo.turn !== 0)) continue;
    const file = callPath(model, photo.id, kind);
    const path = dir + photo.file;
    if (isSaved(model, photo.id, kind) || !existsSync(path)) continue;
    if (!local && Math.min(budget.left, today()) < estimate) { log(`budget reached before ${kind} ${model} ${photo.id}`); break; }
    const b64 = toBase64(new Uint8Array(readFileSync(path)));
    let call: Call<any>;
    try {
      call = kind === "read"
        ? await callOnce<ReadAnswer>(run, model, b64, READ_PROMPT, READ_SCHEMA, flags.has("max-tokens") ? Number(flags.get("max-tokens")) : undefined)
        : await callOnce<{ prices?: unknown }>(run, model, b64, CHECK_PROMPT, CHECK_SCHEMA);
    } catch (e) {
      // Stop without saving: an allowance stop or an outage must not be recorded as the photo's answer.
      log(`stopped at ${kind} ${model} ${photo.id}: ${(e as Error).message}`);
      process.exitCode = 1;
      break;
    }
    writeFileSync(file, JSON.stringify(call, null, 1) + "\n");
    spent += call.units; budget.left -= call.units; done++;
    log(`${kind} ${model} ${photo.id}: ${call.error ? "ERROR " + call.error : `${call.units} units, ${call.outputTokens} out tokens, ${call.seconds.toFixed(1)} s`}`);
  }
  log(`done: ${done} calls, ${spent} units`);
}

mkdirSync(out, { recursive: true });
writeFileSync(out + ".last-run.log", `started ${process.argv.slice(2).join(" ")}\n`);
const [cmd, arg, ...rest] = process.argv.slice(2);
const flags = new Map<string, string>();
const args = [arg, ...rest];
for (let i = 0; i < args.length; i++) {
  if (!args[i]?.startsWith("--")) continue;
  const takesValue = args[i + 1] !== undefined && !args[i + 1].startsWith("--");
  flags.set(args[i].slice(2), takesValue ? args[++i] : "");
}
try {
  if (cmd === "read" || cmd === "check") await collect(cmd, arg, flags);
  else if (cmd === "workers") {
    // Every Workers AI model's reads, then every model's prices-only check, in WORKERS_MODELS order, under one budget.
    const shared = { left: Number(flags.get("budget") ?? 4000) };
    for (const kind of (flags.has("checks-first") ? ["check", "read"] : ["read", "check"]) as ("read" | "check")[]) {
      for (const model of WORKERS_MODELS) {
        if (process.exitCode || shared.left <= 0) break;
        await collect(kind, model, flags, shared);
      }
    }
  }
  else if (cmd === "report") report(dir);
  else { console.error("usage: read|check <model> [--budget N] [--only a,b] [--out DIR] | workers [--budget N] [--checks-first] [--out DIR] [--src DIR] | report [--out DIR] [--src DIR]"); process.exit(1); }
} catch (e) {
  log(`failed: ${(e as Error).message}`);
  process.exitCode = 1;
}
