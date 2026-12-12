import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAaipDraw, parseAaipDraws, prepareAaipUpdate } from "../src/aaip-sync.js";

const opportunity = ["December 1, 2026", "Alberta Opportunity Stream", "57", "1,480"];
const enforcement = ["December 1, 2026", "Alberta Express Entry Stream – Law Enforcement Pathway", "49", "Less than 10"];
const row = (cells, tag) => `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join("")}</tr>`;
const page = (...rows) => `<table>${row([
  "Draw date",
  "Worker stream, pathway, initiative or other focus and selection parameters",
  "Minimum score of invited candidates",
  "Number of invitations",
], "th")}${rows.map((cells) => row(cells, "td")).join("")}</table>`;

test("parses same-day AAIP pathways and keeps suppressed counts as upper bounds", () => {
  const [exact, threshold] = parseAaipDraws(page(opportunity, enforcement));
  assert.notEqual(exact.id, threshold.id);
  assert.equal(exact.invitations, 1480);
  assert.equal(exact.minimum_score, 57);
  assert.equal(threshold.invitations, null);
  assert.equal(threshold.invitations_less_than, 10);
  assert.throws(() => parseAaipDraws(page(opportunity.slice(0, 3))), /Incomplete AAIP draw row/);
});

test("retains the AAIP archive, applies corrections and rejects missing or duplicate live rows", () => {
  const archive = normalizeAaipDraw(["February 3, 2025", "Rural Renewal Stream", "68", "190"]);
  const live = parseAaipDraws(page(opportunity, enforcement));
  const initial = prepareAaipUpdate({ meta: {}, draws: [archive] }, live);
  const corrected = parseAaipDraws(page(opportunity, [...enforcement.slice(0, 3), "10"]));
  assert.equal(prepareAaipUpdate(initial.data, live).changed, false);
  assert.equal(prepareAaipUpdate(initial.data, corrected).data.draws.length, 3);
  assert.deepEqual(prepareAaipUpdate(initial.data, corrected).newDraws, []);
  assert.throws(() => prepareAaipUpdate(initial.data, live.slice(0, 1)), /missing from source/);
  assert.throws(() => prepareAaipUpdate(initial.data, [...live, live[0]]), /Duplicate AAIP/);
});
