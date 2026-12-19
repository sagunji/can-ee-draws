import { extractTextItems } from "unpdf";

export const SINP_PAGE_URL = "https://www.saskatchewan.ca/residents/moving-to-saskatchewan/live-in-saskatchewan/by-immigrating/saskatchewan-immigrant-nominee-program/browse-sinp-programs/applicants-international-skilled-workers/international-skilled-worker-eoi-system";
export const SINP_PDF_URL = "https://publications.saskatchewan.ca/api/v1/products/102708/formats/113850/download";
export const SINP_PATH = "data/sinp.json";

const MAX_PDF_BYTES = 5_000_000;
const MONTH = /^(January|February|March|April|May|June|July|August|September|October|November|December)\b/i;
const MONTHS = "january february march april may june july august september october november december".split(" ");
const STREAMS = {
  occupations_in_demand: "Occupations In-Demand",
  express_entry: "Express Entry",
  express_entry_and_occupations_in_demand: "Express Entry & Occupations In-Demand",
  special_measure: "Special Measure",
};

function itemsText(items) {
  return items
    .filter(({ str }) => str.trim())
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .map(({ str }) => str.trim())
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function isoDate(value) {
  const match = /^([a-z]+) (\d{1,2}), (\d{4})$/i.exec(value);
  const month = match ? MONTHS.indexOf(match[1].toLowerCase()) + 1 : 0;
  if (!month) throw new Error(`Unexpected SINP draw date: ${value}`);
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid SINP draw date: ${value}`);
  }
  return date;
}

function positiveInteger(value, label) {
  const number = Number(value.replaceAll(",", ""));
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) ||
      !Number.isSafeInteger(number) || number < 1) {
    throw new Error(`Invalid SINP ${label}: ${value}`);
  }
  return number;
}

export function parseSinpDraws(pages) {
  if (!Array.isArray(pages) || !pages.length) throw new Error("No SINP PDF pages found");
  const draws = [];
  const sequence = new Map();

  for (const page of pages) {
    const items = page.filter(({ str, x, y }) =>
      typeof str === "string" && Number.isFinite(x) && Number.isFinite(y));
    const starts = items
      .filter(({ str, x }) => x >= 60 && x < 145 && MONTH.test(str.trim()))
      .sort((a, b) => b.y - a.y);

    for (const start of starts) {
      const fieldItems = items.filter(({ y }) => y <= start.y + 1 && y >= start.y - 42);
      const date = isoDate(itemsText(fieldItems.filter(({ x }) => x < 145)));
      const streamName = itemsText(fieldItems.filter(({ x }) => x >= 145 && x < 218));
      const streamKey = streamName
        ? Object.keys(STREAMS).find((key) => STREAMS[key].toLowerCase() === streamName.toLowerCase())
        : "special_measure";
      if (!streamKey) throw new Error(`Unexpected SINP category for ${date}: ${streamName}`);
      const score = positiveInteger(itemsText(fieldItems.filter(({ x }) => x >= 218 && x < 280)), "score");
      const invitations = positiveInteger(
        itemsText(fieldItems.filter(({ x }) => x >= 280 && x < 350)),
        "invitation count",
      );
      const group = `${date}:${streamKey}`;
      const selectionNumber = (sequence.get(group) ?? 0) + 1;
      sequence.set(group, selectionNumber);
      draws.push({
        id: `sinp-${date}-${streamKey}-${selectionNumber}`,
        date_issued: date,
        year: Number(date.slice(0, 4)),
        stream_key: streamKey,
        stream_name: STREAMS[streamKey],
        selection_number: selectionNumber,
        minimum_score: score,
        invitations,
      });
    }
  }

  if (!draws.length) throw new Error("No SINP draw rows found");
  const ids = new Set(draws.map(({ id }) => id));
  if (ids.size !== draws.length) throw new Error("Duplicate SINP draw identity in source");
  return draws;
}

export async function extractSinpDraws(pdf) {
  const bytes = pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf);
  if (!bytes.length || bytes.length > MAX_PDF_BYTES) {
    throw new Error(`Unexpected SINP PDF size: ${bytes.length} bytes`);
  }
  const { items } = await extractTextItems(bytes);
  return parseSinpDraws(items);
}

export async function fetchSinpDraws() {
  const response = await fetch(SINP_PDF_URL, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Saskatchewan returned HTTP ${response.status}`);
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_PDF_BYTES) {
    throw new Error(`SINP PDF is too large: ${contentLength} bytes`);
  }
  return extractSinpDraws(await response.arrayBuffer());
}

export function prepareSinpUpdate(existing, sourceDraws, now = new Date()) {
  const source = new Map(sourceDraws.map((draw) => [draw.id, draw]));
  if (!source.size || source.size !== sourceDraws.length) {
    throw new Error("SINP source is empty or contains duplicate draws");
  }
  for (const draw of existing.draws) {
    if (!source.has(draw.id)) throw new Error(`Previously recorded SINP draw missing from source: ${draw.id}`);
  }

  const draws = new Map(existing.draws.map((draw) => [draw.id, draw]));
  const newDraws = sourceDraws.filter((draw) => !draws.has(draw.id));
  const changed = sourceDraws.some((draw) => JSON.stringify(draws.get(draw.id)) !== JSON.stringify(draw));
  if (!changed) return { changed, newDraws, data: existing };
  for (const draw of sourceDraws) draws.set(draw.id, draw);
  return {
    changed,
    newDraws,
    data: {
      ...existing,
      meta: { ...existing.meta, source_url: SINP_PAGE_URL, pdf_url: SINP_PDF_URL, generated_at: now.toISOString() },
      streams: STREAMS,
      draws: [...draws.values()].sort((a, b) =>
        b.date_issued.localeCompare(a.date_issued) ||
        a.stream_key.localeCompare(b.stream_key) ||
        a.selection_number - b.selection_number),
    },
  };
}
