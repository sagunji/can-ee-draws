import { readFile, writeFile } from "node:fs/promises";
import { extractSinpDraws, fetchSinpDraws, prepareSinpUpdate, SINP_PATH } from "../src/sinp-sync.js";

const path = new URL(`../${SINP_PATH}`, import.meta.url);
const existing = JSON.parse(await readFile(path, "utf8"));
const source = process.argv[2]
  ? await extractSinpDraws(await readFile(process.argv[2]))
  : await fetchSinpDraws();
const update = prepareSinpUpdate(existing, source);
if (update.changed) await writeFile(path, `${JSON.stringify(update.data, null, 2)}\n`);
console.log(`SINP backfill added ${update.newDraws.length} draws (${update.data.draws.length} total).`);
