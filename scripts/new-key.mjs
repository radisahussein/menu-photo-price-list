// Prints a random caller key and the SQL that registers its hash. Only the hash is stored.
import { createHash, randomBytes } from "node:crypto";

const name = process.argv[2];
if (!name) {
  console.error("usage: node scripts/new-key.mjs <caller name>");
  process.exit(1);
}
const key = randomBytes(24).toString("base64url");
const hash = createHash("sha256").update(key).digest("hex");
console.log(`key: ${key}`);
console.log(`INSERT INTO callers (key_hash, name) VALUES ('${hash}', '${name.replace(/'/g, "''")}');`);
