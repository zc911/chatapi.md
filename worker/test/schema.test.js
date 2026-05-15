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
