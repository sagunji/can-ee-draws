import { parse } from "parse5";

export const BCPNP_URL = "https://www.welcomebc.ca/immigrate-to-b-c/about-the-bc-provincial-nominee-program/invitations-to-apply";
export const BCPNP_ARCHIVES_URL = "https://www.welcomebc.ca/immigrate-to-b-c/about-the-bc-provincial-nominee-program/archives#Invitations_to_apply";
export const BCPNP_PATH = "data/bcpnp.json";

const SKILLS_HEADERS = ["date", "ita type", "selection factors", "minimum score", "number of invitations"];
const ENTREPRENEUR_HEADERS = ["date", "stream", "minimum score", "number of invitations"];
const MONTHS = "january february march april may june july august september october november december".split(" ");

function* descendants(node) {
  for (const child of node.childNodes ?? []) {
    yield child;
    yield* descendants(child);
  }
}

function textContent(node) {
  if (node.nodeName === "#text") return node.value;
  if (node.tagName === "br") return " ";
  return (node.childNodes ?? []).map(textContent).join("");
}

function cellText(node) {
  return textContent(node).replace(/\s+/g, " ").trim();
}

function attribute(node, name) {
  return node.attrs?.find((item) => item.name === name)?.value;
}

function normalizeHeader(value) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function tableGrid(table) {
  const rows = [...descendants(table)].filter((node) => node.tagName === "tr");
  let spans = [];
  return rows.map((row) => {
    const active = spans;
    const next = active.map((span) => span && span.rowsLeft > 1
      ? { ...span, rowsLeft: span.rowsLeft - 1 } : null);
    const values = [];
    const cells = (row.childNodes ?? []).filter((node) => ["td", "th"].includes(node.tagName));
    let column = 0;
    for (const cell of cells) {
      while (active[column]) {
        values[column] = active[column].value;
        column += 1;
      }
      const value = cellText(cell);
      const colspan = Number(attribute(cell, "colspan") ?? 1);
      const rowspan = Number(attribute(cell, "rowspan") ?? 1);
      if (!Number.isSafeInteger(colspan) || colspan < 1 || !Number.isSafeInteger(rowspan) || rowspan < 1) {
        throw new Error("Invalid BC PNP table span");
      }
      for (let offset = 0; offset < colspan; offset += 1) {
        values[column + offset] = value;
        if (rowspan > 1) next[column + offset] = { value, rowsLeft: rowspan - 1 };
      }
      column += colspan;
    }
    while (column < active.length) {
      if (active[column]) values[column] = active[column].value;
      column += 1;
    }
    spans = next;
    return { values, explicitCells: cells.length };
  });
}

function isoDate(value) {
  const match = /^([a-z]+) (\d{1,2}), (\d{4})$/i.exec(value.trim());
  const month = match ? MONTHS.indexOf(match[1].toLowerCase()) + 1 : 0;
  if (!month) throw new Error(`Unexpected BC PNP date: ${value}`);
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid BC PNP date: ${value}`);
  }
  return date;
}

function parseScore(value) {
  if (/^n\/?a$/i.test(value)) return { minimum_score: null, minimum_score_rule: "not_applicable" };
  if (/^\d+$/.test(value)) return { minimum_score: Number(value), minimum_score_rule: "minimum" };
  throw new Error(`Unexpected BC PNP score: ${value}`);
}

function parseInvitations(value) {
  const normalized = value.replaceAll(",", "").trim();
  if (/^\d+$/.test(normalized) && Number(normalized) > 0) {
    return { invitations: Number(normalized), invitations_less_than: null, invitations_display: value.trim() };
  }
  const threshold = /^<(\d+)$/.exec(normalized);
  if (threshold && Number(threshold[1]) > 1) {
    return { invitations: null, invitations_less_than: Number(threshold[1]), invitations_display: normalized };
  }
  throw new Error(`Unexpected BC PNP invitation count: ${value}`);
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function makeDraw({ categoryKey, date, streamName, selectionFactors = null, score, invitations }) {
  const streamKey = `${categoryKey === "skills_immigration" ? "skills" : "entrepreneur"}_${slug(streamName)}`;
  const discriminator = slug(selectionFactors || `${score.minimum_score ?? "na"}_${invitations.invitations_display}`).slice(0, 100);
  return {
    id: `bcpnp-${date}-${streamKey}-${discriminator}`,
    category_key: categoryKey,
    category_name: categoryKey === "skills_immigration" ? "Skills Immigration" : "Entrepreneur Immigration",
    stream_key: streamKey,
    stream_name: streamName,
    date_issued: date,
    year: Number(date.slice(0, 4)),
    selection_factors: selectionFactors,
    ...score,
    ...invitations,
  };
}

function parseSkillsTable(rows) {
  const draws = [];
  for (const row of rows) {
    const [dateValue, type, factors, scoreValue, invitationValue] = row.values;
    if (row.values.length !== SKILLS_HEADERS.length) throw new Error("Incomplete BC PNP Skills Immigration row");
    if (row.explicitCells === 1) {
      const prior = draws.at(-1);
      if (!prior || prior.date_issued !== isoDate(dateValue) || prior.stream_name !== type ||
          prior.invitations_display !== invitationValue) {
        throw new Error("Unexpected BC PNP Skills Immigration continuation row");
      }
      prior.selection_factors = `${prior.selection_factors}; ${factors}`;
      prior.id = makeDraw({
        categoryKey: prior.category_key,
        date: prior.date_issued,
        streamName: prior.stream_name,
        selectionFactors: prior.selection_factors,
        score: { minimum_score: prior.minimum_score, minimum_score_rule: prior.minimum_score_rule },
        invitations: {
          invitations: prior.invitations,
          invitations_less_than: prior.invitations_less_than,
          invitations_display: prior.invitations_display,
        },
      }).id;
      continue;
    }
    draws.push(makeDraw({
      categoryKey: "skills_immigration",
      date: isoDate(dateValue),
      streamName: type,
      selectionFactors: factors,
      score: parseScore(scoreValue),
      invitations: parseInvitations(invitationValue),
    }));
  }
  return draws;
}

function parseEntrepreneurTable(rows) {
  return rows.map((row) => {
    if (row.values.length !== ENTREPRENEUR_HEADERS.length || row.explicitCells < 3) {
      throw new Error("Incomplete BC PNP Entrepreneur Immigration row");
    }
    const [dateValue, stream, scoreValue, invitationValue] = row.values;
    return makeDraw({
      categoryKey: "entrepreneur_immigration",
      date: isoDate(dateValue),
      streamName: stream,
      score: parseScore(scoreValue),
      invitations: parseInvitations(invitationValue),
    });
  });
}

function parseNarrativeSkills(document, datesAlreadyParsed) {
  const draws = [];
  for (const heading of descendants(document)) {
    if (heading.tagName !== "h3") continue;
    let date;
    try {
      date = isoDate(cellText(heading));
    } catch {
      continue;
    }
    if (datesAlreadyParsed.has(date)) continue;
    const siblings = heading.parentNode?.childNodes ?? [];
    const start = siblings.indexOf(heading) + 1;
    const section = [];
    for (let index = start; index < siblings.length; index += 1) {
      if (["h2", "h3"].includes(siblings[index].tagName)) break;
      section.push(siblings[index]);
    }
    const sectionText = section.map(cellText).join(" ");
    if (!/BC PNP issued invitations to apply to [\d,]+ candidates who will create high economic impact/i.test(sectionText)) {
      continue;
    }
    const items = section.flatMap((node) => [...descendants(node)].filter((child) => child.tagName === "li"));
    if (items.length !== 2) throw new Error(`Unexpected BC PNP high-impact criteria for ${date}`);
    for (const item of items) {
      const raw = cellText(item);
      const countMatch = /\(([\d,]+) candidates\)\.?\s*(?:,?\s*or)?$/i.exec(raw);
      if (!countMatch) throw new Error(`Unexpected BC PNP high-impact invitation count: ${raw}`);
      const factors = raw.slice(0, countMatch.index).replace(/[,.\s]+$/, "");
      const scoreMatch = /minimum score of (\d+) points/i.exec(factors);
      draws.push(makeDraw({
        categoryKey: "skills_immigration",
        date,
        streamName: "High Economic Impact",
        selectionFactors: factors,
        score: scoreMatch
          ? { minimum_score: Number(scoreMatch[1]), minimum_score_rule: "minimum" }
          : { minimum_score: null, minimum_score_rule: "not_applicable" },
        invitations: parseInvitations(countMatch[1]),
      }));
    }
  }
  return draws;
}

export function parseBcpnpDraws(html) {
  const document = parse(html);
  const draws = [];
  let foundSkills = false;
  let foundEntrepreneur = false;
  for (const table of descendants(document)) {
    if (table.tagName !== "table") continue;
    const [header, ...rows] = tableGrid(table);
    const headings = header?.values.map(normalizeHeader);
    if (JSON.stringify(headings) === JSON.stringify(SKILLS_HEADERS)) {
      if (foundSkills) throw new Error("Repeated BC PNP Skills Immigration table");
      foundSkills = true;
      draws.push(...parseSkillsTable(rows));
    } else if (JSON.stringify(headings) === JSON.stringify(ENTREPRENEUR_HEADERS)) {
      if (foundEntrepreneur) throw new Error("Repeated BC PNP Entrepreneur Immigration table");
      foundEntrepreneur = true;
      draws.push(...parseEntrepreneurTable(rows));
    }
  }
  if (!foundSkills || !foundEntrepreneur) throw new Error("BC PNP invitation tables were not found");
  const skillDates = new Set(draws.filter((draw) => draw.category_key === "skills_immigration")
    .map((draw) => draw.date_issued));
  draws.push(...parseNarrativeSkills(document, skillDates));
  const ids = new Set();
  for (const draw of draws) {
    if (ids.has(draw.id)) throw new Error(`Ambiguous BC PNP draw: ${draw.id}`);
    ids.add(draw.id);
  }
  return draws;
}

export async function fetchBcpnpDraws() {
  const response = await fetch(BCPNP_URL, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`WelcomeBC returned HTTP ${response.status}`);
  return parseBcpnpDraws(await response.text());
}

export function prepareBcpnpUpdate(existing, sourceDraws, now = new Date()) {
  const draws = new Map(existing.draws.map((draw) => [draw.id, draw]));
  const sourceYears = new Set(sourceDraws.map((draw) => draw.year));
  const sourceIds = new Set(sourceDraws.map((draw) => draw.id));
  const newDraws = [];
  let changed = existing.meta.source_url !== BCPNP_URL;
  for (const draw of sourceDraws) {
    const prior = draws.get(draw.id);
    if (!prior) newDraws.push(draw);
    if (JSON.stringify(prior) !== JSON.stringify(draw)) {
      draws.set(draw.id, draw);
      changed = true;
    }
  }
  for (const draw of existing.draws) {
    if (sourceYears.has(draw.year) && !sourceIds.has(draw.id)) {
      throw new Error(`Previously recorded BC PNP draw missing from source: ${draw.id}`);
    }
  }
  if (!changed) return { changed, newDraws, data: existing };
  const records = [...draws.values()].sort((a, b) =>
    b.date_issued.localeCompare(a.date_issued) || a.id.localeCompare(b.id));
  const streams = Object.fromEntries([...new Set(records.map((draw) => draw.stream_key))]
    .sort().map((key) => [key, records.find((draw) => draw.stream_key === key).stream_name]));
  return {
    changed,
    newDraws,
    data: {
      ...existing,
      meta: {
        ...existing.meta,
        source_url: BCPNP_URL,
        archives_url: BCPNP_ARCHIVES_URL,
        generated_at: now.toISOString(),
        notes: [
          "One record represents one invitation cohort.",
          "Live data is normalized from the official WelcomeBC invitations page; 2025 history is backfilled from official archive PDFs.",
          "When WelcomeBC reports fewer than five invitations, invitations is null and invitations_less_than is 5.",
        ],
      },
      streams,
      draws: records,
    },
  };
}
