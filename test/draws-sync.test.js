import assert from "node:assert/strict";
import test from "node:test";

import {
  convertDrawFormat,
  fetchLatestIrccDraw,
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

test("retries IRCC 5xx responses twice with increasing jittered delays", async () => {
  const responses = [
    new Response(null, { status: 520 }),
    new Response(null, { status: 503 }),
    Response.json({ rounds: [irccDraw] }),
  ];
  const delays = [];
  const result = await fetchLatestIrccDraw({
    fetchImpl: async () => responses.shift(),
    wait: async (delay) => { delays.push(delay); },
  });
  assert.deepEqual(result, irccDraw);
  assert.equal(delays.length, 2);
  assert.ok(delays[0] >= 1_000 && delays[0] < 2_000);
  assert.ok(delays[1] >= 2_000 && delays[1] < 4_000);
});

test("does not retry an IRCC 403", async () => {
  let requests = 0;
  await assert.rejects(fetchLatestIrccDraw({
    fetchImpl: async () => {
      requests++;
      return new Response(null, { status: 403 });
    },
    browser: { quickAction: () => assert.fail("403 must not use Browser Run") },
  }), /HTTP 403/);
  assert.equal(requests, 1);
});

test("does not use Browser Run when ordinary IRCC fetch works", async () => {
  const result = await fetchLatestIrccDraw({
    fetchImpl: async () => Response.json({ rounds: [irccDraw] }),
    browser: { quickAction: () => assert.fail("HTTP 200 must not use Browser Run") },
  });
  assert.deepEqual(result, irccDraw);
});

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
