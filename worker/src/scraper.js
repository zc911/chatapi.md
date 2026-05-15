import { validatePriceRecord } from './schema.js';

const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages';
const CLAUDE_MODEL = 'claude-haiku-4-5-20251001';

export function buildExtractionPrompt(providerName, html) {
  return `Extract LLM API pricing from this HTML page for provider "${providerName}".
Return ONLY a JSON array. Each element must have exactly these fields:
- "model": string (model name)
- "inputPer1M": number (USD per 1 million input tokens)
- "outputPer1M": number (USD per 1 million output tokens)

If a price cannot be determined, omit that model. Return only valid JSON, no explanation.

HTML:
${html.substring(0, 40000)}`;
}

export async function extractPricingFromHtml(providerName, html, claudeApiKey, fetchFn = fetch) {
  let response;
  try {
    response = await fetchFn(CLAUDE_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': claudeApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 1024,
        messages: [{ role: 'user', content: buildExtractionPrompt(providerName, html) }],
      }),
    });
  } catch {
    return [];
  }

  if (!response.ok) return [];

  const data = await response.json();
  const text = data?.content?.[0]?.text ?? '';

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];
  return parsed
    .map(record => ({ ...record, provider: providerName }))
    .filter(validatePriceRecord);
}

export async function scrapeProvider(provider, claudeApiKey, fetchFn = fetch) {
  let html;
  try {
    const res = await fetchFn(provider.pricingUrl);
    html = await res.text();
  } catch {
    return null;
  }

  const models = await extractPricingFromHtml(provider.name, html, claudeApiKey, fetchFn);
  if (models.length === 0) return null;
  return { provider: provider.name, models };
}
