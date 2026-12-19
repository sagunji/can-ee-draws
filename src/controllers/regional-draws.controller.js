const regionalDrawsData = require("../../data/rcip-fcip-draws.json");

function isRegionalSnapshot(data) {
  return data?.meta?.schema_version === regionalDrawsData.meta.schema_version &&
    Array.isArray(data.cities) && data.cities.length > 0 &&
    data.cities.every((city) =>
      typeof city?.city === "string" && city.city.trim() &&
      typeof city.province === "string" && city.province.trim() &&
      Array.isArray(city.programs) && city.programs.length > 0 &&
      city.programs.every((program) =>
        typeof program?.program === "string" && program.program.trim() &&
        typeof program.reporting_type === "string" &&
        Array.isArray(program.records) &&
        program.records.every((record) =>
          typeof record?.record_id === "string" && record.record_id.trim() &&
          typeof record.start_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record.start_date))));
}

async function getRegionalSnapshot(c) {
  const { GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH } = c.env ?? {};
  if (GITHUB_OWNER && GITHUB_REPO && GITHUB_BRANCH) {
    const ref = [GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH].map(encodeURIComponent).join("/");
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${ref}/data/rcip-fcip-draws.json`, {
        signal: AbortSignal.timeout(3_000),
        redirect: "manual",
      });
      if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
      const data = await response.json();
      if (!isRegionalSnapshot(data)) throw new Error("Invalid regional draws snapshot");
      c.header("X-Regional-Data-Source", "github");
      return data;
    } catch (error) {
      console.warn(JSON.stringify({ message: "Using bundled regional draws snapshot", error: String(error) }));
    }
  }
  c.header("X-Regional-Data-Source", "bundle");
  return regionalDrawsData;
}

const getRegionalDraws = async (c) => {
  const province = c.req.query("province");
  const city = c.req.query("city");
  const programs = c.req.query("programs");

  if (!province) {
    return c.json({ error: "Province parameter is required" }, 400);
  }

  if (!city) {
    return c.json({ error: "City parameter is required" }, 400);
  }

  const provinceLower = province.toLowerCase();
  const cityLower = city.toLowerCase();

  const { cities } = await getRegionalSnapshot(c);
  const cityData = cities.find(
    (cityItem) =>
      cityItem.province &&
      cityItem.province.toLowerCase() === provinceLower &&
      cityItem.city.toLowerCase() === cityLower
  );

  if (!cityData) {
    return c.json({ draws: [] });
  }

  let filteredPrograms = [...cityData.programs];

  if (programs) {
    const programList = programs.split(",").map((p) => p.trim().toUpperCase());
    filteredPrograms = cityData.programs.filter((program) =>
      programList.includes(program.program.toUpperCase())
    );
  }

  const draws = filteredPrograms.flatMap((program) =>
    program.records.map((record) => ({
      program: program.program,
      reporting_type: program.reporting_type,
      ...record,
    }))
  );

  return c.json({ draws });
};

const getRegionalDrawsDetails = async (c) => {
  const province = c.req.query("province");

  const { cities } = await getRegionalSnapshot(c);
  let filteredCities = cities;

  if (province) {
    const provinceLower = province.toLowerCase();
    filteredCities = filteredCities.filter(
      (city) => city.province && city.province.toLowerCase() === provinceLower
    );
  }

  const details = Object.create(null);

  filteredCities.forEach((city) => {
    const provinceKey = city.province || "Unknown";

    if (!details[provinceKey]) {
      details[provinceKey] = [];
    }

    const cityInfo = {
      city: city.city,
      data_source: city.data_source,
      source_url: city.source_url,
      last_updated: city.last_updated || null,
      notes: city.notes || null,
      available_programs: city.programs.map((program) => ({
        program: program.program,
        reporting_type: program.reporting_type,
        record_count: program.records.length,
      })),
    };

    details[provinceKey].push(cityInfo);
  });

  return c.json({ ...details });
};

module.exports = {
  getRegionalDraws,
  getRegionalDrawsDetails,
};
