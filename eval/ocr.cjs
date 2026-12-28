// In-browser OCR as the check: Tesseract.js (English and Indonesian) lists the numbers it finds on each upright menu photo.
// Usage: node eval/ocr.cjs <folder holding node_modules/tesseract.js> — saves eval/runs/tesseract-js/<photo>.check.json like a model's prices-only read.
const fs = require("fs");
const path = require("path");
const dir = __dirname;
const { createWorker } = require(path.join(process.argv[2], "node_modules", "tesseract.js"));
(async () => {
  const photos = JSON.parse(fs.readFileSync(path.join(dir, "photos.json"), "utf8"));
  const out = path.join(dir, "runs", "tesseract-js");
  fs.mkdirSync(out, { recursive: true });
  const worker = await createWorker(["eng", "ind"], 1, { cachePath: process.argv[2] });
  for (const p of photos) {
    if (!p.is_menu || p.turn !== 0) continue;
    const t = Date.now();
    const { data } = await worker.recognize(path.join(dir, p.file));
    const prices = (data.text.match(/\d[\d.,]*\d|\d/g) || []);
    fs.writeFileSync(path.join(out, p.id + ".check.json"), JSON.stringify({ answer: { prices }, seconds: (Date.now() - t) / 1000, inputTokens: 0, outputTokens: 0, units: 0 }, null, 1) + "\n");
    console.log(p.id, prices.length, "numbers");
  }
  await worker.terminate();
})();
