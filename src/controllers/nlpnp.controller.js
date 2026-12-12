const bundledData = require("../../data/nlpnp.json");

async function getNlpnpData(c) {
  const { GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH } = c.env ?? {};
  if (GITHUB_OWNER && GITHUB_REPO && GITHUB_BRANCH) {
    const ref = [GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH].map(encodeURIComponent).join("/");
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${ref}/data/nlpnp.json`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
      const data = await response.json();
      if (data.meta?.program !== "NLPNP" ||
          !(Date.parse(data.meta.generated_at) >= Date.parse(bundledData.meta.generated_at)) ||
          !Array.isArray(data.draws) || !data.draws.length) {
        throw new Error("GitHub NLPNP snapshot is invalid or older than the bundled snapshot");
      }
      c.header("X-NLPNP-Data-Source", "github");
      return data;
    } catch (error) {
      console.warn(JSON.stringify({ message: "Using bundled NLPNP snapshot", error: error.message }));
    }
  }
  c.header("X-NLPNP-Data-Source", "bundle");
  return bundledData;
}

async function getNLPNPDraws(c) {
  const year = c.req.query("year");
  const { draws } = await getNlpnpData(c);
  return c.json({ draws: year ? draws.filter((draw) => String(draw.year) === year) : draws });
}

async function getNLPNPDetails(c) {
  const { meta, draws } = await getNlpnpData(c);
  const years = [...new Set(draws.map((draw) => draw.year))].sort((a, b) => b - a);
  return c.json({ meta, years });
}

module.exports = { getNLPNPDraws, getNLPNPDetails };
