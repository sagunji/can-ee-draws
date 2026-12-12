const bcpnpData = require("../../data/bcpnp.json");

async function getBcpnpData(c) {
  const { GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH } = c.env ?? {};
  if (GITHUB_OWNER && GITHUB_REPO && GITHUB_BRANCH) {
    const ref = [GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH].map(encodeURIComponent).join("/");
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${ref}/data/bcpnp.json`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.draws) || !data.draws.length || !data.streams ||
          !(Date.parse(data.meta?.generated_at) >= Date.parse(bcpnpData.meta.generated_at))) {
        throw new Error("GitHub BC PNP snapshot is invalid or older than the bundled snapshot");
      }
      c.header("X-BCPNP-Data-Source", "github");
      return data;
    } catch (error) {
      console.warn(JSON.stringify({ message: "Using bundled BC PNP snapshot", error: error.message }));
    }
  }
  c.header("X-BCPNP-Data-Source", "bundle");
  return bcpnpData;
}

const getBCPNPDraws = async (c) => {
  const categoryKey = c.req.query("category_key")?.toLowerCase();
  const streamKey = c.req.query("stream_key")?.toLowerCase();
  const year = c.req.query("year");
  const data = await getBcpnpData(c);
  const draws = data.draws.filter((draw) =>
    (!categoryKey || draw.category_key.toLowerCase() === categoryKey) &&
    (!streamKey || draw.stream_key.toLowerCase() === streamKey) &&
    (!year || String(draw.year) === year));
  return c.json({ draws });
};

const getBCPNPDetails = async (c) => {
  const data = await getBcpnpData(c);
  return c.json({ meta: data.meta, categories: data.categories, streams: data.streams });
};

module.exports = { getBCPNPDraws, getBCPNPDetails };
