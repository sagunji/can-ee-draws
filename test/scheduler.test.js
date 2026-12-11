import assert from "node:assert/strict";
import test from "node:test";
import { handleScheduledDrawSync, isDrawPollingTime } from "../src/scheduler.js";

for (const [season, date, startHour, endHour] of [
  ["EST", "2026-12-11", 14, 21],
  ["EDT", "2026-07-10", 13, 20],
]) {
  test(`polls from 9 a.m. until the 4 p.m. cutoff in ${season}`, () => {
    const start = Date.parse(`${date}T${startHour}:00:00Z`);
    const end = Date.parse(`${date}T${endHour}:00:00Z`);
    assert.equal(isDrawPollingTime(start - 1), false);
    assert.equal(isDrawPollingTime(start), true);
    assert.equal(isDrawPollingTime(end - 5 * 60_000), true);
    assert.equal(isDrawPollingTime(end), false);
  });
}

test("skips weekends and after-hours events before starting the sync", async () => {
  for (const time of ["2026-12-12T16:00:00Z", "2026-12-11T21:00:00Z"]) {
    await handleScheduledDrawSync({ scheduledTime: Date.parse(time) }, {});
  }
});
