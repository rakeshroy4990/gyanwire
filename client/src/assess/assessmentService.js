import { assessQuality } from './assessQuality.js';
import { assessTrend } from './assessTrend.js';
import { assessValuation } from './assessValuation.js';
import { applyFreshness, errorAssessment, loadingAssessment } from './shape.js';
import { cacheClear } from './providers/cache.js';
import { provider as defaultProvider } from './providers/index.js';

/**
 * @param {string} symbol
 * @param {string} today YYYY-MM-DD
 * @param {{ provider?: import('./providers/types.js').Provider, bypassCache?: boolean }} [opts]
 */
export async function getAssessments(symbol, today, opts = {}) {
  const p = opts.provider || defaultProvider;
  const key = String(symbol || '').trim().toUpperCase();
  if (!key) {
    return {
      valuation: errorAssessment('valuation', 'Missing symbol'),
      quality: errorAssessment('quality', 'Missing symbol'),
      trend: errorAssessment('trend', 'Missing symbol'),
    };
  }

  if (opts.bypassCache) {
    cacheClear('bharat-fundamentals', key);
    cacheClear('backend-fundamentals', key);
    cacheClear('yahoo-prices', `${key}.NS`);
    cacheClear('yahoo-prices', key);
    cacheClear('yahoo-index', '^NSEI');
  }

  const loading = {
    valuation: loadingAssessment('valuation'),
    quality: loadingAssessment('quality'),
    trend: loadingAssessment('trend'),
  };

  const fundPromise = p.getFundamentals(key)
    .then((f) => {
      const valuation = applyFreshness(assessValuation(f, today), today, 'fundamentals');
      const quality = applyFreshness(assessQuality(f), today, 'fundamentals');
      return { valuation, quality };
    })
    .catch(() => ({
      valuation: errorAssessment('valuation', "Couldn't load data"),
      quality: errorAssessment('quality', "Couldn't load data"),
    }));

  const trendPromise = Promise.all([
    p.getPrices(key, 260),
    p.getIndexPrices(260),
  ])
    .then(([bars, indexBars]) => applyFreshness(assessTrend(bars, indexBars), today, 'price'))
    .catch(() => errorAssessment('trend', "Couldn't load data", 'yahoo'));

  // Keep loading shape available for callers that want first paint placeholders.
  void loading;

  const [fund, trend] = await Promise.all([fundPromise, trendPromise]);
  return {
    valuation: fund.valuation,
    quality: fund.quality,
    trend,
  };
}
