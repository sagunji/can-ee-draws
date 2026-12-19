import { fetchLatestIrccDraw, prepareDrawUpdates } from "./draws-sync.js";
import { commitFiles, getBranchHead, getJsonFile } from "./github.js";
import { notifyNewDraw } from "./notify.js";
import { fetchOinpDraws, OINP_PATH, prepareOinpUpdate } from "./oinp-sync.js";
import { fetchBcpnpDraws, BCPNP_PATH, prepareBcpnpUpdate } from "./bcpnp-sync.js";
import { fetchNlpnpDraws, NLPNP_PATH, prepareNlpnpUpdate } from "./nlpnp-sync.js";
import { fetchAaipDraws, AAIP_PATH, prepareAaipUpdate } from "./aaip-sync.js";
import { fetchSinpDraws, prepareSinpUpdate, SINP_PAGE_URL, SINP_PATH } from "./sinp-sync.js";
import { fetchPeipnpDraws, preparePeipnpUpdate, PEIPNP_PATH } from "./peipnp-sync.js";
import { fetchNbpnpDraws, prepareNbpnpUpdate, NBPNP_PATH } from "./nbpnp-sync.js";

const DRAWS_PATH = "data/ee-draws.json";
const DISTRIBUTION_PATH = "data/distribution.json";
const torontoTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  weekday: "short",
  hour: "numeric",
  hourCycle: "h23",
});

export function isDrawPollingTime(scheduledTime) {
  const parts = torontoTime.formatToParts(scheduledTime);
  const weekday = parts.find(({ type }) => type === "weekday").value;
  const hour = Number(parts.find(({ type }) => type === "hour").value);
  return weekday !== "Sat" && weekday !== "Sun" && hour >= 9 && hour < 16;
}

function validateEnvironment(env) {
  const required = [
    "GITHUB_OWNER",
    "GITHUB_REPO",
    "GITHUB_BRANCH",
    "GITHUB_TOKEN",
  ];
  const missing = required.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing Worker configuration: ${missing.join(", ")}`);
  }
}

async function prepareFederalUpdate(env, baseCommitSha) {
  const [irccDraw, existingDraws, existingDistributions] = await Promise.all([
    fetchLatestIrccDraw({ browser: env.IRCC_BROWSER }),
    getJsonFile(env, DRAWS_PATH, baseCommitSha),
    getJsonFile(env, DISTRIBUTION_PATH, baseCommitSha),
  ]);

  const update = prepareDrawUpdates(
    irccDraw,
    existingDraws,
    existingDistributions,
  );

  const drawNumber = Number.parseInt(irccDraw.drawNumber, 10);
  return {
    drawNumber,
    files: update.changed ? [
      jsonFile(DRAWS_PATH, update.draws),
      jsonFile(DISTRIBUTION_PATH, update.distributions),
    ] : [],
    notifications: update.newDraw ? [update.newDraw] : [],
  };
}

function jsonFile(path, data) {
  return { path, content: `${JSON.stringify(data, null, 2)}\n` };
}

async function prepareOntarioUpdate(env, baseCommitSha) {
  const [source, existing] = await Promise.all([
    fetchOinpDraws(),
    getJsonFile(env, OINP_PATH, baseCommitSha),
  ]);
  const update = prepareOinpUpdate(existing, source);
  return {
    oinpAdded: update.newDraws.length,
    files: update.changed ? [jsonFile(OINP_PATH, update.data)] : [],
    notifications: update.newDraws.map((draw) => ({
      program: "OINP",
      eventId: draw.id,
      category: draw.stream_name,
      date: draw.date_issued,
      invitationsIssued: draw.invitations,
      score: draw.score_min === null
        ? null
        : { label: "Minimum OINP score", minimum: draw.score_min },
    })),
  };
}

async function prepareBritishColumbiaUpdate(env, baseCommitSha) {
  const [source, existing] = await Promise.all([
    fetchBcpnpDraws(),
    getJsonFile(env, BCPNP_PATH, baseCommitSha),
  ]);
  const update = prepareBcpnpUpdate(existing, source);
  return {
    bcpnpAdded: update.newDraws.length,
    files: update.changed ? [jsonFile(BCPNP_PATH, update.data)] : [],
    notifications: env.DRAW_WEBHOOK_TOKEN ? update.newDraws
      .filter((draw) => draw.invitations !== null)
      .map((draw) => ({
        program: "BCPNP",
        eventId: draw.id,
        category: draw.stream_name,
        date: draw.date_issued,
        invitationsIssued: draw.invitations,
        score: draw.minimum_score === null
          ? null
          : { label: "Minimum BC PNP score", minimum: draw.minimum_score },
      })) : [],
  };
}

async function prepareNewfoundlandAndLabradorUpdate(env, baseCommitSha) {
  const [source, existing] = await Promise.all([
    fetchNlpnpDraws(),
    getJsonFile(env, NLPNP_PATH, baseCommitSha),
  ]);
  const update = prepareNlpnpUpdate(existing, source);
  return {
    nlpnpAdded: update.newDraws.length,
    files: update.changed ? [jsonFile(NLPNP_PATH, update.data)] : [],
    notifications: env.DRAW_WEBHOOK_TOKEN ? update.newDraws.map((draw) => ({
      program: "NLPNP",
      eventId: draw.id,
      category: "Provincial Nominee Program",
      date: draw.date_issued,
      invitationsIssued: draw.invitations,
      score: null,
    })) : [],
  };
}

async function prepareAlbertaUpdate(env, baseCommitSha) {
  const [source, existing] = await Promise.all([
    fetchAaipDraws(),
    getJsonFile(env, AAIP_PATH, baseCommitSha),
  ]);
  const update = prepareAaipUpdate(existing, source);
  return {
    aaipAdded: update.newDraws.length,
    files: update.changed ? [jsonFile(AAIP_PATH, update.data)] : [],
    notifications: env.DRAW_WEBHOOK_TOKEN ? update.newDraws
      .filter((draw) => draw.invitations !== null)
      .map((draw) => ({
        program: "AAIP",
        eventId: draw.id,
        category: draw.stream_name,
        date: draw.date_issued,
        invitationsIssued: draw.invitations,
        score: draw.minimum_score === null ? null : {
          label: "Minimum AAIP Worker EOI score",
          minimum: draw.minimum_score,
        },
      })) : [],
  };
}

async function prepareSaskatchewanUpdate(env, baseCommitSha) {
  const [source, existing] = await Promise.all([
    fetchSinpDraws(),
    getJsonFile(env, SINP_PATH, baseCommitSha),
  ]);
  const update = prepareSinpUpdate(existing, source);
  return {
    sinpAdded: update.newDraws.length,
    files: update.changed ? [jsonFile(SINP_PATH, update.data)] : [],
    notifications: env.DRAW_WEBHOOK_TOKEN ? update.newDraws.map((draw) => ({
      program: "SINP",
      eventId: draw.id,
      category: draw.stream_name,
      date: draw.date_issued,
      invitationsIssued: draw.invitations,
      score: { label: "Lowest ranked SINP candidate score", minimum: draw.minimum_score },
      source_url: SINP_PAGE_URL,
    })) : [],
  };
}

async function prepareAtlanticUpdate(env, baseCommitSha, { program, path, fetchDraws, prepareUpdate }) {
  const [source, existing] = await Promise.all([
    fetchDraws(),
    getJsonFile(env, path, baseCommitSha),
  ]);
  const update = prepareUpdate(existing, source);
  return {
    added: update.newDraws.length,
    files: update.changed ? [jsonFile(path, update.data)] : [],
    notifications: env.DRAW_WEBHOOK_TOKEN ? update.newDraws.map((draw) => ({
      program,
      eventId: draw.id.replaceAll("+", "_"),
      category: draw.stream_name,
      date: draw.date_issued,
      invitationsIssued: draw.invitations,
      score: null,
    })) : [],
  };
}

export async function syncLatestDraw(env) {
  validateEnvironment(env);
  const baseCommitSha = await getBranchHead(env);
  const jobs = [
    ["IRCC", prepareFederalUpdate(env, baseCommitSha)],
    ["OINP", prepareOntarioUpdate(env, baseCommitSha)],
    ["BC PNP", prepareBritishColumbiaUpdate(env, baseCommitSha)],
    ["NLPNP", prepareNewfoundlandAndLabradorUpdate(env, baseCommitSha)],
    ["AAIP", prepareAlbertaUpdate(env, baseCommitSha)],
    ["SINP", prepareSaskatchewanUpdate(env, baseCommitSha)],
    ["PEIPNP", prepareAtlanticUpdate(env, baseCommitSha, {
      program: "PEIPNP", path: PEIPNP_PATH,
      fetchDraws: fetchPeipnpDraws, prepareUpdate: preparePeipnpUpdate,
    })],
    ["NBPNP", prepareAtlanticUpdate(env, baseCommitSha, {
      program: "NBPNP", path: NBPNP_PATH,
      fetchDraws: fetchNbpnpDraws, prepareUpdate: prepareNbpnpUpdate,
    })],
  ];
  const results = await Promise.allSettled(jobs.map(([, job]) => job));
  const updates = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  const files = updates.flatMap((update) => update.files);
  const drawNumber = updates.find((update) => update.drawNumber !== undefined)?.drawNumber;
  const oinpAdded = updates.find((update) => update.oinpAdded !== undefined)?.oinpAdded;
  const bcpnpAdded = updates.find((update) => update.bcpnpAdded !== undefined)?.bcpnpAdded;
  const nlpnpAdded = updates.find((update) => update.nlpnpAdded !== undefined)?.nlpnpAdded;
  const aaipAdded = updates.find((update) => update.aaipAdded !== undefined)?.aaipAdded;
  const sinpAdded = updates.find((update) => update.sinpAdded !== undefined)?.sinpAdded;
  const added = (program) => {
    const result = results[jobs.findIndex(([source]) => source === program)];
    return result.status === "fulfilled" ? result.value.added : undefined;
  };
  const labels = [
    files.some(({ path }) => path === DRAWS_PATH) ? `draw #${drawNumber}` : null,
    files.some(({ path }) => path === OINP_PATH) ? "OINP draws" : null,
    files.some(({ path }) => path === BCPNP_PATH) ? "BC PNP draws" : null,
    files.some(({ path }) => path === NLPNP_PATH) ? "NLPNP draws" : null,
    files.some(({ path }) => path === AAIP_PATH) ? "AAIP draws" : null,
    files.some(({ path }) => path === SINP_PATH) ? "SINP draws" : null,
    files.some(({ path }) => path === PEIPNP_PATH) ? "PEI PNP draws" : null,
    files.some(({ path }) => path === NBPNP_PATH) ? "NB PNP draws" : null,
  ].filter(Boolean);
  const commitSha = files.length
    ? await commitFiles(env, baseCommitSha, files, `[bot] Update ${labels.join(" and ")}`)
    : baseCommitSha;

  await Promise.all(updates.flatMap((update) => update.notifications).map(async (draw) => {
    try {
      const provincial = draw.program && draw.program !== "IRCC";
      const token = provincial
        ? env.DRAW_WEBHOOK_TOKEN ?? (draw.program === "OINP" ? env.OINP_WEBHOOK_TOKEN : undefined)
        : undefined;
      await notifyNewDraw(env.WEBHOOK_API, draw, token);
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "Draw committed, but webhook notification failed",
          program: draw.program ?? "IRCC",
          drawId: draw.eventId ?? drawNumber,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }));

  const failures = results.flatMap((result, index) => result.status === "rejected"
    ? [{ source: jobs[index][0], error: String(result.reason) }] : []);
  const status = failures.length
    ? (updates.length ? "partial" : "skipped")
    : (files.length ? "updated" : "unchanged");
  return {
    status, failures, drawNumber, oinpAdded, bcpnpAdded, nlpnpAdded, aaipAdded, sinpAdded,
    peipnpAdded: added("PEIPNP"), nbpnpAdded: added("NBPNP"), commitSha,
  };
}

export async function handleScheduledDrawSync(controller, env, _ctx) {
  // The UTC trigger covers both Toronto offsets. Skip the extra hour.
  if (!isDrawPollingTime(controller.scheduledTime)) return;

  const startedAt = Date.now();
  const metadata = {
    cron: controller.cron,
    scheduledTime: controller.scheduledTime,
  };

  console.log(JSON.stringify({ message: "Draw sync started", ...metadata }));

  try {
    const result = await syncLatestDraw(env);
    const log = result.failures.length ? console.warn : console.log;
    log(
      JSON.stringify({
        message: "Draw sync completed",
        ...metadata,
        ...result,
        durationMs: Date.now() - startedAt,
      }),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "Draw sync failed",
        ...metadata,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    throw error;
  }
}
