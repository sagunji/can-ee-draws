import { cellLines, drawNumber, drawTables, fetchDrawPage, isoDrawDate, prepareAtlanticUpdate } from "./atlantic-pnp-source.js";

export const PEIPNP_URL = "https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws";
export const PEIPNP_PATH = "data/peipnp.json";
const HEADERS = [
  "invitation date", "business work permit entrepreneur invitations", "minimum point threshold for business invitations",
  "labour & express entry invitations", "invitation totals", "selection attributes",
];

export function parsePeipnpDraws(html) {
  const draws = [];
  for (const { rows: [header, ...rows] } of drawTables(html)) {
    const labels = header?.map((cell) => cellLines(cell).join(" ").toLowerCase());
    if (labels?.[0] !== HEADERS[0]) continue;
    const year = /^invitation totals for (\d{4})$/.exec(labels[4])?.[1];
    if (year) labels[4] = HEADERS[4];
    if (labels.join("|") !== HEADERS.join("|")) throw new Error("Unexpected PEI PNP table layout");
    let previousAttributes = null;
    let carriedRows = 0;
    for (const row of rows) {
      const [issued, business, threshold, labour, total, attributes] = row.map((cell) => cellLines(cell).join(" "));
      if (/^total$/i.test(issued)) continue;
      const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(issued);
      if (!match || (year && match[3] !== year) ||
          (row.length !== 6 && !(row.length === 5 && carriedRows))) {
        throw new Error(`Invalid PEI PNP row: ${issued}`);
      }
      const date = isoDrawDate(match[3], match[1], match[2]);
      const businessCount = drawNumber(business);
      const labourCount = drawNumber(labour);
      const invitations = drawNumber(total);
      if (invitations < 1 || businessCount + labourCount !== invitations) {
        throw new Error(`PEI PNP invitation counts do not add up: ${date}`);
      }
      if (row.length === 6 && attributes !== "^") previousAttributes = attributes || null;
      const selectionAttributes = attributes === "^" || carriedRows ? previousAttributes : attributes || null;
      carriedRows = row.length === 6
        ? Math.max(0, Number(row[5].attrs.find(({ name }) => name === "rowspan")?.value ?? 1) - 1)
        : carriedRows - 1;
      draws.push({
        id: `peipnp-${date}`,
        date_issued: date,
        year: Number(match[3]),
        stream_key: "expression_of_interest",
        stream_name: "Expression of Interest",
        invitations,
        business_invitations: businessCount,
        business_minimum_score: /^(?:[-–—]|n\/?a)?$/i.test(threshold) ? null : drawNumber(threshold),
        labour_and_express_entry_invitations: labourCount,
        selection_attributes: selectionAttributes,
      });
    }
  }
  if (!draws.length) throw new Error("No PEI PNP draw rows found; the source may have returned a security check");
  return draws;
}

export const fetchPeipnpDraws = () => fetchDrawPage(PEIPNP_URL, parsePeipnpDraws);
export const preparePeipnpUpdate = (existing, draws, now) => prepareAtlanticUpdate(existing, draws, {
  program: "PEIPNP", source_url: PEIPNP_URL,
}, now);
