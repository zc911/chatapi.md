# chatapi.md v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild chatapi.md as a scenario-based LLM cost calculator with a historical price trend chart and auto-updating prices via a Cloudflare Worker Cron job.

**Architecture:** Static frontend (Cloudflare Pages) with three sections: scenario calculator, history chart, comparison table. A Cloudflare Worker serves `/api/prices` and `/api/history` from KV and runs a daily Cron job that scrapes provider pricing pages, extracts data via Claude Haiku, and writes to KV. Worker Routes on the Pages domain proxy `/api/*` to the Worker.

**Tech Stack:** HTML + CSS + Vanilla JS (ES modules), Chart.js + chartjs-adapter-date-fns (CDN), Cloudflare Workers, Cloudflare KV, Claude Haiku API (`claude-haiku-4-5-20251001`), Vitest (Worker unit tests), Wrangler v3.

---

## File Map

**Created:**
```
worker/
  src/
    index.js        # Worker: fetch handler (routes) + scheduled handler (Cron)
    schema.js       # Data validation helpers
    scraper.js      # Fetch HTML + call Claude Haiku to extract pricing
    providers.js    # Array of 7 providers with pricingUrl
  test/
    schema.test.js
    scraper.test.js
    calculator.test.js
  scripts/
    seed.sh         # Seeds KV with historical data
  wrangler.toml
  package.json
  vitest.config.js
data/
  scenarios.json       # 12 preset scenarios (static, served by Pages)
  seed-history.json    # Initial historical price data for KV seed
  model-features.json  # Static model capability flags (vision, functions, etc.)
assets/
  calculator.js     # Pure calculation functions (ES module)
  main.js           # Frontend: loads data, wires UI, renders chart + table
  style.css         # Rebuilt styles
```

**Modified:**
```
index.html            # Full rebuild with 3-section layout
assets/style.css      # Full rebuild
```

---

### Task 1: Worker project setup

**Files:**
- Create: `worker/package.json`
- Create: `worker/wrangler.toml`
- Create: `worker/vitest.config.js`
- Create: `worker/src/index.js`

- [ ] **Step 1: Create directories**

```bash
mkdir -p worker/src worker/test worker/scripts
```

- [ ] **Step 2: Create `worker/package.json`**

```json
{
  "name": "chatapi-prices-worker",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "dev": "wrangler dev",
    "deploy": "wrangler deploy"
  },
  "devDependencies": {
    "vitest": "^1.6.0",
    "wrangler": "^3.0.0"
  }
}
```

- [ ] **Step 3: Create `worker/wrangler.toml`**

```toml
name = "chatapi-prices-worker"
main = "src/index.js"
compatibility_date = "2024-09-23"

[triggers]
crons = ["0 2 * * *"]

[[kv_namespaces]]
binding = "PRICES_KV"
id = "REPLACE_WITH_KV_ID"
preview_id = "REPLACE_WITH_KV_PREVIEW_ID"

[vars]
# CLAUDE_API_KEY is set as a secret: npx wrangler secret put CLAUDE_API_KEY
```

- [ ] **Step 4: Create `worker/vitest.config.js`**

```javascript
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { environment: 'node' },
});
```

- [ ] **Step 5: Create `worker/src/index.js`**

```javascript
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
```

- [ ] **Step 6: Install dependencies**

```bash
cd worker && npm install
```

Expected: `node_modules/` created, no errors.

- [ ] **Step 7: Commit**

```bash
git add worker/
git commit -m "feat: add Worker project scaffold"
```

---

### Task 2: KV schema validation

**Files:**
- Create: `worker/src/schema.js`
- Create: `worker/test/schema.test.js`

- [ ] **Step 1: Write failing tests**

Create `worker/test/schema.test.js`:
```javascript
import { describe, it, expect } from 'vitest';
import { validatePriceRecord, validatePricesPayload } from '../src/schema.js';

describe('validatePriceRecord', () => {
  it('accepts a valid record', () => {
    expect(validatePriceRecord({
      provider: 'OpenAI', model: 'GPT-4o',
      inputPer1M: 2.50, outputPer1M: 10.00,
    })).toBe(true);
  });

  it('rejects missing provider', () => {
    expect(validatePriceRecord({
      model: 'GPT-4o', inputPer1M: 2.50, outputPer1M: 10.00,
    })).toBe(false);
  });

  it('rejects negative price', () => {
    expect(validatePriceRecord({
      provider: 'OpenAI', model: 'GPT-4o',
      inputPer1M: -1, outputPer1M: 10.00,
    })).toBe(false);
  });
});

describe('validatePricesPayload', () => {
  it('accepts a valid payload', () => {
    expect(validatePricesPayload({
      updatedAt: '2026-05-15T02:00:00Z',
      models: [{ provider: 'OpenAI', model: 'GPT-4o', inputPer1M: 2.50, outputPer1M: 10.00 }],
    })).toBe(true);
  });

  it('rejects payload missing updatedAt', () => {
    expect(validatePricesPayload({ models: [] })).toBe(false);
  });

  it('rejects payload with invalid model', () => {
    expect(validatePricesPayload({
      updatedAt: '2026-05-15T02:00:00Z',
      models: [{ provider: 'OpenAI' }],
    })).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd worker && npm test
```
Expected: FAIL with `Cannot find module '../src/schema.js'`

- [ ] **Step 3: Implement `worker/src/schema.js`**

```javascript
export function validatePriceRecord(record) {
  if (typeof record.provider !== 'string' || !record.provider) return false;
  if (typeof record.model !== 'string' || !record.model) return false;
  if (typeof record.inputPer1M !== 'number' || record.inputPer1M < 0) return false;
  if (typeof record.outputPer1M !== 'number' || record.outputPer1M < 0) return false;
  return true;
}

export function validatePricesPayload(payload) {
  if (!payload || typeof payload.updatedAt !== 'string') return false;
  if (!Array.isArray(payload.models)) return false;
  return payload.models.every(validatePriceRecord);
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
cd worker && npm test
```
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add worker/src/schema.js worker/test/schema.test.js
git commit -m "feat: add KV schema validation"
```

---

### Task 3: Static data files

**Files:**
- Create: `data/scenarios.json`
- Create: `data/seed-history.json`

- [ ] **Step 1: Create `data/scenarios.json`**

```bash
mkdir -p data
```

```json
[
  {
    "id": "customer-service",
    "label": "Customer Service Bot",
    "unit": "conversations/day",
    "defaultVolume": 1000,
    "inputTokensPerUnit": 5000,
    "outputTokensPerUnit": 2000,
    "requiresVision": false,
    "description": "10 turns per conversation, ~500 input + 200 output tokens per turn"
  },
  {
    "id": "rag-qa",
    "label": "RAG Q&A",
    "unit": "queries/day",
    "defaultVolume": 10000,
    "inputTokensPerUnit": 2000,
    "outputTokensPerUnit": 500,
    "requiresVision": false,
    "description": "Retrieved context ~1500 tokens + query, ~500 output tokens"
  },
  {
    "id": "content-generation",
    "label": "Content Generation",
    "unit": "articles/day",
    "defaultVolume": 100,
    "inputTokensPerUnit": 500,
    "outputTokensPerUnit": 2000,
    "requiresVision": false,
    "description": "Short brief as input, ~2000 token article output"
  },
  {
    "id": "code-completion",
    "label": "Code Completion",
    "unit": "completions/hour",
    "defaultVolume": 500,
    "inputTokensPerUnit": 300,
    "outputTokensPerUnit": 150,
    "requiresVision": false,
    "description": "Code context + instruction, short completion output"
  },
  {
    "id": "document-summarization",
    "label": "Document Summarization",
    "unit": "documents/day",
    "defaultVolume": 1000,
    "inputTokensPerUnit": 8000,
    "outputTokensPerUnit": 500,
    "requiresVision": false,
    "description": "Long document input, concise summary output"
  },
  {
    "id": "email-drafting",
    "label": "Email Drafting",
    "unit": "emails/day",
    "defaultVolume": 5000,
    "inputTokensPerUnit": 200,
    "outputTokensPerUnit": 300,
    "requiresVision": false,
    "description": "Short prompt + context, professional email output"
  },
  {
    "id": "sentiment-analysis",
    "label": "Sentiment Analysis",
    "unit": "reviews/day",
    "defaultVolume": 100000,
    "inputTokensPerUnit": 100,
    "outputTokensPerUnit": 10,
    "requiresVision": false,
    "description": "Review text input, label + score output"
  },
  {
    "id": "translation",
    "label": "Translation",
    "unit": "documents/day",
    "defaultVolume": 1000,
    "inputTokensPerUnit": 2000,
    "outputTokensPerUnit": 2000,
    "requiresVision": false,
    "description": "Source text input, translated output (similar length)"
  },
  {
    "id": "image-captioning",
    "label": "Image Captioning",
    "unit": "images/day",
    "defaultVolume": 10000,
    "inputTokensPerUnit": 500,
    "outputTokensPerUnit": 100,
    "requiresVision": true,
    "description": "Image + prompt, short caption output. Vision-capable models only."
  },
  {
    "id": "meeting-summary",
    "label": "Meeting Summary",
    "unit": "meetings/day",
    "defaultVolume": 100,
    "inputTokensPerUnit": 10000,
    "outputTokensPerUnit": 800,
    "requiresVision": false,
    "description": "Transcript input (~10k tokens), structured summary output"
  },
  {
    "id": "search-augmentation",
    "label": "Search Augmentation",
    "unit": "searches/day",
    "defaultVolume": 50000,
    "inputTokensPerUnit": 300,
    "outputTokensPerUnit": 200,
    "requiresVision": false,
    "description": "Query rewriting and result re-ranking calls"
  },
  {
    "id": "custom",
    "label": "Custom",
    "unit": "calls/day",
    "defaultVolume": 1000,
    "inputTokensPerUnit": 1000,
    "outputTokensPerUnit": 500,
    "requiresVision": false,
    "description": "Set your own token counts per call"
  }
]
```

- [ ] **Step 2: Create `data/seed-history.json`**

```json
[
  {
    "model": "GPT-4",
    "provider": "OpenAI",
    "points": [
      { "date": "2023-03-15", "inputPer1M": 30.00, "outputPer1M": 60.00 },
      { "date": "2023-11-07", "inputPer1M": 10.00, "outputPer1M": 30.00 },
      { "date": "2024-06-01", "inputPer1M": 10.00, "outputPer1M": 30.00 }
    ]
  },
  {
    "model": "GPT-4o",
    "provider": "OpenAI",
    "points": [
      { "date": "2024-05-13", "inputPer1M": 5.00, "outputPer1M": 15.00 },
      { "date": "2024-10-01", "inputPer1M": 2.50, "outputPer1M": 10.00 },
      { "date": "2026-05-15", "inputPer1M": 2.50, "outputPer1M": 10.00 }
    ]
  },
  {
    "model": "GPT-4o-mini",
    "provider": "OpenAI",
    "points": [
      { "date": "2024-07-18", "inputPer1M": 0.15, "outputPer1M": 0.60 },
      { "date": "2026-05-15", "inputPer1M": 0.15, "outputPer1M": 0.60 }
    ]
  },
  {
    "model": "Claude 3 Opus",
    "provider": "Anthropic",
    "points": [
      { "date": "2024-03-04", "inputPer1M": 15.00, "outputPer1M": 75.00 },
      { "date": "2026-05-15", "inputPer1M": 15.00, "outputPer1M": 75.00 }
    ]
  },
  {
    "model": "Claude 3.5 Sonnet",
    "provider": "Anthropic",
    "points": [
      { "date": "2024-06-20", "inputPer1M": 3.00, "outputPer1M": 15.00 },
      { "date": "2025-06-01", "inputPer1M": 3.00, "outputPer1M": 15.00 }
    ]
  },
  {
    "model": "Claude 4 Sonnet",
    "provider": "Anthropic",
    "points": [
      { "date": "2025-06-01", "inputPer1M": 2.50, "outputPer1M": 12.50 },
      { "date": "2026-05-15", "inputPer1M": 2.50, "outputPer1M": 12.50 }
    ]
  },
  {
    "model": "Gemini 1.5 Pro",
    "provider": "Google",
    "points": [
      { "date": "2024-02-15", "inputPer1M": 3.50, "outputPer1M": 10.50 },
      { "date": "2024-08-01", "inputPer1M": 1.25, "outputPer1M": 5.00 }
    ]
  },
  {
    "model": "Gemini 2.0 Flash",
    "provider": "Google",
    "points": [
      { "date": "2025-01-15", "inputPer1M": 0.075, "outputPer1M": 0.30 },
      { "date": "2026-05-15", "inputPer1M": 0.075, "outputPer1M": 0.30 }
    ]
  },
  {
    "model": "DeepSeek V3",
    "provider": "DeepSeek",
    "points": [
      { "date": "2025-01-20", "inputPer1M": 0.14, "outputPer1M": 0.28 },
      { "date": "2026-05-15", "inputPer1M": 0.14, "outputPer1M": 0.28 }
    ]
  }
]
```

- [ ] **Step 3: Create `data/model-features.json`**

The Cron scraper only extracts pricing. This file provides static capability flags merged at display time. Update it manually when new models are added.

```json
[
  { "provider": "OpenAI",    "model": "GPT-4o",               "vision": true,  "functionCalling": true,  "openAICompatible": true  },
  { "provider": "OpenAI",    "model": "GPT-4o-mini",           "vision": true,  "functionCalling": true,  "openAICompatible": true  },
  { "provider": "OpenAI",    "model": "o1",                    "vision": true,  "functionCalling": true,  "openAICompatible": true  },
  { "provider": "OpenAI",    "model": "o3-mini",               "vision": true,  "functionCalling": true,  "openAICompatible": true  },
  { "provider": "Anthropic", "model": "Claude 4 Sonnet",       "vision": true,  "functionCalling": true,  "openAICompatible": false },
  { "provider": "Anthropic", "model": "Claude 4 Opus",         "vision": true,  "functionCalling": true,  "openAICompatible": false },
  { "provider": "Anthropic", "model": "Claude 3.5 Sonnet",     "vision": true,  "functionCalling": true,  "openAICompatible": false },
  { "provider": "Anthropic", "model": "Claude 3 Opus",         "vision": true,  "functionCalling": true,  "openAICompatible": false },
  { "provider": "Google",    "model": "Gemini 2.0 Flash",      "vision": true,  "functionCalling": true,  "openAICompatible": false },
  { "provider": "Google",    "model": "Gemini 2.0 Pro",        "vision": true,  "functionCalling": true,  "openAICompatible": false },
  { "provider": "DeepSeek",  "model": "DeepSeek V3",           "vision": false, "functionCalling": true,  "openAICompatible": true  },
  { "provider": "DeepSeek",  "model": "DeepSeek R1",           "vision": false, "functionCalling": true,  "openAICompatible": true  },
  { "provider": "Alibaba",   "model": "Qwen-2.5 72B",          "vision": false, "functionCalling": true,  "openAICompatible": true  },
  { "provider": "Alibaba",   "model": "Qwen-Max",              "vision": true,  "functionCalling": true,  "openAICompatible": true  },
  { "provider": "Mistral",   "model": "Mistral Large 2",       "vision": false, "functionCalling": true,  "openAICompatible": true  },
  { "provider": "Mistral",   "model": "Codestral 2501",        "vision": false, "functionCalling": true,  "openAICompatible": true  },
  { "provider": "xAI",       "model": "Grok-2",                "vision": true,  "functionCalling": true,  "openAICompatible": true  }
]
```

- [ ] **Step 4: Commit**

```bash
git add data/
git commit -m "feat: add scenarios config, seed history data, and model features"
```

---

### Task 4: Provider config

**Files:**
- Create: `worker/src/providers.js`

- [ ] **Step 1: Create `worker/src/providers.js`**

```javascript
export const PROVIDERS = [
  {
    id: 'openai',
    name: 'OpenAI',
    pricingUrl: 'https://platform.openai.com/docs/pricing',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    pricingUrl: 'https://www.anthropic.com/pricing',
  },
  {
    id: 'google',
    name: 'Google',
    pricingUrl: 'https://ai.google.dev/pricing',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    pricingUrl: 'https://platform.deepseek.com/api-docs',
  },
  {
    id: 'alibaba',
    name: 'Alibaba',
    pricingUrl: 'https://help.aliyun.com/zh/model-studio/getting-started/models',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    pricingUrl: 'https://mistral.ai/products/la-plateforme',
  },
  {
    id: 'xai',
    name: 'xAI',
    pricingUrl: 'https://x.ai/api',
  },
];
```

- [ ] **Step 2: Commit**

```bash
git add worker/src/providers.js
git commit -m "feat: add provider config"
```

---

### Task 5: Claude Haiku price scraper

**Files:**
- Create: `worker/src/scraper.js`
- Create: `worker/test/scraper.test.js`

- [ ] **Step 1: Write failing tests**

Create `worker/test/scraper.test.js`:
```javascript
import { describe, it, expect, vi } from 'vitest';
import { buildExtractionPrompt, extractPricingFromHtml, scrapeProvider } from '../src/scraper.js';

describe('buildExtractionPrompt', () => {
  it('includes provider name', () => {
    const prompt = buildExtractionPrompt('OpenAI', '<html>pricing</html>');
    expect(prompt).toContain('OpenAI');
  });

  it('truncates HTML longer than 40000 chars', () => {
    const longHtml = 'x'.repeat(50000);
    const prompt = buildExtractionPrompt('OpenAI', longHtml);
    expect(prompt.length).toBeLessThan(45000);
  });
});

describe('extractPricingFromHtml', () => {
  it('returns validated model records from Claude response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        content: [{ text: JSON.stringify([
          { model: 'GPT-4o', inputPer1M: 2.50, outputPer1M: 10.00 }
        ])}]
      }),
    });

    const result = await extractPricingFromHtml('OpenAI', '<html>', 'key', mockFetch);
    expect(result).toHaveLength(1);
    expect(result[0].model).toBe('GPT-4o');
    expect(result[0].inputPer1M).toBe(2.50);
  });

  it('returns empty array when Claude returns invalid JSON', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: 'not json' }] }),
    });
    const result = await extractPricingFromHtml('OpenAI', '<html>', 'key', mockFetch);
    expect(result).toEqual([]);
  });

  it('returns empty array when Claude API call fails', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    const result = await extractPricingFromHtml('OpenAI', '<html>', 'key', mockFetch);
    expect(result).toEqual([]);
  });

  it('filters out records failing schema validation', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        content: [{ text: JSON.stringify([
          { model: 'GPT-4o', inputPer1M: 2.50, outputPer1M: 10.00 },
          { model: 'Bad' }, // missing prices
        ])}]
      }),
    });
    const result = await extractPricingFromHtml('OpenAI', '<html>', 'key', mockFetch);
    expect(result).toHaveLength(1);
  });
});

describe('scrapeProvider', () => {
  it('returns null when fetching the pricing page fails', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('network error'));
    const provider = { id: 'openai', name: 'OpenAI', pricingUrl: 'https://example.com' };
    const result = await scrapeProvider(provider, 'key', mockFetch);
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd worker && npm test
```
Expected: FAIL with `Cannot find module '../src/scraper.js'`

- [ ] **Step 3: Implement `worker/src/scraper.js`**

```javascript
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
  return parsed.filter(validatePriceRecord);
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
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
cd worker && npm test
```
Expected: PASS, all tests (schema + scraper).

- [ ] **Step 5: Commit**

```bash
git add worker/src/scraper.js worker/test/scraper.test.js
git commit -m "feat: add Claude Haiku price scraper"
```

---

### Task 6: Cron handler

**Files:**
- Modify: `worker/src/index.js`

- [ ] **Step 1: Replace `worker/src/index.js` with full implementation**

```javascript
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
```

- [ ] **Step 2: Run tests — verify still passing**

```bash
cd worker && npm test
```
Expected: All tests pass.

- [ ] **Step 3: Commit**

```bash
git add worker/src/index.js
git commit -m "feat: add cron handler for daily price updates"
```

---

### Task 7: Create KV namespace and seed data

**Files:**
- Modify: `worker/wrangler.toml` (fill in real KV IDs)
- Create: `worker/scripts/seed.sh`

- [ ] **Step 1: Create KV namespace**

```bash
cd worker && npx wrangler kv:namespace create "PRICES_KV"
```
Copy the `id` from the output (e.g. `abc123...`).

- [ ] **Step 2: Create preview KV namespace**

```bash
cd worker && npx wrangler kv:namespace create "PRICES_KV" --preview
```
Copy the preview `id`.

- [ ] **Step 3: Update `worker/wrangler.toml` with real IDs**

Replace `REPLACE_WITH_KV_ID` and `REPLACE_WITH_KV_PREVIEW_ID` with the IDs from steps 1 and 2.

- [ ] **Step 4: Create `worker/scripts/seed.sh`**

```bash
#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HISTORY_FILE="$SCRIPT_DIR/../../data/seed-history.json"
KV_ID="$(grep '^id' "$SCRIPT_DIR/../wrangler.toml" | head -1 | sed 's/.*"\(.*\)".*/\1/')"

echo "Seeding prices:history to KV namespace $KV_ID ..."
npx wrangler kv:key put --namespace-id="$KV_ID" "prices:history" "$(cat "$HISTORY_FILE")"
echo "Done."
```

```bash
chmod +x worker/scripts/seed.sh
```

- [ ] **Step 5: Run the seed script**

```bash
cd worker && bash scripts/seed.sh
```
Expected: `Done.` with no errors.

- [ ] **Step 6: Set Claude API key as a Worker secret**

```bash
cd worker && npx wrangler secret put CLAUDE_API_KEY
```
Enter your Anthropic API key when prompted.

- [ ] **Step 7: Commit**

```bash
git add worker/wrangler.toml worker/scripts/seed.sh
git commit -m "feat: add KV namespace IDs and seed script"
```

---

### Task 8: Calculator module

**Files:**
- Create: `assets/calculator.js`
- Create: `worker/test/calculator.test.js`

- [ ] **Step 1: Write failing tests**

Create `worker/test/calculator.test.js`:
```javascript
import { describe, it, expect } from 'vitest';
import { calculateMonthlyCost, rankModelsByScenario } from '../../assets/calculator.js';

const scenario = { inputTokensPerUnit: 5000, outputTokensPerUnit: 2000 };
const model = { inputPer1M: 2.50, outputPer1M: 10.00 };

describe('calculateMonthlyCost', () => {
  it('calculates correct monthly cost', () => {
    // (1000 * 5000 * 2.50/1M + 1000 * 2000 * 10.00/1M) * 30 = $975
    expect(calculateMonthlyCost(scenario, 1000, model)).toBeCloseTo(975, 2);
  });

  it('returns 0 when volume is 0', () => {
    expect(calculateMonthlyCost(scenario, 0, model)).toBe(0);
  });

  it('scales linearly with volume', () => {
    const c1 = calculateMonthlyCost(scenario, 100, model);
    const c2 = calculateMonthlyCost(scenario, 200, model);
    expect(c2).toBeCloseTo(c1 * 2, 5);
  });
});

describe('rankModelsByScenario', () => {
  it('sorts models from cheapest to most expensive', () => {
    const models = [
      { model: 'Expensive', inputPer1M: 10, outputPer1M: 30 },
      { model: 'Cheap',     inputPer1M: 0.15, outputPer1M: 0.60 },
      { model: 'Mid',       inputPer1M: 2.50, outputPer1M: 10 },
    ];
    const ranked = rankModelsByScenario(scenario, 1000, models);
    expect(ranked[0].model.model).toBe('Cheap');
    expect(ranked[1].model.model).toBe('Mid');
    expect(ranked[2].model.model).toBe('Expensive');
  });

  it('includes savingsVsMax percentage', () => {
    const models = [
      { model: 'A', inputPer1M: 10, outputPer1M: 30 },
      { model: 'B', inputPer1M: 1,  outputPer1M: 3  },
    ];
    const ranked = rankModelsByScenario(scenario, 1000, models);
    expect(ranked[0].savingsVsMax).toBeCloseTo(90, 0);
    expect(ranked[1].savingsVsMax).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd worker && npm test
```
Expected: FAIL with `Cannot find module '../../assets/calculator.js'`

- [ ] **Step 3: Implement `assets/calculator.js`**

```javascript
export function calculateMonthlyCost(scenario, volume, model) {
  const dailyInput = volume * scenario.inputTokensPerUnit;
  const dailyOutput = volume * scenario.outputTokensPerUnit;
  return (
    (dailyInput  * model.inputPer1M  / 1_000_000 +
     dailyOutput * model.outputPer1M / 1_000_000) * 30
  );
}

export function rankModelsByScenario(scenario, volume, models) {
  const withCosts = models.map(model => ({
    model,
    cost: calculateMonthlyCost(scenario, volume, model),
  }));

  withCosts.sort((a, b) => a.cost - b.cost);

  const maxCost = withCosts.at(-1)?.cost ?? 0;
  return withCosts.map(item => ({
    ...item,
    savingsVsMax: maxCost > 0 ? ((maxCost - item.cost) / maxCost) * 100 : 0,
  }));
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
cd worker && npm test
```
Expected: PASS — all tests across schema, scraper, calculator.

- [ ] **Step 5: Commit**

```bash
git add assets/calculator.js worker/test/calculator.test.js
git commit -m "feat: add calculator module with unit tests"
```

---

### Task 9: Frontend HTML structure

**Files:**
- Modify: `index.html` (full rebuild)

- [ ] **Step 1: Replace `index.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LLM Cost Calculator — chatapi.md</title>
  <meta name="description" content="Calculate real monthly costs for LLM APIs by business scenario. Compare OpenAI, Anthropic, Google, DeepSeek and more.">
  <link rel="canonical" href="https://chatapi.md/">
  <link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
  <link rel="stylesheet" href="assets/style.css">
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns@3.0.0/dist/chartjs-adapter-date-fns.bundle.min.js"></script>
</head>
<body>

<nav>
  <div class="nav-inner">
    <a href="/" class="nav-brand">chatapi.md</a>
    <ul>
      <li><a href="#calculator">Calculator</a></li>
      <li><a href="#history">Price History</a></li>
      <li><a href="#compare">Compare</a></li>
    </ul>
  </div>
</nav>

<main>

  <section id="calculator">
    <div class="section-inner">
      <h1>How much does your AI actually cost?</h1>
      <p class="subtitle">Pick your use case, set your volume — see real monthly costs across all major providers.</p>

      <div id="scenario-grid" class="scenario-grid" role="list"></div>

      <div id="calculator-body" class="calculator-body" hidden>
        <div class="calculator-input">
          <p id="scenario-description" class="scenario-desc"></p>
          <label for="volume-number">
            Volume (<span id="volume-unit"></span>)
          </label>
          <input type="number" id="volume-number" min="1" value="1000">
        </div>
        <div class="calculator-results">
          <h2>Monthly Cost Estimate</h2>
          <div id="results-list" class="results-list"></div>
        </div>
      </div>
    </div>
  </section>

  <section id="history">
    <div class="section-inner">
      <h2>AI is getting 100× cheaper. Here's the proof.</h2>
      <p class="subtitle">Input price per 1M tokens for major models since 2023.</p>
      <div class="chart-wrapper">
        <canvas id="history-chart"></canvas>
      </div>
    </div>
  </section>

  <section id="compare">
    <div class="section-inner">
      <h2>Full Model Comparison</h2>
      <p class="subtitle">All prices in USD per 1M tokens. <span id="compare-updated"></span></p>
      <div class="table-scroll">
        <table id="compare-table">
          <thead>
            <tr>
              <th>Provider</th><th>Model</th>
              <th>Input $/1M</th><th>Output $/1M</th>
              <th>Vision</th><th>Functions</th><th>OAI Compatible</th>
            </tr>
          </thead>
          <tbody id="compare-tbody"></tbody>
        </table>
      </div>
    </div>
  </section>

</main>

<footer>
  <p>chatapi.md — Data updated daily via Cloudflare Workers + Claude Haiku</p>
</footer>

<script type="module" src="assets/main.js"></script>
</body>
</html>
```

- [ ] **Step 2: Commit**

```bash
git add index.html
git commit -m "feat: rebuild HTML structure for v2"
```

---

### Task 10: Frontend JS — scenario picker, calculator, chart, table

**Files:**
- Create: `assets/main.js`

- [ ] **Step 1: Create `assets/main.js`**

```javascript
import { calculateMonthlyCost, rankModelsByScenario } from './calculator.js';

const SCENARIOS_URL = '/data/scenarios.json';
const FEATURES_URL  = '/data/model-features.json';
const API_PRICES_URL = '/api/prices';
const API_HISTORY_URL = '/api/history';

const CHART_COLORS = [
  '#4e9eff','#ff6b6b','#51cf66','#fcc419',
  '#cc5de8','#ff922b','#20c997','#74c0fc','#f06595',
];

let scenarios = [];
let models = [];
let selectedScenario = null;

async function init() {
  const [scenariosData, pricesData, featuresData] = await Promise.all([
    fetch(SCENARIOS_URL).then(r => r.json()).catch(() => []),
    fetch(API_PRICES_URL).then(r => r.json()).catch(() => ({ models: [] })),
    fetch(FEATURES_URL).then(r => r.json()).catch(() => []),
  ]);
  scenarios = scenariosData;

  // Merge pricing (from KV) with capability flags (from static file)
  models = (pricesData.models ?? []).map(m => {
    const features = featuresData.find(
      f => f.provider === m.provider && f.model === m.model
    ) ?? {};
    return { ...features, ...m };
  });

  renderScenarioGrid();
  renderHistoryChart();
  renderCompareTable(pricesData.updatedAt);

  document.getElementById('volume-number').addEventListener('input', updateResults);
}

// --- Scenario picker ---

function renderScenarioGrid() {
  const grid = document.getElementById('scenario-grid');
  grid.innerHTML = scenarios.map(s => `
    <button class="scenario-card" data-id="${s.id}" role="listitem">${s.label}</button>
  `).join('');
  grid.addEventListener('click', e => {
    const btn = e.target.closest('.scenario-card');
    if (btn) selectScenario(btn.dataset.id);
  });
}

function selectScenario(id) {
  selectedScenario = scenarios.find(s => s.id === id);
  if (!selectedScenario) return;

  document.querySelectorAll('.scenario-card').forEach(b =>
    b.classList.toggle('active', b.dataset.id === id)
  );

  document.getElementById('calculator-body').hidden = false;
  document.getElementById('scenario-description').textContent = selectedScenario.description;
  document.getElementById('volume-unit').textContent = selectedScenario.unit;
  document.getElementById('volume-number').value = selectedScenario.defaultVolume;

  updateResults();
}

function updateResults() {
  if (!selectedScenario) return;
  const volume = parseInt(document.getElementById('volume-number').value, 10);
  if (isNaN(volume) || volume <= 0) return;

  const eligible = selectedScenario.requiresVision
    ? models.filter(m => m.vision)
    : models;

  renderResults(rankModelsByScenario(selectedScenario, volume, eligible));
}

function renderResults(ranked) {
  const list = document.getElementById('results-list');
  if (ranked.length === 0) {
    list.innerHTML = '<p class="empty">No pricing data loaded yet.</p>';
    return;
  }
  list.innerHTML = ranked.map((item, i) => `
    <div class="result-row ${i === 0 ? 'cheapest' : ''}">
      <span class="result-rank">#${i + 1}</span>
      <span class="result-provider">${item.model.provider}</span>
      <span class="result-model">${item.model.model}</span>
      <span class="result-cost">$${item.cost.toFixed(2)}/mo</span>
      ${item.savingsVsMax > 0
        ? `<span class="result-savings">${item.savingsVsMax.toFixed(0)}% cheaper</span>`
        : '<span class="result-savings most-expensive">most expensive</span>'}
    </div>
  `).join('');
}

// --- History chart ---

async function renderHistoryChart() {
  const historyData = await fetch(API_HISTORY_URL).then(r => r.json()).catch(() => []);
  if (!historyData.length) return;

  new Chart(document.getElementById('history-chart'), {
    type: 'line',
    data: {
      datasets: historyData.map((entry, i) => ({
        label: `${entry.model} (${entry.provider})`,
        data: entry.points.map(p => ({ x: p.date, y: p.inputPer1M })),
        borderColor: CHART_COLORS[i % CHART_COLORS.length],
        backgroundColor: 'transparent',
        tension: 0.3,
        pointRadius: 4,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: '#8b949e', boxWidth: 12 } },
        tooltip: {
          callbacks: { label: ctx => `${ctx.dataset.label}: $${ctx.parsed.y}/1M tokens` },
        },
      },
      scales: {
        x: {
          type: 'time',
          time: { unit: 'month' },
          ticks: { color: '#8b949e' },
          grid: { color: '#30363d' },
        },
        y: {
          title: { display: true, text: '$ / 1M input tokens', color: '#8b949e' },
          ticks: { color: '#8b949e', callback: v => `$${v}` },
          grid: { color: '#30363d' },
        },
      },
    },
  });
}

// --- Comparison table ---

function renderCompareTable(updatedAt) {
  const tbody = document.getElementById('compare-tbody');
  if (!models.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty">No data loaded.</td></tr>';
    return;
  }
  tbody.innerHTML = models.map(m => `
    <tr>
      <td>${m.provider}</td>
      <td>${m.model}</td>
      <td>$${m.inputPer1M}</td>
      <td>$${m.outputPer1M}</td>
      <td>${m.vision ? '✓' : '—'}</td>
      <td>${m.functionCalling ? '✓' : '—'}</td>
      <td>${m.openAICompatible ? '✓' : '—'}</td>
    </tr>
  `).join('');

  if (updatedAt) {
    document.getElementById('compare-updated').textContent =
      `Last updated: ${new Date(updatedAt).toLocaleDateString()}`;
  }
}

init();
```

- [ ] **Step 2: Verify locally with `wrangler pages dev`**

```bash
npx wrangler pages dev . --port 8788
```
Open `http://localhost:8788`. Check:
- 12 scenario cards render
- Clicking a card shows the calculator with volume input
- Changing the number updates the results list
- History chart renders (will be empty until KV is seeded locally)
- Compare table renders (will be empty until KV is seeded locally)

No JS errors in browser console.

- [ ] **Step 3: Commit**

```bash
git add assets/main.js
git commit -m "feat: add scenario picker, calculator, chart, and table UI"
```

---

### Task 11: Styles

**Files:**
- Modify: `assets/style.css` (full rebuild)

- [ ] **Step 1: Replace `assets/style.css`**

```css
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --bg:       #0d1117;
  --bg-2:     #161b22;
  --bg-3:     #21262d;
  --border:   #30363d;
  --text:     #e6edf3;
  --muted:    #8b949e;
  --accent:   #4e9eff;
  --green:    #3fb950;
  --radius:   8px;
  --max-w:    1100px;
}

body {
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  line-height: 1.6;
}

/* Nav */
nav {
  position: sticky; top: 0; z-index: 100;
  background: var(--bg); border-bottom: 1px solid var(--border);
  padding: 0 1.5rem;
}
.nav-inner {
  max-width: var(--max-w); margin: 0 auto;
  display: flex; align-items: center; gap: 2rem; height: 52px;
}
.nav-brand { font-weight: 700; color: var(--text); text-decoration: none; letter-spacing: -0.5px; }
nav ul { display: flex; gap: 1.5rem; list-style: none; }
nav a { color: var(--muted); text-decoration: none; font-size: 0.9rem; transition: color 0.15s; }
nav a:hover { color: var(--text); }

/* Sections */
section { padding: 4rem 1.5rem; }
section:nth-child(even) { background: var(--bg-2); }
.section-inner { max-width: var(--max-w); margin: 0 auto; }
h1 { font-size: 2rem; font-weight: 700; margin-bottom: 0.5rem; line-height: 1.2; }
h2 { font-size: 1.5rem; font-weight: 700; margin-bottom: 0.5rem; }
.subtitle { color: var(--muted); margin-bottom: 2rem; font-size: 1.05rem; }

/* Scenario grid */
.scenario-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 0.75rem; margin-bottom: 2rem;
}
.scenario-card {
  background: var(--bg-3); border: 1px solid var(--border);
  border-radius: var(--radius); padding: 0.75rem 1rem;
  color: var(--text); font-size: 0.9rem; cursor: pointer; text-align: left;
  transition: border-color 0.15s, background 0.15s;
}
.scenario-card:hover { border-color: var(--accent); }
.scenario-card.active { border-color: var(--accent); background: rgba(78,158,255,0.1); }

/* Calculator */
.calculator-body {
  display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; margin-top: 1.5rem;
}
@media (max-width: 700px) { .calculator-body { grid-template-columns: 1fr; } }
.calculator-input { display: flex; flex-direction: column; gap: 1rem; }
.scenario-desc { color: var(--muted); font-size: 0.9rem; }
label { font-size: 0.9rem; color: var(--muted); display: block; margin-bottom: 0.25rem; }
input[type=number] {
  background: var(--bg-3); border: 1px solid var(--border);
  border-radius: var(--radius); color: var(--text);
  padding: 0.5rem 0.75rem; font-size: 1rem; width: 100%;
}
.calculator-results h2 { margin-bottom: 1rem; }
.result-row {
  display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;
  padding: 0.6rem 0.75rem; border-radius: var(--radius);
  border: 1px solid var(--border); margin-bottom: 0.5rem; font-size: 0.9rem;
}
.result-row.cheapest { border-color: var(--green); background: rgba(63,185,80,0.07); }
.result-rank { color: var(--muted); width: 2rem; flex-shrink: 0; }
.result-provider { color: var(--muted); min-width: 80px; }
.result-model { flex: 1; font-weight: 500; }
.result-cost { font-weight: 700; color: var(--accent); }
.result-savings { color: var(--green); font-size: 0.8rem; }
.result-savings.most-expensive { color: var(--muted); }
.empty { color: var(--muted); font-size: 0.9rem; }

/* Chart */
.chart-wrapper {
  position: relative; height: 380px;
  background: var(--bg-3); border: 1px solid var(--border);
  border-radius: var(--radius); padding: 1rem;
}

/* Table */
.table-scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
th {
  text-align: left; padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border); color: var(--muted);
  font-weight: 600; white-space: nowrap;
}
td { padding: 0.6rem 1rem; border-bottom: 1px solid var(--border); }
tr:last-child td { border-bottom: none; }
tr:hover td { background: var(--bg-3); }

/* Footer */
footer {
  text-align: center; padding: 2rem 1.5rem;
  color: var(--muted); font-size: 0.85rem; border-top: 1px solid var(--border);
}

html { scroll-behavior: smooth; }
```

- [ ] **Step 2: Verify visual in browser**

Run `npx wrangler pages dev . --port 8788` and check:
- Dark theme renders correctly
- Scenario grid, calculator, chart, table all styled
- Layout stacks vertically on narrow viewport (< 700px)

- [ ] **Step 3: Commit**

```bash
git add assets/style.css
git commit -m "feat: rebuild styles for v2 dark theme"
```

---

### Task 12: Deploy Worker and configure routes

- [ ] **Step 1: Deploy the Worker**

```bash
cd worker && npm run deploy
```

Expected output:
```
Deployed chatapi-prices-worker triggers (Cron Triggers)
  - 0 2 * * *
https://chatapi-prices-worker.<account>.workers.dev
```

- [ ] **Step 2: Add Worker Route in Cloudflare Dashboard**

1. Cloudflare Dashboard → **Workers & Pages** → `chatapi-prices-worker` → **Settings** → **Triggers** → **Routes**
2. Add route: `chatapi.md/api/*`
3. Save.

This makes `https://chatapi.md/api/prices` and `https://chatapi.md/api/history` served by the Worker, while Pages serves everything else.

- [ ] **Step 3: Push to deploy Pages**

```bash
git push origin master
```

Cloudflare Pages auto-deploys. Wait for the build to complete.

- [ ] **Step 4: Trigger Cron manually for first run**

Cloudflare Dashboard → **Workers & Pages** → `chatapi-prices-worker` → **Triggers** → **Cron Triggers** → click **Test**.

Wait 30 seconds, then verify:
```bash
curl https://chatapi.md/api/prices
```
Expected: JSON object with `updatedAt` and `models` array.

- [ ] **Step 5: Verify end-to-end at https://chatapi.md**

- [ ] Scenario grid renders 12 cards
- [ ] Selecting a scenario + changing volume updates the cost ranking
- [ ] History chart renders with price trend lines
- [ ] Compare table shows current model prices
- [ ] Browser console: zero JS errors

- [ ] **Step 6: Final commit**

```bash
git commit --allow-empty -m "chore: v2 live in production"
```
