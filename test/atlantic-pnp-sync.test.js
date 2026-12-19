import assert from "node:assert/strict";
import test from "node:test";
import { parsePeipnpDraws, preparePeipnpUpdate } from "../src/peipnp-sync.js";
import { parseNbpnpDraws, prepareNbpnpUpdate } from "../src/nbpnp-sync.js";

const row = (...cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
const table = (...rows) => `<table>${rows.join("")}</table>`;
const peiHeader = row("Invitation Date", "Business Work Permit<br>Entrepreneur Invitations",
  "Minimum Point Threshold<br>for Business Invitations", "Labour &amp; Express Entry Invitations",
  "Invitation Totals for 2026", "Selection Attributes");
const nbHeader = row("Date of draw", "Stream", "Cut-off date and time", "Pathways",
  "Occupational categories selected", "Invitations issued / Applications selected");
const empty = { meta: {}, streams: {}, draws: [] };

test("PEI validates totals, keeps the business score separate, and handles shared selection notes", () => {
  const first = row("12/9/2026", "2", "85", "101", "103", "Priority occupations");
  const second = row("12/16/2026", "0", "-", "103", "103", "^");
  const draws = parsePeipnpDraws(table(peiHeader, first, second, row("Total")));
  assert.deepEqual(draws.map((draw) => [
    draw.date_issued, draw.invitations, draw.business_minimum_score, draw.selection_attributes,
  ]), [
    ["2026-12-09", 103, 85, "Priority occupations"],
    ["2026-12-16", 103, null, "Priority occupations"],
  ]);
  const seeded = preparePeipnpUpdate(empty, draws).data;
  assert.equal(preparePeipnpUpdate(seeded, draws).changed, false);
  assert.throws(() => preparePeipnpUpdate(seeded, draws.slice(0, 1)), /missing from source/);
  assert.throws(() => parsePeipnpDraws(table(peiHeader, second.replace(">103</td><td>^", ">104</td><td>^"))), /add up/);
  assert.throws(() => parsePeipnpDraws("<title>Quick security check</title>"), /No PEI PNP draw rows/);
});

test("NB keeps grouped rounds intact and deduplicates rounds moving from latest to the archive", () => {
  const archiveRow = row("September 15 to 18, 2026", "New Brunswick Skilled Worker Stream",
    "September 13, 2026", "New Brunswick Graduates<br>New Brunswick Experience", "Construction", "197");
  const latest = `<h3>New Brunswick Skilled Worker stream</h3>${table(
    row("Date of draw", "September 15–18, 2026"), row("Cut-off date and time", "September 13, 2026"),
    row("Pathways", "New Brunswick Experience<br>New Brunswick Graduates"),
    row("Occupational categories selected", "Construction"), row("Invitations issued", "197"),
  )}`;
  const archive = table(nbHeader, archiveRow,
    row("September 10, 2026", "Atlantic Immigration Program", "September 9, 2026", "", "Construction", "60"));
  const source = parseNbpnpDraws(latest + archive);
  assert.equal(source.length, 1);
  assert.deepEqual([source[0].date_issued, source[0].date_issued_end, source[0].invitations],
    ["2026-09-15", "2026-09-18", 197]);
  const seeded = prepareNbpnpUpdate(empty, parseNbpnpDraws(latest)).data;
  assert.equal(prepareNbpnpUpdate(seeded, parseNbpnpDraws(archive)).newDraws.length, 0);
  assert.throws(() => parseNbpnpDraws(latest + archive.replace(">197<", ">198<")), /Conflicting/);
});
