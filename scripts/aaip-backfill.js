import { readFile, writeFile } from "node:fs/promises";
import { AAIP_PATH, fetchAaipDraws, normalizeAaipDraw, parseAaipDraws, prepareAaipUpdate } from "../src/aaip-sync.js";

function parseArchive(text) {
  const lines = text.split(/[\r\n\f]+/).map((line) => line.trim()).filter((line) =>
    line && !/^(?:Page\s*\||©\d{4} Government of Alberta|Classification:)/i.test(line));
  const headings = /^([A-Z][a-z]+ \d{1,2}, 2025) [–-] (.+)$/;
  const draws = [];
  for (let i = 0; i < lines.length; i++) {
    const heading = headings.exec(lines[i]);
    if (!heading || /\.{3,}/.test(heading[2])) continue; // Skip the table of contents.
    const count = /^• Number of Invitations:\s*(.+)$/i.exec(lines[i + 1]);
    const score = /^• Minimum WEOI Score of invited candidates:\s*(.+)$/i.exec(lines[i + 2]);
    if (!count || !score) throw new Error(`Incomplete AAIP archive draw: ${lines[i]}`);
    draws.push(normalizeAaipDraw([heading[1], heading[2], score[1], count[1]]));
  }
  if (draws.length !== 77 || lines.filter((line) => /^• Number of Invitations:/i.test(line)).length !== draws.length) {
    throw new Error(`Expected all 77 AAIP draw records from the official 2025 summary, found ${draws.length}`);
  }
  return draws;
}

const [htmlPath, archiveTextPath] = process.argv.slice(2);
const path = new URL(`../${AAIP_PATH}`, import.meta.url);
const existing = JSON.parse(await readFile(path, "utf8"));
const live = htmlPath ? parseAaipDraws(await readFile(htmlPath, "utf8")) : await fetchAaipDraws();
const archive = archiveTextPath ? parseArchive(await readFile(archiveTextPath, "utf8")) : [];
const update = prepareAaipUpdate(existing, [...archive, ...live]);
if (update.changed) await writeFile(path, `${JSON.stringify(update.data, null, 2)}\n`);
console.log(`AAIP backfill added ${update.newDraws.length} draws (${update.data.draws.length} total).`);
