import assert from "node:assert/strict";
import test from "node:test";
import { handleScheduledDrawSync, isDrawPollingTime, syncLatestDraw } from "../src/scheduler.js";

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

test("commits a successful IRCC update when provincial feeds fail", async (t) => {
  const files = [];
  let branchUpdated = false;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    if (url.hostname === "www.canada.ca") {
      return Response.json({ rounds: [{
        drawNumber: "459", drawDate: "2026-12-14", drawName: "General",
        drawSize: "100", drawCRS: "450",
      }] });
    }
    if (url.hostname === "www.ontario.ca") {
      assert.equal(init.headers.Accept, "text/html");
      assert.match(init.headers["User-Agent"], /can-ee-draws.*github\.com/);
    }
    if (url.hostname !== "api.github.com") return new Response(null, { status: 403 });
    const path = url.pathname;
    if (path.endsWith("/git/ref/heads/main")) return Response.json({ object: { sha: "head" } });
    if (path.endsWith("/ee-draws.json")) return Response.json({ draws: [] });
    if (path.includes("/contents/")) return Response.json([]);
    if (path.endsWith("/git/commits/head")) return Response.json({ tree: { sha: "base-tree" } });
    if (path.endsWith("/git/blobs")) return Response.json({ sha: "blob" });
    if (path.endsWith("/git/trees")) {
      files.push(...JSON.parse(init.body).tree.map(({ path }) => path));
      return Response.json({ sha: "new-tree" });
    }
    if (path.endsWith("/git/commits")) return Response.json({ sha: "new-commit" });
    if (path.endsWith("/git/refs/heads/main")) {
      branchUpdated = true;
      return Response.json({ object: { sha: "new-commit" } });
    }
    assert.fail(`Unexpected request to ${url}`);
  });

  const result = await syncLatestDraw({
    GITHUB_OWNER: "test", GITHUB_REPO: "draws", GITHUB_BRANCH: "main",
    GITHUB_TOKEN: "test-token",
  });
  assert.equal(result.status, "partial");
  assert.equal(result.drawNumber, 459);
  assert.ok(result.failures.some(({ source, error }) => source === "OINP" && error.includes("403")));
  assert.deepEqual(files, ["data/ee-draws.json", "data/distribution.json"]);
  assert.equal(branchUpdated, true);
});
