import assert from "node:assert/strict";
import test from "node:test";
import { parseOinpDraws, prepareOinpUpdate } from "../src/oinp-sync.js";

const row = (count, score, note) => `
  <tr><td>Dec&nbsp;1, 2026</td><td>${count}</td>
  <td>August 4, 2026 &ndash; Nov 30, 2026</td><td>${score}</td><td>${note}</td></tr>`;
const page = `
  <h2>Invitations to apply issued in 2026 to date</h2>
  <h3>Ontario Workforce Priority Stream</h3>
  <table><thead><tr><th>Date issued</th><th>Number of invitations issued</th>
  <th>Date profiles created</th><th>Score range</th><th>Notes</th></tr></thead>
  <tbody>
  ${row("1,019", "89 and above", "Targeted draw for <abbr>TEER</abbr> 0–3 healthcare occupations.")}
  ${row("9", "N/A", "Targeted draw for <abbr>TEER</abbr> 4–5 healthcare occupations.")}
  </tbody></table>`;

test("parses distinct same-day OINP cohorts and decodes table markup", () => {
  const [first, second] = parseOinpDraws(page);
  assert.notEqual(first.id, second.id);
  assert.equal(first.invitations, 1019);
  assert.equal(first.score_min, 89);
  assert.equal(first.profiles_created_from, "2026-08-04");
  assert.equal(first.profiles_created_to, "2026-11-30");
  assert.equal(second.score_min, null);
});

test("preserves legacy IDs, applies corrections and rejects partial tables", () => {
  const source = parseOinpDraws(page);
  const legacy = { ...source[0], id: "oinp-2026-12-01-legacy" };
  const update = prepareOinpUpdate({ meta: {}, streams: {}, draws: [legacy] }, source);
  assert.deepEqual(update.data.draws.map(({ id }) => id), [legacy.id, source[1].id]);
  assert.deepEqual(update.newDraws, [source[1]]);
  assert.equal(prepareOinpUpdate(update.data, source).changed, false);
  const corrected = prepareOinpUpdate(update.data, [source[0], { ...source[1], invitations: 10 }]);
  assert.equal(corrected.data.draws[1].invitations, 10);
  assert.deepEqual(corrected.newDraws, []);
  assert.throws(() => prepareOinpUpdate(update.data, source.slice(0, 1)), /missing from source/);
  assert.throws(() => parseOinpDraws(page.replace("<th>Notes</th>", "")), /table layout/);
});
