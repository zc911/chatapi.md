import { PROVIDERS } from './providers.js';
import { scrapeProvider } from './scraper.js';
import { validatePriceRecord } from './schema.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/prices') return handlePrices(env);
    if (url.pathname === '/api/history') return handleHistory(env);
    return new Response('Not Found', { status: 404 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runPriceUpdate(env));
  },
};

async function runPriceUpdate(env) {
  const claudeApiKey = env.CLAUDE_API_KEY;

  const results = await Promise.allSettled(
    PROVIDERS.map(p => scrapeProvider(p, claudeApiKey))
  );

  const allModels = results
    .filter(r => r.status === 'fulfilled' && r.value !== null)
    .flatMap(r => r.value.models.map(m => ({ ...m, provider: r.value.provider })))
    .filter(validatePriceRecord);

  if (allModels.length === 0) {
    console.error('Cron: no valid models scraped, aborting KV write');
    return;
  }

  const current = { updatedAt: new Date().toISOString(), models: allModels };
  await env.PRICES_KV.put('prices:current', JSON.stringify(current));
  await appendHistory(env, allModels);

  console.log(`Cron: updated ${allModels.length} models at ${current.updatedAt}`);
}

async function appendHistory(env, newModels) {
  const existing = await env.PRICES_KV.get('prices:history', 'json') ?? [];
  const today = new Date().toISOString().split('T')[0];

  for (const model of newModels) {
    let entry = existing.find(e => e.model === model.model && e.provider === model.provider);
    if (!entry) {
      entry = { model: model.model, provider: model.provider, points: [] };
      existing.push(entry);
    }
    const last = entry.points.at(-1);
    const priceChanged = !last
      || last.inputPer1M !== model.inputPer1M
      || last.outputPer1M !== model.outputPer1M;
    if (priceChanged) {
      entry.points.push({ date: today, inputPer1M: model.inputPer1M, outputPer1M: model.outputPer1M });
    }
  }

  await env.PRICES_KV.put('prices:history', JSON.stringify(existing));
}

async function handlePrices(env) {
  const data = await env.PRICES_KV.get('prices:current', 'json');
  return new Response(JSON.stringify(data ?? {}), { headers: jsonHeaders() });
}

async function handleHistory(env) {
  const data = await env.PRICES_KV.get('prices:history', 'json');
  return new Response(JSON.stringify(data ?? []), { headers: jsonHeaders() });
}

function jsonHeaders() {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=3600',
  };
}
