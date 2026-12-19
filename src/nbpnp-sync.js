import { cellLines, drawNumber, drawTables, fetchDrawPage, isoDrawDate, prepareAtlanticUpdate } from "./atlantic-pnp-source.js";

export const NBPNP_URL = "https://www.gnb.ca/en/topic/family-home-community/immigration/invitation-selection-rounds.html";
export const NBPNP_PATH = "data/nbpnp.json";
const MONTHS = "january february march april may june july august september october november december".split(" ");
const STREAMS = {
  skilled_worker: "New Brunswick Skilled Worker",
  express_entry: "New Brunswick Express Entry",
  strategic_initiative: "Strategic Initiative",
};
const HEADER = ["date of draw", "stream", "cut-off date and time", "pathways", "occupational categories selected"];
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function roundDates(value) {
  const match = /^(.+?),?\s+(\d{4})$/.exec(value);
  if (!match) throw new Error(`Unexpected NB PNP date: ${value}`);
  let month;
  const dates = match[1].split(/\s*(?:,|[-–—]|\bto\b|\band\b)\s*/i).filter(Boolean).map((part) => {
    const day = /^(?:([a-z]+)\.?\s+)?(\d{1,2})$/i.exec(part);
    if (!day) throw new Error(`Unexpected NB PNP date: ${value}`);
    if (day[1]) month = MONTHS.findIndex((name) => name.startsWith(day[1].toLowerCase())) + 1;
    if (!month) throw new Error(`Unknown NB PNP month: ${value}`);
    return isoDrawDate(match[2], month, day[2]);
  }).sort();
  return [dates[0], dates.at(-1)];
}

function parseRound([issued, stream, cutoff, pathways, occupations, count]) {
  if (/^atlantic immigration program$/i.test(stream)) return null;
  const streamLabel = stream.replace(/^new brunswick\s+/i, "").replace(/\s+stream$/i, "");
  const streamKey = slug(streamLabel).replaceAll("-", "_");
  if (!Object.hasOwn(STREAMS, streamKey)) throw new Error(`Unrecognized NB PNP stream: ${stream}`);
  const [start, end] = roundDates(issued);
  const invitations = drawNumber(count.replace(/\s*◊$/, ""));
  if (!cutoff || !invitations) throw new Error(`Incomplete NB PNP round: ${issued}`);
  const cohort = /^francophone\b/i.test(occupations[0]) ? "-francophone" : "";
  const pathwayKey = pathways.map(slug).sort().join("+");
  return {
    id: `nbpnp-${start}${end !== start ? `-${end}` : ""}-${streamKey}${pathwayKey ? `-${pathwayKey}` : ""}${cohort}`,
    date_issued: start,
    date_issued_end: end,
    draw_date_display: issued,
    year: Number(start.slice(0, 4)),
    stream_key: streamKey,
    stream_name: STREAMS[streamKey],
    invitations,
    cutoff_display: cutoff,
    pathways,
    occupational_categories: occupations,
    processing_footnote: /◊$/.test(count),
  };
}

export function parseNbpnpDraws(html) {
  const archive = new Map();
  const latest = new Map();
  const add = (target, draw) => {
    if (!draw) return;
    if (target.has(draw.id)) throw new Error(`Ambiguous NB PNP round: ${draw.id}`);
    target.set(draw.id, draw);
  };
  for (const { heading, rows } of drawTables(html)) {
    if (!rows.length) continue;
    const values = rows.map((row) => row.map((cell) => cellLines(cell)));
    const [header, ...body] = values;
    const labels = header.map((cell) => cell.join(" ").toLowerCase());
    if (labels[0] !== HEADER[0]) continue;
    if (labels.length === 2) {
      if (/^Atlantic Immigration Program$/i.test(heading)) continue;
      if (values.some((row) => row.length !== 2)) throw new Error("Incomplete latest NB PNP table");
      const fields = Object.fromEntries(values.map(([key, value]) => [key.join(" ").toLowerCase(), value]));
      add(latest, parseRound([
        fields["date of draw"]?.join(" ") ?? "", heading,
        fields["cut-off date and time"]?.join(" ") ?? "", fields.pathways ?? [],
        fields["occupational categories selected"] ?? [], fields["invitations issued"]?.join(" ") ?? "",
      ]));
      continue;
    }
    if (labels.slice(0, 5).join("|") !== HEADER.join("|") ||
        !/^invitations issued(?:\s*\/\s*applications selected)?$/.test(labels[5] ?? "") ||
        labels.length !== 6 || !body.length) throw new Error("Unexpected NB PNP archive table");
    for (const row of body) {
      if (row.length !== 6) throw new Error("Incomplete NB PNP archive row");
      const [issued, stream, cutoff, pathways, occupations, count] = row;
      add(archive, parseRound([issued.join(" "), stream.join(" "), cutoff.join(" "), pathways, occupations, count.join(" ")]));
    }
  }
  if (!archive.size && !latest.size) throw new Error("No NB PNP draw rows found");
  for (const [id, draw] of latest) {
    if (archive.has(id) && archive.get(id).invitations !== draw.invitations) {
      throw new Error(`Conflicting NB PNP invitation counts: ${id}`);
    }
    if (!archive.has(id)) archive.set(id, draw);
  }
  return [...archive.values()];
}

export const fetchNbpnpDraws = () => fetchDrawPage(NBPNP_URL, parseNbpnpDraws);
export const prepareNbpnpUpdate = (existing, draws, now) => prepareAtlanticUpdate(existing, draws, {
  program: "NBPNP", source_url: NBPNP_URL,
}, now);
