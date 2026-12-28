// Downloads each Commons title in eval/commons-titles.txt at 1024 px on the long side, with its licence and author.
// Writes eval/photos/<id>.jpg and eval/commons-meta.json. One request at a time, as Commons asks of automated clients.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const UA = "menu-photo-eval/0.1 (open-source menu reader test set)";
const titles = readFileSync(new URL("./commons-titles.txt", import.meta.url), "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(params) {
  for (let i = 0; i < 5; i++) {
    const res = await fetch("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ format: "json", ...params }), { headers: { "user-agent": UA } });
    if (res.ok) { const j = await res.json(); if (!j.error) return j; }
    await sleep(3000 * (i + 1));
  }
  throw new Error("Commons API failed for " + JSON.stringify(params));
}

const strip = (s) => (s ?? "").replace(/<[^>]+>/g, "").trim();
const meta = [];
for (const [i, title] of titles.entries()) {
  const id = `c${String(i).padStart(2, "0")}`;
  const j = await api({ action: "query", titles: "File:" + title, prop: "imageinfo", iiprop: "url|extmetadata|size", iiurlwidth: "1024" });
  const ii = Object.values(j.query.pages)[0].imageinfo?.[0];
  if (!ii) { console.error("missing", title); continue; }
  const x = ii.extmetadata ?? {};
  const file = new URL(`./photos/${id}.jpg`, import.meta.url);
  if (!existsSync(file)) {
    let ok = false;
    for (let t = 0; t < 5 && !ok; t++) {
      const res = await fetch(ii.thumburl, { headers: { "user-agent": UA } });
      if (res.ok) { writeFileSync(file, Buffer.from(await res.arrayBuffer())); ok = true; } else await sleep(4000 * (t + 1));
    }
    if (!ok) throw new Error("download failed " + title);
    await sleep(1500);
  }
  meta.push({ id, title, license: strip(x.LicenseShortName?.value), author: strip(x.Artist?.value), url: ii.descriptionurl, width: ii.width, height: ii.height });
  console.log(id, title, strip(x.LicenseShortName?.value));
}
writeFileSync(new URL("./commons-meta.json", import.meta.url), JSON.stringify(meta, null, 2) + "\n");
