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
