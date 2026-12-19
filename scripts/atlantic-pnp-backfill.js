import { readFile, writeFile } from "node:fs/promises";
import { fetchPeipnpDraws, parsePeipnpDraws, PEIPNP_PATH, preparePeipnpUpdate } from "../src/peipnp-sync.js";
import { fetchNbpnpDraws, parseNbpnpDraws, NBPNP_PATH, prepareNbpnpUpdate } from "../src/nbpnp-sync.js";

const sources = {
  peipnp: [PEIPNP_PATH, fetchPeipnpDraws, parsePeipnpDraws, preparePeipnpUpdate],
  nbpnp: [NBPNP_PATH, fetchNbpnpDraws, parseNbpnpDraws, prepareNbpnpUpdate],
};
const [, , program, savedPage] = process.argv;
if (!Object.hasOwn(sources, program)) throw new Error("Expected peipnp or nbpnp");
const [snapshotPath, fetchDraws, parseDraws, prepareUpdate] = sources[program];
const path = new URL(`../${snapshotPath}`, import.meta.url);
const existing = JSON.parse(await readFile(path, "utf8"));
const draws = savedPage ? parseDraws(await readFile(savedPage, "utf8")) : await fetchDraws();
const update = prepareUpdate(existing, draws);
if (update.changed) await writeFile(path, `${JSON.stringify(update.data, null, 2)}\n`);
console.log(`${program.toUpperCase()} backfill added ${update.newDraws.length} draws (${update.data.draws.length} total).`);
