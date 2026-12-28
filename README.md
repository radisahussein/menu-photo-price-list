# menu-photo-price-list

A Cloudflare Worker that reads a menu photo into Cheap Eats price-list lines.
Parts 1 to 3 of the plan: the reader and the checker, the labelled test photos and the model scoreboard, then the public page at `/`. The Cheap Eats button is Part 4, built in Cheap Eats.

## The page (`GET /`)

One server-rendered page (`src/page.ts`) with its own script and style under a nonce-based security policy: Turnstile is the only outside script. The visitor takes or picks a photo, the browser shrinks it to 1024 px and can turn it, the Worker reads it, and the page shows each line with its tick or *check this* mark, the suggested band, seconds, free units and a counter against the 500-character limit. Copy is disabled while the ticked lines are over 500 characters. A turn hint makes the page turn the photo once and read again with a fresh Turnstile token. The scoreboard and photo credits below the reader come from `src/scoreboard.ts`, generated from `eval/SCOREBOARD.md` and `eval/CREDITS.md` by `node scripts/build-scoreboard.mjs` (`npm run check` fails when it is stale).
Settings: `TURNSTILE_SITEKEY` (public widget key), `TURNSTILE_SECRET` (a Worker secret), `REPO_URL` and `CHEAP_EATS_URL` (footer links; a link whose setting is empty is left out; both are set in `wrangler.jsonc`). The page uses the look of the Findings page on the author's portfolio: Familjen Grotesk and Fragment Mono (SIL Open Font License), kept in `public/fonts/` and served as static assets (`assets` in `wrangler.jsonc`) at `/fonts/<name>.woff2`. The controls are locked while a read runs, so a turn pressed mid-read cannot change the photo the retry sends.

## `POST /api/read`

Body: one JPEG of at most 1.5 MB (the page shrinks photos to 1024 px first), `content-type: image/jpeg`.

Caller: `Authorization: Bearer <key>` (keys are random, only SHA-256 hashes are in D1; `node scripts/new-key.mjs <name>` prints a key and the SQL to register it), or a public visitor with `x-turnstile-token`.
Send `x-retry: 1` on the one retry after a turn hint.

1. The read model returns `is_menu`, text orientation and items (name, price as written or null, kind).
2. Sideways text: the answer is `{turn: 90|180|270, lines: []}` and nothing else is spent.
3. A second, different model lists only the prices it sees. A line is `confirmed` and `ticked` only when its rupiah value is in that list (each listing confirms one line). Other priced lines are `unconfirmed`, never ticked. Items without a price are `no_price`.
4. `price_list` holds the ticked lines, `item price` with the price exactly as written, and `price_list_chars` its length against Cheap Eats' 500-character limit.
5. `truncated` is true when the model hit the read's token limit: the lines shown are real, the ones after them are missing. The page must say so beside the list.
6. `band` is 1 to 4 from the median food price, matching Cheap Eats' price ranges: under 20 000, 20 000 to 49 999, 50 000 to 99 999, 100 000 and over. A median on an edge goes to the higher band (`BAND_EDGES` in `src/normalise.ts`).

Alongside these the answer carries `seconds` (what the read took) and `units` (the free units it cost, the same figure the day's pool is charged).

Errors, each as `{error, message?}`: 401 `bad_key` or `turnstile_failed`; 503 `turnstile_unavailable` (Cloudflare's Turnstile verifier could not be reached; nothing is spent, so the caller may retry shortly); 413 `photo_too_large`; 415 `jpeg_only`; 429 `resting` (pool used up), `visitor_limit` or `public_limit`, each with a `message` to show; 502 `reader_failed`.

Prices parse from Rp, dots, commas, `,-`, `rb`, `ribu` and `k`; a bare number under 1 000 counts as thousands; nine or more digits (phone numbers) never count.

## Caps and traces

A pool of 1,000 units a day (`POOL_UNITS`), counted from the tokens each answer reports; when an answer reports none, or a call fails after the model may have run, the model's estimate is charged (Gemma 25, Llama 3.2 80 (answers in prose; unusable as a reader), Llama 4 Scout 116, Mistral 84, Moondream 80 until it is measured, others 40). Past it every caller sees the resting message until 8:00 AM Bali time (00:00 UTC).
Public visitors get 5 photos a day each (`VISITOR_DAILY`, by hashed address kept one day) and 7 in all (`PUBLIC_DAILY`), so caller keys keep at least 5 of 12 photos a day. Measured on the labelled upright menus, Gemma 4's read costs about 34 units and the Mistral Small 3.1 price check about 40 more, 74 in all, so the pool holds 12 photos (a photo starts only while the 136-unit reserve is free, so 11 photos of up to 78 units fit before the last) and the Worker keeps the check on every photo. Mistral Small 3.1 keeps 80.3% of the correct prices, the only Workers AI check over the 80% bar, though 3 wrong prices still get ticked. Reads may write 3,000 tokens; the longest full read measured, a 61-line menu, cost 60 units, and the 136-unit reserve allows for a read cut off at the limit (about 87).
One trace row per call: models, seconds, tokens, units, lines found and confirmed, retry, error kind. No photo or text is stored; traces are kept 30 days.

## Go-live

Needs a Cloudflare API token with Workers Scripts, D1 and Workers Routes edit, Turnstile edit and DNS edit on radisa.cc. Keep the token out of the repository: pass it to wrangler as `CLOUDFLARE_API_TOKEN` in the environment. The token is read-checked first (`GET /user/tokens/verify` and a list of the account's D1 databases).
1. `wrangler d1 create menu-photo-price-list`, put its id in `wrangler.jsonc`, then `wrangler d1 migrations apply menu-photo-price-list --remote`.
2. Create a Turnstile widget for `menu.radisa.cc` (`POST /accounts/{id}/challenges/widgets`); keep its secret with `wrangler secret put TURNSTILE_SECRET` and set its public key as the `TURNSTILE_SITEKEY` var.
3. `wrangler deploy`; the `routes` entry attaches `menu.radisa.cc` as a custom domain, which makes its DNS record and certificate.
4. `node scripts/new-key.mjs cheap-eats`, run the SQL it prints with `wrangler d1 execute --remote`, and keep the key for Cheap Eats.
The free plan never bills: Workers AI calls fail past the day's free units, and this Worker stops at its own pool first.

## Develop

`npm run check` runs the types, checks that `src/scoreboard.ts` matches its sources, and runs the tests. Tests pass their own scripted model runner, so they need no Cloudflare sign-in.
Model names in `wrangler.jsonc` are the starting choice; Part 2 picks the live ones by score.

## Test photos and scoreboard (Part 2)

`eval/photos/` holds the labelled test photos at 1024 px, `eval/photos.json` their hand labels (item, price as written, kind, tags, the turn each needs) and `eval/CREDITS.md` where each came from. `eval/fetch-commons.mjs` fetches the Wikimedia Commons ones again.
Photos from the project owner go in `eval/photos/` with a label entry of source kind `owner`; a photo missing on disk is skipped.

```
node scripts/eval.mjs read <model>     # one read per photo, saved under eval/runs/<model>/
node scripts/eval.mjs check <model>    # the prices-only read for each upright menu
node scripts/eval.mjs workers          # the five Workers AI models: all reads, then all checks (--checks-first reverses that)
node scripts/eval.mjs report           # scores every saved call into eval/results.json and eval/SCOREBOARD.md
node eval/ocr.cjs <folder with tesseract.js installed>   # the in-browser OCR check
```

Workers AI runs need `CLOUDFLARE_API_TOKEN` (and `CLOUDFLARE_ACCOUNT_ID` if the token cannot list accounts) and stop at 4,000 free units a UTC day, counted from the saved calls. Local models run through Ollama.

`read`, `check` and `workers` take `--out FOLDER` to keep new answers and the log there instead of in `eval/` (for a machine where the working copy is read-only). Answers in either place are skipped and count toward the 4,000-unit daily cap; `report` reads both and always writes into `eval/`. The cap counts only answers it can find, so a run started from a source folder (`--src`) must point at one that holds the saved answers in `eval/runs`; one holding only the photos sees no spend and starts a fresh 4,000.

Every call is saved with its raw reply, tokens, units and time, so scores are redone with `report` and no new calls.
`eval/score.ts` matches each label to the most similar unused reading (equal name, then a reading that starts with it, then similarity of 0.6 or more) and counts items found, prices exactly right, wrong prices left ticked, invented prices (a price where none is written), not-a-menu answers and turn hints. The live choice is made among models that cost at most 78 units a menu photo (the 1,000-unit pool less the 136-unit reserve, over 12 photos a day), and is the cheapest of those within 2 points of the best "prices exactly right" score, then the check that lets through the fewest wrong prices among those keeping at least 80% of the correct ones.
These scores are this test set's measurements, not a benchmark.
