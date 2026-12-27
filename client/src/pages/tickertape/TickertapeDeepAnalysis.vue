<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import EmptyState from '../../components/ui/EmptyState.vue';
import DeepAnalysisGuide from '../../components/deep-analysis/DeepAnalysisGuide.vue';
import StockActionPlan from '../../components/deep-analysis/StockActionPlan.vue';
import SectorPerformanceTable from '../../components/deep-analysis/SectorPerformanceTable.vue';
import { useAuth } from '../../composables/useAuth.js';
import { useHoldingBrief } from '../../composables/useHoldingBrief.js';
import { usePortfolioForecast } from '../../composables/usePortfolioForecast.js';
import { useQuantAnalytics } from '../../composables/useQuantAnalytics.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { displayPrivateValue } from '../../utils/rupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { analystTargetView, planSharePrice } from '../../utils/deepAnalysisAnalyst.js';
import { stockForecastView } from '../../utils/deepAnalysisStockForecast.js';
import {
  matchPortfolioHolding,
  normalizeSearchSymbol,
  rankTopHoldings,
  summarizePortfolioHoldings,
} from '../../utils/deepAnalysisHoldings.js';
import { referencePeerGroup } from '../../utils/deepAnalysisPeerGroups.js';
import { resolveDeepAnalysisSearch } from '../../utils/deepAnalysisSearch.js';
import {
  buildDeepAnalysisPlan,
  computeGrowthProjection,
  formatInrPlain,
  formatPricePlain,
  translateFactorStrength,
  translateMarketRegime,
  translateScoreStance,
} from '../../utils/deepAnalysisPlan.js';
import { EQUITY_DELIVERY } from '../../services/strategy/taxRates.js';
import { fetchDividendQuote } from '../../services/stockQuote.service.js';
import {
  holdingPeriodLabel,
  lotsForHolding,
  sectorAverageText,
  taxNoteForLots,
  taxInstrumentFromStock,
} from '../../utils/deepAnalysisTax.js';

const { isAuthenticated, userId, openLoginPopup } = useAuth();
const { profile, model, results: kiteResults, savedAt: brokerSavedAt } = useShareMarket();
const { hidden: valuesHidden, toggle: toggleValues } = useRupeePrivacy();
const {
  brief: analystBrief,
  loading: analystBriefLoading,
  error: analystBriefError,
  load: loadAnalystBrief,
} = useHoldingBrief();
const {
  forecast: portfolioForecast,
  loading: portfolioForecastLoading,
  load: loadPortfolioForecast,
} = usePortfolioForecast();
const {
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
} = useQuantAnalytics();

const activeTab = ref('plan');
const selectedInstrument = ref({ symbol: 'RELIANCE', companyName: '', exchange: '', isin: '' });
const selectedSymbol = computed(() => selectedInstrument.value.symbol);
const resolvedCompanyName = computed(() => selectedInstrument.value.companyName);
const searchQuery = ref('');
const pickMatches = ref([]);
const searchNotice = ref('');
const userHasChosenSymbol = ref(false);
let selectionRequest = 0;
const years = ref(10);
const showGuide = ref(false);

const riskStyle = ref('balanced');
const allowSellBelowAverage = ref(false);

const screenerForm = ref({
  minRevenueGrowthPct: 20,
  minTtmRevenueCr: 100,
  minRoePct: 15,
  maxDebtToEquity: 1.0,
  excludeInorganic: true,
  sortBy: 'revenue_yoy_pct',
  sortDir: 'desc',
});

const showGyanwireRecommendations = ref(false);

const screenerPresets = [
  {
    id: 'steady-growers',
    label: 'Fast-Growing Steady Companies',
    criteria: { minRevenueGrowthPct: 20, minTtmRevenueCr: 500, minRoePct: 15, maxDebtToEquity: 0.8, excludeInorganic: true, sortBy: 'revenue_yoy_pct', sortDir: 'desc' },
  },
  {
    id: 'low-debt-leaders',
    label: 'Low-Debt Profitable Leaders',
    criteria: { minRevenueGrowthPct: 10, minTtmRevenueCr: 1000, minRoePct: 18, maxDebtToEquity: 0.5, excludeInorganic: true, sortBy: 'roe_pct', sortDir: 'desc' },
  },
  {
    id: 'high-promoter',
    label: 'High Founder Skin-in-the-Game',
    criteria: { minRevenueGrowthPct: 12, minTtmRevenueCr: 200, minRoePct: 12, maxDebtToEquity: 1.0, excludeInorganic: true, sortBy: 'promoter_holding_pct', sortDir: 'desc' },
  },
];

const backtestForm = ref({
  strategy: 'BASELINE_MOM_QUALITY',
  initialCapitalInr: 500000,
  rebalanceFrequency: 'MONTHLY',
  targetAnnualVolPct: 15,
  delistingHaircutPct: 60,
  years: 5,
});

const ragQuestion = ref('How has this stock performed over the long term and how risky are its price drops?');
const memoSymbol = ref('RELIANCE');
const memoQuestion = ref('Give me a plain-English summary of growth, price safety, key risks, and what to watch next.');
const privacyNotice = ref('');

const subTabs = [
  { id: 'plan', label: 'Stock Plan & Next Steps' },
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'screener', label: 'Find Strong Stocks' },
  { id: 'assistant', label: 'Ask AI & Market Mood' },
  { id: 'backtest', label: 'Test a Strategy' },
  { id: 'taxes', label: 'Taxes & Privacy' },
];

const portfolioSummary = computed(() => summarizePortfolioHoldings(model.value?.holdings || []));
const topHoldings = computed(() => rankTopHoldings(
  (model.value?.holdings || []).filter(row => (
    !portfolioSummary.value.identityConflicts?.includes(normalizeSearchSymbol(row.symbol))
  )),
  5,
));
const effectiveBudgetInr = computed(() => (
  portfolioSummary.value.totalValue > 0 ? portfolioSummary.value.totalValue : 500000
));

const equityCash = computed(() => {
  const margins = model.value?.margins || [];
  const equity = margins.find((row) => row.book === 'equity');
  if (!equity || equity.available == null) return null;
  return equity.available;
});

const activeHolding = computed(
  () => matchPortfolioHolding(portfolioSummary.value, selectedSymbol.value) || null,
);
const selectedIdentityConflict = computed(() =>
  portfolioSummary.value.identityConflicts?.includes(selectedSymbol.value),
);

const isSelectedInTop5 = computed(
  () => topHoldings.value.some((h) => h.symbol === selectedSymbol.value),
);

const matchedScoreRow = computed(() => {
  const rows = scoreboard.value?.scores || [];
  return rows.find((r) => String(r.symbol || '').toUpperCase() === selectedSymbol.value) || null;
});

const selectedTradebookLots = computed(() => lotsForHolding({
  symbol: selectedSymbol.value,
  holdingQuantity: activeHolding.value?.quantity,
  kiteResults: kiteResults.value,
  tradebookLots: Array.isArray(taxLots.value?.lots) ? taxLots.value.lots : null,
  asOf: stock10Y.value?.end_date ? String(stock10Y.value.end_date).slice(0, 10) : null,
}));

const taxLotRows = computed(() => {
  const holdings = portfolioSummary.value?.bySymbol || {};
  const rows = [];
  for (const holding of Object.values(holdings)) {
    const lots = lotsForHolding({
      symbol: holding.symbol,
      holdingQuantity: holding.quantity,
      kiteResults: kiteResults.value,
      tradebookLots: Array.isArray(taxLots.value?.lots) ? taxLots.value.lots : null,
    });
    if (!lots.length) {
      rows.push({
        symbol: holding.symbol,
        quantity: holding.quantity,
        holdingPeriod: 'Holding period unknown',
        taxNote: 'Holding period unknown',
      });
      continue;
    }
    for (const lot of lots) {
      rows.push({
        ...lot,
        holdingPeriod: holdingPeriodLabel([lot]),
        taxNote: taxNoteForLots({
          lots: [lot],
          asOf: new Date().toISOString().slice(0, 10),
          instrument: taxInstrumentFromStock({ symbol: holding.symbol, sector: holding.sector, name: holding.name }),
          salePrice: valuesHidden.value ? null : holding.price,
          rates: EQUITY_DELIVERY,
        }),
      });
    }
  }
  return rows;
});

const standingPeerSymbols = computed(() => referencePeerGroup(selectedSymbol.value, stock10Y.value)?.symbols || []);

async function loadStandingPeers() {
  const stock = stock10Y.value;
  if (!stock?.found || normalizeSearchSymbol(stock.symbol) !== selectedSymbol.value) return;
  await loadPeerStocks(standingPeerSymbols.value, years.value, stock);
}

async function refreshSelectedStock() {
  const request = selectionRequest;
  await loadStock10Y(selectedSymbol.value, years.value);
  if (request === selectionRequest) await loadStandingPeers();
}

const stockPlan = computed(() => buildDeepAnalysisPlan({
  stock: stock10Y.value,
  holding: activeHolding.value,
  totalPortfolioInr: effectiveBudgetInr.value,
  cashAvailableInr: equityCash.value,
  riskStyle: riskStyle.value,
  scoreRow: matchedScoreRow.value,
  regime: scoreboard.value?.regime || null,
  taxLot: null,
  tradebookLots: selectedTradebookLots.value,
  kiteResults: kiteResults.value,
  dailyBreadth: dailyReport.value?.macro ? { vix: dailyReport.value.macro.INDIA_VIX } : null,
  hidePersonalAmounts: valuesHidden.value,
  allowSellBelowAverage: allowSellBelowAverage.value,
  analystBrief: analystBrief.value,
  peers: peerStocks.value,
  snapshotContext: {
    account: userId.value || null,
    exchange: selectedInstrument.value.exchange || null,
    isin: selectedInstrument.value.isin || null,
    holdingsAsOf: brokerSavedAt.value || null,
    cashAsOf: equityCash.value != null ? brokerSavedAt.value || null : null,
  },
}));

const planMatchesSelection = computed(() => {
  const planSymbol = String(stockPlan.value?.symbol || '').toUpperCase();
  return !selectedIdentityConflict.value && Boolean(planSymbol) && planSymbol === selectedSymbol.value;
});

const dividendQuote = ref(null);
const dividendListing = computed(() => {
  if (!isAuthenticated.value || !planMatchesSelection.value) return '';
  const exchange = selectedInstrument.value.exchange?.toUpperCase();
  return `${selectedSymbol.value}${exchange === 'BSE' ? '.BO' : ''}`;
});

watch([userId, dividendListing], async ([, listing], _previous, onCleanup) => {
  dividendQuote.value = null;
  if (!listing) return;
  const request = new AbortController();
  onCleanup(() => request.abort());
  dividendQuote.value = { status: 'loading' };
  try {
    const data = await fetchDividendQuote(listing, { signal: request.signal });
    if (!request.signal.aborted) dividendQuote.value = { status: 'ready', data };
  } catch {
    if (!request.signal.aborted) dividendQuote.value = { status: 'error' };
  }
}, { immediate: true });

const analystTargets = computed(() => analystTargetView({
  symbol: selectedSymbol.value,
  brief: analystBrief.value,
  price: planSharePrice(stockPlan.value, selectedSymbol.value),
  loading: analystBriefLoading.value,
  error: analystBriefError.value,
  overCap: stockPlan.value?.decision?.state === 'OVER_CAP',
  asOf: new Date().toISOString().slice(0, 10),
}));

const stockForecast = computed(() => stockForecastView({
  symbol: selectedSymbol.value,
  brief: analystBrief.value,
  price: planSharePrice(stockPlan.value, selectedSymbol.value),
  plan: stockPlan.value,
  rsi: stock10Y.value?.rsi14,
  loading: analystBriefLoading.value,
  error: analystBriefError.value,
  asOf: new Date().toISOString().slice(0, 10),
}));

const marketMoodInfo = computed(() => translateMarketRegime(scoreboard.value?.regime?.regime));

const backtestProjection = computed(() => {
  if (!backtestResult.value?.tearSheet) return null;
  return computeGrowthProjection(
    backtestForm.value.initialCapitalInr,
    backtestResult.value.tearSheet.netCagrPct,
    backtestForm.value.years,
  );
});

const allSymbolSuggestions = computed(() => {
  const rankedTop = topHoldings.value.map((h) => h.symbol);
  const allHeld = (model.value?.holdings || [])
    .map((h) => normalizeSearchSymbol(h.symbol))
    .filter(Boolean);
  return [...new Set([...rankedTop, ...allHeld, ...symbols.value])];
});

const quickQuestions = computed(() => [
  `How has ${selectedSymbol.value} performed over the last 10 years, and how big were its worst drops?`,
  'Which fast-growing Indian companies have strong profits and low debt?',
  'Is today’s overall market mood healthy for buying or should I go slow?',
]);

function fmtPct(v, digits = 1) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

function fmtNum(v, digits = 1) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-IN', { maximumFractionDigits: digits });
}

function fmtMaskInr(v) {
  return displayPrivateValue(v, valuesHidden.value, formatInrPlain, '₹••••');
}

function fmtPrivateQuantity(value) {
  return displayPrivateValue(value, valuesHidden.value, n => fmtNum(n, 2), '•••');
}

function fmtPrivatePrice(value) {
  return displayPrivateValue(value, valuesHidden.value, formatPricePlain, '₹••••');
}

function describeDebt(de) {
  const n = Number(de);
  if (!Number.isFinite(n)) return '—';
  if (n <= 0.3) return `Very low (${n.toFixed(2)})`;
  if (n <= 0.8) return `Comfortable (${n.toFixed(2)})`;
  if (n <= 1.5) return `Moderate (${n.toFixed(2)})`;
  return `High (${n.toFixed(2)})`;
}

function describeFearIndex(vix) {
  const n = Number(vix);
  if (!Number.isFinite(n)) return '—';
  if (n < 15) return `${n.toFixed(1)} (Calm)`;
  if (n < 22) return `${n.toFixed(1)} (Watchful)`;
  return `${n.toFixed(1)} (Nervous)`;
}

function describeConsistency(sharpe, dsr) {
  const s = Number(sharpe);
  const d = Number(dsr);
  if (!Number.isFinite(s)) return '—';
  if (s >= 1.0 && (!Number.isFinite(d) || d >= 0.7)) return 'Strong & consistent';
  if (s >= 0.5) return 'Steady vs safe deposit';
  if (s >= 0.1) return 'Modest vs safe deposit';
  return 'Weak vs safe deposit';
}

function promptSignIn() {
  openLoginPopup('Sign in to get your step-by-step stock strategy in Deep Analysis.');
}

async function selectStock(rawSymbol, { companyName = '', exchange = '', isin = '', markUserChoice = true, switchToPlan = false } = {}) {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  const sym = normalizeSearchSymbol(rawSymbol);
  if (!sym) return;
  const request = ++selectionRequest;
  clearStockSelection();
  if (markUserChoice) userHasChosenSymbol.value = true;
  searchNotice.value = '';
  const holding = portfolioSummary.value.bySymbol[sym];
  selectedInstrument.value = {
    symbol: sym,
    companyName: companyName === sym ? '' : companyName,
    exchange: exchange || holding?.exchange || '',
    isin: isin || holding?.isin || '',
  };
  memoSymbol.value = sym;
  pickMatches.value = [];
  if (switchToPlan) activeTab.value = 'plan';
  if (portfolioSummary.value.identityConflicts?.includes(sym)) {
    searchNotice.value = `Conflicting listings for ${sym}. Verify the instrument in your broker account.`;
    return;
  }
  if (activeTab.value === 'plan') {
    await loadStock10Y(sym, years.value);
    if (request !== selectionRequest) return;
    await loadStandingPeers();
  }
}

async function onSearchSubmit() {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  searchNotice.value = '';
  pickMatches.value = [];
  const request = ++selectionRequest;
  try {
    const result = await resolveDeepAnalysisSearch({
      query: searchQuery.value,
      portfolioSummary: portfolioSummary.value,
      resolveSymbols: resolveSymbol,
    });
    if (request !== selectionRequest) return;
    if (result.kind === 'pick') {
      pickMatches.value = result.matches;
      return;
    }
    const sym = result.symbol;
    if (!sym) return;
    searchQuery.value = sym;
    await selectStock(sym, { ...result.matches?.[0], companyName: result.companyName, switchToPlan: true });
  } catch (err) {
    if (request !== selectionRequest) return;
    if (err?.status === 401 || err?.status === 403) {
      promptSignIn();
      return;
    }
    searchNotice.value = err?.message || 'Search text must be 1 to 80 characters.';
  }
}

async function chooseResolvedMatch(match) {
  if (!match?.symbol) return;
  const sameTicker = pickMatches.value.filter(candidate =>
    normalizeSearchSymbol(candidate.symbol) === normalizeSearchSymbol(match.symbol),
  );
  if (sameTicker.some(candidate => !match.isin || candidate.isin !== match.isin) && sameTicker.length > 1) {
    searchNotice.value = 'These listings share a ticker. Venue-specific price history is unavailable, so their plans are withheld.';
    return;
  }
  searchQuery.value = match.symbol;
  pickMatches.value = [];
  await selectStock(match.symbol, { ...match, switchToPlan: true });
}

async function onYearsChange(nextYears) {
  years.value = nextYears;
  const request = selectionRequest;
  await loadStock10Y(selectedSymbol.value, years.value);
  if (request === selectionRequest && years.value === nextYears) await loadStandingPeers();
}

async function onRiskStyleChange(nextStyle) {
  riskStyle.value = nextStyle;
  recommendationsResult.value = null;
}

async function applyScreenerPreset(preset) {
  showGyanwireRecommendations.value = false;
  screenerForm.value = { ...screenerForm.value, ...preset.criteria };
  await loadScreener(screenerForm.value);
}

async function onFindStocks() {
  showGyanwireRecommendations.value = false;
  await loadScreener(screenerForm.value);
}

const recommendationRows = computed(() => {
  const rows = Array.isArray(recommendationsResult.value?.results) ? recommendationsResult.value.results : [];
  return rows
    .filter((row) => Number(row?.overallRating) > 70)
    .slice(0, 10);
});

async function onGyanwireRecommendations() {
  showGyanwireRecommendations.value = true;
  await loadGyanwireRecommendations(riskStyle.value);
}

async function openRecommendedPlan(symbol) {
  years.value = 10;
  await selectStock(symbol, { switchToPlan: true });
}

async function onTabSelect(id) {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  activeTab.value = id;
  if (id === 'plan' && (!stock10Y.value || stock10Y.value.symbol !== selectedSymbol.value)) {
    const request = selectionRequest;
    await loadStock10Y(selectedSymbol.value, years.value);
    if (request === selectionRequest) await loadStandingPeers();
  } else if (id === 'screener' && !screenerResult.value) {
    await loadScreener(screenerForm.value);
  } else if (id === 'assistant' && !dailyReport.value) {
    await loadDailyAndScoreboard();
  } else if (id === 'taxes') {
    await loadLedgerAndTaxes();
  }
}

async function onAskQuickQuestion(q) {
  ragQuestion.value = q;
  await queryRag(q, selectedSymbol.value);
}

async function onEraseData() {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  const res = await eraseMyData();
  if (res) {
    privacyNotice.value = `All saved broker snapshots (${res.deletedPostgresEvents || 0} records) and encryption keys have been permanently deleted.`;
    await loadLedgerAndTaxes();
  }
}

async function initializeWhenSignedIn() {
  if (!isAuthenticated.value) {
    reset();
    return;
  }
  const requestOwner = userId.value;
  await loadBootstrap();
  if (userId.value !== requestOwner) return;
  const preferred =
    topHoldings.value[0]?.symbol
    || allSymbolSuggestions.value[0]
    || selectedSymbol.value;
  await Promise.all([
    userHasChosenSymbol.value ? null : selectStock(preferred, { markUserChoice: false }),
    loadStrategyContext(),
  ]);
}

onMounted(initializeWhenSignedIn);

watch(userId, () => {
  selectionRequest += 1;
  reset();
  loadAnalystBrief('');
  loadPortfolioForecast([]);
  selectedInstrument.value = { symbol: 'RELIANCE', companyName: '', exchange: '', isin: '' };
  memoSymbol.value = 'RELIANCE';
  memoQuestion.value = '';
  searchQuery.value = '';
  pickMatches.value = [];
  searchNotice.value = '';
  userHasChosenSymbol.value = false;
  activeTab.value = 'plan';
  if (isAuthenticated.value) initializeWhenSignedIn();
}, { flush: 'sync' });

watch(
  [isAuthenticated, selectedSymbol],
  ([signedIn, symbol]) => {
    if (signedIn && symbol) loadAnalystBrief(symbol);
  },
  { immediate: true },
);

watch(selectedSymbol, () => {
  allowSellBelowAverage.value = false;
});

watch(
  [isAuthenticated, () => model.value?.holdings],
  ([signedIn, holdings]) => {
    if (signedIn) loadPortfolioForecast(holdings || []);
  },
  { immediate: true },
);

watch(
  topHoldings,
  (list) => {
    if (
      isAuthenticated.value
      && !userHasChosenSymbol.value
      && list.length
      && list[0].symbol !== selectedSymbol.value
    ) {
      selectStock(list[0].symbol, { markUserChoice: false });
    }
  },
);
</script>

<template>
  <section class="deep-analysis" aria-label="Deep Analysis Stock Strategy">
    <header class="deep-analysis__head">
      <div>
        <p class="deep-analysis__eyebrow">{{ profile.title }} · Plain-English Investment Strategy</p>
        <h2 class="deep-analysis__title">Deep Analysis</h2>
        <p class="deep-analysis__sub">
          See clearly whether a stock looks good or risky right now, whether to buy, hold, or trim,
          exact rupee ranges for your next move, and step-by-step price zones — with zero confusing jargon.
        </p>
      </div>
      <aside
        v-if="isAuthenticated && (portfolioForecastLoading || portfolioForecast.ready)"
        class="deep-analysis__forecast"
        aria-label="Portfolio 1Y forecast"
      >
        <p class="deep-analysis__forecast-label">Portfolio 1Y forecast</p>
        <p v-if="portfolioForecastLoading && !portfolioForecast.ready" class="deep-analysis__forecast-wait" role="status">
          Reading published targets for your holdings…
        </p>
        <template v-else-if="portfolioForecast.ready">
          <strong
            class="deep-analysis__forecast-pct"
            :class="{ 'deep-analysis__forecast-pct--down': portfolioForecast.changePct < 0 }"
          >{{ fmtPct(portfolioForecast.changePct, 2) }}</strong>
          <p class="deep-analysis__forecast-values">
            {{ fmtMaskInr(portfolioForecast.currentValue) }}
            <span aria-hidden="true">→</span>
            {{ fmtMaskInr(portfolioForecast.forecastValue) }}
          </p>
          <p class="deep-analysis__forecast-note">
            Based on {{ portfolioForecast.coveredCount }} of {{ portfolioForecast.totalCount }} stocks
            that make up {{ portfolioForecast.coveredWeightPct.toFixed(2) }}% of your portfolio.
          </p>
        </template>
      </aside>
    </header>

    <EmptyState
      v-if="!isAuthenticated"
      title="Sign in to see your step-by-step stock plan"
      text="Sign in to check your top 5 holdings or any NSE/BSE company — with clear Good/Caution verdicts, buy or sell decisions, rupee amount ranges, and easy-to-follow next steps."
    >
      <button type="button" class="btn btn--primary" @click="promptSignIn">Sign in</button>
    </EmptyState>

    <template v-else>
      <DeepAnalysisGuide :open="showGuide" @toggle="showGuide = !showGuide" />

      <!-- Stock Selector: Top 5 User Holdings + Search Any NSE/BSE Stock -->
      <section class="deep-card deep-focus" aria-label="Choose a stock to analyze">
        <div class="deep-focus__top">
          <div class="deep-focus__header">
            <h3>Start with Your Top 5 Holdings</h3>
            <span v-if="topHoldings.length" class="deep-focus__hint">
              Largest positions first · tap any holding to see your exact next steps
            </span>
            <span v-else class="deep-focus__hint">
              Connect {{ profile.title }} to see your top 5 holdings here, or search any stock below
            </span>
          </div>

          <div v-if="topHoldings.length" class="top-holdings" role="list" aria-label="Top 5 portfolio holdings">
            <div
              v-for="holding in topHoldings"
              :key="holding.symbol"
              role="listitem"
            >
              <button
                type="button"
                class="holding-pill"
                :class="{ 'holding-pill--active': selectedSymbol === holding.symbol }"
                :aria-current="selectedSymbol === holding.symbol ? 'true' : undefined"
                @click="selectStock(holding.symbol, { switchToPlan: true })"
              >
                <span class="holding-pill__rank">#{{ holding.rank }}</span>
                <strong class="holding-pill__sym">{{ holding.symbol }}</strong>
                <span v-if="holding.weightPct != null" class="holding-pill__weight">
                  {{ holding.weightPct.toFixed(1) }}%
                </span>
                <span v-if="holding.value > 0" class="holding-pill__val">
                  {{ fmtMaskInr(holding.value) }}
                </span>
              </button>
            </div>
          </div>
        </div>

        <form class="deep-search" @submit.prevent="onSearchSubmit">
          <label class="deep-field deep-search__input">
            <span>Or search any Indian stock (symbol or company name — matches your full portfolio)</span>
            <input
              v-model="searchQuery"
              type="search"
              list="deep-stock-suggestions"
              placeholder="Type a symbol or company name like SBIN, ITC, Tata Motors, HDFCBANK…"
              autocomplete="off"
            />
          </label>
          <datalist id="deep-stock-suggestions">
            <option
              v-for="sym in allSymbolSuggestions"
              :key="sym"
              :value="sym"
              :label="portfolioSummary.bySymbol[sym] ? `${portfolioSummary.bySymbol[sym].name} · In your portfolio` : undefined"
            />
          </datalist>
          <button type="submit" class="btn btn--primary" :disabled="loading || !searchQuery.trim()">
            {{ loading ? 'Building plan…' : 'Build Stock Plan' }}
          </button>
        </form>

        <p v-if="searchNotice" class="account-notice form-error" role="alert">{{ searchNotice }}</p>

        <div v-if="pickMatches.length" class="deep-pick-list" role="listbox" aria-label="Matching stocks">
          <p class="deep-pick-list__hint">More than one stock matches. Pick the company you meant.</p>
          <button
            v-for="match in pickMatches"
            :key="[match.symbol, match.exchange, match.isin].join(':')"
            type="button"
            class="deep-pick-list__row"
            role="option"
            @click="chooseResolvedMatch(match)"
          >
            <strong>{{ match.symbol }}</strong>
            <span v-if="match.companyName"> · {{ match.companyName }}</span>
            <span v-if="match.exchange"> · {{ match.exchange }}</span>
          </button>
        </div>

        <p v-else-if="resolvedCompanyName" class="deep-resolved-name" role="status">
          {{ selectedSymbol }} · {{ resolvedCompanyName }}
        </p>

        <div v-if="activeHolding" class="portfolio-match-bar" role="status">
          <div class="portfolio-match-bar__head">
            <span class="portfolio-match-bar__badge">In your portfolio</span>
            <strong>{{ activeHolding.symbol }}</strong>
            <span v-if="activeHolding.name && activeHolding.name !== activeHolding.symbol" class="portfolio-match-bar__name">
              · {{ activeHolding.name }}
            </span>
            <span v-if="!isSelectedInTop5" class="portfolio-match-bar__note">
              (outside top 5 — all portfolio numbers mapped below)
            </span>
          </div>
          <div class="portfolio-match-bar__stats">
            <span>
              <strong>{{ fmtPrivateQuantity(activeHolding.quantity) }}</strong> shares
            </span>
            <span v-if="activeHolding.value > 0">
              Value: <strong>{{ fmtMaskInr(activeHolding.value) }}</strong>
              <template v-if="activeHolding.weightPct != null"> ({{ activeHolding.weightPct.toFixed(1) }}%)</template>
            </span>
            <span v-if="activeHolding.averagePrice != null">
              Avg buy: <strong>{{ fmtPrivatePrice(activeHolding.averagePrice) }}</strong>
            </span>
            <span v-if="activeHolding.price != null">
              {{ stock10Y?.marketSession ? 'Broker snapshot price' : 'Live price' }}:
              <strong>{{ formatPricePlain(activeHolding.price) }}</strong>
            </span>
            <span v-if="activeHolding.pnl != null" :class="activeHolding.pnl >= 0 ? 'txt-good' : 'txt-caution'">
              P&amp;L: {{ valuesHidden ? '₹••••' : `${activeHolding.pnl >= 0 ? '+' : '−'}${formatInrPlain(Math.abs(activeHolding.pnl))}` }}
              <template v-if="!valuesHidden && activeHolding.profitLossPct != null">
                ({{ activeHolding.profitLossPct >= 0 ? '+' : '' }}{{ activeHolding.profitLossPct }}%)
              </template>
            </span>
          </div>
        </div>
      </section>

      <!-- 5 Plain-English Workspace Tabs -->
      <nav class="deep-tabs" role="tablist" aria-label="Deep Analysis sections">
        <button
          v-for="tab in subTabs"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          class="deep-tab"
          :class="{ 'deep-tab--active': activeTab === tab.id }"
          @click="onTabSelect(tab.id)"
        >
          {{ tab.label }}
        </button>
      </nav>

      <p v-if="error" class="account-notice form-error" role="alert">{{ error }}</p>
      <p v-if="privacyNotice" class="account-notice" role="status">{{ privacyNotice }}</p>

      <!-- TAB 1: Stock Plan & Next Steps -->
      <div v-if="activeTab === 'plan'" class="deep-panel">
        <p v-if="selectedIdentityConflict" class="account-notice" role="status">
          Conflicting listings for {{ selectedSymbol }}. Verify the instrument in your broker account.
        </p>
        <p v-else-if="stock10Y && !stock10Y.found" class="account-notice" role="status">
          {{ stock10Y.message || `We could not find price history for ${selectedSymbol}. Double-check the NSE/BSE symbol and try again.` }}
        </p>
        <p v-else-if="stock10Y && stock10Y.found && !stockPlan && !loading" class="account-notice" role="status">
          Live prices for {{ selectedSymbol }} could not be loaded, so no plan is shown. Try again in a few minutes.
        </p>

        <div v-else-if="!planMatchesSelection && (loading || stockPlan)" class="deep-card">
          <p class="deep-disclosure">Reading price history and building your step-by-step plan for {{ selectedSymbol }}…</p>
        </div>

        <StockActionPlan
          v-else-if="planMatchesSelection"
          :plan="stockPlan"
          :loading="loading"
          :years="years"
          :risk-style="riskStyle"
          :values-hidden="valuesHidden"
          :market-provenance="stock10Y?.provenance"
          :analyst-targets="analystTargets"
          :stock-forecast="stockForecast"
          :dividend-quote="dividendQuote"
          :allow-sell-below-average="allowSellBelowAverage"
          :portfolio-connected="portfolioSummary.totalValue > 0"
          @update:years="onYearsChange"
          @update:allow-sell-below-average="allowSellBelowAverage = $event"
          @update:risk-style="onRiskStyleChange"
          @refresh="refreshSelectedStock"
          @toggle-values="toggleValues"
          @open-screener="onTabSelect('screener')"
          @select-stock="selectStock($event, { markUserChoice: true, switchToPlan: true })"
        />
        <button
          v-if="!loading && !planMatchesSelection && !searchNotice && (stock10Y || error)"
          type="button"
          class="btn btn--ghost"
          @click="refreshSelectedStock"
        >
          Retry stock data
        </button>
      </div>

      <!-- TAB: Portfolio -->
      <div v-else-if="activeTab === 'portfolio'" class="deep-panel">
        <p v-if="sectorAgg?.status === 'unavailable'" role="status">{{ sectorAgg.message }}</p>
        <p v-else class="deep-disclosure">{{ sectorAverageText({ stock_count: 0 }) === 'Not available' ? 'An average is shown only when at least 3 stocks were checked.' : '' }}</p>
        <SectorPerformanceTable
          v-if="sectorAgg?.status !== 'unavailable'"
          :sector-agg="sectorAgg"
          @select-stock="selectStock($event, { markUserChoice: true, switchToPlan: true })"
        />
      </div>

      <!-- TAB 2: Find Strong Stocks -->
      <div v-else-if="activeTab === 'screener'" class="deep-panel">
        <section class="deep-card">
          <div>
            <h3>Find Strong, Growing Indian Companies</h3>
            <p class="deep-disclosure">
              Use a 1-click preset or adjust the simple rules below. Tap <strong>Open Plan</strong> on any company to get its full buy/sell steps and rupee ranges.
            </p>
          </div>

          <div class="preset-row">
            <button
              v-for="preset in screenerPresets"
              :key="preset.id"
              type="button"
              class="btn btn--ghost preset-btn"
              :disabled="loading"
              @click="applyScreenerPreset(preset)"
            >
              {{ preset.label }}
            </button>
            <button
              type="button"
              class="btn btn--ghost preset-btn"
              :disabled="loading"
              @click="onGyanwireRecommendations"
            >
              Gyanwire Recommendations
            </button>
          </div>

          <form class="deep-controls" @submit.prevent="onFindStocks">
            <label class="deep-field">
              <span>Min yearly sales growth (%)</span>
              <input v-model.number="screenerForm.minRevenueGrowthPct" type="number" step="1" />
            </label>
            <label class="deep-field">
              <span>Min yearly company sales (₹ Cr)</span>
              <input v-model.number="screenerForm.minTtmRevenueCr" type="number" step="50" />
            </label>
            <label class="deep-field">
              <span>Min profit return on owners’ money (%)</span>
              <input v-model.number="screenerForm.minRoePct" type="number" step="1" />
            </label>
            <label class="deep-field">
              <span>Max debt vs own money</span>
              <input v-model.number="screenerForm.maxDebtToEquity" type="number" step="0.1" min="0" />
            </label>
            <label class="deep-check">
              <input v-model="screenerForm.excludeInorganic" type="checkbox" />
              <span>Skip one-time merger jumps</span>
            </label>
            <button type="submit" class="btn btn--primary" :disabled="loading">
              {{ loading ? 'Searching…' : 'Find Stocks' }}
            </button>
          </form>
        </section>

        <section v-if="showGyanwireRecommendations && (recommendationsResult || loading)" class="deep-card">
          <template v-if="recommendationsResult">
            <p class="deep-disclosure">
              These companies have a Gyanwire Overall rating above 70, highest first.
              Always check the full Stock Plan before buying.
            </p>
            <div v-if="recommendationRows.length" class="deep-table-wrap">
              <table class="deep-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Sector</th>
                    <th>Overall rating</th>
                    <th>Next Step</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in recommendationRows" :key="row.symbol">
                    <td data-label="Company"><strong>{{ row.symbol }}</strong></td>
                    <td data-label="Sector">{{ row.sector || '—' }}</td>
                    <td data-label="Overall rating">{{ row.overallRating }} / 100</td>
                    <td data-label="Next Step">
                      <button
                        type="button"
                        class="btn btn--ghost table-action-btn"
                        @click="openRecommendedPlan(row.symbol)"
                      >
                        Open Plan
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="deep-disclosure">
              No company currently has a Gyanwire Overall rating above 70.
            </p>
          </template>
          <p v-else class="deep-disclosure" role="status">
            Scoring companies by Gyanwire Overall rating. This can take longer than a preset.
          </p>
        </section>

        <section v-else-if="!showGyanwireRecommendations && screenerResult" class="deep-card">
          <p v-if="screenerResult.status === 'unavailable'" role="status">{{ screenerResult.disclosure }}</p>
          <template v-else>
          <p class="deep-disclosure">
            Found {{ screenerResult.results?.length || 0 }} matching companies based on reported business numbers.
            Always check the full Stock Plan before buying.
          </p>
          <div v-if="screenerResult.results?.length" class="deep-table-wrap">
            <table class="deep-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Sector</th>
                  <th>Yearly Sales (₹ Cr)</th>
                  <th>Sales Growth / Yr</th>
                  <th>Profit Strength</th>
                  <th>Core Profit Margin</th>
                  <th>Debt Level</th>
                  <th>Founders’ Stake</th>
                  <th>Next Step</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in screenerResult.results" :key="row.symbol">
                  <td data-label="Company"><strong>{{ row.symbol }}</strong></td>
                  <td data-label="Sector">{{ row.sector }}</td>
                  <td data-label="Yearly Sales (₹ Cr)">₹{{ fmtNum(row.ttm_revenue_cr, 0) }} Cr</td>
                  <td data-label="Sales Growth / Yr" :class="Number(row.revenue_yoy_pct) >= 15 ? 'txt-good' : ''">
                    {{ fmtPct(row.revenue_yoy_pct) }}
                  </td>
                  <td data-label="Profit Strength">{{ fmtNum(row.roe_pct, 1) }}%</td>
                  <td data-label="Core Profit Margin">{{ fmtNum(row.opm_pct, 1) }}%</td>
                  <td data-label="Debt Level">{{ describeDebt(row.debt_to_equity) }}</td>
                  <td data-label="Founders’ Stake">{{ fmtNum(row.promoter_holding_pct, 1) }}%</td>
                  <td data-label="Next Step">
                    <button
                      type="button"
                      class="btn btn--ghost table-action-btn"
                      @click="selectStock(row.symbol, { switchToPlan: true })"
                    >
                      Open Plan
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="deep-disclosure">
            No companies matched those strict filters. Try lowering the minimum sales growth or choosing a preset above.
          </p>
          </template>
        </section>
      </div>

      <!-- TAB 3: Ask AI & Market Mood -->
      <div v-else-if="activeTab === 'assistant'" class="deep-panel">
        <!-- Market Mood Overview -->
        <section v-if="dailyReport || scoreboard" class="deep-card">
          <div class="mood-head">
            <div>
              <h3>Today’s Overall Market Mood</h3>
              <p v-if="dailyReport?.status === 'unavailable'" role="status">{{ dailyReport.message }}</p>
              <p v-else class="deep-disclosure">{{ marketMoodInfo.shortNote }}</p>
            </div>
            <span v-if="dailyReport?.status !== 'unavailable'" class="pill-tag" :class="`pill-tag--${marketMoodInfo.tone}`">
              {{ marketMoodInfo.label }}
            </span>
          </div>

          <div v-if="dailyReport && dailyReport.status !== 'unavailable'" class="deep-metrics">
            <article class="metric-card">
              <span>Stocks Up vs Down Today</span>
              <strong v-if="dailyReport.breadth?.advancers != null && dailyReport.breadth?.decliners != null">{{ dailyReport.breadth.advancers }} up · {{ dailyReport.breadth.decliners }} down</strong>
              <strong v-else>Not available</strong>
              <small>More stocks up than down means healthy broad buying.</small>
            </article>
            <article class="metric-card">
              <span>Stocks in a Long-Term Uptrend</span>
              <strong>{{ fmtNum(dailyReport.breadth?.pct_above_sma200, 1) }}%</strong>
              <small>Above 55% is healthy; below 40% means go slow on new buys.</small>
            </article>
            <article class="metric-card">
              <span>Market Fear Level</span>
              <strong>{{ describeFearIndex(dailyReport.macro?.INDIA_VIX) }}</strong>
              <small>Under 15 is calm; above 22 means expect sharper daily swings.</small>
            </article>
            <article class="metric-card">
              <span>Broad Indian Market Index</span>
              <strong>{{ fmtNum(dailyReport.macro?.NIFTY_500_TRI, 0) }}</strong>
              <small>Tracks the top 500 listed Indian companies including dividends.</small>
            </article>
          </div>
        </section>

        <!-- Ask Plain-English Question + Written Deep Research Summary -->
        <div class="deep-split">
          <section class="deep-card">
            <h3>Ask a Question in Plain English</h3>
            <p class="deep-disclosure">
              Ask about {{ selectedSymbol }}, fast-growing companies, or today’s market mood. Every number comes strictly from verified market records.
            </p>
            <div class="chip-prompts">
              <button
                v-for="(q, idx) in quickQuestions"
                :key="idx"
                type="button"
                class="prompt-chip"
                :disabled="loading"
                @click="onAskQuickQuestion(q)"
              >
                {{ q }}
              </button>
            </div>
            <form class="deep-stack" @submit.prevent="queryRag(ragQuestion, selectedSymbol)">
              <textarea
                v-model="ragQuestion"
                rows="2"
                placeholder="Ask anything about returns, safety, or market conditions…"
              />
              <button type="submit" class="btn btn--primary" :disabled="loading">
                {{ loading ? 'Checking numbers…' : 'Get Plain-English Answer' }}
              </button>
            </form>
            <div v-if="ragAnswer" class="deep-memo-box">
              <p class="deep-meta">
                {{ ragAnswer.verifiedNumbers ? 'Checked against verified market data' : 'Not enough verified data for that question' }}
              </p>
              <p class="memo-body">{{ ragAnswer.answer }}</p>
            </div>
          </section>

          <section class="deep-card">
            <h3>Full Written Summary for a Stock</h3>
            <p class="deep-disclosure">
              Generate a calm, easy-to-read research summary covering long-term performance, strengths, and key risks.
            </p>
            <form class="deep-stack" @submit.prevent="runDeepMemo(normalizeSearchSymbol(memoSymbol) || selectedSymbol, memoQuestion)">
              <div class="deep-controls">
                <label class="deep-field">
                  <span>Stock symbol</span>
                  <input
                    v-model="memoSymbol"
                    type="text"
                    list="deep-stock-suggestions"
                    placeholder="e.g. RELIANCE"
                  />
                </label>
                <button type="submit" class="btn btn--primary" :disabled="loading">
                  {{ loading ? 'Writing summary…' : 'Write Full Summary' }}
                </button>
              </div>
              <textarea v-model="memoQuestion" rows="2" />
            </form>
            <div v-if="deepMemo" class="deep-memo-box">
              <p class="deep-meta">
                Verified summary · {{ deepMemo.citationCount || 0 }} checked data points
              </p>
              <p class="memo-body"><strong>Bottom Line:</strong> {{ deepMemo.executiveSummary }}</p>
              <ul v-if="deepMemo.factorBreakdown?.length" class="memo-list">
                <li v-for="(item, idx) in deepMemo.factorBreakdown" :key="idx">{{ item }}</li>
              </ul>
              <p v-if="deepMemo.regimeContext" class="memo-sub">
                <strong>Market context:</strong> {{ deepMemo.regimeContext }}
              </p>
              <div v-if="deepMemo.risks?.length" class="memo-risks">
                <strong>Key risks to keep in mind:</strong>
                <ul>
                  <li v-for="(risk, idx) in deepMemo.risks" :key="idx">{{ risk }}</li>
                </ul>
              </div>
            </div>
          </section>
        </div>

        <!-- Top Ranked Stocks Table -->
        <section v-if="scoreboard && scoreboard.scores?.length" class="deep-card">
          <h3>Top Ranked Stocks Right Now</h3>
          <p class="deep-disclosure">
            Ranked from 0 to 100 across growth, business quality, price direction, and calmness. Tap <strong>Open Plan</strong> on any stock for exact rupee ranges.
          </p>
          <div class="deep-table-wrap">
            <table class="deep-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Overall Strength</th>
                  <th>Suggested Stance</th>
                  <th>Suggested Portfolio Share</th>
                  <th>Price Trend</th>
                  <th>Business Quality</th>
                  <th>Next Step</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in (scoreboard.scores || []).slice(0, 12)" :key="s.symbol">
                  <td data-label="Company"><strong>{{ s.symbol }}</strong></td>
                  <td data-label="Overall Strength">{{ fmtNum(s.compositeScore, 0) }} / 100</td>
                  <td data-label="Suggested Stance">
                    <span class="pill-tag" :class="`pill-tag--${translateScoreStance(s.hysteresisState).tone}`">
                      {{ translateScoreStance(s.hysteresisState).label }}
                    </span>
                  </td>
                  <td data-label="Suggested Portfolio Share">{{ fmtNum((s.targetWeight || 0) * 100, 1) }}%</td>
                  <td data-label="Price Trend">{{ translateFactorStrength(s.momentumZ).label }}</td>
                  <td data-label="Business Quality">{{ translateFactorStrength(s.qualityZ).label }}</td>
                  <td data-label="Next Step">
                    <button
                      type="button"
                      class="btn btn--ghost table-action-btn"
                      @click="selectStock(s.symbol, { switchToPlan: true })"
                    >
                      Open Plan
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- TAB 4: Test a Strategy -->
      <div v-else-if="activeTab === 'backtest'" class="deep-panel">
        <section class="deep-card">
          <div>
            <h3>Test a Rules-Based Strategy on Past Market History</h3>
            <p class="deep-disclosure">
              See how a disciplined investing rule would have performed after real Indian brokerage fees, stamp duty, and capital gains taxes.
            </p>
          </div>

          <form class="deep-controls" @submit.prevent="executeBacktest(backtestForm)">
            <label class="deep-field">
              <span>Investing approach</span>
              <select v-model="backtestForm.strategy">
                <option value="BASELINE_MOM_QUALITY">Steady Winners + Quality Companies</option>
                <option value="MULTI_FACTOR_6PILLAR">All-Weather Market-Mood Strategy</option>
              </select>
            </label>
            <label class="deep-field">
              <span>Starting amount (₹)</span>
              <input v-model.number="backtestForm.initialCapitalInr" type="number" step="50000" min="100000" />
            </label>
            <label class="deep-field">
              <span>Comfort with yearly price bumps (%)</span>
              <input v-model.number="backtestForm.targetAnnualVolPct" type="number" step="1" min="5" max="30" />
            </label>
            <label class="deep-field">
              <span>Stress-test loss if a company fails</span>
              <select v-model.number="backtestForm.delistingHaircutPct">
                <option :value="30">Mild (-30% loss)</option>
                <option :value="60">Realistic (-60% loss)</option>
                <option :value="100">Worst case (-100% total loss)</option>
              </select>
            </label>
            <button type="submit" class="btn btn--primary" :disabled="loading">
              {{ loading ? 'Running test…' : 'Run Historical Test' }}
            </button>
            <button type="button" class="btn btn--ghost" :disabled="loading"
                    @click="executeBacktest(backtestForm, { sandbox: true })">
              Run Synthetic Example
            </button>
          </form>
        </section>

        <section v-if="backtestResult" class="deep-card">
          <h3>{{ backtestResult.demo ? 'Synthetic Example Result' : 'Historical Result (After Brokerage Costs & Indian Taxes)' }}</h3>
          <p v-if="backtestResult.demo" class="deep-disclosure">This example uses generated prices and the baseline strategy.</p>
          <div class="deep-metrics">
            <article class="metric-card">
              <span>Yearly Return After Tax</span>
              <strong>{{ fmtPct(backtestResult.tearSheet?.netCagrPct) }} / year</strong>
              <small>Real take-home annual pace after costs and taxes.</small>
            </article>
            <article v-if="backtestProjection" class="metric-card">
              <span>{{ formatInrPlain(backtestProjection.startInr) }} Grew To</span>
              <strong>{{ formatInrPlain(backtestProjection.endInr) }}</strong>
              <small>Estimated over {{ backtestProjection.years }} years at this pace.</small>
            </article>
            <article class="metric-card">
              <span>Worst Peak-to-Bottom Drop</span>
              <strong>{{ fmtPct(backtestResult.tearSheet?.maxDrawdownPct) }}</strong>
              <small>Deepest temporary fall you had to stay calm through.</small>
            </article>
            <article class="metric-card">
              <span>Total Fees &amp; Taxes Paid</span>
              <strong>{{ formatInrPlain((backtestResult.totalCostsInr || 0) + (backtestResult.totalTaxesInr || 0)) }}</strong>
              <small>Includes Indian securities tax, stamp duty, and capital gains tax.</small>
            </article>
            <article class="metric-card">
              <span>Consistency vs Safe Deposit</span>
              <strong>
                {{ describeConsistency(backtestResult.tearSheet?.sharpe, backtestResult.tearSheet?.deflatedSharpeProb) }}
              </strong>
              <small>Checks whether gains were steady or mostly lucky spikes.</small>
            </article>
          </div>
          <p class="deep-disclosure">
            Historical simulation using current Indian stock tax rules (20% short-term, 12.5% long-term with ₹1.25 lakh yearly exemption) and trading charges. Past results never guarantee future returns.
          </p>
        </section>
      </div>

      <!-- TAB 5: Taxes & Privacy -->
      <div v-else-if="activeTab === 'taxes'" class="deep-panel">
        <section v-if="taxLots" class="deep-card">
          <h3>Your Tax Timing Check (Short-Term vs Long-Term)</h3>
          <p class="deep-disclosure">
            Listed equity with STT: {{ (EQUITY_DELIVERY.stcgRate * 100).toFixed(0) }}% short-term when held {{ EQUITY_DELIVERY.holdingMonthsLong }} months or less; {{ (EQUITY_DELIVERY.ltcgRate * 100).toFixed(1) }}% long-term above ₹{{ EQUITY_DELIVERY.ltcgExemptionInr.toLocaleString('en-IN') }} a year across all holdings; plus {{ (EQUITY_DELIVERY.cessRate * 100).toFixed(0) }}% cess. Surcharge is not estimated without total income. ETF and REIT tax rules: Not available. Lots come from the Zerodha tradebook. No lots means Holding period unknown.
          </p>
          <div v-if="taxLotRows.length" class="deep-table-wrap">
            <table class="deep-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Shares</th>
                  <th>Holding period</th>
                  <th>Tax note</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(lot, i) in taxLotRows" :key="i">
                  <td data-label="Company"><strong>{{ lot.symbol }}</strong></td>
                  <td data-label="Shares">{{ fmtPrivateQuantity(lot.quantity) }}</td>
                  <td data-label="Holding period">{{ lot.holdingPeriod }}</td>
                  <td data-label="Tax note">{{ lot.taxNote }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="deep-disclosure">
            Holding period unknown
          </p>
        </section>

        <section class="deep-card">
          <h3>Your Data &amp; Privacy Controls</h3>
          <p class="deep-disclosure">
            Holdings synced from Kite or Tickertape are stripped of personal details, encrypted with your private key, and kept for up to {{ consent?.retentionMonths || 24 }} months so you can track holding periods. You can pause or permanently delete them anytime.
          </p>
          <div class="deep-controls">
            <button
              type="button"
              class="btn btn--primary"
              :disabled="loading"
              @click="saveConsent(true, true)"
            >
              Allow Portfolio Analysis
            </button>
            <button
              type="button"
              class="btn btn--ghost"
              :disabled="loading"
              @click="saveConsent(false, false)"
            >
              Pause Data Use
            </button>
            <button type="button" class="btn btn--ghost" :disabled="loading" @click="onEraseData">
              Delete All My Saved Data
            </button>
          </div>
        </section>

        <section class="deep-card">
          <h3>Past Signal History</h3>
          <p class="deep-disclosure">
            Tamper-proof log of previous daily stock strength rankings so you can see how scores changed over time.
          </p>
          <div v-if="ledger.length" class="deep-table-wrap">
            <table class="deep-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Stock</th>
                  <th>Strength Score</th>
                  <th>Record Proof</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in ledger" :key="entry.id || entry.row_hash">
                  <td data-label="Date">{{ entry.signal_date }}</td>
                  <td data-label="Stock"><strong>{{ entry.symbol }}</strong></td>
                  <td data-label="Strength Score">{{ fmtNum(entry.composite_score, 0) }} / 100</td>
                  <td data-label="Record Proof"><code>{{ String(entry.row_hash || '').slice(0, 12) }}…</code></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="deep-disclosure">No past signal records published yet.</p>
        </section>
      </div>
    </template>
  </section>
</template>

<style scoped>
.deep-analysis {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  min-width: 0;
}

.deep-analysis__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 1rem;
  align-items: flex-start;
}

.deep-analysis__eyebrow {
  font-size: 0.76rem;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--accent-text);
  font-weight: 700;
  margin: 0 0 0.25rem;
}

.deep-analysis__title {
  margin: 0;
  font-size: 1.6rem;
  letter-spacing: -0.02em;
}

.deep-analysis__sub {
  margin: 0.35rem 0 0;
  color: var(--ink-soft);
  max-width: 72ch;
}

.deep-analysis__forecast {
  min-width: min(100%, 16.5rem);
  padding: 0.85rem 1rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.deep-analysis__forecast-label,
.deep-analysis__forecast-note,
.deep-analysis__forecast-wait {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.82rem;
}

.deep-analysis__forecast-label {
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-weight: 700;
  color: var(--accent-text);
}

.deep-analysis__forecast-pct {
  font-size: 1.45rem;
  color: var(--good);
  letter-spacing: -0.02em;
}

.deep-analysis__forecast-pct--down {
  color: var(--danger);
}

.deep-analysis__forecast-values {
  margin: 0;
  font-weight: 650;
}

.deep-card {
  padding: 1.1rem 1.25rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.deep-card h3 {
  margin: 0;
  font-size: 1.04rem;
}

.deep-focus {
  gap: 0.9rem;
}

.deep-focus__top {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.deep-focus__header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.deep-focus__hint {
  font-size: 0.83rem;
  color: var(--ink-soft);
}

.top-holdings {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.holding-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.48rem 0.82rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  color: var(--ink);
  font: inherit;
  font-size: 0.88rem;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.holding-pill:hover {
  border-color: var(--accent);
}

.holding-pill--active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.holding-pill__rank {
  font-size: 0.74rem;
  color: var(--ink-soft);
}

.holding-pill__weight {
  font-size: 0.78rem;
  color: var(--accent-text);
  font-weight: 700;
}

.holding-pill__val {
  font-size: 0.78rem;
  color: var(--ink-soft);
}

.deep-search {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: flex-end;
  padding-top: 0.8rem;
  border-top: 1px solid var(--edge);
}

.deep-search__input {
  flex: 1 1 min(280px, 100%);
  min-width: 0;
}

.deep-pick-list {
  display: grid;
  gap: 0.4rem;
  margin-top: 0.75rem;
}

.deep-pick-list__hint,
.deep-resolved-name {
  margin: 0.65rem 0 0;
  color: var(--ink-soft);
  font-size: 0.9rem;
}

.deep-pick-list__row {
  display: block;
  width: 100%;
  text-align: left;
  border: 1px solid var(--edge);
  border-radius: 9px;
  background: var(--surface, transparent);
  color: inherit;
  font: inherit;
  padding: 0.55rem 0.75rem;
  cursor: pointer;
}

.deep-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  border-bottom: 1px solid var(--line);
  padding-bottom: 0.65rem;
}

.deep-tab {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 9px;
  padding: 0.48rem 0.9rem;
  cursor: pointer;
  color: var(--ink-soft);
  font: inherit;
  font-size: 0.9rem;
}

.deep-tab:hover {
  color: var(--ink);
  background: var(--canvas-lift);
}

.deep-tab--active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 700;
}

.deep-panel {
  display: flex;
  flex-direction: column;
  gap: 1.05rem;
}

.deep-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: flex-end;
}

.deep-field {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  font-size: 0.84rem;
  color: var(--ink-soft);
}

.deep-field input,
.deep-field select,
.deep-stack textarea {
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--canvas);
  color: var(--ink);
  font: inherit;
  font-size: 0.92rem;
}

.deep-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.88rem;
  padding-bottom: 0.5rem;
}

.preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.preset-btn {
  padding: 0.38rem 0.75rem;
  font-size: 0.84rem;
}

.deep-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(195px, 100%), 1fr));
  gap: 0.75rem;
}

.metric-card {
  padding: 0.9rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.metric-card span {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--ink-soft);
  font-weight: 600;
}

.metric-card strong {
  font-size: 1.15rem;
}

.metric-card small {
  font-size: 0.79rem;
  color: var(--ink-soft);
  line-height: 1.4;
}

.mood-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.pill-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.62rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 700;
  border: 1px solid var(--line);
}

.pill-tag--good {
  color: var(--good);
  border-color: color-mix(in oklab, var(--good) 45%, var(--line));
  background: color-mix(in oklab, var(--good) 12%, transparent);
}

.pill-tag--mixed {
  color: var(--warn);
  border-color: color-mix(in oklab, var(--warn) 45%, var(--line));
  background: color-mix(in oklab, var(--warn) 12%, transparent);
}

.pill-tag--caution {
  color: var(--danger);
  border-color: color-mix(in oklab, var(--danger) 45%, var(--line));
  background: color-mix(in oklab, var(--danger) 12%, transparent);
}

.deep-split {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(310px, 100%), 1fr));
  gap: 1rem;
}

.deep-stack {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.chip-prompts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.prompt-chip {
  padding: 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  color: var(--ink-soft);
  font: inherit;
  font-size: 0.8rem;
  cursor: pointer;
  text-align: left;
}

.prompt-chip:hover {
  border-color: var(--accent);
  color: var(--ink);
}

.deep-memo-box {
  padding: 0.85rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  font-size: 0.91rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.deep-meta {
  font-size: 0.78rem;
  color: var(--accent-text);
  font-weight: 600;
  margin: 0;
}

.memo-body,
.memo-sub {
  margin: 0;
  line-height: 1.55;
}

.memo-list,
.memo-risks ul {
  margin: 0.2rem 0 0;
  padding-left: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.86rem;
  color: var(--ink-soft);
}

.deep-disclosure {
  font-size: 0.85rem;
  color: var(--ink-soft);
  margin: 0;
  line-height: 1.5;
}

.deep-table-wrap {
  overflow-x: auto;
}

.deep-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.87rem;
}

.deep-table th,
.deep-table td {
  text-align: left;
  padding: 0.55rem 0.65rem;
  border-bottom: 1px solid var(--edge);
  white-space: nowrap;
}

.deep-table th {
  font-size: 0.77rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--ink-soft);
}

@media (max-width: 1023px), (max-height: 500px) and (orientation: landscape) {
  .deep-table-wrap:has([data-label]) {
    overflow: visible;
  }

  .deep-table:has([data-label]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
    width: 100%;
    max-width: 100%;
  }

  .deep-table:has([data-label]) thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
  }

  .deep-table:has([data-label]) tbody,
  .deep-table:has([data-label]) tr,
  .deep-table:has([data-label]) td {
    display: block;
    width: 100%;
    max-width: 100%;
    min-width: 0;
  }

  .deep-table:has([data-label]) tbody tr {
    padding: 0.85rem 1rem;
    border: 1px solid var(--line);
    border-radius: var(--radius, 12px);
    background: var(--canvas-lift);
  }

  .deep-table:has([data-label]) td {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.28rem 0;
    border: 0;
    white-space: normal;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .deep-table:has([data-label]) [data-label]::before {
    content: attr(data-label);
    flex: none;
    max-width: 46%;
    color: var(--ink-soft);
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-align: left;
  }

  .deep-tab,
  .holding-pill,
  .table-action-btn {
    min-height: 2.75rem;
  }
}

.table-action-btn {
  padding: 0.3rem 0.65rem;
  font-size: 0.81rem;
}

.txt-good {
  color: var(--good);
  font-weight: 600;
}

:root[data-theme="light"] .txt-good {
  color: #2f6b16;
}

.txt-caution {
  color: var(--danger);
  font-weight: 600;
}

.portfolio-match-bar {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.75rem 0.9rem;
  border-radius: 10px;
  border: 1px solid color-mix(in oklab, var(--accent) 35%, var(--line));
  background: color-mix(in oklab, var(--accent) 6%, var(--canvas-lift));
}

.portfolio-match-bar__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.88rem;
}

.portfolio-match-bar__badge {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
}

.portfolio-match-bar__name,
.portfolio-match-bar__note {
  color: var(--ink-soft);
  font-size: 0.83rem;
}

.portfolio-match-bar__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.1rem;
  font-size: 0.84rem;
  color: var(--ink-soft);
}

.portfolio-match-bar__stats strong {
  color: var(--ink);
}
</style>
