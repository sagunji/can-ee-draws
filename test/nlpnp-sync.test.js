import assert from "node:assert/strict";
import test from "node:test";
import { parseNlpnpDraws, prepareNlpnpUpdate } from "../src/nlpnp-sync.js";

const row = (date, total, notes) => `<tr><td>${date}</td><td>${total}</td><td>${notes}</td></tr>`;
const page = (...rows) => `<table><thead>
  <tr><td>Date Issued</td><td>Number of ITAs Issued</td><td>Notes</td></tr>
  </thead><tbody>${rows.join("")}</tbody></table>`;
const historical = row("April 3, 2025", "1,006", "NLPNP &ndash; 1,001, AIP &ndash; 05");
const current = row("December 7, 2026", "34", "NLPNP &ndash; 26,<br>AIP &ndash; 8");

test("reads only NLPNP invitations and validates combined source totals", () => {
  const aipOnly = row("December 8, 2026", "5", "AIP &ndash; 5");
  const draws = parseNlpnpDraws(page(historical, current, aipOnly));
  assert.deepEqual(draws.map(({ year, invitations }) => [year, invitations]), [[2025, 1001], [2026, 26]]);
  assert.equal(draws[1].minimum_score, null);
  assert.throws(() => parseNlpnpDraws(page(current.replace(">34<", ">35<"))), /do not add up/);
  assert.throws(() => parseNlpnpDraws(page(current, current)), /Duplicate NLPNP draw/);
});

test("sync retains archived years, accepts corrections and rejects truncated current results", () => {
  const source = parseNlpnpDraws(page(historical, current));
  const initial = prepareNlpnpUpdate({ meta: {}, draws: [] }, source);
  assert.equal(prepareNlpnpUpdate(initial.data, source).changed, false);
  assert.throws(() => prepareNlpnpUpdate(initial.data, [source[0]]), /missing from source/);

  const corrected = { ...source[1], invitations: 25 };
  const newDraw = parseNlpnpDraws(page(row("December 8, 2026", "10", "NLPNP &ndash; 10")))[0];
  const update = prepareNlpnpUpdate(initial.data, [corrected, newDraw]);
  assert.deepEqual(update.newDraws, [newDraw]);
  assert.deepEqual(update.data.draws, [newDraw, corrected, source[0]]);
  assert.throws(() => prepareNlpnpUpdate(update.data, [newDraw]), /missing from source/);
});
