const PROGRAMS = {
  aaip: "Alberta Advantage Immigration Program",
  bcpnp: "British Columbia Provincial Nominee Program",
  nbpnp: "New Brunswick Provincial Nominee Program",
  nlpnp: "Newfoundland and Labrador Provincial Nominee Program",
  oinp: "Ontario Immigrant Nominee Program",
  peipnp: "Prince Edward Island Provincial Nominee Program",
  sinp: "Saskatchewan Immigrant Nominee Program",
};

export async function getProvincialDraws(c, app) {
  const program = c.req.query("program")?.toLowerCase();
  const year = c.req.query("year");
  const stream = c.req.query("stream_key")?.toLowerCase();
  if (program && !Object.hasOwn(PROGRAMS, program)) {
    return c.json({ error: "Unknown provincial draw program", programs: Object.keys(PROGRAMS) }, 400);
  }
  if (year && !/^\d{4}$/.test(year)) return c.json({ error: "Expected a four-digit year" }, 400);

  const selected = program ? [program] : Object.keys(PROGRAMS);
  const results = await Promise.allSettled(selected.map(async (key) => {
    const response = await app.request(new URL(`/api/draws/${key}`, c.req.url), undefined, c.env);
    if (!response.ok) throw new Error(`${key} returned HTTP ${response.status}`);
    const { draws } = await response.json();
    const records = draws.filter((draw) =>
      (!year || String(draw.year) === year) && (!stream || draw.stream_key === stream));
    return {
      program: key.toUpperCase(),
      name: PROGRAMS[key],
      data_source: response.headers.get(`X-${key}-Data-Source`),
      draw_count: records.length,
      draws: records,
    };
  }));
  const programs = results.map((result, index) => {
    if (result.status === "fulfilled") return result.value;
    const key = selected[index];
    console.warn(JSON.stringify({ program: key, message: "Provincial draw read failed", error: String(result.reason) }));
    return { program: key.toUpperCase(), name: PROGRAMS[key], data_source: null, draw_count: null, draws: null };
  });
  const draws = programs.flatMap((entry) =>
    (entry.draws ?? []).map((draw) => ({ ...draw, program: entry.program })))
    .sort((a, b) => b.date_issued.localeCompare(a.date_issued));
  return c.json({
    programs: programs.map(({ draws: _, ...metadata }) => metadata),
    draws,
  }, results.every((result) => result.status === "rejected") ? 502 : 200);
}
