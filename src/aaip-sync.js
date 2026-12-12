import { parse } from "parse5";

export const AAIP_URL = "https://www.alberta.ca/aaip-processing-information";
export const AAIP_PATH = "data/aaip.json";

const headers = [
  "draw date",
  "worker stream, pathway, initiative or other focus and selection parameters",
  "minimum score of invited candidates",
  "number of invitations",
];
const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", month: "long", day: "numeric", year: "numeric",
});

function* elements(node, tag) {
  for (const child of node.childNodes ?? []) {
    if (child.tagName === tag) yield child;
    yield* elements(child, tag);
  }
}

function text(node) {
  if (node.nodeName === "#text") return node.value;
  if (node.tagName === "br") return " ";
  return (node.childNodes ?? []).map(text).join("");
}

function positiveInteger(value) {
  const number = Number(value.replaceAll(",", ""));
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) ||
      !Number.isSafeInteger(number) || number < 1) {
    throw new Error(`Invalid AAIP number: ${value}`);
  }
  return number;
}

export function normalizeAaipDraw([issued, focus, score, count]) {
  const timestamp = Date.parse(`${issued} UTC`);
  if (!Number.isFinite(timestamp) || dateFormat.format(timestamp) !== issued) {
    throw new Error(`Invalid AAIP draw date: ${issued}`);
  }
  const date = new Date(timestamp).toISOString().slice(0, 10);
  const streamKey = focus.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (!streamKey) throw new Error(`Missing AAIP draw focus for ${date}`);
  const threshold = /^(?:less than\s+|<\s*)(\d+)$/i.exec(count);
  return {
    id: `aaip-${date}-${streamKey}`,
    date_issued: date,
    year: Number(date.slice(0, 4)),
    stream_key: streamKey,
    stream_name: focus,
    minimum_score: /^n\/?a$/i.test(score) ? null : positiveInteger(score),
    invitations: threshold ? null : positiveInteger(count),
    invitations_less_than: threshold ? positiveInteger(threshold[1]) : null,
  };
}

export function parseAaipDraws(html) {
  const tables = [...elements(parse(html), "table")].map((table) =>
    [...elements(table, "tr")].map((row) => row.childNodes
      .filter((cell) => ["td", "th"].includes(cell.tagName))
      .map((cell) => text(cell).replace(/\s+/g, " ").trim())));
  const matching = tables.filter(([header]) =>
    header?.length === headers.length && header.every((cell, i) => cell.toLowerCase() === headers[i]));
  if (matching.length !== 1 || matching[0].length < 2) {
    throw new Error("Expected one nonempty AAIP draw table");
  }
  return matching[0].slice(1).map((row) => {
    if (row.length !== headers.length) throw new Error("Incomplete AAIP draw row");
    return normalizeAaipDraw(row);
  });
}

export async function fetchAaipDraws() {
  const response = await fetch(AAIP_URL, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Alberta returned HTTP ${response.status}`);
  return parseAaipDraws(await response.text());
}

export function prepareAaipUpdate(existing, sourceDraws, now = new Date()) {
  if (!sourceDraws.length) throw new Error("No AAIP draws found");
  const source = new Map(sourceDraws.map((draw) => [draw.id, draw]));
  if (source.size !== sourceDraws.length) throw new Error("Duplicate AAIP draw identity in source");
  const sourceYears = new Set(sourceDraws.map((draw) => draw.year));
  const latestYear = Math.max(...sourceYears);
  for (const draw of existing.draws) {
    if ((sourceYears.has(draw.year) || draw.year > latestYear) && !source.has(draw.id)) {
      throw new Error(`Previously recorded AAIP draw missing from source: ${draw.id}`);
    }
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
      meta: { ...existing.meta, generated_at: now.toISOString() },
      draws: [...draws.values()].sort((a, b) =>
        b.date_issued.localeCompare(a.date_issued) || a.id.localeCompare(b.id)),
    },
  };
}
