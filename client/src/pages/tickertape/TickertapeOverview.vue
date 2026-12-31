<script setup>
import { computed, watch } from 'vue';
import { usePortfolioForecast } from '../../composables/usePortfolioForecast.js';
import { ratedCandidates, useRatedCandidates } from '../../composables/useRatedCandidates.js';
import { usePortfolioDirectory, matchDirectoryHolding, sectorExposure } from '../../composables/usePortfolioDirectory.js';
import { knownTaxonomy } from '../../utils/deepAnalysisTaxonomy.js';
import { RouterLink, useRoute } from 'vue-router';
import ConcentrationSummary from '../../components/concentration/ConcentrationSummary.vue';
import PortfolioSummary from '../../components/portfolio/PortfolioSummary.vue';
import {
  fundInsightRows,
  kiteSessionExpired,
  shareInsightRows,
} from '../../composables/usePortfolioInsights.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import LargestHoldings from '../../components/holdings/LargestHoldings.vue';
import { useHoldingsStrategy } from '../../composables/useHoldingsStrategy.js';
import {
  formatChange,
  fundCategory,
  fundOverview,
  sortFunds,
  topHoldings,
} from '../../utils/mcpView.js';
import { overviewPanel, overviewPanels } from '../../utils/overviewPanels.js';

const route = useRoute();
const {
  profile,
  connected,
  ready,
  busy,
  model,
  notice,
  needsReconnect,
  error,
  savedAt,
  connect,
} = useShareMarket();
const { money } = useRupeePrivacy();
const { book, location } = useTickertapeBook();
const panel = computed(() => overviewPanel(route.query, book.value));
const panelLabel = computed(() => (
  overviewPanels(book.value).find((item) => item.id === panel.value)?.label || 'Summary'
));
const shareRows = computed(() => (book.value === 'shares' ? model.value.holdings : []));
const top = computed(() => topHoldings(shareRows.value, 5));
const strategy = useHoldingsStrategy();
const outlook = usePortfolioForecast();
watch(() => [connected.value, panel.value, book.value, shareRows.value], ([isConnected, active, selectedBook, rows]) => {
  if (isConnected && active === 'summary' && selectedBook === 'shares') outlook.load(rows);
  else outlook.load([]);
}, {immediate:true});
const rated = useRatedCandidates(computed(() => connected.value && book.value === 'shares' && panel.value === 'add'), computed(() => shareRows.value.map(row => row.symbol)));
const candidates = computed(() => ratedCandidates(rated.result.value, shareRows.value.map(row => row.symbol)));
const directory = usePortfolioDirectory(shareRows, computed(() => connected.value && book.value === 'shares'));
const fundRows = computed(() => (book.value === 'funds' ? model.value.funds || [] : []));
const topFunds = computed(() => sortFunds(fundRows.value, 'current', 'desc').slice(0, 5));
const fundsOverview = computed(() => fundOverview(fundRows.value, profile.value.title));

const sectors = computed(() => {
  const map = {};
  for (const holding of shareRows.value) {
    const matched = matchDirectoryHolding(holding, directory.directory.value);
    if (knownTaxonomy(matched?.sector)) map[holding.symbol] = matched.sector;
  }
  return map;
});
const exposure = computed(() => sectorExposure(shareRows.value, directory.directory.value));
const margins = computed(() => (book.value === 'shares' ? model.value.margins || [] : []));
const insightHoldings = computed(() => {
  if (book.value === 'funds') return fundInsightRows(fundRows.value);
  return shareInsightRows(shareRows.value).map((row, index) => {
    const sector = matchDirectoryHolding(shareRows.value[index], directory.directory.value)?.sector;
    return { ...row, sectorDirectoryOnly: true, sector: knownTaxonomy(sector) ? sector : '' };
  });
});
const equityCash = computed(() => {
  if (book.value === 'funds') return null;
  const equity = margins.value.find((row) => row.book === 'equity');
  if (!equity || equity.available == null) return null;
  return equity.available;
});
const expired = computed(() => Boolean(needsReconnect.value)
  || kiteSessionExpired(notice.value, error.value));
</script>

<template>
  <section v-if="ready && !connected" class="account-card">
    <h2>Connect</h2>
    <p class="mcp-url">{{ profile.server }}</p>
    <ol class="mcp-steps">
      <li>Sign in to Gyanwire, then choose Connect.</li>
      <li>{{ profile.approve }}</li>
      <li>Come back here. Choose Shares or Mutual funds, then open holdings, news, and learning steps.</li>
    </ol>
    <div class="mcp-actions">
      <button type="button" class="btn btn--primary" :disabled="busy" @click="connect">
        {{ busy ? `Opening ${profile.title}…` : 'Connect' }}
      </button>
    </div>
  </section>

  <section v-else-if="ready && book === 'funds'" :class="panel === 'summary' ? 'account-card account-card--health' : 'account-card'">
    <header v-if="panel !== 'summary'" class="mcp-focus__head">
      <h2>{{ panelLabel }}</h2>
      <RouterLink v-if="panel === 'holdings' && topFunds.length" :to="location({ name: profile.routes.holdings })">All funds</RouterLink>
    </header>

    <template v-if="panel === 'summary'">
      <PortfolioSummary
        :holdings="insightHoldings"
        :cash="null"
        :news="model.news || []"
        :margins="[]"
        :expired="expired"
        :broker="profile.title"
        :synced-at="savedAt"
        :busy="busy"
        @connect="connect"
      />
    </template>

    <template v-else-if="panel === 'holdings'">
      <ol v-if="topFunds.length" class="mcp-fund-list">
        <li v-for="fund in topFunds" :key="fund.id">
          <span class="name">
            {{ fund.name }}
            <span v-if="fundCategory(fund)" class="meta">{{ fundCategory(fund) }}</span>
          </span>
          <span class="num">{{ money(fund.current) }}</span>
          <span class="num">{{ fund.returnPct === '' ? '—' : formatChange(fund.returnPct) }}</span>
        </li>
      </ol>
      <p v-else>No mutual fund has come back yet.</p>
    </template>

    <template v-else>
      <ul v-if="fundsOverview.mix.length" class="mcp-mix">
        <li v-for="row in fundsOverview.mix" :key="row.name">
          <div class="mcp-mix__head">
            <span>{{ row.name }}</span>
            <span>{{ row.share || 'Held' }}</span>
          </div>
          <div v-if="row.share" class="mcp-book__bar" aria-hidden="true">
            <span :style="{ width: row.share }" />
          </div>
          <p>{{ row.names }}</p>
        </li>
      </ul>
      <p v-else>No fund category has come back yet.</p>
    </template>

  </section>

  <section v-else-if="ready" :class="panel === 'summary' ? 'account-card account-card--health' : 'account-card'">
    <header v-if="panel !== 'summary'" class="mcp-focus__head">
      <h2>{{ panelLabel }}</h2>
      <RouterLink v-if="panel === 'holdings' && top.length" :to="location({ name: profile.routes.holdings })">All holdings</RouterLink>
    </header>

    <template v-if="panel === 'summary'">
      <PortfolioSummary
        :holdings="insightHoldings"
        :cash="equityCash"
        :news="model.news || []"
        :margins="margins"
        :expired="expired"
        :broker="profile.title"
        :synced-at="savedAt"
        :busy="busy"
        @connect="connect"
      />
      <section v-if="!expired && shareRows.length" class="account-card">
        <h3>Published analyst outlook</h3>
        <p v-if="outlook.loading.value" role="status">Reading saved targets…</p>
        <template v-else-if="outlook.forecast.value.ready">
          <p><strong>{{ money(outlook.forecast.value.forecastValue) }}</strong> · from {{ money(outlook.forecast.value.currentValue) }}</p>
          <p>{{ outlook.forecast.value.coveredCount }} of {{ outlook.forecast.value.totalCount }} holdings have eligible targets ({{ outlook.forecast.value.coveredWeightPct.toFixed(1) }}% of current value). Other positions are carried forward unchanged.</p>
          <p>Illustrative price-only scenario, before dividends, taxes and fees; not a prediction.</p>
        </template>
        <p v-else>No eligible published target for this portfolio. Undated, stale and low-coverage estimates are excluded.</p>
        <RouterLink :to="location({name:profile.routes.deepAnalysis})">Review the company-level evidence</RouterLink>
      </section>
    </template>

    <template v-else-if="panel === 'holdings'">
      <LargestHoldings
        :ranked="strategy.ranked.value"
        :brief-state="strategy.briefState.value"
        :brief-error="strategy.briefError.value"
        :settings="strategy.settings.value"
        :drawer-open="strategy.drawerOpen.value"
        :active="strategy.active.value"
        :theses="strategy.theses.value"
        @preset="strategy.choosePreset"
        @threshold="strategy.updateThreshold"
        @thesis="strategy.setThesis"
        @select="strategy.select"
        @drawer="strategy.drawerOpen.value = $event"
      />
    </template>

    <template v-else-if="panel === 'concentration'">
      <ConcentrationSummary
        :holdings="shareRows"
        :cash="equityCash"
        :published-sectors="sectors"
        :busy="busy"
        :news-route="profile.routes.news"
      />
    </template>

    <template v-else-if="panel === 'sectors'">
      <p v-if="directory.loading.value" role="status">Mapping portfolio sectors…</p>
      <p v-if="directory.error.value" class="mcp-note">Directory unavailable; sector totals may be incomplete.</p>
      <p v-if="exposure.coverage != null" class="mcp-note">{{ (exposure.coverage * 100).toFixed(1) }}% of priced holdings mapped by market directory.<template v-if="exposure.unpriced"> {{ exposure.unpriced }} holdings lack current values and are excluded.</template></p>
      <ul v-if="exposure.groups.length" class="mcp-mix">
        <li v-for="sector in exposure.groups" :key="sector.name">
          <div class="mcp-mix__head">
            <span>{{ sector.name }}</span>
            <span>{{ (sector.weight * 100).toFixed(1) }}%</span>
          </div>
          <div v-if="sector.weight != null" class="mcp-book__bar" aria-hidden="true">
            <span :style="{ width: (sector.weight * 100) + '%' }" />
          </div>
          <p>{{ sector.names.join(", ") }}</p>

        </li>
      </ul>
      <p v-else-if="directory.loading.value">Checking sectors…</p>
      <p v-else>No holding has a sector yet.</p>
    </template>

    <template v-else>
      <p class="mcp-note">A missing sector is not a buy signal. Only stocks returned by the verified Gyanwire balanced shortlist with both recommendation and Deep Analysis ratings above 70/100 on saved evidence are shown. Existing tickers are excluded. This is a research list, not proof that these sectors improve diversification.</p>
      <p v-if="rated.loading.value" role="status">Checking verified market ratings…</p>
      <p v-else-if="rated.error.value" role="alert">{{ rated.error.value }} <button type="button" @click="rated.load">Retry</button></p>
      <ul v-else-if="candidates.length" class="mcp-mix">
        <li v-for="row in candidates" :key="row.symbol">
          <div class="mcp-mix__head"><strong>{{ row.symbol }} · {{ row.companyName }}</strong><span>Recommendation {{ row.overallRating }}/100 · Deep Analysis {{ row.deepAnalysisRating }}/100</span></div>
          <p>{{ row.sector || 'Sector unavailable' }}<template v-if="row.priceHistoryAsOf"> · Price history through {{ row.priceHistoryAsOf }}</template></p>
          <RouterLink :to="location({name: profile.routes.deepAnalysis, query: {symbol: row.symbol}})">Review in Deep Analysis</RouterLink>
        </li>
      </ul>
      <p v-else>No eligible new stock in the verified shortlist.</p>
    </template>

  </section>
</template>
