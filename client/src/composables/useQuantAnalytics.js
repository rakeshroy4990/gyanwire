import { ref } from 'vue';
import { mergePeerSnapshots, pollPeerSnapshots } from '../utils/peerRefreshPolling.js';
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
  fetchCurrentStockQuote,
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
  const peerState = ref('idle');
  let answerSeq = 0;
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
  let peerAbort = null;
  function cancelPeerPoll() {
    peerAbort?.abort();
    peerAbort = null;
  }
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

  async function loadSectors() {
    if (sectorAgg.value) return;
    const revision = accountRevision;
    try {
      const data = await fetchSectorAggregation();
      if (revision === accountRevision) sectorAgg.value = data;
    } catch {
      if (revision === accountRevision) error.value = 'Could not load sectors. Reopen Portfolio to retry.';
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

  let quoteRequestInFlight = false;
  async function refreshCurrentQuote() {
    const current = stock10Y.value;
    if (!current?.marketSession || !current.symbol || quoteRequestInFlight) return;
    const seq = stockLoadSeq;
    quoteRequestInFlight = true;
    try {
      const quote = await fetchCurrentStockQuote(current.symbol, current);
      if (seq === stockLoadSeq && stock10Y.value === current) {
        stock10Y.value = { ...current, currentQuote: quote || { status: 'missing' } };
      }
    } catch {
      if (seq === stockLoadSeq && stock10Y.value === current) {
        stock10Y.value = { ...current, currentQuote: { status: 'missing' } };
      }
    } finally {
      quoteRequestInFlight = false;
    }
  }

  async function loadStock10Y(symbol, years = 10, listing = null) {
    const seq = ++stockLoadSeq;
    stock10Y.value = null;
    peerLoadSeq++;
    cancelPeerPoll();
    peerStocks.value = [];
    peerState.value = 'idle';
    beginGuarded();
    try {
      if (!listing?.listingId && !sectorAgg.value) {
        const revision = accountRevision;
        fetchSectorAggregation().then(data => {
          if (revision === accountRevision && data) sectorAgg.value = data;
        }).catch(() => {});
      }
      const s = await (listing ? fetchStock10YAnalytics(symbol, years, listing) : fetchStock10YAnalytics(symbol, years));
      if (seq !== stockLoadSeq) return stock10Y.value;
      // A venue-specific selection must never display a result for another listing.
      // Legacy provider responses may lack exchange metadata; only require it for archive results
      // or explicit archive IDs. Unqualified legacy lookups remain backward compatible.
      const identityMismatch = (s?.found || s?.listingId != null) && (
        (listing?.series && s.series && listing.series !== s.series) ||
        (listing?.listingId != null && String(s.listingId) !== String(listing.listingId))
        || (listing?.exchange && (s.listingId != null || s.exchange) && s.exchange !== listing.exchange)
        || (listing?.isin && (s.isin || listing.listingId) && String(s.isin).toUpperCase() !== String(listing.isin).toUpperCase())
        || String(s.symbol || '').toUpperCase() !== String(symbol || '').toUpperCase()
      );
      if (identityMismatch) {
        stock10Y.value = null;
        throw new Error('The returned market data did not match your selected listing. Please select the stock again.');
      }
      stock10Y.value = s;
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
    cancelPeerPoll();
    const unique = [...new Set((symbols || []).map((symbol) => String(symbol || '').trim().toUpperCase()).filter(Boolean))];
    const selected = selectedStock?.symbol;
    const sector = selectedStock?.fundamentals?.sector || selectedStock?.sector;
    const args = [unique.slice(0, 12), years, selected, sector];
    if (selectedStock?.listingId) args.push(selectedStock.listingId);
    const applyRows = rows => {
      if (!Array.isArray(rows)) throw new Error('Invalid peer response');
      peerStocks.value = mergePeerSnapshots(peerStocks.value,rows);
      peerState.value = peerStocks.value.length ? 'ready' : 'empty';
    };
    const schedule = () => {
      const controller = new AbortController();
      peerAbort = controller;
      pollPeerSnapshots({signal:controller.signal,getRows:()=>peerStocks.value,
        request:signal=>fetchSavedStockPeers(args[0],args[1],args[2],args[3],args[4],signal),
        update:rows=>{if(seq===peerLoadSeq) {peerStocks.value=rows;peerState.value=rows.length?'ready':'empty';}}});
    };
    peerState.value = peerStocks.value.length ? 'ready' : 'loading';
    try {
      const rows = unique.length || selected ? await fetchSavedStockPeers(...args) : [];
      if (seq !== peerLoadSeq) return null;
      applyRows(rows);
      schedule();
      return peerStocks.value;
    } catch {
      if (seq === peerLoadSeq && !peerStocks.value.length) peerState.value = 'failed';
      else if (seq === peerLoadSeq) schedule();
      return null;
    }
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
      const appliedCriteria = { ...criteria };
      const result = await runStockScreener(appliedCriteria);
      screenerResult.value = result ? { ...result, appliedCriteria } : result;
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
      const seq = ++answerSeq;
      try {
        const answer = await askQuantRag(question, symbol);
        if (seq === answerSeq) ragAnswer.value = answer;
      } catch (err) {
        if (seq === answerSeq) throw err;
      }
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
    cancelPeerPoll();
    memoLoadSeq += 1;
    peerState.value = 'idle';
    answerSeq++;
    ragAnswer.value = null;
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
    peerStocks, peerState,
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
    loadBootstrap, loadSectors,
    resolveSymbol,
    loadStock10Y,
    refreshCurrentQuote,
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
