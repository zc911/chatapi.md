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
          { model: 'Bad' },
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
