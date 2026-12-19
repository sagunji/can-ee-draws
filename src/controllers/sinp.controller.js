const bundledData = require("../../data/sinp.json");

async function getSinpData(c) {
  const { GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH } = c.env ?? {};
  if (GITHUB_OWNER && GITHUB_REPO && GITHUB_BRANCH) {
    const ref = [GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH].map(encodeURIComponent).join("/");
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${ref}/data/sinp.json`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
      const data = await response.json();
      if (data.meta?.program !== "SINP" ||
          !(Date.parse(data.meta.generated_at) >= Date.parse(bundledData.meta.generated_at)) ||
          !Array.isArray(data.draws) || !data.draws.length) {
        throw new Error("GitHub SINP snapshot is invalid or older than the bundled snapshot");
      }
      c.header("X-SINP-Data-Source", "github");
      return data;
    } catch (error) {
      console.warn(JSON.stringify({ message: "Using bundled SINP snapshot", error: error.message }));
    }
  }
  c.header("X-SINP-Data-Source", "bundle");
  return bundledData;
}

async function getSINPDraws(c) {
  const year = c.req.query("year");
  const stream = c.req.query("stream_key")?.toLowerCase();
  const { draws } = await getSinpData(c);
  return c.json({ draws: draws.filter((draw) =>
    (!year || String(draw.year) === year) && (!stream || draw.stream_key === stream)) });
}

async function getSINPDetails(c) {
  const { meta, streams, draws } = await getSinpData(c);
  const years = [...new Set(draws.map((draw) => draw.year))].sort((a, b) => b - a);
  return c.json({ meta, years, streams });
}

module.exports = { getSINPDraws, getSINPDetails };
