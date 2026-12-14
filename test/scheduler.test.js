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

test("commits and notifies a draw fetched via Browser Run after an IRCC 520", async (t) => {
  const files = [];
  let branchUpdated = false;
  let directRequests = 0;
  let browserRequests = 0;
  const notifications = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    if (url.hostname === "www.canada.ca") {
      directRequests++;
      return new Response(null, { status: 520 });
    }
    if (url.hostname === "notifications.example") {
      assert.equal(branchUpdated, true);
      assert.equal(init.method, "POST");
      notifications.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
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
    WEBHOOK_API: "https://notifications.example/api/notify",
    IRCC_BROWSER: {
      async quickAction(action, options) {
        browserRequests++;
        assert.equal(action, "scrape");
        assert.equal(options.url, "https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json");
        assert.deepEqual(options.elements, [{ selector: "pre" }]);
        const text = JSON.stringify({ rounds: [{
          drawNumber: "459", drawDate: "2026-12-14", drawName: "General",
          drawSize: "100", drawCRS: "450",
        }] });
        return Response.json({ success: true, result: [{ results: [{ text }] }] });
      },
    },
  });
  assert.equal(result.status, "partial");
  assert.equal(result.drawNumber, 459);
  assert.ok(result.failures.some(({ source, error }) => source === "OINP" && error.includes("403")));
  assert.deepEqual(files, ["data/ee-draws.json", "data/distribution.json"]);
  assert.equal(branchUpdated, true);
  assert.equal(directRequests, 1);
  assert.equal(browserRequests, 1);
  assert.deepEqual(notifications, [{
    drawNumber: 459, date: "2026-12-14", invitationsIssued: 100,
    minimumCRS: 450, category: "General", year: "2026",
  }]);
});
