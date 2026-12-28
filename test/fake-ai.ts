import type { AiRun } from "../src/ai";

/** Scripted Workers AI answers keyed by model; each call records its model. */
export function fakeAi(answers: Record<string, unknown | (() => unknown)>, opts: { usage?: boolean; raw?: boolean } = {}) {
  const calls: string[] = [];
  const inputs: any[] = [];
  const run: AiRun = async (model, input) => {
    calls.push(model);
    inputs.push(input);
    const a = answers[model];
    const value = typeof a === "function" ? (a as () => unknown)() : a;
    if (value instanceof Error) throw value;
    const response = value;
    return opts.usage === false ? { response } : { response, usage: { prompt_tokens: 1000, completion_tokens: 200 } };
  };
  return { run, calls, inputs };
}
