import { Hono } from "hono";
import { cors } from "hono/cors";
import { getApiInfo } from "./controllers/api.controller";
import { getPoolStats, getPoolProgress } from "./controllers/pool.controller";
import { getCategories } from "./controllers/category.controller";
import { getDraws, getLatestDraw } from "./controllers/draws.controller";
import { getRegionalDraws, getRegionalDrawsDetails } from "./controllers/regional-draws.controller";
import { getOINPDraws, getOINPDetails } from "./controllers/oinp.controller";
import { getBCPNPDraws, getBCPNPDetails } from "./controllers/bcpnp.controller";
import { getNLPNPDraws, getNLPNPDetails } from "./controllers/nlpnp.controller";
import { getAAIPDraws, getAAIPDetails } from "./controllers/aaip.controller";
import { getSINPDraws, getSINPDetails } from "./controllers/sinp.controller";
import { peiPnp, nbPnp } from "./controllers/atlantic-pnp.controller";
import { getProvincialDraws } from "./controllers/provincial-draws.controller";
import { handleScheduledDrawSync } from "./scheduler";

const app = new Hono();

app.use("*", cors());

app.get("/", async (c) => {
  return await getApiInfo(c);
});

app.get("/api/categories", async (c) => {
  return await getCategories(c);
});

app.get("/api/pool", async (c) => {
  return await getPoolStats(c);
});

app.get("/api/pool/progress", async (c) => {
  return await getPoolProgress(c);
});

app.get("/api/draws", async (c) => {
  return await getDraws(c);
});

app.get("/api/draws/latest", async (c) => {
  return await getLatestDraw(c);
});

app.get("/api/draws/regional", async (c) => {
  return await getRegionalDraws(c);
});

app.get("/api/draws/regional/details", async (c) => {
  return await getRegionalDrawsDetails(c);
});

app.get("/api/draws/oinp", async (c) => {
  return await getOINPDraws(c);
});

app.get("/api/draws/oinp/details", async (c) => {
  return await getOINPDetails(c);
});

app.get("/api/draws/bcpnp", async (c) => {
  return await getBCPNPDraws(c);
});

app.get("/api/draws/bcpnp/details", async (c) => {
  return await getBCPNPDetails(c);
});

app.get("/api/draws/nlpnp", getNLPNPDraws);
app.get("/api/draws/nlpnp/details", getNLPNPDetails);

app.get("/api/draws/aaip", getAAIPDraws);
app.get("/api/draws/aaip/details", getAAIPDetails);

app.get("/api/draws/sinp", getSINPDraws);
app.get("/api/draws/sinp/details", getSINPDetails);

app.get("/api/draws/peipnp", peiPnp.draws);
app.get("/api/draws/peipnp/details", peiPnp.details);
app.get("/api/draws/nbpnp", nbPnp.draws);
app.get("/api/draws/nbpnp/details", nbPnp.details);
app.get("/api/draws/provincial", (c) => getProvincialDraws(c, app));

// Export the Worker handlers
export default {
  fetch: app.fetch,
  scheduled: handleScheduledDrawSync,
};
