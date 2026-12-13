/**
 * OpenRouter = an LLM gateway. It does NOT compute routes.
 * Real routing/ETA comes from the Google Routes API. We use the LLM only for
 * language tasks: explaining a fare/surge to the rider and summarising disputes.
 * Every call is optional: if the key is missing or the call fails we return a
 * deterministic fallback so the core flow never depends on the LLM.
 */
export async function askLLM(system: string, user: string, fallback: string): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return fallback;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "X-Title": "RideX",
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || "anthropic/claude-3.5-haiku",
        max_tokens: 250,
        temperature: 0.2,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return fallback;
    const json: any = await res.json();
    return json.choices?.[0]?.message?.content?.trim() || fallback;
  } catch {
    return fallback;
  }
}

export function explainFare(data: {
  distanceKm: number; durationMin: number; surgeMultiplier: number; totalRupees: number; trafficDelayPct: number;
}) {
  const fallback =
    data.surgeMultiplier > 1
      ? `Fare includes a ${data.surgeMultiplier}x multiplier due to high demand or heavy traffic. The price is locked once you book.`
      : `Fare is based on ${data.distanceKm.toFixed(1)} km and about ${Math.round(data.durationMin)} min. The price is locked once you book.`;
  return askLLM(
    "You explain ride fares to riders in 2 short, friendly sentences. Mention that the price is locked once booked. Never invent numbers.",
    JSON.stringify(data),
    fallback,
  );
}

export function summariseDispute(data: Record<string, unknown>) {
  return askLLM(
    "You summarise ride-fare disputes for an admin in under 60 words. Be neutral, cite only the facts given.",
    JSON.stringify(data),
    "Automatic evidence comparison completed. See resolution and explanation.",
  );
}
