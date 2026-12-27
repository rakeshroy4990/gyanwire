import { ref } from 'vue';
import {
  askQuantRag,
  fetchAnalyticsConfig,
  fetchAvailableSymbols,
  resolveAnalyticsSymbol,
  fetchDailyQuantReport,
  fetchGyanwireRecommendations,
  fetchMultiFactorScoreboard,
  fetchPrivacyConsent,
  fetchSectorAggregation,
  fetchSavedStockPeers,
  fetchSignalLedger,
  fetchStock10YAnalytics,
  fetchTaxLotDiagnostics,
  generateDeepAnalysisMemo,
  requestDpdpErasure,
  runQuantBacktest,
  runDemoBacktest,
  runStockScreener,
  updatePrivacyConsent,
} from '../services/analytics.service.js';

export function useQuantAnalytics() {
  const config = ref(null);
  const symbols = ref([]);
  const stock10Y = ref(null);
  const peerStocks = ref([]);
  const sectorAgg = ref(null);
  const screenerResult = ref(null);
  const recommendationsResult = ref(null);
  const dailyReport = ref(null);
  const backtestResult = ref(null);
  const scoreboard = ref(null);
  const ragAnswer = ref(null);
  const deepMemo = ref(null);
  const ledger = ref([]);
  const taxLots = ref(null);
  const consent = ref(null);
  const loading = ref(false);
  const error = ref('');
  let guardedInflight = 0;
  let stockLoadSeq = 0;
  let peerLoadSeq = 0;
  let memoLoadSeq = 0;
  let accountRevision = 0;

  function beginGuarded() {
    guardedInflight += 1;
    loading.value = true;
    error.value = '';
  }

  function endGuarded() {
    guardedInflight = Math.max(0, guardedInflight - 1);
    if (guardedInflight === 0) loading.value = false;
  }

  async function runGuarded(fn) {
    beginGuarded();
    try {
      return await fn();
    } catch (err) {
      error.value = err?.message || 'Unable to load Deep Analysis right now. Please try again.';
      return null;
    } finally {
      endGuarded();
    }
  }

  async function loadBootstrap() {
    return runGuarded(async () => {
      const [cfg, syms] = await Promise.all([
        fetchAnalyticsConfig().catch(() => null),
        fetchAvailableSymbols().catch(() => []),
      ]);
      config.value = cfg;
      symbols.value = Array.isArray(syms) ? syms : [];
      return cfg;
    });
  }

  async function resolveSymbol(query) {
    return resolveAnalyticsSymbol(query);
  }

  async function loadStock10Y(symbol, years = 10) {
    const seq = ++stockLoadSeq;
    beginGuarded();
    try {
      const needsSectorAgg = !sectorAgg.value;
      const [s, agg] = await Promise.all([
        fetchStock10YAnalytics(symbol, years),
        needsSectorAgg ? fetchSectorAggregation().catch(() => null) : Promise.resolve(sectorAgg.value),
      ]);
      if (seq !== stockLoadSeq) return stock10Y.value;
      stock10Y.value = s;
      if (needsSectorAgg && agg) {
        sectorAgg.value = agg;
      }
      return s;
    } catch (err) {
      if (seq === stockLoadSeq) {
        error.value = err?.message || 'Unable to load Deep Analysis right now. Please try again.';
      }
      return null;
    } finally {
      endGuarded();
    }
  }

  async function loadPeerStocks(symbols = [], years = 10, selectedStock = null) {
    const seq = ++peerLoadSeq;
    const unique = [...new Set((symbols || []).map((symbol) => String(symbol || '').trim().toUpperCase()).filter(Boolean))];
    const selected = selectedStock?.symbol;
    const sector = selectedStock?.fundamentals?.sector || selectedStock?.sector;
    const rows = selected || unique.length
      ? await fetchSavedStockPeers(unique.slice(0, 12), years, selected, sector).catch(() => []) : [];
    if (seq !== peerLoadSeq) return null;
    peerStocks.value = Array.isArray(rows) ? rows.filter(row => row?.found) : [];
    return peerStocks.value;
  }

  async function loadStrategyContext() {
    const revision = accountRevision;
    const needsDaily = !dailyReport.value;
    const needsScoreboard = !scoreboard.value;
    const needsTaxes = !taxLots.value;
    if (!needsDaily && !needsScoreboard && !needsTaxes) return;
    const [rep, sb, tx] = await Promise.all([
      needsDaily ? fetchDailyQuantReport('').catch(() => null) : Promise.resolve(dailyReport.value),
      needsScoreboard ? fetchMultiFactorScoreboard('').catch(() => null) : Promise.resolve(scoreboard.value),
      needsTaxes ? fetchTaxLotDiagnostics().catch(() => null) : Promise.resolve(taxLots.value),
    ]);
    if (revision !== accountRevision) return;
    if (needsDaily && rep) dailyReport.value = rep;
    if (needsScoreboard && sb) scoreboard.value = sb;
    if (needsTaxes && tx) taxLots.value = tx;
  }

  async function loadScreener(criteria) {
    return runGuarded(async () => {
      screenerResult.value = await runStockScreener(criteria);
      return screenerResult.value;
    });
  }

  async function loadGyanwireRecommendations(riskStyle = 'balanced') {
    return runGuarded(async () => {
      recommendationsResult.value = null;
      const [payload, board] = await Promise.all([
        fetchGyanwireRecommendations(riskStyle),
        Promise.resolve()
          .then(() => fetchMultiFactorScoreboard(''))
          .catch(() => null),
      ]);
      if (board) scoreboard.value = board;
      recommendationsResult.value = payload;
      return recommendationsResult.value;
    });
  }

  async function loadDailyAndScoreboard(date = '') {
    return runGuarded(async () => {
      const [rep, sb] = await Promise.all([
        fetchDailyQuantReport(date),
        fetchMultiFactorScoreboard(date).catch(() => null),
      ]);
      dailyReport.value = rep;
      scoreboard.value = sb;
      return rep;
    });
  }

  async function executeBacktest(payload, { sandbox = false } = {}) {
    return runGuarded(async () => {
      backtestResult.value = null;
      if (sandbox) {
        const response = await runDemoBacktest(payload);
        if (response?.origin !== 'DEMO') throw new Error('The sandbox did not return synthetic data.');
        backtestResult.value = { ...response.result, demo: true };
      } else {
        backtestResult.value = await runQuantBacktest(payload);
      }
      return backtestResult.value;
    });
  }

  async function queryRag(question, symbol = '') {
    return runGuarded(async () => {
      ragAnswer.value = await askQuantRag(question, symbol);
      return ragAnswer.value;
    });
  }

  async function runDeepMemo(symbol, question = '') {
    const seq = ++memoLoadSeq;
    deepMemo.value = null;
    beginGuarded();
    try {
      const memo = await generateDeepAnalysisMemo(symbol, question);
      if (seq !== memoLoadSeq) return null;
      deepMemo.value = memo;
      return deepMemo.value;
    } catch (err) {
      if (seq === memoLoadSeq) {
        error.value = err?.message || 'Unable to load the stock summary. Please try again.';
      }
      return null;
    } finally {
      endGuarded();
    }
  }

  async function loadLedgerAndTaxes() {
    const revision = accountRevision;
    return runGuarded(async () => {
      const [l, t, c] = await Promise.all([
        fetchSignalLedger(50).catch(() => []),
        fetchTaxLotDiagnostics().catch(() => null),
        fetchPrivacyConsent().catch(() => null),
      ]);
      if (revision !== accountRevision) return null;
      ledger.value = Array.isArray(l) ? l : [];
      taxLots.value = t;
      consent.value = c;
      return { ledger: ledger.value, taxLots: t, consent: c };
    });
  }

  async function saveConsent(analyticsConsent, llmHoldingsConsent) {
    return runGuarded(async () => {
      consent.value = await updatePrivacyConsent(analyticsConsent, llmHoldingsConsent);
      return consent.value;
    });
  }

  async function eraseMyData() {
    return runGuarded(async () => requestDpdpErasure());
  }

  function clearStockSelection() {
    stockLoadSeq += 1;
    peerLoadSeq += 1;
    memoLoadSeq += 1;
    stock10Y.value = null;
    peerStocks.value = [];
    deepMemo.value = null;
  }

  function reset() {
    accountRevision += 1;
    clearStockSelection();
    config.value = null;
    symbols.value = [];
    sectorAgg.value = null;
    screenerResult.value = null;
    recommendationsResult.value = null;
    dailyReport.value = null;
    backtestResult.value = null;
    scoreboard.value = null;
    ragAnswer.value = null;
    ledger.value = [];
    taxLots.value = null;
    consent.value = null;
    error.value = '';
    loading.value = false;
    guardedInflight = 0;
  }

  return {
    config,
    symbols,
    stock10Y,
    peerStocks,
    sectorAgg,
    screenerResult,
    recommendationsResult,
    dailyReport,
    backtestResult,
    scoreboard,
    ragAnswer,
    deepMemo,
    ledger,
    taxLots,
    consent,
    loading,
    error,
    loadBootstrap,
    resolveSymbol,
    loadStock10Y,
    loadPeerStocks,
    loadStrategyContext,
    loadScreener,
    loadGyanwireRecommendations,
    loadDailyAndScoreboard,
    executeBacktest,
    queryRag,
    runDeepMemo,
    loadLedgerAndTaxes,
    saveConsent,
    eraseMyData,
    clearStockSelection,
    reset,
  };
}
