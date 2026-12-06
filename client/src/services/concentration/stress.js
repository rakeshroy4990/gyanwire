const SCENARIOS = [
  { id: 'nifty-10', scenario: 'Nifty −10%', kind: 'market', shock: -0.1 },
  { id: 'financials-15', scenario: 'Financial Services −15%', kind: 'sector', sector: 'Financial Services', shock: -0.15 },
  { id: 'it-15', scenario: 'Information Technology −15%', kind: 'sector', sector: 'Information Technology', shock: -0.15 },
  { id: 'inr-5', scenario: 'INR −5% (USD/INR +5%)', kind: 'factor', factor: 'USD/INR', move: 0.05 },
  { id: 'crude-20', scenario: 'Crude +20%', kind: 'factor', factor: 'Brent', move: 0.2 },
  { id: 'yield-50', scenario: 'India 10-year yield +50bp', kind: 'factor', factor: 'India 10y', move: 0.5 },
  { id: 'monsoon', scenario: 'Rural slowdown', kind: 'theme', themes: ['rural-consumption', 'agri-inputs'], shock: -0.1 },
  { id: 'cluster-20', scenario: 'Largest risk cluster −20%', kind: 'cluster', shock: -0.2 },
];

export function stressBook({ rows, sectors, factors, themes, clusters, portfolioValue }) {
  const missing = [];
  const results = SCENARIOS.map((scenario) => {
    if (scenario.kind === 'market') return marketShock(scenario, rows, portfolioValue, missing);
    if (scenario.kind === 'sector') return sectorShock(scenario, sectors, rows, portfolioValue);
    if (scenario.kind === 'factor') return factorShock(scenario, factors, portfolioValue, missing);
    if (scenario.kind === 'theme') return themeShock(scenario, themes, portfolioValue, missing);
    return clusterShock(scenario, clusters, portfolioValue, missing);
  });
  return { results, missing };
}

function marketShock(scenario, rows, portfolioValue, missing) {
  let assumed = false;
  const contributors = rows.map((row) => {
    const beta = Number.isFinite(row.beta) ? row.beta : 1;
    if (!Number.isFinite(row.beta)) assumed = true;
    const impactPct = row.weight * beta * scenario.shock;
    return { symbol: row.symbol, impactPct, impactRs: impactPct * portfolioValue };
  }).sort((a, b) => a.impactPct - b.impactPct);
  if (assumed) missing.push('Stock betas are missing, so the Nifty shock assumes a beta of 1 where a beta is not on file.');
  return pack(scenario, contributors, portfolioValue, true, assumed
    ? 'Sum of weight × beta × −10%. Missing betas are set to 1.'
    : 'Sum of weight × beta × −10%.');
}

function sectorShock(scenario, sectors, rows, portfolioValue) {
  const sector = sectors.find((item) => item.id === scenario.sector);
  const weight = sector?.weight || 0;
  const impactPct = weight * scenario.shock;
  const contributors = (sector?.holdings || [])
    .map((row) => ({
      symbol: row.symbol,
      impactPct: portfolioValue ? ((row.weight * scenario.shock)) : 0,
      impactRs: row.weight * scenario.shock * portfolioValue,
    }))
    .sort((a, b) => a.impactPct - b.impactPct);
  return pack(scenario, contributors, portfolioValue, true, 'Sector weight × shock. Within-sector beta is 1 because stock betas inside the sector are not on file.', impactPct);
}

function factorShock(scenario, factors, portfolioValue, missing) {
  const factor = factors?.find((item) => item.name === scenario.factor);
  if (!factor) {
    missing.push(`${scenario.factor} sensitivity`);
    return {
      id: scenario.id,
      scenario: scenario.scenario,
      impactRs: null,
      impactPct: null,
      topContributors: [],
      assessed: false,
      method: 'Needs a factor regression. Not assessed.',
    };
  }
  const impactPct = factor.beta * scenario.move;
  return {
    id: scenario.id,
    scenario: scenario.scenario,
    impactPct,
    impactRs: impactPct * portfolioValue,
    topContributors: [],
    assessed: true,
    method: 'Portfolio factor beta × the move.',
  };
}

function themeShock(scenario, themes, portfolioValue, missing) {
  const matched = (themes || []).filter((theme) => scenario.themes.includes(theme.name));
  if (!matched.length) {
    missing.push('Rural and agri-input tags are not on the holdings, so the monsoon shock is not assessed.');
    return {
      id: scenario.id,
      scenario: scenario.scenario,
      impactRs: null,
      impactPct: null,
      topContributors: [],
      assessed: false,
      method: 'Needs rural-consumption or agri-input tags.',
    };
  }
  const weight = matched.reduce((sum, theme) => sum + theme.weight, 0);
  const impactPct = weight * scenario.shock;
  return pack(scenario, [], portfolioValue, true, 'Tagged theme weight × −10%.', impactPct);
}

function clusterShock(scenario, clusters, portfolioValue, missing) {
  const largest = clusters?.[0];
  if (!largest) {
    missing.push('Risk clusters');
    return {
      id: scenario.id,
      scenario: scenario.scenario,
      impactRs: null,
      impactPct: null,
      topContributors: [],
      assessed: false,
      method: 'Needs a return history. Not assessed.',
    };
  }
  const impactPct = largest.weight * scenario.shock;
  return pack(scenario, largest.members.map((symbol) => ({ symbol, impactPct: null, impactRs: null })), portfolioValue, true, 'Largest cluster weight × −20%.', impactPct);
}

function pack(scenario, contributors, portfolioValue, assessed, method, impactPct = null) {
  const pct = impactPct == null
    ? contributors.reduce((sum, row) => sum + (row.impactPct || 0), 0)
    : impactPct;
  return {
    id: scenario.id,
    scenario: scenario.scenario,
    impactPct: pct,
    impactRs: pct * portfolioValue,
    topContributors: contributors.slice(0, 3),
    assessed,
    method,
  };
}
