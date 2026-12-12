import { readFile, writeFile } from "node:fs/promises";
import { fetchNlpnpDraws, NLPNP_PATH, parseNlpnpDraws, prepareNlpnpUpdate } from "../src/nlpnp-sync.js";

const path = new URL(`../${NLPNP_PATH}`, import.meta.url);
const existing = JSON.parse(await readFile(path, "utf8"));
const source = process.argv[2]
  ? parseNlpnpDraws(await readFile(process.argv[2], "utf8"))
  : await fetchNlpnpDraws();
const update = prepareNlpnpUpdate(existing, source);
if (update.changed) await writeFile(path, `${JSON.stringify(update.data, null, 2)}\n`);
console.log(`NLPNP backfill added ${update.newDraws.length} draws (${update.data.draws.length} total).`);
