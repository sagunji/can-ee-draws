const GITHUB_API_URL = "https://api.github.com";
const GITHUB_API_VERSION = "2026-03-10";

function repositoryPath(env) {
  return `/repos/${encodeURIComponent(env.GITHUB_OWNER)}/${encodeURIComponent(
    env.GITHUB_REPO,
  )}`;
}

function encodeRepositoryFilePath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

async function githubRequest(env, path, init = {}) {
  const response = await fetch(`${GITHUB_API_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "can-ee-draws-cloudflare-worker",
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      ...init.headers,
    },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const details = (await response.text()).slice(0, 1_000);
    throw new Error(
      `GitHub request ${init.method || "GET"} ${path} failed with HTTP ${response.status}: ${details}`,
    );
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

export async function getBranchHead(env) {
  const branch = encodeURIComponent(env.GITHUB_BRANCH);
  const ref = await githubRequest(
    env,
    `${repositoryPath(env)}/git/ref/heads/${branch}`,
  );
  return ref.object.sha;
}

export async function getJsonFile(env, path, ref) {
  const response = await fetch(
    `${GITHUB_API_URL}${repositoryPath(env)}/contents/${encodeRepositoryFilePath(
      path,
    )}?ref=${encodeURIComponent(ref)}`,
    {
      headers: {
        Accept: "application/vnd.github.raw+json",
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        "User-Agent": "can-ee-draws-cloudflare-worker",
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
      },
      signal: AbortSignal.timeout(20_000),
    },
  );

  if (!response.ok) {
    const details = (await response.text()).slice(0, 1_000);
    throw new Error(
      `GitHub file request for ${path} failed with HTTP ${response.status}: ${details}`,
    );
  }

  return response.json();
}

async function createBlob(env, content) {
  const blob = await githubRequest(env, `${repositoryPath(env)}/git/blobs`, {
    method: "POST",
    body: JSON.stringify({ content, encoding: "utf-8" }),
  });
  return blob.sha;
}

export async function commitFiles(env, baseCommitSha, files, message) {
  const commit = await githubRequest(
    env,
    `${repositoryPath(env)}/git/commits/${baseCommitSha}`,
  );

  const blobs = await Promise.all(
    files.map(async (file) => ({
      path: file.path,
      mode: "100644",
      type: "blob",
      sha: await createBlob(env, file.content),
    })),
  );

  const tree = await githubRequest(env, `${repositoryPath(env)}/git/trees`, {
    method: "POST",
    body: JSON.stringify({ base_tree: commit.tree.sha, tree: blobs }),
  });

  const newCommit = await githubRequest(
    env,
    `${repositoryPath(env)}/git/commits`,
    {
      method: "POST",
      body: JSON.stringify({
        message,
        tree: tree.sha,
        parents: [baseCommitSha],
      }),
    },
  );

  await githubRequest(
    env,
    `${repositoryPath(env)}/git/refs/heads/${encodeURIComponent(
      env.GITHUB_BRANCH,
    )}`,
    {
      method: "PATCH",
      body: JSON.stringify({ sha: newCommit.sha, force: false }),
    },
  );

  return newCommit.sha;
}
