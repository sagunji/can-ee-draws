import { parse } from "parse5";

function* descendants(node) {
  for (const child of node.childNodes ?? []) {
    yield child;
    yield* descendants(child);
  }
}

function textContent(node) {
  if (node.nodeName === "#text") return node.value;
  if (node.tagName === "br") return "\n";
  const content = (node.childNodes ?? []).map(textContent).join("");
  return ["p", "li"].includes(node.tagName) ? `\n${content}\n` : content;
}

export function cellLines(node) {
  return textContent(node).split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
}

export function drawTables(html) {
  const tables = [];
  let heading = "";
  for (const node of descendants(parse(html))) {
    if (/^h[1-6]$/.test(node.tagName)) heading = cellLines(node).join(" ");
    if (node.tagName !== "table") continue;
    const rows = [...descendants(node)].filter((child) => child.tagName === "tr")
      .map((row) => row.childNodes.filter((cell) => ["td", "th"].includes(cell.tagName)));
    tables.push({ heading, rows });
  }
  return tables;
}

export function drawNumber(value) {
  const number = Number(value.replaceAll(",", ""));
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(number)) {
    throw new Error(`Invalid draw number: ${value}`);
  }
  return number;
}

export function isoDrawDate(year, month, day) {
  const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const time = Date.parse(date);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid draw date: ${date}`);
  }
  return date;
}

export async function fetchDrawPage(url, parseDraws) {
  const response = await fetch(url, {
    headers: {
      Accept: "text/html",
      "User-Agent": "can-ee-draws/2.0 (+https://github.com/sagunji/can-ee-draws/issues)",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}`);
  return parseDraws(await response.text());
}

export function prepareAtlanticUpdate(existing, source, meta, now = new Date()) {
  if (!source.length) throw new Error(`No ${meta.program} draws to sync`);
  const incoming = new Map(source.map((draw) => [draw.id, draw]));
  if (incoming.size !== source.length) throw new Error(`Ambiguous ${meta.program} draw IDs`);
  const firstYear = Math.min(...source.map(({ year }) => year));
  const draws = new Map(existing.draws.map((draw) => [draw.id, draw]));
  for (const draw of existing.draws) {
    if (draw.year >= firstYear && !incoming.has(draw.id)) {
      throw new Error(`Previously recorded ${meta.program} draw missing from source: ${draw.id}`);
    }
  }
  const newDraws = source.filter((draw) => !draws.has(draw.id));
  const changed = existing.meta.source_url !== meta.source_url ||
    source.some((draw) => JSON.stringify(draws.get(draw.id)) !== JSON.stringify(draw));
  if (!changed) return { changed, newDraws, data: existing };
  for (const draw of source) draws.set(draw.id, draw);
  const records = [...draws.values()].sort((a, b) =>
    b.date_issued.localeCompare(a.date_issued) || a.id.localeCompare(b.id));
  return {
    changed, newDraws,
    data: {
      meta: { ...meta, generated_at: now.toISOString() },
      streams: Object.fromEntries(records.map((draw) => [draw.stream_key, draw.stream_name])),
      draws: records,
    },
  };
}
