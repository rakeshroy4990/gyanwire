<script setup>
import { useMediaQuery } from '@vueuse/core';
import { Columns2, Search } from '@lucide/vue';
import AnalysisStatus from '../../components/deep-analysis/AnalysisStatus.vue';
import {observation,observedInfo,observedDirection,filterStatus,breadthStatus,uptrendStatus,fearStatus,regimeStatus,stanceStatus,factorStatus,taxTimingStatus,historicalResultStatus,recordStatus,ratingStatus} from '../../utils/deepAnalysisWorkspaceStatus.js';
import PortfolioForecastCard from '../../components/deep-analysis/PortfolioForecastCard.vue';
import DisclosureEnd from '../../components/deep-analysis/DisclosureEnd.vue';
import AnalysisSummary from '../../components/deep-analysis/AnalysisSummary.vue';
import { analysisAvailability } from '../../utils/deepAnalysisAvailability.js';
import { buildAnalysisSummary } from '../../utils/deepAnalysisSummary.js';
import { useRoute } from 'vue-router';
import { defineAsyncComponent, computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import EmptyState from '../../components/ui/EmptyState.vue';
import DeepAnalysisGuide from '../../components/deep-analysis/DeepAnalysisGuide.vue';
import FinancialGrowthCard from '../../components/deep-analysis/FinancialGrowthCard.vue';
import { buildFinancialGrowth } from '../../utils/deepAnalysisGrowth.js';
import StockActionPlan from '../../components/deep-analysis/StockActionPlan.vue';
import SectorPerformanceTable from '../../components/deep-analysis/SectorPerformanceTable.vue';
import { useAuth } from '../../composables/useAuth.js';
import { useHoldingBrief } from '../../composables/useHoldingBrief.js';
import { usePortfolioForecast } from '../../composables/usePortfolioForecast.js';
import { useQuantAnalytics } from '../../composables/useQuantAnalytics.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { displayPrivateValue } from '../../utils/rupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { analystTargetView } from '../../utils/deepAnalysisAnalyst.js';
import { analystResearchView } from '../../utils/deepAnalysisAnalystResearch.js';
import { stockForecastView } from '../../utils/deepAnalysisStockForecast.js';
import { historicalOutlook } from '../../utils/deepAnalysisHistoricalOutlook.js';
import {
  matchPortfolioHolding,
  normalizeSearchSymbol,
  rankTopHoldings,
  summarizePortfolioHoldings,
} from '../../utils/deepAnalysisHoldings.js';
import ExchangeHistory from '../../components/deep-analysis/ExchangeHistory.vue';
import StandingPeerComparison from '../../components/deep-analysis/StandingPeerComparison.vue';
import { rankStanding } from '../../utils/deepAnalysisStanding.js';
import { currentWebQuote } from '../../utils/deepAnalysisStockInput.js';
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
import { dividendProviderSymbol, holdingForAnalysis } from '../../utils/deepAnalysisPortfolioImpact.js';
import { fetchDividendQuote } from '../../services/stockQuote.service.js';
import {
  holdingPeriodLabel,
  lotsForHolding,
  sectorAverageText,
  taxNoteForLots,
  taxBadgeForLots,
  taxInstrumentFromStock,
} from '../../utils/deepAnalysisTax.js';

const StockComparison = defineAsyncComponent(() => import('../../components/deep-analysis/StockComparison.vue'));
const comparisonEnabled = import.meta.env.VITE_STOCK_COMPARISON === 'true' || (import.meta.env.DEV && import.meta.env.VITE_STOCK_COMPARISON !== 'false');
const narrowSearch = useMediaQuery('(max-width: 540px)');
const comparing = ref(false);
const comparisonStarted = ref(false);
const route = useRoute();
const compact = computed(() => import.meta.env.VITE_COMPACT_ANALYSIS !== 'false' && route.query.layout !== 'classic');
const toolsOpen = ref(false);
const sectionNav = ref(null);
const analysisNavHeight = ref(0);
let navObserver;
watch(sectionNav, el => {
  navObserver?.disconnect();
  if (!el) return;
  const measure = () => { if (el.offsetHeight) analysisNavHeight.value = el.offsetHeight; };
  measure();
  if (typeof ResizeObserver !== 'undefined') {
    navObserver = new ResizeObserver(measure);
    navObserver.observe(el);
  }
});
onUnmounted(() => navObserver?.disconnect());
const stockSelector = ref(null);
const compareEntry = ref(null);
const comparisonPanel = ref(null);
const pageRoot = ref(null);
const analysisSummaryRef = ref(null);
async function goToSelector(restoreCompare = false) {
  await nextTick();
  stockSelector.value?.scrollIntoView({block:'start'});
  if (restoreCompare) compareEntry.value?.focus({preventScroll:true});
  else stockSelector.value?.querySelector('input[type=search]')?.focus({preventScroll:true});
}
async function scrollToComparison() {
  await nextTick();
  if (comparing.value) comparisonPanel.value?.scrollIntoView({block:'start'});
}
function startComparison() {
  comparisonStarted.value = comparing.value = true;
  scrollToComparison();
}
function closeComparison() {
  comparing.value = false;
  goToSelector(true);
}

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
  peerStocks, peerState, loadSectors,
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
} = useQuantAnalytics();

const activeTab = ref('plan');
const selectedInstrument = ref({ symbol: '', companyName: '', exchange: '', isin: '' });
const selectedSymbol = computed(() => selectedInstrument.value.symbol);
const resolvedCompanyName = computed(() => selectedInstrument.value.companyName);
const searchQuery = ref('');
const pickMatches = ref([]);
const searchSuggestions = ref([]);
const suggestionsOpen = ref(true);
const deepSearchFieldWrap = ref(null);
const suggestionsLoading = ref(false);
const suggestionsSearched = ref(false);
const suggestionsFailed = ref(false);
const activeSuggestion = ref(-1);
const searchNotice = ref('');
const userHasChosenSymbol = ref(false);
let selectionRequest = 0;
let suggestionRequest = 0;
let suggestionTimer = null;
let acceptedSearchText = null;
const years = ref(10);
const showGuide = ref(false);
async function toggleGuide() {
  showGuide.value = !showGuide.value;
  if (!showGuide.value) return;
  await nextTick();
  const guide = pageRoot.value?.querySelector('.guide-box');
  guide?.scrollIntoView({block:'start'});
  guide?.querySelector('button')?.focus({preventScroll:true});
}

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
const memoSymbol = ref('');
const memoQuestion = ref('Give me a plain-English summary of growth, price safety, key risks, and what to watch next.');
const privacyNotice = ref('');

const subTabs = [
  { id: 'plan', label: 'Stock Plan & Next Steps' },
  { id: 'growth', label: 'Growth' },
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
  { rankBy: profile.value.id === 'kite' ? 'invested' : 'market' },
));
const effectiveBudgetInr = computed(() => (
  portfolioSummary.value.totalValue > 0 ? portfolioSummary.value.totalValue : null
));

const equityCash = computed(() => {
  const margins = model.value?.margins || [];
  const equity = margins.find((row) => row.book === 'equity');
  if (!equity || equity.available == null) return null;
  return equity.available;
});

const activeHolding = computed(
  () => {
    const h = matchPortfolioHolding(portfolioSummary.value, selectedSymbol.value);
    const listing = selectedInstrument.value;
    if (listing.exchange && (!h || h.exchange !== listing.exchange)) return null;
    if (h?.isin && listing.isin && h.isin !== listing.isin) return null;
    return h || null;
  },
);
const selectedIdentityConflict = computed(() =>
  !selectedInstrument.value.listingId
    && !(selectedInstrument.value.exchange && selectedInstrument.value.isin)
    && portfolioSummary.value.identityConflicts?.includes(selectedSymbol.value),
);

const isSelectedInTop5 = computed(
  () => topHoldings.value.some((h) => h.symbol === selectedSymbol.value),
);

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
        taxBadge: ['etf','reit'].includes(taxInstrumentFromStock({symbol:holding.symbol,sector:holding.sector,name:holding.name})) ? 'Tax rules unavailable' : lot.acquiredOn ? taxBadgeForLots([lot], new Date().toISOString().slice(0,10), EQUITY_DELIVERY) : 'Holding period unknown',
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



async function loadStandingPeers() {
  const stock = stock10Y.value;
  if (!availability.value.issuer || (stock.listingId ? stock.symbol : normalizeSearchSymbol(stock.symbol)) !== selectedSymbol.value) return;
  await loadPeerStocks([], years.value, stock);
}

async function retrySource(id) {
  if (id === 'standing') await loadStandingPeers();
  if (id === 'outlook') await loadAnalystBrief(selectedSymbol.value, selectedInstrument.value);
  if (id === 'dividend') dividendRevision.value++;
}

async function refreshSelectedStock() {
  const request = selectionRequest;
  // Reload analyst research as well as the stock. Reset/reload of the stock
  // also reruns the listing-scoped dividend watcher; peers are refreshed below.
  const analyst = loadAnalystBrief(selectedSymbol.value, selectedInstrument.value);
  const stock = await loadStock10Y(selectedSymbol.value, years.value, selectedInstrument.value);
  // Do not wait for the analyst provider before discovering peers.
  if (stock && request === selectionRequest) await loadStandingPeers();
  await analyst;
}

const exchangeHistoryStock = computed(() => {
  const stock = stock10Y.value;
  return stock?.exchangeSnapshot
    ? { ...stock.exchangeSnapshot, fundamentals: stock.fundamentals, marketSession: stock.marketSession, currentQuote: stock.currentQuote }
    : stock;
});
const selectedWebQuote = computed(() => currentWebQuote(stock10Y.value, selectedInstrument.value.exchange));
const hasExchangeHistoryCard = computed(() => Boolean(exchangeHistoryStock.value?.coverage && exchangeHistoryStock.value?.found));

const availability = computed(() => analysisAvailability(stock10Y.value, selectedInstrument.value, selectedIdentityConflict.value));
const historyOnly = computed(() => availability.value.identified && availability.value.restricted);
// Ranking compares company facts, not archival price continuity. Keep it available
// even when the selected venue cannot yet support a price-based trading plan.
const researchStanding = computed(() => {
  if (!historyOnly.value || !availability.value.issuer) return null;
  const ranked = rankStanding({ stock: stock10Y.value, peers: peerStocks.value });
  return { ...ranked, comparisonSector: ranked.sector, rankEligible: ranked.score != null };
});
const financialGrowth = computed(() => availability.value.issuer && stock10Y.value?.symbol === selectedSymbol.value
  ? buildFinancialGrowth({ stock: stock10Y.value, peers: peerStocks.value }) : null);
function planFor(stock, listing, peers, brief, sim = null) {
  const available = analysisAvailability(stock, listing);
  if (!available.identified || available.restricted) return null;
  const h = sim ? sim.holding : matchPortfolioHolding(portfolioSummary.value, listing.symbol);
  const holding = (listing.exchange && listing.exchange !== h?.exchange) ||
    (listing.isin && h?.isin && h.isin !== listing.isin) ? null : h;
  return buildDeepAnalysisPlan({
    stock, holding, peers,
    ...(sim ? { totalPortfolioInr: sim.base, cashAvailableInr: sim.cash } : {
      totalPortfolioInr: effectiveBudgetInr.value, cashAvailableInr: equityCash.value,
    }),
    riskStyle: riskStyle.value,
    scoreRow: stock.exchange === 'BSE' ? null : scoreboard.value?.scores?.find(
      row => String(row.symbol || '').toUpperCase() === listing.symbol) || null,
    regime: scoreboard.value?.regime || null,
    taxLot: null,
    tradebookLots: sim ? [] : lotsForHolding({
      symbol: listing.symbol, holdingQuantity: holding?.quantity, kiteResults: kiteResults.value,
      tradebookLots: Array.isArray(taxLots.value?.lots) ? taxLots.value.lots : null,
      asOf: stock.end_date ? String(stock.end_date).slice(0, 10) : null,
    }),
    kiteResults: sim ? [] : kiteResults.value,
    dailyBreadth: dailyReport.value?.macro ? { vix: dailyReport.value.macro.INDIA_VIX } : null,
    hidePersonalAmounts: valuesHidden.value,
    allowSellBelowAverage: allowSellBelowAverage.value,
    analystBrief: available.issuer ? brief : null,
    snapshotContext: {
      account: sim ? null : userId.value || null, exchange: listing.exchange || null, isin: listing.isin || null,
      holdingsAsOf: sim ? sim.savedAt : brokerSavedAt.value || null,
      cashAsOf: sim ? sim.savedAt : equityCash.value != null ? brokerSavedAt.value || null : null,
    },
  });
}
const stockPlan = computed(() => selectedIdentityConflict.value ? null :
  planFor(stock10Y.value, selectedInstrument.value, peerStocks.value, analystBrief.value));
async function openAnalysis(listing) {
  comparing.value = false;
  await selectStock(listing.symbol, { ...listing, switchToPlan: true });
  await nextTick();
  pageRoot.value?.querySelector('.deep-panel')?.scrollIntoView({block:'start'});
}

const planMatchesSelection = computed(() => {
  const planSymbol = String(stockPlan.value?.symbol || '').toUpperCase();
  return !selectedIdentityConflict.value && Boolean(planSymbol) && planSymbol === selectedSymbol.value;
});

const dividendQuote = ref(null);
const dividendRevision = ref(0);
const dividendListing = computed(() => {
  if (!isAuthenticated.value || !availability.value.issuer || availability.value.inactive) return '';
  return dividendProviderSymbol(stock10Y.value);
});

watch([userId, dividendListing, dividendRevision], async ([, listing], _previous, onCleanup) => {
  dividendQuote.value = null;
  if (!listing) return;
  const request = new AbortController();
  onCleanup(() => request.abort());
  dividendQuote.value = { status: 'loading' };
  try {
    const data = await fetchDividendQuote(listing, { signal: request.signal, exactTrailing: true });
    if (!request.signal.aborted) dividendQuote.value = data?.providerSymbol === listing && data?.dividendBasis === 'TRAILING_365_DAY_EVENTS'
      ? { status: 'ready', data } : { status: 'error' };
  } catch {
    if (!request.signal.aborted) dividendQuote.value = { status: 'error' };
  }
}, { immediate: true });

const forecastQuote = computed(() => {
  const stock = stock10Y.value;
  const instrument = selectedInstrument.value;
  if (selectedIdentityConflict.value || !stock || stock.symbol !== selectedSymbol.value
      || (instrument.exchange && stock.exchange !== instrument.exchange)
      || (instrument.isin && stock.isin !== instrument.isin)
      || (instrument.listingId && String(stock.listingId) !== String(instrument.listingId))) return null;
  return selectedWebQuote.value;
});

const analystTargets = computed(() => ({
  ...analystTargetView({
    symbol: selectedSymbol.value,
    brief: analystBrief.value,
    price: forecastQuote.value?.price ?? null,
    loading: analystBriefLoading.value,
    error: analystBriefError.value,
    overCap: stockPlan.value?.decision?.state === 'OVER_CAP',
    asOf: new Date().toISOString().slice(0, 10),
  }),
  providerExchange: analystBrief.value?.providerExchange || null,
  research: selectedIdentityConflict.value ? null : analystResearchView({
    symbol: selectedSymbol.value,
    companyName: selectedInstrument.value.companyName,
    brief: analystBrief.value,
    asOf: new Date().toISOString(),
  }),
}));

const stockForecast = computed(() => ({
  ...stockForecastView({
    symbol: selectedSymbol.value,
    brief: analystBrief.value,
    price: forecastQuote.value?.price ?? null,
    plan: stockPlan.value,
    loading: analystBriefLoading.value,
    error: analystBriefError.value,
    asOf: new Date().toISOString().slice(0, 10),
  }),
  historical: selectedIdentityConflict.value ? null : historicalOutlook({
    stock: stock10Y.value,
    symbol: selectedSymbol.value,
    exchange: selectedInstrument.value.exchange,
    isin: selectedInstrument.value.isin,
    listingId: selectedInstrument.value.listingId,
  }),
}));

const summary = computed(() => buildAnalysisSummary({
  stock:stock10Y.value, availability:availability.value, plan:stockPlan.value,
  growth:financialGrowth.value, forecast:availability.value.issuer ? stockForecast.value : null,
  peers:researchStanding.value, peerStocks:peerStocks.value, peerState:peerState.value, researchAsOf:new Date().toISOString(), dividend:dividendQuote.value, hidden:valuesHidden.value,
  holding:holdingForAnalysis(stock10Y.value,portfolioSummary.value), portfolio:portfolioSummary.value,
}));

const marketMoodInfo = computed(() => translateMarketRegime(scoreboard.value?.regime?.regime));

const backtestProjection = computed(() => {
  if (observation(backtestResult.value?.tearSheet?.netCagrPct)==null) return null;
  return computeGrowthProjection(
    backtestForm.value.initialCapitalInr,
    backtestResult.value.tearSheet.netCagrPct,
    backtestForm.value.years,
  );
});

watch(searchQuery, (raw) => {
  const query = String(raw || '').trim();
  const request = ++suggestionRequest;
  clearTimeout(suggestionTimer);
  activeSuggestion.value = -1;
  searchSuggestions.value = [];
  suggestionsOpen.value = true;
  suggestionsSearched.value = false;
  suggestionsFailed.value = false;
  suggestionsLoading.value = false;
  const accepted = acceptedSearchText === query;
  acceptedSearchText = null;
  if (accepted || query.length < 3 || !isAuthenticated.value) return;
  suggestionsLoading.value = true;
  suggestionTimer = setTimeout(async () => {
    try {
      const result = await resolveSymbol(query);
      if (request !== suggestionRequest || query !== searchQuery.value.trim()) return;
      searchSuggestions.value = Array.isArray(result?.matches) ? result.matches : [];
      suggestionsSearched.value = true;
    } catch {
      if (request === suggestionRequest) {
        searchSuggestions.value = [];
        suggestionsSearched.value = true;
        suggestionsFailed.value = true;
      }
    } finally {
      if (request === suggestionRequest) suggestionsLoading.value = false;
    }
  }, 220);
});

const quickQuestions = computed(() => [
  `How has ${selectedSymbol.value} performed over the last 10 years, and how big were its worst drops?`,
  'Which fast-growing Indian companies have strong profits and low debt?',
  'Is today’s overall market mood healthy for buying or should I go slow?',
]);

function fmtPct(v, digits = 1) {
  const n = observation(v);
  if (n == null) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

function fmtNum(v, digits = 1) {
  const n = observation(v);
  if (n == null) return '—';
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
  const n = observation(de);
  if (n == null || n < 0) return '—';
  if (n <= 0.3) return `Very low (${n.toFixed(2)})`;
  if (n <= 0.8) return `Comfortable (${n.toFixed(2)})`;
  if (n <= 1.5) return `Moderate (${n.toFixed(2)})`;
  return `High (${n.toFixed(2)})`;
}

function describeFearIndex(vix) {
  const n = observation(vix);
  if (n == null || n < 0) return '—';
  if (n < 15) return `${n.toFixed(1)} (Calm)`;
  if (n < 22) return `${n.toFixed(1)} (Watchful)`;
  return `${n.toFixed(1)} (Nervous)`;
}

function describeConsistency(sharpe, dsr) {
  const s = observation(sharpe);
  const d = observation(dsr);
  if (s == null) return '—';
  if (s >= 1.0 && (!Number.isFinite(d) || d >= 0.7)) return 'Strong & consistent';
  if (s >= 0.5) return 'Steady vs safe deposit';
  if (s >= 0.1) return 'Modest vs safe deposit';
  return 'Weak vs safe deposit';
}

function promptSignIn() {
  openLoginPopup('Sign in to get your step-by-step stock strategy in Deep Analysis.');
}

async function selectStock(rawSymbol, { companyName = '', exchange = '', series = '', isin = '', listingId = null, markUserChoice = true, switchToPlan = false } = {}) {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  const sym = listingId ? rawSymbol : normalizeSearchSymbol(rawSymbol);
  if (!sym) return;
  const request = ++selectionRequest;
  clearStockSelection();
  if (markUserChoice) {
    userHasChosenSymbol.value = true;
    if (searchQuery.value !== sym) acceptSearchText(sym);
    toolsOpen.value = false;
  }
  searchNotice.value = '';
  const holding = portfolioSummary.value.bySymbol[sym];
  selectedInstrument.value = {
    symbol: sym, listingId, series,
    companyName: companyName === sym ? '' : companyName,
    exchange: exchange || holding?.exchange || '',
    isin: isin || holding?.isin || '',
  };
  memoSymbol.value = sym;
  pickMatches.value = [];
  if (switchToPlan) activeTab.value = 'plan';
  if (!listingId && !(selectedInstrument.value.exchange && selectedInstrument.value.isin)
      && portfolioSummary.value.identityConflicts?.includes(sym)) {
    searchNotice.value = `Conflicting listings for ${sym}. Verify the instrument in your broker account.`;
    return;
  }
  if (['plan', 'growth'].includes(activeTab.value)) {
    await loadStock10Y(sym, years.value, selectedInstrument.value);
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
    if (result.kind === 'conflict') {
      searchNotice.value = 'Multiple holdings match. Search by ISIN or exchange code.';
      return;
    }
    const sym = result.symbol;
    if (!sym) return;
    acceptSearchText(sym);
    await selectStock(sym, { ...result.matches?.[0], companyName: result.companyName, switchToPlan: activeTab.value !== 'growth' });
  } catch (err) {
    if (request !== selectionRequest) return;
    if (err?.status === 401 || err?.status === 403) {
      promptSignIn();
      return;
    }
    searchNotice.value = err?.message || 'Search text must be 1 to 80 characters.';
  }
}

function acceptSearchText(symbol) {
  ++suggestionRequest;
  clearTimeout(suggestionTimer);
  acceptedSearchText = searchQuery.value !== symbol ? symbol : null;
  searchQuery.value = symbol;
  searchSuggestions.value = [];
  suggestionsSearched.value = false;
  suggestionsLoading.value = false;
  activeSuggestion.value = -1;
}

async function chooseResolvedMatch(match) {
  if (!match?.symbol) return;
  const sameTicker = [...pickMatches.value, ...searchSuggestions.value].filter(candidate =>
    normalizeSearchSymbol(candidate.symbol) === normalizeSearchSymbol(match.symbol),
  );
  if (!match.listingId && sameTicker.some(candidate => !match.isin || candidate.isin !== match.isin) && sameTicker.length > 1) {
    searchNotice.value = 'These listings share a ticker. Venue-specific price history is unavailable, so their plans are withheld.';
    return;
  }
  acceptSearchText(match.symbol);
  pickMatches.value = [];
  await selectStock(match.symbol, { ...match, switchToPlan: activeTab.value !== 'growth' });
}

function onSuggestionKeydown(event) {
  if (event.key === 'Escape') {
    searchSuggestions.value = [];
    activeSuggestion.value = -1;
    return;
  }
  if (!searchSuggestions.value.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    activeSuggestion.value = activeSuggestion.value < 0
      ? (direction > 0 ? 0 : searchSuggestions.value.length - 1)
      : (activeSuggestion.value + direction + searchSuggestions.value.length) % searchSuggestions.value.length;
  } else if (event.key === 'Enter' && activeSuggestion.value >= 0) {
    event.preventDefault();
    chooseResolvedMatch(searchSuggestions.value[activeSuggestion.value]);
  }
}

async function onYearsChange(nextYears) {
  years.value = nextYears;
  const request = selectionRequest;
  await loadStock10Y(selectedSymbol.value, years.value, selectedInstrument.value);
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

function onTabKeydown(event) {
  if (event.target.getAttribute('role') !== 'tab' || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll('[role=tab]')).filter(tab=>tab.getClientRects().length);
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : (index+(event.key === 'ArrowRight' ? 1 : tabs.length-1))%tabs.length;
  tabs[next]?.click();
}

async function onTabSelect(id) {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  const changed = activeTab.value !== id;
  activeTab.value = id;
  toolsOpen.value = false;
  if (!changed && id === 'plan') analysisSummaryRef.value?.resetOverview();
  await nextTick();
  // Re-selecting the active tab also returns to the top of that view.
  pageRoot.value?.querySelector('.deep-panel')?.scrollIntoView({block:'start'});
  sectionNav.value?.querySelector('[aria-selected=true]')?.focus({preventScroll:true});
  if (selectedSymbol.value && ['plan', 'growth'].includes(id) && (!stock10Y.value || stock10Y.value.symbol !== selectedSymbol.value)) {
    const request = selectionRequest;
    await loadStock10Y(selectedSymbol.value, years.value, selectedInstrument.value);
    if (request === selectionRequest) await loadStandingPeers();
  } else if (id === 'portfolio') {
    await Promise.all([compact.value ? loadPortfolioForecast(model.value?.holdings || []) : null, loadSectors()]);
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
  if (!window.confirm('Permanently delete all saved broker snapshots and encryption keys? This cannot be undone.')) return;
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
  const requested = typeof route.query.symbol === "string" ? route.query.symbol : "";
  if (requested && !userHasChosenSymbol.value) await selectRouteStock();
  const preferred =
    topHoldings.value[0]?.symbol
    || selectedSymbol.value;
  await Promise.all([
    userHasChosenSymbol.value || !preferred || preferred === selectedSymbol.value ? null : selectStock(preferred, { markUserChoice: false }),
    loadStrategyContext(),
  ]);
}

async function selectRouteStock() {
  const symbol = typeof route.query.symbol === 'string' ? route.query.symbol : '';
  if (!symbol || !isAuthenticated.value) return;
  const exchange = typeof route.query.exchange === 'string' ? route.query.exchange : '';
  const isin = typeof route.query.isin === 'string' ? route.query.isin : '';
  userHasChosenSymbol.value = true;
  acceptSearchText(symbol);
  if (['NSE', 'BSE'].includes(exchange)) {
    await selectStock(symbol, { exchange, isin, switchToPlan: true });
  } else {
    await onSearchSubmit();
  }
}

watch(() => [route.query.symbol, route.query.exchange, route.query.isin].join('|'), selectRouteStock);

let quoteTimer;
function refreshVisibleQuote() {
  if (isAuthenticated.value && !document.hidden && !loading.value && activeTab.value === 'plan') {
    refreshCurrentQuote();
  }
}
function closeSuggestionsOnOutsidePointer(event) {
  if (!deepSearchFieldWrap.value?.contains(event.target)) suggestionsOpen.value = false;
}
onMounted(() => {
  initializeWhenSignedIn();
  quoteTimer = window.setInterval(refreshVisibleQuote, 60_000);
  document.addEventListener('visibilitychange', refreshVisibleQuote);
  document.addEventListener('pointerdown', closeSuggestionsOnOutsidePointer);
});
onUnmounted(() => {
  window.clearInterval(quoteTimer);
  document.removeEventListener('visibilitychange', refreshVisibleQuote);
  document.removeEventListener('pointerdown', closeSuggestionsOnOutsidePointer);
});

watch(userId, () => {
  comparing.value = comparisonStarted.value = false;
  selectionRequest += 1;
  reset();
  loadAnalystBrief('');
  loadPortfolioForecast([]);
  selectedInstrument.value = { symbol: '', companyName: '', exchange: '', isin: '' };
  memoSymbol.value = '';
  memoQuestion.value = '';
  searchQuery.value = '';
  pickMatches.value = [];
  searchNotice.value = '';
  userHasChosenSymbol.value = false;
  activeTab.value = 'plan';
  if (isAuthenticated.value) initializeWhenSignedIn();
}, { flush: 'sync' });

watch(
  [isAuthenticated, selectedSymbol, selectedInstrument],
  ([signedIn, symbol]) => {
    loadAnalystBrief(signedIn && !selectedIdentityConflict.value ? symbol : '', selectedInstrument.value);
  },
  { immediate: true },
);

watch(selectedInstrument, () => {
  allowSellBelowAverage.value = false;
});

watch(
  [isAuthenticated, () => model.value?.holdings],
  ([signedIn, holdings]) => {
    if (signedIn && (!compact.value || activeTab.value === 'portfolio')) loadPortfolioForecast(holdings || []);
  },
  { immediate: true },
);

watch(
  topHoldings,
  (list) => {
    if (
      isAuthenticated.value
      && !userHasChosenSymbol.value
      && !route.query.symbol
      && list.length
      && list[0].symbol !== selectedSymbol.value
    ) {
      selectStock(list[0].symbol, { markUserChoice: false });
    }
  },
);
</script>

<template>
  <section ref="pageRoot" class="deep-analysis" :class="{compact}" :style="{'--analysis-nav-height': analysisNavHeight + 'px'}" aria-label="Deep Analysis Stock Strategy">
    <header class="deep-analysis__head" :class="{signed:isAuthenticated}">
      <div>
        <h2 class="deep-analysis__title">Deep Analysis</h2>
      </div>
      <PortfolioForecastCard v-if="isAuthenticated && !compact && activeTab !== 'portfolio'" :forecast="portfolioForecast" :loading="portfolioForecastLoading" :hidden="valuesHidden" :pct-label="fmtPct(portfolioForecast.changePct,2)" :current-label="fmtMaskInr(portfolioForecast.currentValue)" :forecast-label="fmtMaskInr(portfolioForecast.forecastValue)"/>
      <button v-if="isAuthenticated" class="btn btn--ghost" :aria-expanded="showGuide" @click="toggleGuide">Help</button>
    </header>

    <EmptyState
      v-if="!isAuthenticated"
      title="Sign in to see your step-by-step stock plan"
      text="Research a stock or review your holdings."
    >
      <button type="button" class="btn btn--primary" @click="promptSignIn">Sign in</button>
    </EmptyState>

    <template v-else>
      <DeepAnalysisGuide v-if="showGuide || !compact" :open="showGuide" @toggle="toggleGuide" />

      <div v-if="comparisonStarted" v-show="comparing" ref="comparisonPanel" class="comparison-panel">
      <StockComparison :key="userId" @ready="scrollToComparison"
        v-model:risk-style="riskStyle" :initial="selectedInstrument" :holdings="Object.values(portfolioSummary.bySymbol)" :portfolio="portfolioSummary"
        :years="years" :saved-at="brokerSavedAt" :base="effectiveBudgetInr" :cash="equityCash" :profile="riskStyle" :conflict="!!portfolioSummary.identityConflicts?.length" :plan-for="planFor" :hidden-values="valuesHidden"
        @back="closeComparison" @analyse="openAnalysis" />
      </div>
      <div v-show="!comparing" style="display:contents">
      <!-- Stock Selector: Top 5 User Holdings + Search Any NSE/BSE Stock -->
      <section ref="stockSelector" class="deep-card deep-focus" aria-label="Choose a stock to analyze">
        <div v-if="topHoldings.length" class="deep-focus__top">
          <span class="top-holdings__label">{{ profile.id === 'kite' ? 'Top 5 by invested amount' : 'Top 5 by market value' }}</span>
          <div class="top-holdings" role="list" :aria-label="profile.id === 'kite' ? 'Top 5 portfolio holdings by invested amount' : 'Top 5 portfolio holdings by current market value'">
            <div v-for="holding in topHoldings" :key="[holding.symbol, holding.exchange, holding.isin].join(':')" role="listitem">
              <button
                type="button"
                class="holding-pill"
                :class="{ 'holding-pill--active': selectedSymbol === holding.symbol &&
                  (!selectedInstrument.exchange || selectedInstrument.exchange === holding.exchange) }"
                :aria-current="selectedSymbol === holding.symbol &&
                  (!selectedInstrument.exchange || selectedInstrument.exchange === holding.exchange) ? 'true' : undefined"
                :title="profile.id === 'kite' ? 'Invested: ' + fmtPrivatePrice(holding.investedValue) : undefined"
                @click="selectStock(holding.symbol, { exchange: holding.exchange, isin: holding.isin, switchToPlan: true })"
              >
                <strong class="holding-pill__sym">{{ holding.symbol }}</strong>
                <span v-if="holding.exchange" class="holding-pill__exchange">{{ holding.exchange }}</span>
                <span v-if="!valuesHidden && holding.weightPct != null" class="holding-pill__weight" :title="'Current portfolio weight: ' + holding.weightPct.toFixed(1) + '%'" :aria-label="'Current portfolio weight: ' + holding.weightPct.toFixed(1) + '%'">{{ holding.weightPct.toFixed(1) }}%</span>
              </button>
            </div>
          </div>
        </div>

        <form class="deep-search" @submit.prevent="onSearchSubmit">
          <div ref="deepSearchFieldWrap" class="deep-search__field-wrap">
            <label class="deep-field deep-search__input">
              <span class="search-caption">Search Indian stocks by ticker, company name, ISIN or BSE code</span>
              <input
                v-model="searchQuery"
                type="search"
                :placeholder="narrowSearch ? 'Search stocks' : 'Search stocks, ISIN or BSE code'"
                autocomplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-controls="deep-stock-suggestions"
                :aria-expanded="suggestionsOpen && (searchSuggestions.length > 0 || suggestionsLoading || suggestionsSearched)"
                @focus="suggestionsOpen = true"
                @keydown="onSuggestionKeydown"
              />
            </label>
            <div v-if="suggestionsOpen && searchQuery.trim().length >= 3 && (searchSuggestions.length || suggestionsLoading || suggestionsSearched)" class="deep-pick-list deep-suggestions" id="deep-stock-suggestions" role="listbox" aria-label="Stock suggestions">
              <p v-if="suggestionsLoading" class="deep-pick-list__hint" role="status"><AnalysisStatus status="unknown" label="Searching…"/></p>
              <p v-else-if="suggestionsSearched && !searchSuggestions.length" class="deep-pick-list__hint" role="status"><AnalysisStatus status="unknown" :label="suggestionsFailed ? 'Search is temporarily unavailable. Press Enter to continue.' : 'No matches. Try a ticker or company name.'"/></p>
              <template v-else>
                <p class="deep-pick-list__hint">{{ searchSuggestions.length }} {{ searchSuggestions.length === 1 ? 'match' : 'matches' }}</p>
                <button
                  v-for="(match, index) in searchSuggestions"
                  :key="[match.listingId, match.symbol, match.exchange, match.isin].join(':')"
                  type="button"
                  class="deep-pick-list__row"
                  :class="{ 'deep-pick-list__row--active': activeSuggestion === index }"
                  role="option"
                  :aria-selected="activeSuggestion === index"
                  @mouseenter="activeSuggestion = index"
                  @click="chooseResolvedMatch(match)"
                >
                  <span class="deep-suggestion__title">
                    <strong>{{ match.symbol }}</strong>
                    <span v-if="match.companyName" class="deep-suggestion__company">{{ match.companyName }}</span>
                  </span>
                  <small class="deep-suggestion__meta">{{ [match.exchange, match.series, match.bseCode].filter(Boolean).join(' · ') }}</small>
                </button>
              </template>
            </div>
          </div>
          <button type="submit" class="btn btn--primary" :disabled="loading || !searchQuery.trim()">
            {{ loading ? 'Loading…' : compact ? 'Analyze' : 'Analyze Stock' }}
          </button>
          <button v-if="comparisonEnabled" ref="compareEntry" type="button" class="btn compare-entry" aria-label="Compare stocks"
            title="Compare stocks" @click="startComparison">
            <Columns2 :size="17" aria-hidden="true" /><span>Compare stocks</span>
          </button>
        </form>

        <p v-if="searchNotice" class="account-notice form-error" role="alert"><AnalysisStatus status="unknown" :label="searchNotice"/></p>

        <div v-if="pickMatches.length" class="deep-pick-list" role="listbox" aria-label="Matching stocks">
          <p class="deep-pick-list__hint">More than one stock matches. Pick the company you meant.</p>
          <button
            v-for="match in pickMatches"
            :key="[match.listingId, match.symbol, match.exchange, match.isin].join(':')"
            type="button"
            class="deep-pick-list__row"
            role="option"
            @click="chooseResolvedMatch(match)"
          >
            <span class="deep-suggestion__title">
              <strong>{{ match.symbol }}</strong>
              <span v-if="match.companyName" class="deep-suggestion__company">{{ match.companyName }}</span>
            </span>
            <small v-if="match.exchange || match.series || match.bseCode || match.isin" class="deep-suggestion__meta">
              {{ [match.exchange, match.series, match.bseCode, match.isin].filter(Boolean).join(' · ') }}
            </small>
          </button>
        </div>

        <p v-else-if="resolvedCompanyName && !(stock10Y?.found && (stock10Y?.coverage || stock10Y?.exchangeSnapshot))" class="deep-resolved-name" role="status">
          {{ selectedSymbol }} · {{ resolvedCompanyName }}
        </p>

        <div v-if="activeHolding && !compact" class="portfolio-match-bar" role="status">
          <div class="portfolio-match-bar__head">
            <AnalysisStatus status="info" label="In your portfolio"/>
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
              Broker snapshot value: <strong>{{ fmtMaskInr(activeHolding.value) }}</strong>
              <template v-if="!valuesHidden && activeHolding.weightPct != null"> ({{ activeHolding.weightPct.toFixed(1) }}%)</template>
            </span>
            <span v-if="activeHolding.averagePrice != null">
              Avg buy: <strong>{{ fmtPrivatePrice(activeHolding.averagePrice) }}</strong>
            </span>
            <span v-if="activeHolding.price != null">
              Broker snapshot price:
              <strong>{{ formatPricePlain(activeHolding.price) }}</strong>
            </span>
            <span v-if="activeHolding.pnl != null" :data-da-status="valuesHidden?'unknown':observedDirection(activeHolding.pnl)" class="semantic-text">
              Broker snapshot P&amp;L: {{ valuesHidden ? '₹••••' : `${activeHolding.pnl >= 0 ? '+' : '−'}${formatInrPlain(Math.abs(activeHolding.pnl))}` }}
              <template v-if="!valuesHidden && activeHolding.profitLossPct != null">
                ({{ activeHolding.profitLossPct >= 0 ? '+' : '' }}{{ activeHolding.profitLossPct }}%)
              </template>
            </span>
          </div>
        </div>
        <p v-if="!compact && stock10Y?.marketSession && !selectedIdentityConflict && !hasExchangeHistoryCard" class="deep-resolved-name" role="status">
          <template v-if="selectedWebQuote">
            Current price: <strong>{{ formatPricePlain(selectedWebQuote.price) }}</strong>
            · {{ selectedWebQuote.exchange }} · {{ selectedWebQuote.source }}
            · {{ new Date(selectedWebQuote.tradedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) }} IST
          </template>
          <template v-else>Current web price unavailable. Historical prices are not used as a substitute.</template>
        </p>
        <ExchangeHistory v-if="!compact" :stock="exchangeHistoryStock" :years="years" @years="onYearsChange" />
      </section>

      <!-- 5 Plain-English Workspace Tabs -->
      <div ref="sectionNav" class="workspace-nav">
      <div class="workspace-context"><strong>{{ selectedSymbol || 'Stock analysis' }}<span v-if="selectedInstrument.exchange"> · {{ selectedInstrument.exchange }}</span></strong><button type="button" class="change-stock" @click="goToSelector()"><Search :size="15" aria-hidden="true"/> Change stock</button></div>
      <nav class="deep-tabs" role="tablist" aria-label="Deep Analysis sections" @keydown="onTabKeydown">
        <button
          v-for="(tab,index) in subTabs"
          :class="{ 'deep-tab--active':activeTab===tab.id, 'tool-tab': index>1 && !toolsOpen && activeTab!==tab.id }"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :id="'deep-tab-'+tab.id"
          :aria-controls="'deep-panel-'+tab.id"
          :tabindex="activeTab===tab.id ? 0 : -1"
          class="deep-tab"
          @click="onTabSelect(tab.id)"
        >
          {{ compact && tab.id === 'plan' ? 'Stock plan' : tab.label }}
        </button>
        <button type="button" class="deep-tab tools-toggle" :aria-expanded="showGuide" @click="toggleGuide">Help</button>
        <button type="button" class="deep-tab tools-toggle"  :aria-expanded="toolsOpen" @click="toolsOpen=!toolsOpen">Tools {{ toolsOpen ? '−' : '+' }}</button>
      </nav>
      </div>

      <p v-if="error" class="account-notice form-error" role="alert"><AnalysisStatus status="unknown" :label="error"/></p>
      <p v-if="privacyNotice" class="account-notice" role="status">{{ privacyNotice }}</p>

      <!-- TAB 1: Stock Plan & Next Steps -->
      <div v-if="activeTab === 'plan'" class="deep-panel" id="deep-panel-plan" role="tabpanel" aria-labelledby="deep-tab-plan">
        <p v-if="selectedIdentityConflict" class="account-notice" role="status">
          Conflicting listings for {{ selectedSymbol }}. Verify the instrument in your broker account.
        </p>
        <AnalysisSummary v-else-if="compact && summary" ref="analysisSummaryRef" :key="[selectedSymbol,selectedInstrument.listingId,selectedInstrument.exchange].join('-')"
          :summary="summary" :stock="stock10Y" :plan="stockPlan" :quote="availability.quote" :growth="financialGrowth"
          :hidden="valuesHidden" :forecast="stockForecast" :targets="analystTargets" :dividend="dividendQuote"
          :years="years" :risk-style="riskStyle" @growth="onTabSelect('growth')" @retry-source="retrySource" @refresh="refreshSelectedStock">
          <template #holding><small v-if="activeHolding">Held · {{ fmtPrivateQuantity(activeHolding.quantity) }} shares · Avg {{ fmtPrivatePrice(activeHolding.averagePrice) }}</small></template>
          <template #plan>
        <StockActionPlan
          v-if="planMatchesSelection && !stockPlan.isSampleData" compact
          :plan="stockPlan"
          :financial-growth="financialGrowth"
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
          </template>
          <template #history>
            <ExchangeHistory :stock="exchangeHistoryStock" :years="years" @years="onYearsChange"/>
          </template>
          <template #settings>
            <label>Price history period
              <select :value="years" @change="onYearsChange(Number($event.target.value))">
                <option v-for="n in [1,3,5,10,15,20]" :key="n" :value="n">{{ n }}Y</option>
              </select>
            </label>
            <label>Risk style
              <select :value="riskStyle" @change="onRiskStyleChange($event.target.value)">
                <option value="careful">Careful</option><option value="balanced">Balanced</option><option value="growth">Growth</option>
              </select>
            </label>
            <p role="status">Price returns and drawdown use {{ stockPlan?.historyLabel || availability.history }}. Financial periods stay fixed.</p>
          </template>
        </AnalysisSummary>
        <p v-else-if="stock10Y?.found && !availability.identified" role="alert">Select a matching exchange and series to continue.</p>
        <p v-else-if="stock10Y && !stock10Y.found" class="account-notice" role="status">
          {{ stock10Y.message || `We could not find price history for ${selectedSymbol}. Double-check the NSE/BSE symbol and try again.` }}
        </p>
        <section v-else-if="historyOnly" class="deep-card" aria-label="Company research">
          <h3>Standing vs Same Business Type</h3>
          <p v-if="researchStanding">{{ researchStanding.statusLabel }}</p>
          <StandingPeerComparison v-if="researchStanding" :check="researchStanding" :values-hidden="valuesHidden" />
          <p class="deep-disclosure">Price-based trading levels are unavailable for this listing. Company comparisons use available reported financial data.</p>
        </section>
        <p v-else-if="stock10Y && stock10Y.found && !stockPlan && !loading" class="account-notice" role="status">
          A stock plan is not available for {{ selectedSymbol }} yet. Try again in a few minutes.
        </p>

        <div v-else-if="!planMatchesSelection && (loading || stockPlan)" class="deep-card">
          <p class="deep-disclosure">Loading market data for {{ selectedSymbol }}…</p>
        </div>

        <StockActionPlan
          v-else-if="planMatchesSelection"
          :analysis-summary="summary"
          :plan="stockPlan"
          :financial-growth="financialGrowth"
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
          v-if="!loading && !historyOnly && !planMatchesSelection && !stock10Y?.message && !searchNotice && (stock10Y || error)"
          type="button"
          class="btn btn--ghost"
          @click="refreshSelectedStock"
        >
          Retry stock data
        </button>
      </div>

      <div v-else-if="activeTab === 'growth'" class="deep-panel" id="deep-panel-growth" role="tabpanel" aria-labelledby="deep-tab-growth">
        <button class="btn btn--ghost" @click="onTabSelect('plan')">Back to stock plan</button>
        <FinancialGrowthCard v-if="financialGrowth" :growth="financialGrowth" />
        <p v-else class="account-notice" role="status">{{ loading ? 'Loading financial growth data…' : 'Financial growth data is unavailable for the selected listing.' }}</p>
      </div>

      <!-- TAB: Portfolio -->
      <div v-else-if="activeTab === 'portfolio'" class="deep-panel" id="deep-panel-portfolio" role="tabpanel" aria-labelledby="deep-tab-portfolio">
        <PortfolioForecastCard aria-label="Portfolio 1Y forecast" show-unavailable :forecast="portfolioForecast" :loading="portfolioForecastLoading" :hidden="valuesHidden" :pct-label="fmtPct(portfolioForecast.changePct,2)" :current-label="fmtMaskInr(portfolioForecast.currentValue)" :forecast-label="fmtMaskInr(portfolioForecast.forecastValue)"/>
        <p v-if="sectorAgg?.status === 'unavailable'" role="status"><AnalysisStatus status="unknown" :label="sectorAgg.message || 'Sector data unavailable'"/></p>
        <p v-else class="deep-disclosure">{{ sectorAverageText({ stock_count: 0 }) === 'Not available' ? 'An average is shown only when at least 3 stocks were checked.' : '' }}</p>
        <p v-if="sectorAgg?.buckets">{{ sectorAgg.buckets.length }} sector groups available for comparison.</p>
        <details :open="!compact" v-if="sectorAgg?.buckets?.length"><summary>View sector contributors</summary>
        <SectorPerformanceTable
          v-if="sectorAgg?.status !== 'unavailable'"
          :sector-agg="sectorAgg"
          @select-stock="selectStock($event, { markUserChoice: true, switchToPlan: true })"
        />
        <DisclosureEnd/>
          </details>
      </div>

      <!-- TAB 2: Find Strong Stocks -->
      <div v-else-if="activeTab === 'screener'" class="deep-panel" id="deep-panel-screener" role="tabpanel" aria-labelledby="deep-tab-screener">
        <section class="deep-card">
          <div>
            <h3>Find Strong, Growing Indian Companies</h3>
            <p class="deep-disclosure">
              Choose a preset or edit the filters. Open a company to review its evidence.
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
                    <td data-label="Overall rating"><AnalysisStatus :status="ratingStatus(row.overallRating)" :label="row.overallRating+' / 100'"/></td>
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
          <p v-if="screenerResult.status === 'unavailable'" role="status"><AnalysisStatus status="unknown" :label="screenerResult.disclosure || 'Screener unavailable'"/></p>
          <template v-else>
          <p class="deep-disclosure">
            {{ screenerResult.results?.length || 0 }} matches · {{ screenerResult.results?.length ? 'Review matches' : 'Relax filters' }}. Green filter metrics meet the submitted filter; amber metrics do not. This does not establish investment quality.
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
                  <td data-label="Yearly Sales (₹ Cr)"><AnalysisStatus :status="filterStatus(row.ttm_revenue_cr,screenerResult.appliedCriteria?.minTtmRevenueCr)" :label="observation(row.ttm_revenue_cr)==null?'Unavailable':'₹'+fmtNum(row.ttm_revenue_cr,0)+' Cr'"/></td>
                  <td data-label="Sales Growth / Yr"><AnalysisStatus :status="filterStatus(row.revenue_yoy_pct,screenerResult.appliedCriteria?.minRevenueGrowthPct)" :label="fmtPct(row.revenue_yoy_pct)"/></td>
                  <td data-label="Profit Strength"><AnalysisStatus :status="filterStatus(row.roe_pct,screenerResult.appliedCriteria?.minRoePct)" :label="observation(row.roe_pct)==null?'Unavailable':fmtNum(row.roe_pct,1)+'%'"/></td>
                  <td data-label="Core Profit Margin"><AnalysisStatus :status="observedDirection(row.opm_pct)" :label="observation(row.opm_pct)==null?'Unavailable':fmtNum(row.opm_pct,1)+'%'"/></td>
                  <td data-label="Debt Level"><AnalysisStatus :status="filterStatus(row.debt_to_equity,screenerResult.appliedCriteria?.maxDebtToEquity,'max')" :label="describeDebt(row.debt_to_equity)"/></td>
                  <td data-label="Founders’ Stake"><AnalysisStatus :status="observedInfo(row.promoter_holding_pct,{min:0,max:100})" :label="observation(row.promoter_holding_pct)==null?'Unavailable':fmtNum(row.promoter_holding_pct,1)+'%'"/></td>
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
      <div v-else-if="activeTab === 'assistant'" class="deep-panel" id="deep-panel-assistant" role="tabpanel" aria-labelledby="deep-tab-assistant">
        <!-- Market Mood Overview -->
        <section v-if="dailyReport || scoreboard" class="deep-card">
          <div class="mood-head">
            <div>
              <h3>Market mood · {{ dailyReport?.asOf || dailyReport?.as_of_date || dailyReport?.breadth?.as_of_date || 'Date unavailable' }}</h3>
              <p v-if="dailyReport?.status === 'unavailable'" role="status">{{ dailyReport.message }}</p>
              <p v-else class="deep-disclosure">{{ regimeStatus(scoreboard?.regime?.regime)==='unknown'?'Market regime is unavailable. Review reported drivers separately.':marketMoodInfo.shortNote }}</p>
            </div>
            <AnalysisStatus :status="dailyReport?.status==='unavailable'?'unknown':regimeStatus(scoreboard?.regime?.regime)" :label="dailyReport?.status==='unavailable'||regimeStatus(scoreboard?.regime?.regime)==='unknown'?'Market mood unavailable':marketMoodInfo.label"/>
          </div>

          <details v-if="dailyReport && dailyReport.status !== 'unavailable'">
          <summary>See drivers</summary>
          <div class="deep-metrics">
            <article class="metric-card">
              <span>Stocks Up vs Down Today</span>
              <AnalysisStatus :status="breadthStatus(dailyReport.breadth?.advancers,dailyReport.breadth?.decliners)" :label="breadthStatus(dailyReport.breadth?.advancers,dailyReport.breadth?.decliners)==='unknown'?'Not available':dailyReport.breadth.advancers+' up · '+dailyReport.breadth.decliners+' down'"/>
              <small>More stocks up than down means healthy broad buying.</small>
            </article>
            <article class="metric-card">
              <span>Stocks in a Long-Term Uptrend</span>
              <AnalysisStatus :status="uptrendStatus(dailyReport.breadth?.pct_above_sma200)" :label="observation(dailyReport.breadth?.pct_above_sma200)==null?'Unavailable':fmtNum(dailyReport.breadth?.pct_above_sma200,1)+'%'"/>
              <small>Above 55% is healthy; below 40% means go slow on new buys.</small>
            </article>
            <article class="metric-card">
              <span>Market Fear Level</span>
              <AnalysisStatus :status="fearStatus(dailyReport.macro?.INDIA_VIX)" :label="describeFearIndex(dailyReport.macro?.INDIA_VIX)"/>
              <small>Under 15 is calm; above 22 means expect sharper daily swings.</small>
            </article>
            <article class="metric-card">
              <span>Broad Indian Market Index</span>
              <AnalysisStatus :status="observedInfo(dailyReport.macro?.NIFTY_500_TRI,{min:0})" :label="fmtNum(dailyReport.macro?.NIFTY_500_TRI,0)"/>
              <small>Tracks the top 500 listed Indian companies including dividends.</small>
            </article>
          </div>
          <DisclosureEnd/>
          </details>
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
                <AnalysisStatus :status="ragAnswer.verifiedNumbers===true?'info':'unknown'" :label="ragAnswer.verifiedNumbers===true?'Checked against verified market data':'Not enough verified data for that question'"/>
              </p>
              <p class="memo-body">{{ ragAnswer.answer }}</p>
            </div>
          </section>

          <section class="deep-card">
            <details :open="!compact"><summary>Written stock summary</summary>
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
                    placeholder="Stock symbol"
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
                <AnalysisStatus :status="observation(deepMemo.citationCount)>0?'info':'unknown'" :label="observation(deepMemo.citationCount)>0?'Summary · '+deepMemo.citationCount+' cited data points':'Summary · citation evidence unavailable'"/>
              </p>
              <p class="memo-body"><strong>Bottom Line:</strong> {{ deepMemo.executiveSummary }}</p>
              <ul v-if="deepMemo.factorBreakdown?.length" class="memo-list">
                <li v-for="(item, idx) in deepMemo.factorBreakdown" :key="idx">{{ item }}</li>
              </ul>
              <p v-if="deepMemo.regimeContext" class="memo-sub">
                <strong>Market context:</strong> {{ deepMemo.regimeContext }}
              </p>
              <div v-if="deepMemo.risks?.length" class="memo-risks">
                <AnalysisStatus status="mixed" label="Key risks to keep in mind:"/>
                <ul>
                  <li v-for="(risk, idx) in deepMemo.risks" :key="idx">{{ risk }}</li>
                </ul>
              </div>
            </div>
          <DisclosureEnd/>
          </details></section>
        </div>

        <!-- Top Ranked Stocks Table -->
        <section v-if="scoreboard && scoreboard.scores?.length" class="deep-card">
          <details :open="!compact"><summary>Review ranked stocks</summary>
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
                  <td data-label="Overall Strength"><AnalysisStatus :status="ratingStatus(s.compositeScore)" :label="observation(s.compositeScore)==null?'Unavailable':fmtNum(s.compositeScore,0)+' / 100'"/></td>
                  <td data-label="Suggested Stance">
                    <AnalysisStatus :status="stanceStatus(s.hysteresisState)" :label="stanceStatus(s.hysteresisState)==='unknown'?'Unavailable':translateScoreStance(s.hysteresisState).label"/>
                  </td>
                  <td data-label="Suggested Portfolio Share"><AnalysisStatus :status="observedInfo(s.targetWeight,{min:0,max:1})" :label="observation(s.targetWeight)==null?'Unavailable':fmtNum(s.targetWeight*100,1)+'%'"/></td>
                  <td data-label="Price Trend"><AnalysisStatus :status="factorStatus(s.momentumZ)" :label="observation(s.momentumZ)==null?'Factor evidence needed':translateFactorStrength(s.momentumZ).label"/></td>
                  <td data-label="Business Quality"><AnalysisStatus :status="factorStatus(s.qualityZ)" :label="observation(s.qualityZ)==null?'Factor evidence needed':translateFactorStrength(s.qualityZ).label"/></td>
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
        <DisclosureEnd/>
          </details></section>
      </div>

      <!-- TAB 4: Test a Strategy -->
      <div v-else-if="activeTab === 'backtest'" class="deep-panel" id="deep-panel-backtest" role="tabpanel" aria-labelledby="deep-tab-backtest">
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
          <p v-if="backtestResult.demo" class="deep-disclosure"><AnalysisStatus status="forecast" label="Synthetic · not historical evidence"/> This example uses generated prices and the baseline strategy.</p>
          <p>Net annual return · <AnalysisStatus :status="historicalResultStatus(backtestResult.tearSheet?.netCagrPct,{demo:backtestResult.demo})" :label="fmtPct(backtestResult.tearSheet?.netCagrPct)"/>
            <span v-if="backtestResult.tearSheet?.benchmarkCagrPct != null"> · Benchmark {{ fmtPct(backtestResult.tearSheet.benchmarkCagrPct) }}</span>
          </p>
          <details :open="!compact"><summary>Review assumptions and costs</summary>
          <div class="deep-metrics">
            <article class="metric-card">
              <span>Yearly Return After Tax</span>
              <AnalysisStatus :status="historicalResultStatus(backtestResult.tearSheet?.netCagrPct,{demo:backtestResult.demo})" :label="fmtPct(backtestResult.tearSheet?.netCagrPct)+' / year'"/>
              <small>Real take-home annual pace after costs and taxes.</small>
            </article>
            <article v-if="backtestProjection" class="metric-card">
              <span>{{ formatInrPlain(backtestProjection.startInr) }} Grew To</span>
              <AnalysisStatus status="forecast" :label="formatInrPlain(backtestProjection.endInr)"/>
              <small>Estimated over {{ backtestProjection.years }} years at this pace.</small>
            </article>
            <article class="metric-card">
              <span>Worst Peak-to-Bottom Drop</span>
              <AnalysisStatus :status="historicalResultStatus(backtestResult.tearSheet?.maxDrawdownPct,{drawdown:true,demo:backtestResult.demo})" :label="fmtPct(backtestResult.tearSheet?.maxDrawdownPct)"/>
              <small>Deepest temporary fall you had to stay calm through.</small>
            </article>
            <article class="metric-card">
              <span>Total Fees &amp; Taxes Paid</span>
              <AnalysisStatus :status="observation(backtestResult.totalCostsInr)!=null && observation(backtestResult.totalTaxesInr)!=null?'info':'unknown'" :label="observation(backtestResult.totalCostsInr)!=null && observation(backtestResult.totalTaxesInr)!=null?formatInrPlain(Number(backtestResult.totalCostsInr)+Number(backtestResult.totalTaxesInr)):'Unavailable'"/>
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
          <DisclosureEnd/>
          </details>
        </section>
      </div>

      <!-- TAB 5: Taxes & Privacy -->
      <div v-else-if="activeTab === 'taxes'" class="deep-panel" id="deep-panel-taxes" role="tabpanel" aria-labelledby="deep-tab-taxes">
        <section v-if="taxLots" class="deep-card">
          <details :open="!compact"><summary>Review lots · {{ taxLotRows.length || "Holding period unknown" }}</summary>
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
                  <td data-label="Holding period"><AnalysisStatus :status="taxTimingStatus(lot.taxBadge || lot.holdingPeriod)" :label="lot.holdingPeriod+(lot.taxBadge?' · '+lot.taxBadge:'')"/></td>
                  <td data-label="Tax note">{{ lot.taxNote }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="deep-disclosure">
            Holding period unknown
          </p>
        <DisclosureEnd/>
          </details></section>

        <section class="deep-card">
          <h3>Privacy · <AnalysisStatus :status="valuesHidden?'info':'mixed'" :label="valuesHidden ? 'Values hidden' : 'Values visible'"/></h3>
          <details :open="!compact"><summary>Manage data</summary>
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
            <button type="button" class="btn btn--ghost erase-data" :disabled="loading" @click="onEraseData">
              Delete All My Saved Data
            </button>
          </div>
          <DisclosureEnd/>
          </details>
        </section>

        <section class="deep-card">
          <details :open="!compact"><summary>Past signals</summary>
          <p class="deep-disclosure">
            Recorded previous daily stock strength rankings. A recorded hash alone does not verify integrity.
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
                  <td data-label="Strength Score"><AnalysisStatus :status="ratingStatus(entry.composite_score)" :label="observation(entry.composite_score)==null?'Unavailable':fmtNum(entry.composite_score,0)+' / 100'"/></td>
                  <td data-label="Record Proof"><AnalysisStatus :status="recordStatus(entry.row_hash)" :label="recordStatus(entry.row_hash)==='info'?String(entry.row_hash).slice(0,12)+'… · Hash recorded':'Hash unavailable'"/></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="deep-disclosure">No past signal records published yet.</p>
        <DisclosureEnd/>
          </details></section>
      </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.semantic-text{color:var(--da-signal);font-weight:600}
.erase-data{color:var(--da-critical);border-color:var(--da-critical)}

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

.holding-pill__exchange {
  padding: 0.12rem 0.38rem;
  border-radius: 999px;
  background: var(--canvas);
  color: var(--ink-soft);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.02em;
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
  width: 100%;
  min-width: 0;
}

.deep-search__field-wrap {
  position: relative;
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

.deep-pick-list__row--active,
.deep-pick-list__row:hover,
.deep-pick-list__row:focus-visible {
  border-color: var(--accent, #4f46e5);
  background: color-mix(in srgb, var(--accent, #4f46e5) 8%, var(--surface, white));
  outline: none;
}

.deep-suggestions {
  position: absolute;
  z-index: 20;
  top: calc(100% + 0.35rem);
  left: 0;
  width: min(100%, 34rem);
  max-height: 17rem;
  margin: 0;
  padding: 0.35rem;
  gap: 0.2rem;
  overflow-y: auto;
  border: 1px solid var(--line);
  border-radius: 0.7rem;
  background: var(--surface, white);
  box-shadow: 0 10px 28px rgb(20 35 30 / 16%);
}

.deep-suggestions .deep-pick-list__hint {
  margin: 0;
  padding: 0.35rem 0.55rem;
  font-size: 0.75rem;
}

.deep-suggestions .deep-pick-list__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  overflow: hidden;
  padding: 0.48rem 0.6rem;
  border-color: transparent;
  border-radius: 0.45rem;
  font-size: 0.88rem;
  line-height: 1.25;
}

.deep-suggestions .deep-pick-list__row strong {
  font-size: 0.9rem;
}

.deep-suggestion__title {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  min-width: 0;
  overflow: hidden;
}

.deep-suggestion__title strong {
  flex: none;
}

.deep-suggestion__company {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.deep-suggestions .deep-pick-list__row .deep-suggestion__meta {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 0.12rem;
  font-size: 0.72rem;
}

.deep-suggestions .deep-pick-list__row--active,
.deep-suggestions .deep-pick-list__row:hover,
.deep-suggestions .deep-pick-list__row:focus-visible {
  border-color: var(--accent, #4f46e5);
  background: color-mix(in srgb, var(--accent, #4f46e5) 8%, var(--surface, white));
  outline: none;
}

@media (max-width: 640px) {
  .deep-suggestions {
    width: 100%;
    max-height: 14rem;
  }
}

/* Keep the suggestion panel compact while allowing longer lists to scroll. */
.deep-suggestions {
  overflow-y: auto;
  overscroll-behavior: contain;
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

.compact {gap:8px}
.compact .deep-analysis__head {align-items:center}
.compact .deep-analysis__title{font-size:1.15rem;margin:0}
.compact .deep-focus {padding:0;border:none;background:transparent;gap:6px;min-width:0}
.compact .deep-focus__top{display:flex;flex-direction:row;align-items:center;gap:8px;order:2;min-width:0;font-size:13px}
.top-holdings__label{font-size:12px;color:var(--ink-soft);white-space:nowrap;font-weight:600}
.compact .top-holdings{gap:6px;min-width:0;flex-wrap:wrap}
.compact .holding-pill{padding:5px 10px;gap:6px;font-size:12px}
.compact .holding-pill__weight{font-size:11px}
@media(max-width:540px){.compact .deep-focus__top{align-items:flex-start;flex-direction:column;gap:4px}}
.compact summary{cursor:pointer;width:fit-content;padding:3px}
.compact .deep-focus__header{display:none}
.compact .deep-search{padding:0;border:none;flex-wrap:nowrap;gap:6px}
.compact .deep-search__field-wrap{flex:1 1 auto}
.compact .deep-search input{min-width:0;width:100%}
.compact .search-caption{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.compact .deep-tabs{padding:0;gap:2px}
.compact .deep-tab{font-size:13px;padding:7px 9px}
.compact .deep-panel{min-width:0}
.tools-toggle{display:none}
@media(max-width:900px){
  .tools-toggle{display:block}
  .compact .signed{display:none}
  .tool-tab{display:none}
}
.deep-search .compare-entry {
  display:inline-flex; align-items:center; justify-content:center; gap:7px;
  flex:none; width:auto; white-space:nowrap; color:var(--accent-text);
  border:1px solid color-mix(in srgb,var(--accent) 45%,var(--line));
  background:var(--accent-soft); padding-inline:14px;
}
.deep-search .compare-entry:hover { border-color:var(--accent); background:var(--canvas-lift) }
.compact .deep-search {align-items:stretch}
.compact .deep-search :is(.btn,input) {min-height:42px;height:42px;box-sizing:border-box}
@media(max-width:620px){
  .deep-search .compare-entry span {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  .deep-search .compare-entry {width:42px;padding:0}
  .compact .deep-search .btn--primary {padding-inline:10px;font-size:14px;min-width:0}
}

/* Keep the workspace navigation available without stacking two sticky account menus. */
.workspace-nav{position:sticky;top:var(--header-block,0px);z-index:6;background:var(--canvas,var(--surface));border:1px solid var(--line);border-radius:12px;padding:5px 8px;min-width:0;scroll-margin-top:var(--header-block,0px)}
.workspace-context{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 4px;font-size:13px;min-width:0}
.workspace-context strong{min-width:0;overflow-wrap:anywhere}.workspace-context strong span{color:var(--ink-soft);font-weight:500}
.change-stock{display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;color:var(--accent-text);font:inherit;font-weight:650;min-height:34px;cursor:pointer;white-space:nowrap}
.workspace-nav .deep-tabs{border:0;gap:4px;padding:0}.workspace-nav .deep-tab{min-height:40px;white-space:nowrap}
.deep-focus,.comparison-panel,:deep(.guide-box),:deep(.stock-comparison){scroll-margin-top:calc(var(--header-offset,0px) + 8px)}
.deep-panel{min-width:0;scroll-margin-top:calc(var(--header-offset,0px) + var(--analysis-nav-height,0px) + 8px)}.deep-panel > *{min-width:0;max-width:100%}
.deep-panel :deep(summary), .deep-panel :deep(button), .deep-panel :deep(input), .deep-panel :deep(select){scroll-margin-top:calc(var(--header-offset,0px) + var(--analysis-nav-height,0px) + 8px);scroll-margin-bottom:52px}
.deep-panel :deep(summary){min-height:42px;display:list-item;padding:10px 4px;line-height:1.4}
@media(max-width:900px){.workspace-nav{padding:3px 6px}.workspace-nav .deep-tab{padding:7px 8px;min-height:40px;font-size:12px}.workspace-context{font-size:12px}.workspace-context .change-stock{min-height:36px}.workspace-nav .deep-tabs{gap:3px}.deep-card{padding:12px;min-width:0}.compact .deep-panel{gap:12px}}
@media(max-height:480px){.workspace-nav{position:static}.deep-panel :deep(button){scroll-margin-top:var(--header-offset,0px)}}
</style>
