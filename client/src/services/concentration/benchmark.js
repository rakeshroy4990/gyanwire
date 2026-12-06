/**
 * Sector weights from the NSE Indices factsheets dated 30 November 2026.
 * Nifty 50 financials is stored as 39.17 so the printed weights sum to 100
 * (the factsheet shows 39.18, and the rows sum to 100.01).
 * Constituent weights are the factsheet's top names, used only for the heavyweight name cap.
 */

function weights(pairs) {
  return Object.fromEntries(pairs.map(([id, percent]) => [id, percent / 100]));
}

export const BENCHMARKS = {
  nifty500: {
    id: 'nifty500',
    label: 'Nifty 500',
    asOf: '2026-11-30',
    source: 'NSE Indices Nifty 500 factsheet',
    weights: weights([
      ['Financial Services', 32.23],
      ['Healthcare', 7.36],
      ['Automobile and Auto Components', 7.35],
      ['Oil, Gas & Consumable Fuels', 6.78],
      ['Capital Goods', 6.61],
      ['Information Technology', 6.49],
      ['Fast Moving Consumer Goods', 5.3],
      ['Consumer Services', 4.1],
      ['Metals & Mining', 3.89],
      ['Telecommunication', 3.83],
      ['Power', 3.1],
      ['Construction', 2.7],
      ['Consumer Durables', 2.64],
      ['Services', 2.05],
      ['Construction Materials', 1.87],
      ['Chemicals', 1.84],
      ['Realty', 1.48],
      ['Textiles', 0.24],
      ['Media, Entertainment & Publication', 0.12],
      ['Diversified', 0.02],
    ]),
    constituents: {
      HDFCBANK: 6.31 / 100,
      ICICIBANK: 5.69 / 100,
      RELIANCE: 4.36 / 100,
      BHARTIARTL: 3.08 / 100,
      LT: 2.32 / 100,
      SBIN: 2.27 / 100,
      INFY: 1.97 / 100,
      AXISBANK: 1.88 / 100,
      KOTAKBANK: 1.78 / 100,
      'M&M': 1.47 / 100,
    },
  },
  nifty50: {
    id: 'nifty50',
    label: 'Nifty 50',
    asOf: '2026-11-30',
    source: 'NSE Indices Nifty 50 factsheet',
    weights: weights([
      ['Financial Services', 39.17],
      ['Oil, Gas & Consumable Fuels', 9.15],
      ['Information Technology', 7.91],
      ['Automobile and Auto Components', 6.41],
      ['Fast Moving Consumer Goods', 5.44],
      ['Telecommunication', 5.4],
      ['Healthcare', 4.52],
      ['Construction', 4.07],
      ['Metals & Mining', 4.05],
      ['Consumer Services', 3.2],
      ['Consumer Durables', 2.56],
      ['Power', 2.37],
      ['Construction Materials', 2.27],
      ['Services', 2.26],
      ['Capital Goods', 1.22],
    ]),
    constituents: {
      HDFCBANK: 11.09 / 100,
      ICICIBANK: 9.99 / 100,
      RELIANCE: 7.65 / 100,
      BHARTIARTL: 5.4 / 100,
      LT: 4.07 / 100,
      SBIN: 3.98 / 100,
      INFY: 3.46 / 100,
      AXISBANK: 3.31 / 100,
      KOTAKBANK: 3.12 / 100,
      'M&M': 2.59 / 100,
    },
  },
};

export function benchmarkById(id) {
  return BENCHMARKS[id] || BENCHMARKS.nifty500;
}
