const ANTHROPIC_ENDPOINT = "https://api.anthropic.com/v1/messages";
const OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 45_000;

function extractText(payload) {
  const direct = payload?.content?.filter(part => part?.type === "text").map(part => part.text || "").join("");
  const candidates = [payload?.choices?.[0]?.message?.content, direct, payload?.output_text];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (Array.isArray(value)) {
      const text = value.map(part => typeof part === "string" ? part : part?.text || "").join("").trim();
      if (text) return text;
    }
  }
  throw new Error("Externer KI-Anbieter lieferte keinen Textinhalt.");
}

function providerOrder(route) {
  if (route === "builder" || route === "refiner" || route === "creative") return ["anthropic", "openai"];
  if (route === "orchestrator" || route === "reviewer" || route === "quality" || route === "analyst") return ["openai", "anthropic"];
  return [];
}

function providerConfig(env, provider) {
  if (provider === "anthropic" && env.ANTHROPIC_API_KEY && env.NEXUS_ANTHROPIC_MODEL) {
    return { provider, model: env.NEXUS_ANTHROPIC_MODEL, key: env.ANTHROPIC_API_KEY };
  }
  if (provider === "openai" && env.OPENAI_API_KEY && env.NEXUS_OPENAI_MODEL) {
    return { provider, model: env.NEXUS_OPENAI_MODEL, key: env.OPENAI_API_KEY };
  }
  return null;
}

async function callAnthropic(config, messages, maxTokens) {
  const system = messages.filter(item => item.role === "system").map(item => item.content).join("\n\n");
  const conversation = messages.filter(item => item.role !== "system");
  const response = await fetch(ANTHROPIC_ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": config.key,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: maxTokens,
      ...(system ? { system } : {}),
      messages: conversation
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Anthropic API (" + response.status + "): " + String(payload?.error?.message || "Anfrage fehlgeschlagen").slice(0, 300));
  return extractText(payload);
}

async function callOpenAI(config, messages, maxTokens) {
  const response = await fetch(OPENAI_ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + config.key
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      max_tokens: maxTokens
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("OpenAI API (" + response.status + "): " + String(payload?.error?.message || "Anfrage fehlgeschlagen").slice(0, 300));
  return extractText(payload);
}

/**
 * Uses an external provider only when both its API key and model name are configured.
 * Otherwise the existing Workers AI model remains the zero-extra-setup fallback.
 */
export async function invokeRoutedModel(env, fallbackModel, messages, maxTokens = 900, route = "general") {
  for (const provider of providerOrder(route)) {
    const config = providerConfig(env, provider);
    if (!config) continue;
    try {
      const text = provider === "anthropic"
        ? await callAnthropic(config, messages, maxTokens)
        : await callOpenAI(config, messages, maxTokens);
      return { text, provider, model: config.model };
    } catch (error) {
      // A configured provider may be temporarily unavailable; preserve service with the next provider.
      const message = error instanceof Error ? error.message : String(error);
      if (provider === providerOrder(route).at(-1)) throw error;
      if (/\b(400|401|403)\b/.test(message)) throw error;
    }
  }
  const result = await env.AI.run(fallbackModel, {
    messages,
    max_tokens: maxTokens,
    chat_template_kwargs: { enable_thinking: false }
  });
  const text = result?.response || result?.choices?.[0]?.message?.content || result?.result?.response || result?.result?.choices?.[0]?.message?.content || result?.output_text;
  if (typeof text === "string" && text.trim()) return { text: text.trim(), provider: "workers-ai", model: fallbackModel };
  if (Array.isArray(text)) {
    const joined = text.map(part => typeof part === "string" ? part : part?.text || "").join("").trim();
    if (joined) return { text: joined, provider: "workers-ai", model: fallbackModel };
  }
  throw new Error("Workers AI lieferte keinen Textinhalt.");
}
