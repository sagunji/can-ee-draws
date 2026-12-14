import { parse } from "parse5";

export const OINP_URL = "https://www.ontario.ca/page/invitations-apply-oinp";
export const OINP_PATH = "data/oinp.json";
const FIRST_SYNC_YEAR = 2026;
const HEADERS = [
  "date issued", "number of invitations issued", "date profiles created",
  "score range", "notes",
];
const STREAMS = {
  employer_job_offer_foreign_worker: "Employer Job Offer: Foreign Worker",
  employer_job_offer_international_student: "Employer Job Offer: International Student",
  employer_job_offer_in_demand_skills: "Employer Job Offer: In-Demand Skills",
  masters_graduate: "Masters Graduate",
  phd_graduate: "PhD Graduate",
  ontario_workforce_priority: "Ontario Workforce Priority",
};
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

function* descendants(node) {
  for (const child of node.childNodes ?? []) {
    yield child;
    yield* descendants(child);
  }
}

function textContent(node) {
  if (node.nodeName === "#text") return node.value;
  if (["br", "p"].includes(node.tagName)) {
    return ` ${(node.childNodes ?? []).map(textContent).join("")} `;
  }
  return (node.childNodes ?? []).map(textContent).join("");
}

function cellText(node) {
  return textContent(node).replace(/\s+/g, " ").trim();
}

function isoDate(value) {
  const match = /^([a-z]+)\.? (\d{1,2}),? (\d{4})$/i.exec(value);
  const month = match ? MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()) + 1 : 0;
  if (!month) throw new Error(`Unexpected OINP date: ${value}`);
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  const timestamp = Date.parse(date);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid OINP date: ${value}`);
  }
  return date;
}

function parseScore(value) {
  const range = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(value);
  if (range && Number(range[1]) <= Number(range[2])) return [+range[1], +range[2], "range"];
  const minimum = /^(\d+) and above$/i.exec(value);
  if (minimum) return [+minimum[1], null, "and_above"];
  if (/^n\/?a$/i.test(value)) return [null, null, "not_applicable"];
  throw new Error(`Unexpected OINP score: ${value}`);
}

function parseRow(cells, streamKey, year) {
  const [issued, count, profiles, score, notes] = cells;
  const date = isoDate(issued);
  const invitations = Number(count.replaceAll(",", ""));
  if (Number(date.slice(0, 4)) !== year ||
      !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(count) ||
      !Number.isSafeInteger(invitations) || invitations < 1) {
    throw new Error(`Invalid OINP draw date or invitation count: ${issued}, ${count}`);
  }
  const dates = /^n\/?a$/i.test(profiles) ? [] : profiles.split(/\s*[-–—]\s*/);
  if (dates.length !== 0 && dates.length !== 2) throw new Error(`Unexpected OINP profile dates: ${profiles}`);
  const [from = null, to = null] = dates.map(isoDate);
  if (from > to || to > date) throw new Error(`Invalid OINP profile window: ${profiles}`);
  const [min, max, rule] = parseScore(score);
  const description = notes.split(/\s*please refer to\b/i)[0].trim();
  const kind = /^(general|targeted) draw\b/i.exec(description)?.[1].toLowerCase();
  if (!kind) throw new Error(`Unexpected OINP draw description: ${notes}`);
  const cohort = description.replace(/^(?:general|targeted) draw(?:\s+for)?\s*/i, "").replace(/\.$/, "");
  const isRegion = /^(?:the )?(?:[a-z]+ Ontario\b|Greater Toronto Area\b|Regional Economic Development\b)/i.test(cohort);
  const slug = cohort.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    id: `oinp-${date}-${streamKey}-${kind}${slug ? `-${slug}` : ""}`,
    stream_key: streamKey,
    stream_name: STREAMS[streamKey],
    date_issued: date,
    year,
    invitations,
    profiles_created_from: from,
    profiles_created_to: to,
    score_min: min,
    score_max: max,
    score_rule: rule,
    draw_type: kind,
    target_region: isRegion ? cohort.replace(/^the /i, "") : null,
    target_occupations: !isRegion && /physician|occupation/i.test(cohort) ? [cohort] : null,
    notes,
  };
}

export function parseOinpDraws(html) {
  const draws = new Map();
  const tables = new Set();
  let year = 0;
  let heading = "";
  for (const node of descendants(parse(html))) {
    if (node.tagName === "h2") {
      year = Number(/^Invitations to apply issued in (\d{4})\b/i.exec(cellText(node))?.[1]);
      heading = "";
    }
    if (year < FIRST_SYNC_YEAR || !year) continue;
    if (node.tagName === "h3") heading = cellText(node).replace(/ stream$/i, "");
    if (node.tagName !== "table") continue;
    const streamKey = Object.keys(STREAMS).find((key) => STREAMS[key].toLowerCase() === heading.toLowerCase());
    if (!streamKey) throw new Error(`Unrecognized OINP stream: ${heading}`);
    const tableKey = `${year}:${streamKey}`;
    if (tables.has(tableKey)) throw new Error(`Repeated OINP table: ${tableKey}`);
    tables.add(tableKey);
    const rows = [...descendants(node)].filter((child) => child.tagName === "tr");
    const [header, ...body] = rows.map((row) => row.childNodes
      .filter((child) => ["td", "th"].includes(child.tagName)).map(cellText));
    if (header?.map((value) => value.toLowerCase()).join("|") !== HEADERS.join("|") || !body.length) {
      throw new Error(`Unexpected OINP table layout: ${tableKey}`);
    }
    for (const cells of body) {
      if (cells.length !== HEADERS.length) throw new Error(`Incomplete OINP row: ${tableKey}`);
      const draw = parseRow(cells, streamKey, year);
      if (draws.has(draw.id)) throw new Error(`Ambiguous OINP draw: ${draw.id}`);
      draws.set(draw.id, draw);
    }
  }
  if (!draws.size) throw new Error("No OINP draw rows found");
  return [...draws.values()];
}

export async function fetchOinpDraws() {
  const response = await fetch(OINP_URL, {
    headers: {
      Accept: "text/html",
      "User-Agent": "can-ee-draws/2.0 (+https://github.com/sagunji/can-ee-draws/issues)",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Ontario returned HTTP ${response.status}`);
  return parseOinpDraws(await response.text());
}

export function prepareOinpUpdate(existing, sourceDraws, now = new Date()) {
  const draws = new Map(existing.draws.map((draw) => [draw.id, draw]));
  const streams = { ...existing.streams };
  const newDraws = [];
  let changed = existing.meta.source_url !== OINP_URL;
  const matched = new Set();
  const sourceYears = new Set(sourceDraws.map((draw) => draw.year));
  for (const draw of sourceDraws) {
    streams[draw.stream_key] = draw.stream_name;
    const legacy = existing.draws.filter((record) =>
      !record.id.startsWith(`oinp-${record.date_issued}-${record.stream_key}-`) &&
      record.date_issued === draw.date_issued && record.stream_key === draw.stream_key &&
      record.invitations === draw.invitations && record.score_min === draw.score_min &&
      record.score_max === draw.score_max && record.draw_type === draw.draw_type);
    if (legacy.length > 1 || (legacy[0] && matched.has(legacy[0].id))) {
      throw new Error(`Ambiguous existing OINP record: ${draw.id}`);
    }
    if (legacy.length) {
      matched.add(legacy[0].id);
      continue;
    }
    const prior = draws.get(draw.id);
    matched.add(draw.id);
    if (!prior) newDraws.push(draw);
    if (JSON.stringify(prior) !== JSON.stringify(draw)) {
      draws.set(draw.id, draw);
      changed = true;
    }
  }
  for (const draw of existing.draws) {
    if (sourceYears.has(draw.year) && !matched.has(draw.id)) {
      throw new Error(`Previously recorded OINP draw missing from source: ${draw.id}`);
    }
  }
  if (!changed) return { changed, newDraws, data: existing };
  const records = [...draws.values()].sort((a, b) => b.date_issued.localeCompare(a.date_issued));
  return {
    changed, newDraws,
    data: {
      ...existing,
      meta: {
        ...existing.meta,
        source_url: OINP_URL,
        generated_at: now.toISOString(),
        notes: [
          "One record represents one draw.",
          "Normalized from official Ontario.ca invitations-to-apply tables.",
        ],
      },
      streams,
      draws: records,
    },
  };
}
