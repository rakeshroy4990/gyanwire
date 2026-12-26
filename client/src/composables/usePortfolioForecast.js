import { ref } from 'vue';
import { fetchHoldingBrief } from '../services/tickertape.service.js';
import { portfolioForecast } from '../utils/deepAnalysisForecast.js';
import { summarizePortfolioHoldings } from '../utils/deepAnalysisHoldings.js';

const BRIEF_BATCH = 5;

/** Loads published targets for the whole book, five symbols at a time. */
export function usePortfolioForecast() {
  const forecast = ref(portfolioForecast({ holdings: [], briefsBySymbol: {} }));
  const loading = ref(false);
  const error = ref('');
  let requestId = 0;

  async function load(holdings) {
    const id = ++requestId;
    const summary = summarizePortfolioHoldings(holdings || []);
    const symbols = Object.keys(summary.bySymbol || {});
    error.value = '';
    if (!symbols.length) {
      forecast.value = portfolioForecast({ holdings: [], briefsBySymbol: {} });
      loading.value = false;
      return;
    }

    loading.value = true;
    const briefsBySymbol = {};
    try {
      for (let i = 0; i < symbols.length; i += BRIEF_BATCH) {
        const chunk = symbols.slice(i, i + BRIEF_BATCH);
        let data;
        try {
          data = await fetchHoldingBrief(chunk);
        } catch {
          data = await fetchHoldingBrief(chunk);
        }
        if (id !== requestId) return;
        for (const row of data?.holdings || []) {
          const symbol = String(row?.symbol || '').trim().toUpperCase();
          if (symbol) briefsBySymbol[symbol] = row;
        }
      }
      if (id !== requestId) return;
      forecast.value = portfolioForecast({ holdings, briefsBySymbol });
    } catch (err) {
      if (id !== requestId) return;
      error.value = err.message || 'Could not load the portfolio forecast.';
      forecast.value = portfolioForecast({ holdings, briefsBySymbol });
    } finally {
      if (id === requestId) loading.value = false;
    }
  }

  return { forecast, loading, error, load };
}
