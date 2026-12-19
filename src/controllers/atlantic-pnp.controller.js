const pei = require("../../data/peipnp.json");
const nb = require("../../data/nbpnp.json");

function drawEndpoints(bundled) {
  const program = bundled.meta.program;
  const header = `X-${program}-Data-Source`;
  async function getData(c) {
    const { GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH } = c.env ?? {};
    if (GITHUB_OWNER && GITHUB_REPO && GITHUB_BRANCH) {
      const ref = [GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH].map(encodeURIComponent).join("/");
      try {
        const path = `data/${program.toLowerCase()}.json`;
        const response = await fetch(`https://raw.githubusercontent.com/${ref}/${path}`, {
          signal: AbortSignal.timeout(3_000),
        });
        if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
        const data = await response.json();
        if (data.meta?.program !== program ||
            !(Date.parse(data.meta.generated_at) >= Date.parse(bundled.meta.generated_at)) ||
            !data.streams || !Array.isArray(data.draws) || !data.draws.length) {
          throw new Error("GitHub snapshot is invalid or older than the bundled snapshot");
        }
        c.header(header, "github");
        return data;
      } catch (error) {
        console.warn(JSON.stringify({ message: `Using bundled ${program} snapshot`, error: String(error) }));
      }
    }
    c.header(header, "bundle");
    return bundled;
  }
  return {
    async draws(c) {
      const year = c.req.query("year");
      const stream = c.req.query("stream_key")?.toLowerCase();
      const { draws } = await getData(c);
      return c.json({ draws: draws.filter((draw) =>
        (!year || String(draw.year) === year) && (!stream || draw.stream_key === stream)) });
    },
    async details(c) {
      const { meta, streams, draws } = await getData(c);
      const years = [...new Set(draws.map((draw) => draw.year))].sort((a, b) => b - a);
      return c.json({ meta, streams, years });
    },
  };
}

module.exports = { peiPnp: drawEndpoints(pei), nbPnp: drawEndpoints(nb) };
