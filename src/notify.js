export async function notifyNewDraw(webhookUrl, newDraw) {
  if (!webhookUrl) {
    console.log(
      JSON.stringify({ message: "Webhook not configured; notification skipped" }),
    );
    return;
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
