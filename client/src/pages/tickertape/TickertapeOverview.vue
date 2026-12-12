<script setup>
import { computed } from 'vue';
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
  concentrationNotes,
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
  busy,
  model,
  notice,
  needsReconnect,
  error,
  savedAt,
  connect,
  disconnect,
  refresh,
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
const fundRows = computed(() => (book.value === 'funds' ? model.value.funds || [] : []));
const topFunds = computed(() => sortFunds(fundRows.value, 'current', 'desc').slice(0, 5));
const fundsOverview = computed(() => fundOverview(fundRows.value, profile.value.title));

const sectors = computed(() => {
  const map = {};
  for (const holding of top.value) {
    const sector = strategy.brief.value[holding.symbol]?.sector;
    if (sector) map[holding.symbol] = sector;
  }
  return map;
});
const notes = computed(() => concentrationNotes(shareRows.value, sectors.value, profile.value.title));
const margins = computed(() => (book.value === 'shares' ? model.value.margins || [] : []));
const insightHoldings = computed(() => {
  if (book.value === 'funds') return fundInsightRows(fundRows.value);
  const shares = shareInsightRows(shareRows.value);
  return shares.length ? shares : fundInsightRows(model.value.funds || []);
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
  <section v-if="!connected" class="account-card">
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

  <section v-else-if="book === 'funds'" :class="panel === 'summary' ? 'account-card account-card--health' : 'account-card'">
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
        @refresh="refresh"
        @disconnect="disconnect"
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

    <div v-if="panel !== 'summary'" class="mcp-actions">
      <button type="button" class="btn btn--ghost" :disabled="busy" @click="disconnect">Disconnect</button>
    </div>
  </section>

  <section v-else :class="panel === 'summary' ? 'account-card account-card--health' : 'account-card'">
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
        @refresh="refresh"
        @disconnect="disconnect"
        @connect="connect"
      />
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
        :broker="profile.title"
        :synced-at="savedAt"
        :busy="busy"
        :news-route="profile.routes.news"
        @refresh="refresh"
        @disconnect="disconnect"
      />
    </template>

    <template v-else-if="panel === 'sectors'">
      <ul v-if="notes.held.length" class="mcp-mix">
        <li v-for="sector in notes.held" :key="sector.name">
          <div class="mcp-mix__head">
            <span>{{ sector.name }}</span>
            <span>{{ sector.share || 'Held' }}</span>
          </div>
          <div v-if="sector.share" class="mcp-book__bar" aria-hidden="true">
            <span :style="{ width: sector.share }" />
          </div>
          <p>{{ sector.names }}</p>
          <template v-if="sector.peers.length">
            <p class="mcp-book__kicker">Other large names in this sector</p>
            <ul class="mcp-adds">
              <li v-for="share in sector.peers" :key="share.symbol">
                <span class="mcp-add__symbol">{{ share.symbol }}</span>
                <span>{{ share.name }}</span>
              </li>
            </ul>
          </template>
        </li>
      </ul>
      <p v-else-if="strategy.briefState.value === 'loading'">Checking sectors…</p>
      <p v-else>No holding has a sector yet.</p>
    </template>

    <template v-else>
      <template v-if="notes.open.length">
        <p class="mcp-note">Each sector here is missing from this book. The shares are the largest liquid names in that sector, and none of them are already held. They show what could be added. They are not a rating and not advice.</p>
        <div v-for="group in notes.openGroups" :key="group.name" class="mcp-sector-group">
          <p class="mcp-book__kicker">{{ group.name }}</p>
          <ul class="mcp-sectors">
            <li v-for="sector in group.sectors" :key="sector.name" class="mcp-sector">
              <div class="mcp-mix__head">
                <span>{{ sector.name }}</span>
              </div>
              <p>{{ sector.why }}</p>
              <ul class="mcp-adds">
                <li v-for="share in sector.suggestions" :key="share.symbol">
                  <span class="mcp-add__symbol">{{ share.symbol }}</span>
                  <span>{{ share.name }}</span>
                </li>
              </ul>
            </li>
          </ul>
        </div>
      </template>
      <p v-else-if="strategy.briefState.value === 'loading' && !notes.held.length">Checking sectors…</p>
      <p v-else-if="notes.held.length">Every listed sector already includes a holding.</p>
      <p v-else>Sectors you can add show up once a holding has a sector.</p>
    </template>

    <div v-if="panel !== 'summary' && panel !== 'concentration'" class="mcp-actions">
      <button type="button" class="btn btn--ghost" :disabled="busy" @click="disconnect">Disconnect</button>
    </div>
  </section>
</template>
