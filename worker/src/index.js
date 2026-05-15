export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/prices') return handlePrices(env);
    if (url.pathname === '/api/history') return handleHistory(env);
    return new Response('Not Found', { status: 404 });
  },

  async scheduled(event, env, ctx) {
    // Implemented in Task 6
    console.log('Cron triggered:', new Date().toISOString());
  },
};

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
