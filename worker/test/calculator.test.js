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
