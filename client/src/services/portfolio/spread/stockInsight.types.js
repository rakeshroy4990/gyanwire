/**
 * Stock insight UI contract (documentation + empty factory).
 * Runtime normalization lives in stockInsight.js / StockInsightMapper.java.
 *
 * {
 *   symbol: String,
 *   name: String,
 *   sector: String | null,
 *   price: { value: Number | null, asOf: String | null },
 *   analyst: {
 *     buy, hold, sell, totalAnalysts,
 *     targetMeanInr, targetLowInr, targetHighInr,
 *     source, asOf
 *   },
 *   sectorGrowth: {
 *     metricLabel, periodLabel, valuePct,
 *     benchmarkPct, benchmarkLabel, source, asOf
 *   },
 *   degraded?: Boolean
 * }
 */

export function emptyStockInsight(symbol = '') {
  const ticker = String(symbol || '').toUpperCase();
  return {
    symbol: ticker,
    name: ticker,
    sector: null,
    price: { value: null, asOf: null },
    analyst: {
      buy: null,
      hold: null,
      sell: null,
      totalAnalysts: null,
      targetMeanInr: null,
      targetLowInr: null,
      targetHighInr: null,
      source: null,
      asOf: null,
    },
    sectorGrowth: {
      metricLabel: null,
      periodLabel: null,
      valuePct: null,
      benchmarkPct: null,
      benchmarkLabel: null,
      source: null,
      asOf: null,
    },
    degraded: true,
  };
}
