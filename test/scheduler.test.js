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

test("commits both Atlantic PNP updates before sending authenticated notifications", async (t) => {
  const files = [];
  const notifications = [];
  let published = false;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const { hostname, pathname } = new URL(input);
    if (hostname === "www.princeedwardisland.ca") return new Response(`
      <table><tr><th>Invitation Date</th><th>Business Work Permit Entrepreneur Invitations</th>
      <th>Minimum Point Threshold for Business Invitations</th><th>Labour &amp; Express Entry Invitations</th>
      <th>Invitation Totals for 2026</th><th>Selection Attributes</th></tr>
      <tr><td>12/16/2026</td><td>0</td><td>-</td><td>103</td><td>103</td><td></td></tr></table>`);
    if (hostname === "www.gnb.ca") return new Response(`
      <h3>Strategic Initiative</h3><table><tr><td>Date of draw</td><td>November 2, 2026</td></tr>
      <tr><td>Cut-off date and time</td><td>November 1, 2026</td></tr>
      <tr><td>Invitations issued</td><td>192</td></tr></table>`);
    if (hostname === "webhook.example") {
      assert.ok(published);
      assert.equal(init.headers.Authorization, "Bearer test-webhook-token");
      notifications.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
    }
    if (hostname !== "api.github.com") return new Response(null, { status: 403 });
    if (pathname.endsWith("/git/ref/heads/main")) return Response.json({ object: { sha: "head" } });
    if (pathname.includes("/contents/")) return Response.json({ meta: {}, draws: [] });
    if (pathname.endsWith("/git/commits/head")) return Response.json({ tree: { sha: "base-tree" } });
    if (pathname.endsWith("/git/blobs")) return Response.json({ sha: "blob" });
    if (pathname.endsWith("/git/trees")) {
      files.push(...JSON.parse(init.body).tree.map(({ path }) => path));
      return Response.json({ sha: "tree" });
    }
    if (pathname.endsWith("/git/commits")) return Response.json({ sha: "commit" });
    assert.ok(pathname.endsWith("/git/refs/heads/main"));
    published = true;
    return Response.json({ object: { sha: "commit" } });
  });
  const result = await syncLatestDraw({
    GITHUB_OWNER: "test", GITHUB_REPO: "draws", GITHUB_BRANCH: "main", GITHUB_TOKEN: "test",
    WEBHOOK_API: "https://webhook.example/", DRAW_WEBHOOK_TOKEN: "test-webhook-token",
  });
  assert.equal(result.peipnpAdded, 1);
  assert.equal(result.nbpnpAdded, 1);
  assert.deepEqual(files, ["data/peipnp.json", "data/nbpnp.json"]);
  assert.deepEqual(notifications.map(({ program, invitationsIssued }) => [program, invitationsIssued]),
    [["PEIPNP", 103], ["NBPNP", 192]]);
});
