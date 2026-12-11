import { fetchLatestIrccDraw, prepareDrawUpdates } from "./draws-sync.js";
import { commitFiles, getBranchHead, getJsonFile } from "./github.js";
import { notifyNewDraw } from "./notify.js";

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

export async function syncLatestDraw(env) {
  validateEnvironment(env);

  const baseCommitSha = await getBranchHead(env);
  const [irccDraw, existingDraws, existingDistributions] = await Promise.all([
    fetchLatestIrccDraw(),
    getJsonFile(env, DRAWS_PATH, baseCommitSha),
    getJsonFile(env, DISTRIBUTION_PATH, baseCommitSha),
  ]);

  const update = prepareDrawUpdates(
    irccDraw,
    existingDraws,
    existingDistributions,
  );

  if (!update.changed) {
    return {
      status: "unchanged",
      drawNumber: Number.parseInt(irccDraw.drawNumber, 10),
      commitSha: baseCommitSha,
    };
  }

  const files = [
    {
      path: DRAWS_PATH,
      content: `${JSON.stringify(update.draws, null, 2)}\n`,
    },
    {
      path: DISTRIBUTION_PATH,
      content: `${JSON.stringify(update.distributions, null, 2)}\n`,
    },
  ];

  const drawNumber = Number.parseInt(irccDraw.drawNumber, 10);
  const commitSha = await commitFiles(
    env,
    baseCommitSha,
    files,
    `[bot] Update draw #${drawNumber}`,
  );

  if (update.newDraw) {
    try {
      await notifyNewDraw(env.WEBHOOK_API, update.newDraw);
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "Draw committed, but webhook notification failed",
          drawNumber,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  return { status: "updated", drawNumber, commitSha };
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
    console.log(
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
