<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import EmptyState from '../../components/ui/EmptyState.vue';
import { useAuth } from '../../composables/useAuth.js';
import { useQuantAnalytics } from '../../composables/useQuantAnalytics.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { normalizeSearchSymbol, rankTopHoldings } from '../../utils/deepAnalysisHoldings.js';

const { isAuthenticated, openLoginPopup } = useAuth();
const { profile, model } = useShareMarket();
const {
  config,
  symbols,
  stock10Y,
  sectorAgg,
  screenerResult,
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
  loadStock10Y,
  loadScreener,
  loadDailyAndScoreboard,
  executeBacktest,
  queryRag,
  runDeepMemo,
  loadLedgerAndTaxes,
  saveConsent,
  eraseMyData,
  reset,
} = useQuantAnalytics();

const activeTab = ref('analytics10y');
const selectedSymbol = ref('RELIANCE');
const searchQuery = ref('');
const userHasChosenSymbol = ref(false);
const years = ref(10);

const screenerForm = ref({
  minRevenueGrowthPct: 20,
  minTtmRevenueCr: 100,
  minRoePct: 15,
  maxDebtToEquity: 1.0,
  excludeInorganic: true,
  sortBy: 'revenue_yoy_pct',
  sortDir: 'desc',
});

const backtestForm = ref({
  strategy: 'BASELINE_MOM_QUALITY',
  initialCapitalInr: 1000000,
  rebalanceFrequency: 'MONTHLY',
  targetAnnualVolPct: 15,
  delistingHaircutPct: 60,
  years: 5,
});

const ragQuestion = ref('Which large-cap stocks show >20% organic revenue growth and strong ROE?');
const memoSymbol = ref('RELIANCE');
const memoQuestion = ref('Synthesize 10Y trend, factor quality, regime risks, and valuation discipline.');
const erasureNotice = ref('');

const subTabs = [
  { id: 'analytics10y', label: '10Y Analytics' },
  { id: 'screener', label: 'Screener (>20%)' },
  { id: 'backtest', label: 'Backtest Lab' },
  { id: 'report', label: 'Daily Report & AI Deep Memo' },
  { id: 'ledger', label: 'Ledger, Tax & DPDP' },
];

const topHoldings = computed(() => rankTopHoldings(model.value?.holdings || [], 5));

const allSymbolSuggestions = computed(() => {
  const rankedTop = topHoldings.value.map((h) => h.symbol);
  const allHeld = (model.value?.holdings || [])
    .map((h) => normalizeSearchSymbol(h.symbol))
    .filter(Boolean);
  return [...new Set([...rankedTop, ...allHeld, ...symbols.value])];
});

function fmtPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function fmtNum(v, digits = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-IN', { maximumFractionDigits: digits });
}

function promptSignIn() {
  openLoginPopup('Sign in to analyze stocks in Deep Analysis.');
}

async function selectStock(rawSymbol, { markUserChoice = true } = {}) {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  const sym = normalizeSearchSymbol(rawSymbol);
  if (!sym) return;
  if (markUserChoice) userHasChosenSymbol.value = true;
  selectedSymbol.value = sym;
  memoSymbol.value = sym;
  if (activeTab.value === 'analytics10y') {
    await loadStock10Y(sym, years.value);
  }
}

async function onSearchSubmit() {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  const sym = normalizeSearchSymbol(searchQuery.value);
  if (!sym) return;
  searchQuery.value = sym;
  await selectStock(sym, { markUserChoice: true });
}

async function onTabSelect(id) {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  activeTab.value = id;
  if (id === 'analytics10y' && (!stock10Y.value || stock10Y.value.symbol !== selectedSymbol.value)) {
    await loadStock10Y(selectedSymbol.value, years.value);
  } else if (id === 'screener' && !screenerResult.value) {
    await loadScreener(screenerForm.value);
  } else if (id === 'report' && !dailyReport.value) {
    await loadDailyAndScoreboard();
  } else if (id === 'ledger') {
    await loadLedgerAndTaxes();
  }
}

async function onEraseData() {
  if (!isAuthenticated.value) {
    promptSignIn();
    return;
  }
  const res = await eraseMyData();
  if (res) {
    erasureNotice.value = `DPDP erasure completed: removed ${res.deletedPostgresEvents || 0} capture events and shredded user DEK.`;
    await loadLedgerAndTaxes();
  }
}

async function initializeWhenSignedIn() {
  if (!isAuthenticated.value) {
    reset();
    return;
  }
  await loadBootstrap();
  const preferred =
    topHoldings.value[0]?.symbol
    || allSymbolSuggestions.value[0]
    || selectedSymbol.value;
  selectedSymbol.value = preferred;
  memoSymbol.value = preferred;
  await loadStock10Y(preferred, years.value);
}

onMounted(initializeWhenSignedIn);

watch(isAuthenticated, (signedIn) => {
  if (signedIn) {
    initializeWhenSignedIn();
  } else {
    reset();
  }
});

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
  <section class="deep-analysis" aria-label="Deep Analysis Quant Lakehouse">
    <header class="deep-analysis__head">
      <div>
        <p class="deep-analysis__eyebrow">{{ profile.title }} · DuckDB Analytical Lakehouse</p>
        <h2 class="deep-analysis__title">Deep Analysis</h2>
        <p class="deep-analysis__sub">
          Starts with your top 5 portfolio holdings by value, or search any NSE/BSE stock for 10-year analytics,
          screening, backtesting, and grounded AI deep memos.
        </p>
      </div>
      <div v-if="isAuthenticated && config" class="deep-analysis__badges">
        <span class="deep-badge">Engine: DuckDB Parquet</span>
        <span class="deep-badge">Mode: {{ config.runtimeMode }}</span>
        <span class="deep-badge">AI Model: {{ config.deepAnalysisModel }}</span>
      </div>
    </header>

    <EmptyState
      v-if="!isAuthenticated"
      title="Sign in to use Deep Analysis"
      text="Sign in to your Gyanwire account to analyze your top 5 portfolio holdings, search any NSE/BSE stock for 10-year analytics, run backtests, and generate grounded AI deep memos."
    >
      <button type="button" class="btn btn--primary" @click="promptSignIn">Sign in</button>
    </EmptyState>

    <template v-else>
    <!-- Priority Stock Focus Bar: Top 5 User Holdings first, then Search Any Other Stock -->
    <div class="deep-card deep-focus" aria-label="Top holdings and stock search">
      <div class="deep-focus__top">
        <div class="deep-focus__header">
          <h3>Your Top 5 Holdings</h3>
          <span v-if="topHoldings.length" class="deep-focus__hint">
            Ranked by portfolio value · click any holding to analyze
          </span>
          <span v-else class="deep-focus__hint">
            Connect {{ profile.title }} holdings to auto-prioritize your top 5 stocks
          </span>
        </div>

        <div v-if="topHoldings.length" class="top-holdings" role="list" aria-label="Top 5 portfolio holdings">
          <button
            v-for="holding in topHoldings"
            :key="holding.symbol"
            type="button"
            class="holding-pill"
            :class="{ 'holding-pill--active': selectedSymbol === holding.symbol }"
            @click="selectStock(holding.symbol)"
          >
            <span class="holding-pill__rank">#{{ holding.rank }}</span>
            <strong class="holding-pill__sym">{{ holding.symbol }}</strong>
            <span v-if="holding.weightPct != null" class="holding-pill__weight">
              {{ holding.weightPct.toFixed(1) }}%
            </span>
          </button>
        </div>
      </div>

      <form class="deep-search" @submit.prevent="onSearchSubmit">
        <label class="deep-field deep-search__input">
          <span>Search any other stock (NSE/BSE symbol)</span>
          <input
            v-model="searchQuery"
            type="search"
            list="deep-stock-suggestions"
            placeholder="e.g. SBIN, ITC, TATAMOTORS, ZOMATO…"
            autocomplete="off"
          />
        </label>
        <datalist id="deep-stock-suggestions">
          <option v-for="sym in allSymbolSuggestions" :key="sym" :value="sym" />
        </datalist>
        <button type="submit" class="btn btn--primary" :disabled="loading || !searchQuery.trim()">
          {{ loading ? 'Analyzing…' : 'Search & Analyze' }}
        </button>
      </form>
    </div>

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
    <p v-if="erasureNotice" class="account-notice" role="status">{{ erasureNotice }}</p>

    <!-- UC1 + UC3: 10Y Analytics & Columnar Sector Aggregation -->
    <div v-if="activeTab === 'analytics10y'" class="deep-panel">
      <div class="deep-controls">
        <div class="deep-active-stock">
          <span class="deep-active-stock__label">Analyzing</span>
          <strong>{{ selectedSymbol }}</strong>
          <span v-if="stock10Y?.source === 'DUCKDB_LAKE'" class="deep-badge">DuckDB Lake</span>
          <span v-else-if="stock10Y?.source === 'DUCKDB_YAHOO_CACHE'" class="deep-badge">DuckDB Cached</span>
          <span v-else-if="stock10Y?.source === 'DUCKDB_YAHOO_CACHE_STALE'" class="deep-badge">DuckDB Offline Backup</span>
          <span v-else-if="stock10Y?.source === 'YAHOO_LIVE'" class="deep-badge">Live NSE/BSE</span>
        </div>
        <label class="deep-field">
          <span>Horizon (Years)</span>
          <select v-model.number="years" @change="loadStock10Y(selectedSymbol, years)">
            <option :value="1">1Y</option>
            <option :value="3">3Y</option>
            <option :value="5">5Y</option>
            <option :value="10">10Y</option>
          </select>
        </label>
        <button type="button" class="btn btn--ghost" :disabled="loading" @click="loadStock10Y(selectedSymbol, years)">
          {{ loading ? 'Running…' : 'Refresh' }}
        </button>
      </div>

      <p v-if="stock10Y && !stock10Y.found" class="account-notice" role="status">
        {{ stock10Y.message || `No price history found for ${selectedSymbol}.` }}
      </p>

      <div v-if="stock10Y && stock10Y.found" class="deep-metrics">
        <article class="metric-card">
          <span>Total-Return CAGR</span>
          <strong>{{ fmtPct(stock10Y.cagrPct) }}</strong>
        </article>
        <article class="metric-card">
          <span>Annualized Vol</span>
          <strong>{{ fmtNum(stock10Y.annualizedVolPct) }}%</strong>
        </article>
        <article class="metric-card">
          <span>Max Drawdown</span>
          <strong>{{ fmtPct(stock10Y.maxDrawdownPct) }}</strong>
        </article>
        <article class="metric-card">
          <span>RSI (14)</span>
          <strong>{{ fmtNum(stock10Y.rsi14, 1) }}</strong>
        </article>
        <article class="metric-card">
          <span>SMA 50 / 200</span>
          <strong>₹{{ fmtNum(stock10Y.sma50, 0) }} / ₹{{ fmtNum(stock10Y.sma200, 0) }}</strong>
        </article>
        <article class="metric-card">
          <span>Sharpe (vs 6.5% Rf)</span>
          <strong>{{ fmtNum(stock10Y.sharpeVsRf65) }}</strong>
        </article>
      </div>

      <div v-if="sectorAgg && sectorAgg.buckets?.length" class="deep-card">
        <h3>Sector &amp; Cap-Tier Columnar Aggregation ({{ fmtNum(sectorAgg.totalRowsScanned, 0) }} rows scanned)</h3>
        <div class="deep-table-wrap">
          <table class="deep-table">
            <thead>
              <tr>
                <th>Sector</th>
                <th>Cap Tier</th>
                <th>Stocks</th>
                <th>Avg Return %</th>
                <th>Avg Ann Vol %</th>
                <th>ADV20 (₹ Cr)</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(b, idx) in sectorAgg.buckets" :key="idx">
                <td>{{ b.sector }}</td>
                <td>{{ b.cap_tier }}</td>
                <td>{{ b.stock_count }}</td>
                <td>{{ fmtPct(b.avg_total_return_pct) }}</td>
                <td>{{ fmtNum(b.avg_ann_vol_pct) }}%</td>
                <td>₹{{ fmtNum(b.total_adv20_cr, 1) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- UC2: Screener -->
    <div v-else-if="activeTab === 'screener'" class="deep-panel">
      <form class="deep-controls" @submit.prevent="loadScreener(screenerForm)">
        <label class="deep-field">
          <span>Min Revenue Growth (%)</span>
          <input v-model.number="screenerForm.minRevenueGrowthPct" type="number" step="1" />
        </label>
        <label class="deep-field">
          <span>Min TTM Revenue (₹ Cr)</span>
          <input v-model.number="screenerForm.minTtmRevenueCr" type="number" step="10" />
        </label>
        <label class="deep-field">
          <span>Min ROE (%)</span>
          <input v-model.number="screenerForm.minRoePct" type="number" step="1" />
        </label>
        <label class="deep-field">
          <span>Max Debt / Equity</span>
          <input v-model.number="screenerForm.maxDebtToEquity" type="number" step="0.1" />
        </label>
        <label class="deep-check">
          <input v-model="screenerForm.excludeInorganic" type="checkbox" />
          <span>Exclude inorganic M&amp;A jumps</span>
        </label>
        <button type="submit" class="btn btn--primary" :disabled="loading">
          {{ loading ? 'Screening…' : 'Run Screener' }}
        </button>
      </form>

      <div v-if="screenerResult" class="deep-card">
        <p class="deep-disclosure">{{ screenerResult.disclosure }}</p>
        <div class="deep-table-wrap">
          <table class="deep-table">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Sector</th>
                <th>TTM Rev (₹ Cr)</th>
                <th>Rev YoY %</th>
                <th>ROE %</th>
                <th>OPM %</th>
                <th>D/E</th>
                <th>Promoter %</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in screenerResult.results" :key="row.symbol">
                <td><strong>{{ row.symbol }}</strong></td>
                <td>{{ row.sector }}</td>
                <td>{{ fmtNum(row.ttm_revenue_cr, 0) }}</td>
                <td>{{ fmtPct(row.revenue_yoy_pct) }}</td>
                <td>{{ fmtNum(row.roe_pct, 1) }}%</td>
                <td>{{ fmtNum(row.opm_pct, 1) }}%</td>
                <td>{{ fmtNum(row.debt_to_equity, 2) }}</td>
                <td>{{ fmtNum(row.promoter_holding_pct, 1) }}%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- UC7: Hardened Backtest Lab -->
    <div v-else-if="activeTab === 'backtest'" class="deep-panel">
      <form class="deep-controls" @submit.prevent="executeBacktest(backtestForm)">
        <label class="deep-field">
          <span>Strategy</span>
          <select v-model="backtestForm.strategy">
            <option value="BASELINE_MOM_QUALITY">12-1M Momentum + Quality Baseline</option>
            <option value="MULTI_FACTOR_6PILLAR">6-Pillar Regime-Aware Multi-Factor</option>
          </select>
        </label>
        <label class="deep-field">
          <span>Capital (₹)</span>
          <input v-model.number="backtestForm.initialCapitalInr" type="number" step="100000" min="100000" />
        </label>
        <label class="deep-field">
          <span>Target Vol (%)</span>
          <input v-model.number="backtestForm.targetAnnualVolPct" type="number" step="1" min="5" max="30" />
        </label>
        <label class="deep-field">
          <span>Delisting Haircut (%)</span>
          <select v-model.number="backtestForm.delistingHaircutPct">
            <option :value="30">-30%</option>
            <option :value="60">-60% (Base)</option>
            <option :value="100">-100% (Worst)</option>
          </select>
        </label>
        <button type="submit" class="btn btn--primary" :disabled="loading">
          {{ loading ? 'Simulating…' : 'Run Backtest' }}
        </button>
      </form>

      <div v-if="backtestResult" class="deep-card">
        <h3>Post-Cost &amp; Post-Tax Tear Sheet (T+1 Raw Open · Indian STT/Stamp/LTCG-STCG)</h3>
        <div class="deep-metrics">
          <article class="metric-card">
            <span>Net CAGR (Post-Tax)</span>
            <strong>{{ fmtPct(backtestResult.tearSheet?.netCagrPct) }}</strong>
          </article>
          <article class="metric-card">
            <span>Sharpe (± NW SE)</span>
            <strong>
              {{ fmtNum(backtestResult.tearSheet?.sharpe) }}
              <small>± {{ fmtNum(backtestResult.tearSheet?.sharpeNeweyWestSe) }}</small>
            </strong>
          </article>
          <article class="metric-card">
            <span>Deflated Sharpe (DSR)</span>
            <strong>{{ fmtNum(backtestResult.tearSheet?.deflatedSharpeProb) }}</strong>
          </article>
          <article class="metric-card">
            <span>Max Drawdown</span>
            <strong>{{ fmtPct(backtestResult.tearSheet?.maxDrawdownPct) }}</strong>
          </article>
          <article class="metric-card">
            <span>Total Costs + Taxes</span>
            <strong>₹{{ fmtNum((backtestResult.totalCostsInr || 0) + (backtestResult.totalTaxesInr || 0), 0) }}</strong>
          </article>
          <article class="metric-card">
            <span>Est. Capacity (5% ADV)</span>
            <strong>₹{{ fmtNum(backtestResult.tearSheet?.estimatedCapacityCr, 1) }} Cr</strong>
          </article>
        </div>
        <p class="deep-disclosure">
          Simulated historical performance using effective-dated Indian transaction costs &amp; capital gains tax schedules
          (including 23 Jul 2024 slabs, 31 Jan 2018 grandfathering, Apr–Mar FY exemption, and 4% cess). Past performance is not indicative of future results.
        </p>
      </div>
    </div>

    <!-- UC5 + UC6: Daily Report, Multi-Factor Scoreboard, RAG & High-End Deep Analysis Memo -->
    <div v-else-if="activeTab === 'report'" class="deep-panel">
      <div class="deep-split">
        <div class="deep-card">
          <h3>Grounded Quant RAG (DuckDB Evidence + Verified Numbers)</h3>
          <form class="deep-stack" @submit.prevent="queryRag(ragQuestion, selectedSymbol)">
            <textarea v-model="ragQuestion" rows="2" placeholder="Ask a data-backed question across prices, fundamentals, and news…" />
            <button type="submit" class="btn btn--primary" :disabled="loading">
              {{ loading ? 'Querying…' : 'Ask Quant RAG' }}
            </button>
          </form>
          <div v-if="ragAnswer" class="deep-memo-box">
            <p class="deep-meta">Model: {{ ragAnswer.modelUsed }} · Grounded: {{ ragAnswer.verifiedNumbers ? 'Verified' : 'Refused/Unverified' }}</p>
            <p>{{ ragAnswer.answer }}</p>
          </div>
        </div>

        <div class="deep-card">
          <h3>High-End AI Deep Analysis Memo</h3>
          <form class="deep-stack" @submit.prevent="runDeepMemo(normalizeSearchSymbol(memoSymbol) || selectedSymbol, memoQuestion)">
            <div class="deep-controls">
              <label class="deep-field">
                <span>Stock Symbol</span>
                <input
                  v-model="memoSymbol"
                  type="text"
                  list="deep-stock-suggestions"
                  placeholder="Symbol"
                />
              </label>
              <button type="submit" class="btn btn--primary" :disabled="loading">
                {{ loading ? 'Synthesizing…' : 'Generate Deep Memo' }}
              </button>
            </div>
            <textarea v-model="memoQuestion" rows="2" />
          </form>
          <div v-if="deepMemo" class="deep-memo-box">
            <p class="deep-meta">
              Model: {{ deepMemo.modelUsed }} (effort: {{ deepMemo.reasoningEffort }}) · Citations: {{ deepMemo.citationCount }}
            </p>
            <p><strong>Executive Thesis:</strong> {{ deepMemo.executiveSummary }}</p>
            <p v-if="deepMemo.risks?.length"><strong>Key Risks:</strong> {{ deepMemo.risks.join(' · ') }}</p>
          </div>
        </div>
      </div>

      <div v-if="scoreboard" class="deep-card">
        <h3>Regime State &amp; Multi-Factor Scoreboard ({{ scoreboard.regime?.regime || 'NEUTRAL' }})</h3>
        <div class="deep-table-wrap">
          <table class="deep-table">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Composite Score</th>
                <th>Hysteresis Action</th>
                <th>Target Weight %</th>
                <th>Momentum</th>
                <th>Quality</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in (scoreboard.scores || []).slice(0, 12)" :key="s.symbol">
                <td><strong>{{ s.symbol }}</strong></td>
                <td>{{ fmtNum(s.compositeScore, 1) }}</td>
                <td>{{ s.hysteresisState }}</td>
                <td>{{ fmtNum((s.targetWeight || 0) * 100, 1) }}%</td>
                <td>{{ fmtNum(s.momentumZ, 2) }}</td>
                <td>{{ fmtNum(s.qualityZ, 2) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-if="dailyReport" class="deep-card">
        <h3>Daily Market Breadth ({{ dailyReport.breadth?.as_of_date || dailyReport.requestedDate }})</h3>
        <div class="deep-metrics">
          <article class="metric-card">
            <span>Advancers / Decliners</span>
            <strong>{{ dailyReport.breadth?.advancers ?? 0 }} / {{ dailyReport.breadth?.decliners ?? 0 }}</strong>
          </article>
          <article class="metric-card">
            <span>% Above SMA-200</span>
            <strong>{{ fmtNum(dailyReport.breadth?.pct_above_sma200, 1) }}%</strong>
          </article>
          <article class="metric-card">
            <span>India VIX</span>
            <strong>{{ fmtNum(dailyReport.macro?.INDIA_VIX, 2) }}</strong>
          </article>
          <article class="metric-card">
            <span>NIFTY 500 TRI</span>
            <strong>{{ fmtNum(dailyReport.macro?.NIFTY_500_TRI, 0) }}</strong>
          </article>
        </div>
      </div>
    </div>

    <!-- Signal Ledger, Descriptive Tax-Lot Diagnostics & DPDP Privacy Controls -->
    <div v-else-if="activeTab === 'ledger'" class="deep-panel">
      <div class="deep-card">
        <h3>DPDP Data Consent &amp; Right to Erasure</h3>
        <p class="deep-disclosure">
          Broker holdings captured via Kite / Tickertape MCP are scrubbed of PII, encrypted with a per-user AES-256-GCM key,
          and retained for {{ consent?.retentionMonths || 24 }} months. Erasing shreds your encryption key and rewrites Silver Parquet.
        </p>
        <div class="deep-controls">
          <button
            type="button"
            class="btn btn--primary"
            :disabled="loading"
            @click="saveConsent(true, true)"
          >
            Grant Analytics &amp; AI Memo Consent
          </button>
          <button
            type="button"
            class="btn btn--ghost"
            :disabled="loading"
            @click="saveConsent(false, false)"
          >
            Withdraw Consent
          </button>
          <button type="button" class="btn btn--ghost" :disabled="loading" @click="onEraseData">
            Delete All My Captured Data (DPDP)
          </button>
        </div>
      </div>

      <div v-if="taxLots" class="deep-card">
        <h3>Descriptive FIFO Tax-Lot Diagnostics (Informational)</h3>
        <p class="deep-disclosure">{{ taxLots.disclosure }}</p>
        <div class="deep-table-wrap" v-if="taxLots.lots?.length">
          <table class="deep-table">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Qty</th>
                <th>Holding Days</th>
                <th>Classification</th>
                <th>Days to LTCG</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(lot, i) in taxLots.lots" :key="i">
                <td>{{ lot.symbol }}</td>
                <td>{{ fmtNum(lot.quantity, 2) }}</td>
                <td>{{ lot.holdingDays }}</td>
                <td>{{ lot.taxBucket }}</td>
                <td>{{ lot.daysToLtcg }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="deep-card">
        <h3>Signed Hash-Chained Signal Ledger (WORM-Anchored)</h3>
        <div v-if="ledger.length" class="deep-table-wrap">
          <table class="deep-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Mode</th>
                <th>Symbol</th>
                <th>Score</th>
                <th>Hash Prefix</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="entry in ledger" :key="entry.id || entry.row_hash">
                <td>{{ entry.signal_date }}</td>
                <td>{{ entry.ledger_mode }}</td>
                <td>{{ entry.symbol }}</td>
                <td>{{ fmtNum(entry.composite_score, 1) }}</td>
                <td><code>{{ String(entry.row_hash || '').slice(0, 12) }}…</code></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="deep-disclosure">No published ledger entries yet.</p>
      </div>
    </div>
    </template>
  </section>
</template>

<style scoped>
.deep-analysis {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-width: 0;
}
.deep-analysis__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 1rem;
  align-items: flex-end;
}
.deep-analysis__eyebrow {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  opacity: 0.72;
  margin: 0 0 0.25rem;
}
.deep-analysis__title {
  margin: 0;
  font-size: 1.5rem;
}
.deep-analysis__sub {
  margin: 0.35rem 0 0;
  opacity: 0.8;
  max-width: 68ch;
}
.deep-analysis__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.deep-badge {
  font-size: 0.78rem;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.28));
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
  font-size: 0.82rem;
  opacity: 0.72;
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
  padding: 0.45rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.32));
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.88rem;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease;
}
.holding-pill:hover {
  border-color: var(--accent, #2563eb);
}
.holding-pill--active {
  border-color: var(--accent, #2563eb);
  background: color-mix(in srgb, var(--accent, #2563eb) 14%, transparent);
}
.holding-pill__rank {
  font-size: 0.75rem;
  opacity: 0.72;
}
.holding-pill__weight {
  font-size: 0.78rem;
  opacity: 0.78;
}
.deep-search {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: flex-end;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border, rgba(128, 128, 128, 0.18));
}
.deep-search__input {
  flex: 1 1 260px;
}
.deep-active-stock {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.75rem;
  border-radius: 0.5rem;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
}
.deep-active-stock__label {
  font-size: 0.78rem;
  opacity: 0.72;
}
.deep-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  border-bottom: 1px solid var(--border, rgba(128, 128, 128, 0.22));
  padding-bottom: 0.6rem;
}
.deep-tab {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 0.5rem;
  padding: 0.45rem 0.85rem;
  cursor: pointer;
  color: inherit;
  font: inherit;
}
.deep-tab--active {
  border-color: var(--accent, #2563eb);
  font-weight: 600;
}
.deep-panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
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
  gap: 0.25rem;
  font-size: 0.85rem;
}
.deep-field input,
.deep-field select,
.deep-stack textarea {
  padding: 0.45rem 0.6rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.35));
  background: transparent;
  color: inherit;
  font: inherit;
}
.deep-check {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.88rem;
  padding-bottom: 0.45rem;
}
.deep-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.75rem;
}
.metric-card {
  padding: 0.85rem 1rem;
  border-radius: 0.6rem;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.metric-card span {
  font-size: 0.8rem;
  opacity: 0.72;
}
.metric-card strong {
  font-size: 1.15rem;
}
.deep-card {
  padding: 1rem 1.15rem;
  border-radius: 0.75rem;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.24));
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.deep-card h3 {
  margin: 0;
  font-size: 1rem;
}
.deep-split {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 1rem;
}
.deep-stack {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.deep-memo-box {
  padding: 0.75rem;
  border-radius: 0.5rem;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.22));
  font-size: 0.92rem;
}
.deep-meta {
  font-size: 0.78rem;
  opacity: 0.72;
  margin: 0 0 0.4rem;
}
.deep-disclosure {
  font-size: 0.82rem;
  opacity: 0.75;
  margin: 0;
}
.deep-table-wrap {
  overflow-x: auto;
}
.deep-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
}
.deep-table th,
.deep-table td {
  text-align: left;
  padding: 0.5rem 0.65rem;
  border-bottom: 1px solid var(--border, rgba(128, 128, 128, 0.16));
  white-space: nowrap;
}
</style>
