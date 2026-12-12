import { readFile, writeFile } from "node:fs/promises";
import { fetchBcpnpDraws, parseBcpnpDraws, prepareBcpnpUpdate } from "../src/bcpnp-sync.js";

const path = new URL("../data/bcpnp.json", import.meta.url);
const snapshotPath = process.argv[2];
const existing = JSON.parse(await readFile(path, "utf8"));
const sourceDraws = snapshotPath
  ? parseBcpnpDraws(await readFile(snapshotPath, "utf8"))
  : await fetchBcpnpDraws();
const update = prepareBcpnpUpdate(existing, sourceDraws);
if (update.changed) await writeFile(path, `${JSON.stringify(update.data, null, 2)}\n`);
console.log(`BC PNP backfill added ${update.newDraws.length} cohorts (${update.data.draws.length} total).`);
