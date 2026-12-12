import assert from "node:assert/strict";
import test from "node:test";
import { notifyNewDraw } from "../src/notify.js";

test("the shared notifier authenticates OINP events without changing IRCC requests", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  const url = "https://notify.test/api/notify";
  const oinp = { program: "OINP", category: "OINP — Ontario Workforce Priority" };
  await assert.rejects(notifyNewDraw(url, oinp), /OINP webhook credential/);
  assert.equal(fetchMock.mock.callCount(), 0);
  await notifyNewDraw(url, oinp, "local-fixture");
  assert.equal(fetchMock.mock.calls[0].arguments[1].headers.Authorization, "Bearer local-fixture");
  assert.deepEqual(JSON.parse(fetchMock.mock.calls[0].arguments[1].body), oinp);
  await notifyNewDraw(url, { drawNumber: 123 });
  assert.equal(fetchMock.mock.calls[1].arguments[1].headers.Authorization, undefined);
});
