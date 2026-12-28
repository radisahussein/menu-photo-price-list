# Scoreboard

20 of 20 test photos scored. These are this test set's measurements, not a benchmark.
Prices right: labelled prices the model read exactly, upright menus only. Wrong ticked: prices left ticked that are not the label's. Invented: ticked prices where none is written.

## Without a check

| Model | Photos | Prices right | Found items | Wrong ticked | Invented | Not-a-menu wrong | Failed reads | Turn hint right | Units per menu photo | Seconds per photo |
|---|---|---|---|---|---|---|---|---|---|---|
| gemma-4-26b-a4b-it | 20 | 76/79 (96.2%) | 99/100 | 3 | 1 | 0/11 | 0/20 | 2/2 | 34.0 | 12.2 |
| llama-4-scout-17b-16e-instruct | 20 | 77/79 (97.5%) | 100/100 | 1 | 0 | 0/11 | 0/20 | 0/2 | 120.9 | 19.6 |
| mistral-small-3.1-24b-instruct | 20 | 75/79 (94.9%) | 99/100 | 0 | 0 | 7/11 | 7/20 | 0/2 | 87.1 | 16.3 |
| llama-3.2-11b-vision-instruct | 20 | 0/79 (0%) | 0/100 | 0 | 0 | 9/11 | 16/20 | 0/2 | 68.9 | 24.3 |
| moondream3.1-9B-A2B | 13 | 0/79 (0%) | 0/100 | 0 | 0 | 4/4 | 13/13 | 0/2 | 80.0 | 0.4 |
| qwen3.5:9b (local) | 20 | 73/79 (92.4%) | 95/100 | 1 | 0 | 0/11 | 0/20 | 2/2 | n/a (local) | 39.8 |
| gemma3:4b (local) | 20 | 61/79 (77.2%) | 80/100 | 11 | 3 | 9/11 | 0/20 | 0/2 | n/a (local) | 26.8 |

## With the second read

| Read model | Check model | Correct kept | Wrong ticked | Invented | Units per menu photo |
|---|---|---|---|---|---|
| gemma-4-26b-a4b-it | llama-4-scout-17b-16e-instruct | 50/76 (65.8%) | 2 | 1 | 85.3 |
| gemma-4-26b-a4b-it | mistral-small-3.1-24b-instruct | 61/76 (80.3%) | 3 | 1 | 74.4 |
| gemma-4-26b-a4b-it | llama-3.2-11b-vision-instruct | 41/76 (53.9%) | 1 | 0 | 104.3 |
| gemma-4-26b-a4b-it | moondream3.1-9B-A2B | 0/76 (0%) | 0 | 0 | 114.0 |
| gemma-4-26b-a4b-it | tesseract-js | 27/76 (35.5%) | 0 | 0 | 34.0 |
| llama-4-scout-17b-16e-instruct | gemma-4-26b-a4b-it | 72/77 (93.5%) | 1 | 0 | 127.6 |
| llama-4-scout-17b-16e-instruct | mistral-small-3.1-24b-instruct | 63/77 (81.8%) | 1 | 0 | 161.3 |
| llama-4-scout-17b-16e-instruct | llama-3.2-11b-vision-instruct | 42/77 (54.5%) | 0 | 0 | 191.1 |
| llama-4-scout-17b-16e-instruct | moondream3.1-9B-A2B | 0/77 (0%) | 0 | 0 | 200.9 |
| llama-4-scout-17b-16e-instruct | tesseract-js | 27/77 (35.1%) | 0 | 0 | 120.9 |
| mistral-small-3.1-24b-instruct | gemma-4-26b-a4b-it | 73/75 (97.3%) | 0 | 0 | 93.9 |
| mistral-small-3.1-24b-instruct | llama-4-scout-17b-16e-instruct | 51/75 (68%) | 0 | 0 | 138.4 |
| mistral-small-3.1-24b-instruct | llama-3.2-11b-vision-instruct | 42/75 (56%) | 0 | 0 | 157.4 |
| mistral-small-3.1-24b-instruct | moondream3.1-9B-A2B | 0/75 (0%) | 0 | 0 | 167.1 |
| mistral-small-3.1-24b-instruct | tesseract-js | 27/75 (36%) | 0 | 0 | 87.1 |
| llama-3.2-11b-vision-instruct | gemma-4-26b-a4b-it | 0/0 (n/a) | 0 | 0 | 75.6 |
| llama-3.2-11b-vision-instruct | llama-4-scout-17b-16e-instruct | 0/0 (n/a) | 0 | 0 | 120.1 |
| llama-3.2-11b-vision-instruct | mistral-small-3.1-24b-instruct | 0/0 (n/a) | 0 | 0 | 109.3 |
| llama-3.2-11b-vision-instruct | moondream3.1-9B-A2B | 0/0 (n/a) | 0 | 0 | 148.9 |
| llama-3.2-11b-vision-instruct | tesseract-js | 0/0 (n/a) | 0 | 0 | 68.9 |
| moondream3.1-9B-A2B | gemma-4-26b-a4b-it | 0/0 (n/a) | 0 | 0 | 86.7 |
| moondream3.1-9B-A2B | llama-4-scout-17b-16e-instruct | 0/0 (n/a) | 0 | 0 | 131.3 |
| moondream3.1-9B-A2B | mistral-small-3.1-24b-instruct | 0/0 (n/a) | 0 | 0 | 120.4 |
| moondream3.1-9B-A2B | llama-3.2-11b-vision-instruct | 0/0 (n/a) | 0 | 0 | 150.3 |
| moondream3.1-9B-A2B | tesseract-js | 0/0 (n/a) | 0 | 0 | 80.0 |
| qwen3.5:9b | gemma-4-26b-a4b-it | 69/73 (94.5%) | 0 | 0 | n/a (local read) |
| qwen3.5:9b | llama-4-scout-17b-16e-instruct | 52/73 (71.2%) | 0 | 0 | n/a (local read) |
| qwen3.5:9b | mistral-small-3.1-24b-instruct | 60/73 (82.2%) | 0 | 0 | n/a (local read) |
| qwen3.5:9b | llama-3.2-11b-vision-instruct | 42/73 (57.5%) | 1 | 0 | n/a (local read) |
| qwen3.5:9b | moondream3.1-9B-A2B | 0/73 (0%) | 0 | 0 | n/a (local read) |
| qwen3.5:9b | tesseract-js | 27/73 (37%) | 0 | 0 | n/a (local read) |
| gemma3:4b | gemma-4-26b-a4b-it | 56/61 (91.8%) | 11 | 3 | n/a (local read) |
| gemma3:4b | llama-4-scout-17b-16e-instruct | 46/61 (75.4%) | 5 | 1 | n/a (local read) |
| gemma3:4b | mistral-small-3.1-24b-instruct | 51/61 (83.6%) | 6 | 2 | n/a (local read) |
| gemma3:4b | llama-3.2-11b-vision-instruct | 35/61 (57.4%) | 3 | 1 | n/a (local read) |
| gemma3:4b | moondream3.1-9B-A2B | 0/61 (0%) | 0 | 0 | n/a (local read) |
| gemma3:4b | tesseract-js | 25/61 (41%) | 0 | 0 | n/a (local read) |

Units were measured at a 1,500-token read limit, except Gemma 4's two longest menus, read again at 3,000; other reads that limit cut off cost more than shown (see Menu length).

## Prices right by photo tag (no check)

| Model | painted | no_prices | printed | angle | glossy | sideways | glare | handwritten_marks | price_ranges | not_a_menu |
|---|---|---|---|---|---|---|---|---|---|---|
| gemma-4-26b-a4b-it | 0 invented | 0 invented | 76/79 | 0 invented | 22/22 | 2/2 turned | 47/50 | 35/38 | 35/38 | 0/11 wrong |
| llama-4-scout-17b-16e-instruct | 0 invented | 0 invented | 77/79 | 0 invented | 22/22 | 0/2 turned | 48/50 | 36/38 | 36/38 | 0/11 wrong |
| mistral-small-3.1-24b-instruct | 0 invented | 0 invented | 75/79 | 0 invented | 22/22 | 0/2 turned | 46/50 | 34/38 | 34/38 | 7/11 wrong |
| llama-3.2-11b-vision-instruct | 0 invented | 0 invented | 0/79 | 0 invented | 0/22 | 0/2 turned | 0/50 | 0/38 | 0/38 | 9/11 wrong |
| moondream3.1-9B-A2B | 0 invented | 0 invented | 0/79 | 0 invented | 0/22 | 0/2 turned | 0/50 | 0/38 | 0/38 | 4/4 wrong |
| qwen3.5:9b | 0 invented | 0 invented | 73/79 | 0 invented | 22/22 | 2/2 turned | 44/50 | 32/38 | 32/38 | 0/11 wrong |
| gemma3:4b | 0 invented | 0 invented | 61/79 | 0 invented | 21/22 | 0/2 turned | 33/50 | 21/38 | 21/38 | 9/11 wrong |

## Menu length

Output tokens a read wrote per menu line it returned, on complete reads of menus with at least 10 lines. A read the token limit cut off is marked cut off: it kept only the lines it had finished, so its returned count is the most that limit holds. A failed read returned nothing usable.

| Model | Menu | Lines | Returned | Output tokens | Tokens per line | Units | Result |
|---|---|---|---|---|---|---|---|
| gemma-4-26b-a4b-it | c00 | 13 | 13 | 465 | 35.8 | 18 | ok |
| gemma-4-26b-a4b-it | c01 | 61 | 58 | 2014 | 34.7 | 60 | ok |
| gemma-4-26b-a4b-it | c02 | 61 | 60 | 1362 | 22.7 | 42 | ok |
| gemma-4-26b-a4b-it | c05u | 22 | 22 | 962 | 43.7 | 31 | ok |
| gemma-4-26b-a4b-it | c06 | 9 | 9 | 429 | – | 17 | ok |
| gemma-4-26b-a4b-it | c07 | 44 | 44 | 1636 | 37.2 | 50 | ok |
| gemma-4-26b-a4b-it | c14 | 12 | 12 | 536 | 44.7 | 20 | ok |
| llama-4-scout-17b-16e-instruct | c00 | 13 | 13 | 379 | 29.2 | 81 | ok |
| llama-4-scout-17b-16e-instruct | c01 | 61 | 49 | 1500 | – | 168 | cut off |
| llama-4-scout-17b-16e-instruct | c02 | 61 | 51 | 1500 | – | 154 | cut off |
| llama-4-scout-17b-16e-instruct | c05u | 22 | 23 | 812 | 35.3 | 115 | ok |
| llama-4-scout-17b-16e-instruct | c06 | 9 | 9 | 352 | – | 79 | ok |
| llama-4-scout-17b-16e-instruct | c07 | 44 | 45 | 1411 | 31.4 | 161 | ok |
| llama-4-scout-17b-16e-instruct | c14 | 12 | 13 | 473 | 36.4 | 88 | ok |
| mistral-small-3.1-24b-instruct | c00 | 13 | 13 | 384 | 29.5 | 61 | ok |
| mistral-small-3.1-24b-instruct | c01 | 61 | 50 | 1500 | – | 117 | cut off |
| mistral-small-3.1-24b-instruct | c02 | 61 | 49 | 1466 | 29.9 | 107 | ok |
| mistral-small-3.1-24b-instruct | c05u | 22 | 22 | 866 | 39.4 | 85 | ok |
| mistral-small-3.1-24b-instruct | c06 | 9 | 9 | 389 | – | 61 | ok |
| mistral-small-3.1-24b-instruct | c07 | 44 | 43 | 1420 | 33.0 | 113 | ok |
| mistral-small-3.1-24b-instruct | c14 | 12 | 12 | 486 | 40.5 | 66 | ok |
| llama-3.2-11b-vision-instruct | c00 | 13 | 0 | 226 | – | 44 | failed: model answer has no JSON object |
| llama-3.2-11b-vision-instruct | c01 | 61 | 0 | 1500 | – | 122 | failed: model answer has no JSON object |
| llama-3.2-11b-vision-instruct | c02 | 61 | 0 | 513 | – | 61 | failed: model answer has no JSON object |
| llama-3.2-11b-vision-instruct | c05u | 22 | 0 | 341 | – | 51 | failed: model answer has no JSON object |
| llama-3.2-11b-vision-instruct | c06 | 9 | 0 | 145 | – | 39 | failed: model answer has no JSON object |
| llama-3.2-11b-vision-instruct | c07 | 44 | 0 | 1500 | – | 122 | cut off |
| llama-3.2-11b-vision-instruct | c14 | 12 | 0 | 222 | – | 43 | failed: model answer has no JSON object |
| moondream3.1-9B-A2B | c00 | 13 | 0 | 0 | – | 80 | failed: model answer is not JSON |
| moondream3.1-9B-A2B | c01 | 61 | 0 | 0 | – | 80 | failed: model answer is not JSON |
| moondream3.1-9B-A2B | c02 | 61 | 0 | 0 | – | 80 | failed: model answer is not JSON |
| moondream3.1-9B-A2B | c05u | 22 | 0 | 0 | – | 80 | failed: model answer is not JSON |
| moondream3.1-9B-A2B | c06 | 9 | 0 | 0 | – | 80 | failed: model answer is not JSON |
| moondream3.1-9B-A2B | c07 | 44 | 0 | 0 | – | 80 | failed: model answer is not JSON |
| moondream3.1-9B-A2B | c14 | 12 | 0 | 0 | – | 80 | failed: model answer is not JSON |
| qwen3.5:9b | c00 | 13 | 13 | 434 | 33.4 | n/a (local) | ok |
| qwen3.5:9b | c01 | 61 | 41 | 1500 | – | n/a (local) | cut off |
| qwen3.5:9b | c02 | 61 | 41 | 1500 | – | n/a (local) | cut off |
| qwen3.5:9b | c05u | 22 | 22 | 955 | 43.4 | n/a (local) | ok |
| qwen3.5:9b | c06 | 9 | 9 | 423 | – | n/a (local) | ok |
| qwen3.5:9b | c07 | 44 | 39 | 1500 | – | n/a (local) | cut off |
| qwen3.5:9b | c14 | 12 | 12 | 531 | 44.3 | n/a (local) | ok |
| gemma3:4b | c00 | 13 | 13 | 450 | 34.6 | n/a (local) | ok |
| gemma3:4b | c01 | 61 | 43 | 1500 | – | n/a (local) | cut off |
| gemma3:4b | c02 | 61 | 33 | 1140 | 34.5 | n/a (local) | ok |
| gemma3:4b | c05u | 22 | 22 | 937 | 42.6 | n/a (local) | ok |
| gemma3:4b | c06 | 9 | 9 | 399 | – | n/a (local) | ok |
| gemma3:4b | c07 | 44 | 40 | 1500 | – | n/a (local) | cut off |
| gemma3:4b | c14 | 12 | 12 | 544 | 45.3 | n/a (local) | ok |

## Live choice

Read with gemma-4-26b-a4b-it, check with mistral-small-3.1-24b-instruct: 96.2% of prices right, about 74.4 units a menu photo (the read alone is 34.0). Rule: among models that cost at most 78 units a menu photo (the 1000-unit pool less the 136-unit reserve, over 12 photos), the cheapest within 2 points of the best prices-right score, then the check that lets through the fewest wrong prices among those keeping at least 80% of the correct ones. Left out for not being scored on every photo: moondream3.1-9B-A2B.
