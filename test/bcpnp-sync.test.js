import assert from "node:assert/strict";
import test from "node:test";
import { parseBcpnpDraws, prepareBcpnpUpdate } from "../src/bcpnp-sync.js";

const page = `
  <section>
    <table><tbody>
      <tr><td>Date</td><td>ITA type</td><td>Selection factors</td><td>Minimum score</td><td>Number of invitations</td></tr>
      <tr><td rowspan="2">December 10, 2026</td><td>Innovate: High Economic Impact</td><td>Minimum wage</td><td>N/A</td><td>332</td></tr>
      <tr><td>Innovate: High Economic Impact</td><td>Points</td><td>123</td><td>395</td></tr>
      <tr><td rowspan="2">December 3, 2026</td><td rowspan="2">Care: Veterinary Care</td><td>Priority occupations</td><td rowspan="2">82</td><td rowspan="2">&lt;5</td></tr>
      <tr><td>Professional designation</td></tr>
    </tbody></table>
    <h3>April 22, 2026</h3>
    <p>On April 22, 2026, the BC PNP issued invitations to apply to 484 candidates who will create high economic impact in B.C.</p>
    <ul><li>A minimum wage of $62/hour (252 candidates), or</li><li>A minimum score of 138 points (232 candidates).</li></ul>
  </section>
  <table><thead><tr><th>Date</th><th>Stream</th><th>Minimum Score</th><th>Number of Invitations</th></tr></thead>
    <tbody><tr><td rowspan="2">November 17, 2026</td><td>Base</td><td>117</td><td>12</td></tr>
    <tr><td>Regional</td><td>117</td><td>&lt;5</td></tr></tbody></table>`;

test("parses BC PNP tables, rowspans, continuation rows and narrative draws", () => {
  const draws = parseBcpnpDraws(page);
  assert.equal(draws.length, 7);
  const veterinary = draws.find((draw) => draw.stream_name === "Care: Veterinary Care");
  assert.equal(veterinary.selection_factors, "Priority occupations; Professional designation");
  assert.equal(veterinary.invitations, null);
  assert.equal(veterinary.invitations_less_than, 5);
  const points = draws.find((draw) => draw.date_issued === "2026-04-22" && draw.minimum_score === 138);
  assert.equal(points.invitations, 232);
  assert.equal(draws.filter((draw) => draw.category_key === "entrepreneur_immigration").length, 2);
});

test("applies BC PNP updates and rejects a partial current-year source", () => {
  const source = parseBcpnpDraws(page);
  const existing = { meta: {}, streams: {}, draws: [] };
  const update = prepareBcpnpUpdate(existing, source, new Date("2026-12-12T00:00:00Z"));
  assert.equal(update.newDraws.length, source.length);
  assert.equal(prepareBcpnpUpdate(update.data, source).changed, false);
  assert.throws(() => prepareBcpnpUpdate(update.data, source.slice(1)), /missing from source/);
});
