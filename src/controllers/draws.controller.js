const drawsData = require("../../data/ee-draws.json");

async function getDrawSnapshot(c) {
  const { GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH } = c.env ?? {};
  if (GITHUB_OWNER && GITHUB_REPO && GITHUB_BRANCH) {
    const ref = [GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH].map(encodeURIComponent).join("/");
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${ref}/data/ee-draws.json`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data?.draws) || !data.draws.length ||
          data.draws.some((draw) => !Number.isSafeInteger(draw?.drawNumber) ||
            typeof draw.date !== "string" || !Number.isFinite(Date.parse(draw.date))) ||
          data.draws[0].drawNumber < drawsData.draws[0].drawNumber) {
        throw new Error("GitHub draw snapshot is invalid or older than the bundled snapshot");
      }
      c.header("X-EE-Data-Source", "github");
      return data;
    } catch (error) {
      console.warn(JSON.stringify({ message: "Using bundled federal draw snapshot", error: String(error) }));
    }
  }
  c.header("X-EE-Data-Source", "bundle");
  return drawsData;
}

const getDraws = async (c) => {
  const year = c.req.query("year");
  const category = c.req.query("category");

  const data = await getDrawSnapshot(c);
  let filteredDraws = [...data.draws];

  if (year) {
    filteredDraws = filteredDraws.filter((draw) => draw.year === year);
    if (filteredDraws.length === 0) {
      return c.json({ draws: [] });
    }
  }

  if (category) {
    const categoryLower = category.toLowerCase();
    filteredDraws = filteredDraws.filter(
      (draw) => draw.category && draw.category.toLowerCase() === categoryLower
    );
    if (filteredDraws.length === 0) {
      return c.json({ draws: [] });
    }
  }

  return c.json({ draws: filteredDraws });
};

const getLatestDraw = async (c) => {
  const data = await getDrawSnapshot(c);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const latestDraw = data.draws.reduce((closest, current) => {
    const currentDate = new Date(current.date);
    currentDate.setHours(0, 0, 0, 0);

    if (currentDate > today) return closest;

    if (!closest) return current;

    const closestDate = new Date(closest.date);
    closestDate.setHours(0, 0, 0, 0);

    const currentDiff = Math.abs(today - currentDate);
    const closestDiff = Math.abs(today - closestDate);

    return currentDiff < closestDiff ? current : closest;
  }, null);

  if (!latestDraw) {
    return c.json({ draw: {} });
  }

  return c.json({ draw: latestDraw });
};

module.exports = {
  getDraws,
  getLatestDraw,
};
