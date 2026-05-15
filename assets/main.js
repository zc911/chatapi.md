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

async function renderHistoryChart() {
  const historyData = await fetch(API_HISTORY_URL).then(r => r.json()).catch(() => []);
  if (!historyData.length) return;
  if (typeof Chart === 'undefined') return;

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
    const d = new Date(updatedAt);
    if (!isNaN(d)) {
      document.getElementById('compare-updated').textContent =
        `Last updated: ${d.toLocaleDateString()}`;
    }
  }
}

init();
