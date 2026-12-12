import { readFile, writeFile } from "node:fs/promises";
import { fetchOinpDraws, parseOinpDraws, prepareOinpUpdate } from "../src/oinp-sync.js";

const path = new URL("../data/oinp.json", import.meta.url);
const snapshotPath = process.argv[2];
const existing = JSON.parse(await readFile(path, "utf8"));
const sourceDraws = snapshotPath
  ? parseOinpDraws(await readFile(snapshotPath, "utf8"))
  : await fetchOinpDraws();
const update = prepareOinpUpdate(existing, sourceDraws);
if (update.changed) await writeFile(path, `${JSON.stringify(update.data, null, 2)}\n`);
console.log(`OINP backfill added ${update.newDraws.length} draws (${update.data.draws.length} total).`);
