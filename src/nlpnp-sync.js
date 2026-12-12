import { parse } from "parse5";

export const NLPNP_URL = "https://www.gov.nl.ca/immigration/invitations-to-apply-updates/";
export const NLPNP_PATH = "data/nlpnp.json";

const headers = ["date issued", "number of itas issued", "notes"];
const months = "january february march april may june july august september october november december".split(" ");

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

function readDate(value) {
  const match = /^([a-z]+) (\d{1,2}), (\d{4})$/i.exec(value);
  const month = match ? months.indexOf(match[1].toLowerCase()) + 1 : 0;
  if (!month) throw new Error(`Unexpected NLPNP draw date: ${value}`);
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  const timestamp = Date.parse(date);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid NLPNP draw date: ${value}`);
  }
  return date;
}

function readCount(value) {
  const count = Number(value.replaceAll(",", ""));
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(count)) {
    throw new Error(`Invalid NLPNP invitation count: ${value}`);
  }
  return count;
}

export function parseNlpnpDraws(html) {
  const tables = [...elements(parse(html), "table")].map((table) =>
    [...elements(table, "tr")].map((row) => row.childNodes
      .filter((cell) => ["td", "th"].includes(cell.tagName))
      .map((cell) => text(cell).replace(/\s+/g, " ").trim())));
  const matching = tables.filter(([header]) =>
    header?.length === headers.length && header.every((cell, i) => cell.toLowerCase() === headers[i]));
  if (matching.length !== 1) throw new Error("Expected one NLPNP invitation table");

  const draws = new Map();
  for (const row of matching[0].slice(1)) {
    if (row.length !== headers.length) throw new Error("Incomplete NLPNP invitation row");
    const [issued, total, notes] = row;
    const date = readDate(issued);
    const breakdown = new Map();
    for (const part of notes.split(/,(?=\s*(?:NLPNP|AIP)\b)/i)) {
      const match = /^(NLPNP|AIP)\s*[-–—:]\s*([\d,]+)$/i.exec(part.trim());
      const program = match?.[1].toUpperCase();
      if (!program || breakdown.has(program)) {
        throw new Error(`Unexpected NLPNP invitation breakdown for ${date}: ${notes}`);
      }
      breakdown.set(program, readCount(match[2]));
    }
    const invitations = breakdown.get("NLPNP") ?? 0;
    const totalIssued = readCount(total);
    if (!totalIssued || invitations + (breakdown.get("AIP") ?? 0) !== totalIssued) {
      throw new Error(`NLPNP and AIP counts do not add up for ${date}`);
    }
    if (invitations === 0) continue;
    const id = `nlpnp-${date}`;
    if (draws.has(id)) throw new Error(`Duplicate NLPNP draw: ${date}`);
    draws.set(id, {
      id,
      date_issued: date,
      year: Number(date.slice(0, 4)),
      invitations,
      minimum_score: null,
    });
  }
  if (!draws.size) throw new Error("No NLPNP draws found");
  return [...draws.values()];
}

export async function fetchNlpnpDraws() {
  const response = await fetch(NLPNP_URL, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Newfoundland and Labrador returned HTTP ${response.status}`);
  return parseNlpnpDraws(await response.text());
}

export function prepareNlpnpUpdate(existing, sourceDraws, now = new Date()) {
  const source = new Map(sourceDraws.map((draw) => [draw.id, draw]));
  const sourceYears = new Set(sourceDraws.map((draw) => draw.year));
  const newestSourceYear = Math.max(...sourceYears);
  for (const draw of existing.draws) {
    if ((sourceYears.has(draw.year) || draw.year > newestSourceYear) && !source.has(draw.id)) {
      throw new Error(`Previously recorded NLPNP draw missing from source: ${draw.id}`);
    }
  }

  const draws = new Map(existing.draws.map((draw) => [draw.id, draw]));
  const newDraws = sourceDraws.filter((draw) => !draws.has(draw.id));
  const changed = sourceDraws.some((draw) => draws.get(draw.id)?.invitations !== draw.invitations);
  if (!changed) return { changed, newDraws, data: existing };
  for (const draw of sourceDraws) draws.set(draw.id, draw);
  return {
    changed,
    newDraws,
    data: {
      meta: { ...existing.meta, generated_at: now.toISOString() },
      draws: [...draws.values()].sort((a, b) => b.date_issued.localeCompare(a.date_issued)),
    },
  };
}
