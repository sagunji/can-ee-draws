export async function notifyNewDraw(webhookUrl, newDraw, bearerToken) {
  if (!webhookUrl) {
    console.log(
      JSON.stringify({ message: "Webhook not configured; notification skipped" }),
    );
    return;
  }

  if (newDraw.program && newDraw.program !== "IRCC" && !bearerToken) {
    throw new Error(`${newDraw.program} webhook credential is not configured`);
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
    },
    body: JSON.stringify(newDraw),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const details = (await response.text()).slice(0, 1_000);
    throw new Error(
      `Webhook failed with HTTP ${response.status}: ${details}`,
    );
  }
}
