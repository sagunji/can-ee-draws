const oinpData = require("../../data/oinp.json");

async function getOinpData(c) {
  const { GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH } = c.env ?? {};
  if (GITHUB_OWNER && GITHUB_REPO && GITHUB_BRANCH) {
    const ref = [GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH].map(encodeURIComponent).join("/");
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${ref}/data/oinp.json`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
      const data = await response.json();
      if (!data.draws?.length || !Array.isArray(data.draws) || !data.streams ||
          !(Date.parse(data.meta?.generated_at) >= Date.parse(oinpData.meta.generated_at))) {
        throw new Error("GitHub OINP snapshot is invalid or older than the bundled snapshot");
      }
      c.header("X-OINP-Data-Source", "github");
      return data;
    } catch (error) {
      console.warn(JSON.stringify({ message: "Using bundled OINP snapshot", error: error.message }));
    }
  }
  c.header("X-OINP-Data-Source", "bundle");
  return oinpData;
}

const getOINPDraws = async (c) => {
  const streamKey = c.req.query("stream_key");

  const data = await getOinpData(c);
  let filteredDraws = data.draws;

  if (streamKey) {
    const streamKeyLower = streamKey.toLowerCase();
    filteredDraws = filteredDraws.filter(
      (draw) =>
        draw.stream_key && draw.stream_key.toLowerCase() === streamKeyLower
    );
  }

  return c.json({ draws: filteredDraws });
};

const getOINPDetails = async (c) => {
  const data = await getOinpData(c);
  return c.json({
    meta: data.meta,
    streams: data.streams,
  });
};

module.exports = {
  getOINPDraws,
  getOINPDetails,
};
