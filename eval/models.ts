/** The five free Workers AI vision models of the plan, then the two local ones that run on the builder's computer through Ollama. */
export const WORKERS_MODELS = [
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/mistralai/mistral-small-3.1-24b-instruct",
  "@cf/meta/llama-3.2-11b-vision-instruct",
  "@cf/moondream/moondream3.1-9B-A2B",
];
export const LOCAL_MODELS = ["qwen3.5:9b", "gemma3:4b"];

export const slug = (model: string) => model.replace(/^@cf\//, "").replace(/[^a-zA-Z0-9.]+/g, "-");

/** In-browser OCR as a check: measured, not a candidate for the live check (the plan's default is a second model read). */
export const OCR_CHECK = "tesseract-js";
