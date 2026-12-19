const IRCC_DRAWS_URL =
  "https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json";

const scoreRanges = [
  ["dd1", "601-1200"],
  ["dd2", "501-600"],
  ["dd3", "451-500"],
  ["dd4", "491-500"],
  ["dd5", "481-490"],
  ["dd6", "471-480"],
  ["dd7", "461-470"],
  ["dd8", "451-460"],
  ["dd9", "401-450"],
  ["dd10", "441-450"],
  ["dd11", "431-440"],
  ["dd12", "421-430"],
  ["dd13", "411-420"],
  ["dd14", "401-410"],
  ["dd15", "351-400"],
  ["dd16", "301-350"],
  ["dd17", "0-300"],
  ["dd18", "Total"],
];

const categoryMappings = [
  [/provincial nominee program/i, "PNP"],
  [/french[- ]language proficiency/i, "French"],
  [/canadian experience class/i, "CEC"],
  [/healthcare/i, "Healthcare"],
  [/trade/i, "Trades"],
  [/stem/i, "STEM"],
  [/transport/i, "Transport"],
  [/agriculture|agri-food/i, "Agriculture"],
  [/^general$/i, "General"],
  [/^education$/i, "Education"],
  [/physician/i, "Physician"],
  [/military/i, "Military"],
  [/researchers/i, "Researchers"],
  [/no program specified/i, null],
];

function parseNumber(value, fieldName) {
  const parsed = Number.parseInt(String(value).replace(/,/g, ""), 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`IRCC draw has an invalid ${fieldName}`);
  }
  return parsed;
}

export function mapCategory(irccCategory) {
  const mapping = categoryMappings.find(([pattern]) => pattern.test(irccCategory));
  return mapping ? mapping[1] : null;
}

export function convertDrawFormat(irccDraw) {
  if (!irccDraw || typeof irccDraw.drawName !== "string") {
    throw new Error("IRCC draw is missing its category");
  }

  const drawDate = new Date(irccDraw.drawDate);
  if (Number.isNaN(drawDate.getTime())) {
    throw new Error("IRCC draw has an invalid date");
  }

  return {
    drawNumber: parseNumber(irccDraw.drawNumber, "draw number"),
    date: irccDraw.drawDate,
    invitationsIssued: parseNumber(irccDraw.drawSize, "invitation count"),
    minimumCRS: parseNumber(irccDraw.drawCRS, "CRS score"),
    category: mapCategory(irccDraw.drawName) ?? irccDraw.drawName,
    year: drawDate.getUTCFullYear().toString(),
  };
}

export function mapDrawDistribution(irccDraw) {
  return {
    drawNumber: parseNumber(irccDraw.drawNumber, "draw number"),
    drawDate: irccDraw.drawDate,
    ranges: scoreRanges.map(([key, range]) => ({
      key,
      range,
      value: irccDraw[key] || "0",
    })),
  };
}

function latestIrccDraw(data) {
  if (!Array.isArray(data?.rounds) || data.rounds.length === 0) {
    throw new Error("IRCC returned no Express Entry draws");
  }
  return data.rounds[0];
}

async function fetchIrccWithBrowser(browser) {
  const response = await browser.quickAction("scrape", {
    url: IRCC_DRAWS_URL,
    elements: [{ selector: "pre" }],
    gotoOptions: { waitUntil: "domcontentloaded", timeout: 12_000 },
    userAgent: "can-ee-draws/2.0 (+https://github.com/sagunji/can-ee-draws/issues)",
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`IRCC direct fetch returned HTTP 520; Browser Run returned HTTP ${response.status}`);
  }
  const result = await response.json();
  const json = result.result?.[0]?.results?.[0]?.text;
  if (result.success !== true || typeof json !== "string" || !json.trim()) {
    throw new Error("IRCC direct fetch returned HTTP 520; Browser Run found no JSON");
  }
  const draw = latestIrccDraw(JSON.parse(json));
  console.info(JSON.stringify({ message: "IRCC Browser Run fallback succeeded", drawNumber: draw.drawNumber }));
  return draw;
}

export async function fetchLatestIrccDraw({
  fetchImpl = fetch,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  browser,
} = {}) {
  const request = () => fetchImpl(IRCC_DRAWS_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });

  let response = await request();
  for (const delay of [1_000, 2_000]) {
    if (response.status === 520 && browser) break;
    if (response.status < 500 || response.status >= 600) break;
    await response.body?.cancel();
    await wait(delay + Math.floor(Math.random() * delay));
    response = await request();
  }

  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 520 && browser) return fetchIrccWithBrowser(browser);
    throw new Error(`IRCC request failed with HTTP ${response.status}`);
  }

  return latestIrccDraw(await response.json());
}

export function prepareDrawUpdates(irccDraw, existingDraws, existingDistributions) {
  if (!existingDraws || !Array.isArray(existingDraws.draws)) {
    throw new Error("data/ee-draws.json does not contain a draws array");
  }
  if (!Array.isArray(existingDistributions)) {
    throw new Error("data/distribution.json is not an array");
  }

  const newDraw = convertDrawFormat(irccDraw);
  const drawExists = existingDraws.draws.some(
    (draw) => draw.drawNumber === newDraw.drawNumber,
  );
  const distributionExists = existingDistributions.some(
    (distribution) => distribution.drawNumber === newDraw.drawNumber,
  );

  const draws = drawExists
    ? existingDraws
    : {
        ...existingDraws,
        draws: [newDraw, ...existingDraws.draws].sort(
          (a, b) => b.drawNumber - a.drawNumber,
        ),
      };

  const distributions = distributionExists
    ? existingDistributions
    : [mapDrawDistribution(irccDraw), ...existingDistributions];

  return {
    changed: !drawExists || !distributionExists,
    newDraw: drawExists ? null : newDraw,
    draws,
    distributions,
  };
}
