import assert from "node:assert/strict";
import test from "node:test";

import {
  convertDrawFormat,
  mapCategory,
  prepareDrawUpdates,
} from "../src/draws-sync.js";

const irccDraw = {
  drawNumber: "458",
  drawDate: "2026-12-09",
  drawName: "French-Language proficiency",
  drawSize: "6,000",
  drawCRS: "410",
  dd1: "800",
  dd18: "250,000",
};

test("normalizes the latest IRCC draw", () => {
  assert.equal(mapCategory(irccDraw.drawName), "French");
  assert.deepEqual(convertDrawFormat(irccDraw), {
    drawNumber: 458,
    date: "2026-12-09",
    invitationsIssued: 6000,
    minimumCRS: 410,
    category: "French",
    year: "2026",
  });
});

test("adds a missing draw and distribution", () => {
  const result = prepareDrawUpdates(irccDraw, { draws: [] }, []);

  assert.equal(result.changed, true);
  assert.equal(result.newDraw.drawNumber, 458);
  assert.equal(result.draws.draws[0].drawNumber, 458);
  assert.equal(result.distributions[0].drawNumber, 458);
  assert.equal(result.distributions[0].ranges.length, 18);
});

test("is idempotent when both records already exist", () => {
  const first = prepareDrawUpdates(irccDraw, { draws: [] }, []);
  const second = prepareDrawUpdates(
    irccDraw,
    first.draws,
    first.distributions,
  );

  assert.equal(second.changed, false);
  assert.equal(second.newDraw, null);
});

test("repairs a missing distribution without sending a new-draw notification", () => {
  const draw = convertDrawFormat(irccDraw);
  const result = prepareDrawUpdates(irccDraw, { draws: [draw] }, []);

  assert.equal(result.changed, true);
  assert.equal(result.newDraw, null);
  assert.equal(result.distributions[0].drawNumber, 458);
});

test("rejects malformed repository data", () => {
  assert.throws(
    () => prepareDrawUpdates(irccDraw, {}, []),
    /does not contain a draws array/,
  );
});
