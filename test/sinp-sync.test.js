import assert from "node:assert/strict";
import test from "node:test";
import { parseSinpDraws, prepareSinpUpdate } from "../src/sinp-sync.js";

function item(str, x, y) {
  return { str, x, y };
}

function row(y, month, rest, category, score, invitations) {
  const categoryLines = category.split(" ");
  return [
    item(month, 83.5, y), item(rest, 88.7, y - 13.4),
    item(categoryLines[0], 149.4, y), item(categoryLines[1], 149.4, y - 13.4),
    item(String(score), 239.6, y), item(String(invitations), 307.9, y),
  ];
}

test("parses positioned SINP PDF rows and distinguishes same-day selections", () => {
  const draws = parseSinpDraws([[
    ...row(420, "September", "12, 2024", "Occupations In-Demand", 88, 32),
    ...row(230, "September", "12, 2024", "Express Entry", 88, 57),
    ...row(120, "September", "12, 2024", "Express Entry", 88, 10),
  ]]);
  assert.deepEqual(draws.map(({ id, minimum_score, invitations }) => [id, minimum_score, invitations]), [
    ["sinp-2024-09-12-occupations_in_demand-1", 88, 32],
    ["sinp-2024-09-12-express_entry-1", 88, 57],
    ["sinp-2024-09-12-express_entry-2", 88, 10],
  ]);
  assert.throws(() => parseSinpDraws([[...row(100, "September", "12, 2024", "Unknown", 88, 10)]]), /category/);
  const special = parseSinpDraws([[
    item("February 16,", 79.9, 100), item("2023", 97, 86.6),
    item("65", 239.6, 100), item("1", 310.6, 100),
  ]])[0];
  assert.equal(special.stream_key, "special_measure");
});

test("retains SINP history, applies corrections and rejects truncated results", () => {
  const source = parseSinpDraws([[
    ...row(420, "September", "12, 2024", "Occupations In-Demand", 88, 32),
    ...row(230, "September", "12, 2024", "Express Entry", 88, 57),
  ]]);
  const initial = prepareSinpUpdate({ meta: {}, streams: {}, draws: [] }, source);
  assert.equal(prepareSinpUpdate(initial.data, source).changed, false);
  assert.throws(() => prepareSinpUpdate(initial.data, source.slice(0, 1)), /missing from source/);
  const corrected = [{ ...source[0], invitations: 31 }, source[1]];
  const update = prepareSinpUpdate(initial.data, corrected);
  assert.deepEqual(update.newDraws, []);
  assert.equal(update.data.draws.find(({ id }) => id === source[0].id).invitations, 31);
});
