<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { fetchHoldingBrief } from '../../services/tickertape.service.js';
import {
  accountSummary,
  analystRanges,
  concentrationNotes,
  consensusCounts,
  formatAmount,
  formatChange,
  formatShare,
  fundCategory,
  fundOverview,
  holdingAmount,
  holdingsTotal,
  sortFunds,
  topHoldings,
  tradeStrategies,
} from '../../utils/mcpView.js';
import { overviewPanel, overviewPanels } from '../../utils/overviewPanels.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';

const route = useRoute();
const { profile, connected, busy, model, connect, disconnect } = useShareMarket();
const { money } = useRupeePrivacy();
const { book, location } = useTickertapeBook();
const panel = computed(() => overviewPanel(route.query, book.value));
const panelLabel = computed(() => (
  overviewPanels(book.value).find((item) => item.id === panel.value)?.label || 'Summary'
));
const shareRows = computed(() => (book.value === 'shares' ? model.value.holdings : []));
const summary = computed(() => accountSummary(shareRows.value, book.value === 'shares' ? model.value.news : [], profile.value.title));
const top = computed(() => topHoldings(shareRows.value, 5));
const total = computed(() => holdingsTotal(shareRows.value));
const fundRows = computed(() => (book.value === 'funds' ? model.value.funds || [] : []));
const topFunds = computed(() => sortFunds(fundRows.value, 'current', 'desc').slice(0, 5));
const fundsOverview = computed(() => fundOverview(fundRows.value, profile.value.title));
const brief = ref({});
const briefState = ref('idle');
const briefError = ref('');
let request = 0;

const sectors = computed(() => {
  const map = {};
  for (const holding of top.value) {
    const sector = brief.value[holding.symbol]?.sector;
    if (sector) map[holding.symbol] = sector;
  }
  return map;
});
const notes = computed(() => concentrationNotes(shareRows.value, sectors.value, profile.value.title));
const margins = computed(() => (book.value === 'shares' ? model.value.margins || [] : []));
const books = { equity: 'Equity', commodity: 'Commodity' };

const kindLabel = {
  broker: 'Broker',
  investor: 'Investor',
  project: 'Project',
  major: 'Major',
};

watch(
  [connected, () => top.value.map((row) => row.symbol).join(',')],
  loadBrief,
  { immediate: true },
);

async function loadBrief() {
  const symbols = connected.value ? top.value.map((row) => row.symbol) : [];
  const token = ++request;
  if (!symbols.length) {
    brief.value = {};
    briefError.value = '';
    briefState.value = 'idle';
    return;
  }
  const kept = {};
  for (const symbol of symbols) {
    if (brief.value[symbol]) kept[symbol] = brief.value[symbol];
  }
  brief.value = kept;
  briefState.value = 'loading';
  briefError.value = '';
  try {
    const data = await fetchHoldingBrief(symbols);
    if (token !== request) return;
    const next = {};
    for (const row of data?.holdings || []) next[row.symbol] = row;
    brief.value = next;
    briefState.value = 'ready';
  } catch (err) {
    if (token !== request) return;
    briefError.value = err.message || 'Could not load published targets.';
    briefState.value = 'error';
  }
}

function share(holding) {
  return formatShare(holdingAmount(holding), total.value);
}

function countsFor(holding) {
  return consensusCounts(brief.value[holding.symbol]?.ratings);
}

function stanceTone(name) {
  const key = String(name || '').toLowerCase();
  if (key === 'buy' || key === 'outperform') return 'is-buy';
  if (key === 'hold') return 'is-hold';
  if (key === 'sell' || key === 'underperform') return 'is-sell';
  return '';
}

function rangesFor(holding) {
  const row = brief.value[holding.symbol];
  if (!row) return null;
  return analystRanges({
    target: row.target,
    low: row.low,
    high: row.high,
    median: row.median,
  });
}

function strategiesFor(holding) {
  const row = brief.value[holding.symbol];
  if (!row?.ratings?.length) return null;
  return tradeStrategies({
    ratings: row.ratings,
    price: holding.price,
    quantity: holding.quantity,
    target: row.target,
    low: row.low,
    median: row.median,
  });
}

function brokerLine(story) {
  if (!story?.broker) return '';
  const parts = [story.broker];
  if (story.stance) parts.push(story.stance);
  if (story.target) parts.push(`Target ₹${formatAmount(story.target)}`);
  return parts.join(' · ');
}

function brokerTone(story) {
  const key = String(story?.stance || '').toLowerCase();
  if (key === 'buy') return 'is-buy';
  if (key === 'sell') return 'is-sell';
  if (key === 'hold') return 'is-hold';
  return '';
}

function storyWhen(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function barWidth(holding) {
  const amount = holdingAmount(holding);
  if (amount == null || total.value == null || !(total.value > 0)) return '';
  return `${Math.min(100, Math.max(2, Math.round((amount / total.value) * 100)))}%`;
}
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

  <section v-else-if="book === 'funds'" class="account-card">
    <header class="mcp-focus__head">
      <h2>{{ panelLabel }}</h2>
      <RouterLink v-if="panel === 'holdings' && topFunds.length" :to="location({ name: profile.routes.holdings })">All funds</RouterLink>
    </header>

    <template v-if="panel === 'summary'">
      <p class="mcp-lead">{{ fundsOverview.lead }}</p>
      <dl class="mcp-summary">
        <div>
          <dt>Funds</dt>
          <dd>{{ fundsOverview.count }}</dd>
        </div>
        <div v-if="fundsOverview.current != null">
          <dt>Current</dt>
          <dd>{{ money(fundsOverview.current) }}</dd>
        </div>
        <div v-if="fundsOverview.invested != null">
          <dt>Invested</dt>
          <dd>{{ money(fundsOverview.invested) }}</dd>
        </div>
        <div v-if="fundsOverview.gain != null">
          <dt>Return</dt>
          <dd>{{ formatChange(fundsOverview.gain) }}</dd>
        </div>
      </dl>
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

    <div class="mcp-actions">
      <button type="button" class="btn btn--ghost" :disabled="busy" @click="disconnect">Disconnect</button>
    </div>
  </section>

  <section v-else class="account-card">
    <header class="mcp-focus__head">
      <h2>{{ panelLabel }}</h2>
      <RouterLink v-if="panel === 'holdings' && top.length" :to="location({ name: profile.routes.holdings })">All holdings</RouterLink>
    </header>

    <template v-if="panel === 'summary'">
    <p class="mcp-lead">{{ summary.sentence }}</p>
    <dl class="mcp-summary">
      <div>
        <dt>Symbols</dt>
        <dd>{{ summary.symbols }}</dd>
      </div>
      <div>
        <dt>With a quantity</dt>
        <dd>{{ summary.held }}</dd>
      </div>
      <div>
        <dt>With a price</dt>
        <dd>{{ summary.priced }}</dd>
      </div>
      <div>
        <dt>Stories</dt>
        <dd>{{ summary.stories }}</dd>
      </div>
    </dl>

    <section v-if="margins.length" class="mcp-focus" aria-label="Margins">
      <h3>Margins</h3>
      <div class="mcp-holdings__scroll">
        <table class="mcp-table">
          <caption class="sr-only">Margins saved from {{ profile.title }}</caption>
          <thead>
            <tr>
              <th scope="col">Book</th>
              <th scope="col" class="num">Available cash</th>
              <th scope="col" class="num">Used cash</th>
              <th scope="col" class="num">Net</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in margins" :key="row.book">
              <th scope="row">{{ books[row.book] || row.book }}</th>
              <td class="num">{{ money(row.available) }}</td>
              <td class="num">{{ money(row.used) }}</td>
              <td class="num">{{ money(row.net) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    </template>

    <template v-else-if="panel === 'holdings'">
      <p v-if="briefState === 'error'" class="form-error" role="alert">{{ briefError }}</p>
      <ol v-if="top.length" class="mcp-book">
        <li v-for="(holding, index) in top" :key="holding.symbol" class="mcp-book__row">
          <div class="mcp-book__head">
            <span class="mcp-book__rank">{{ index + 1 }}</span>
            <div class="mcp-book__id">
              <RouterLink class="mcp-book__symbol" :to="location({ name: profile.routes.analyst, params: { symbol: holding.symbol } })">
                {{ holding.symbol }}
              </RouterLink>
              <span class="mcp-book__name">{{ holding.name || 'Name not sent' }}</span>
            </div>
            <div class="mcp-book__figures">
              <span class="mcp-book__amount">{{ money(holdingAmount(holding)) }}</span>
              <span v-if="share(holding)" class="mcp-book__share">{{ share(holding) }} of the amount</span>
            </div>
            <div v-if="barWidth(holding)" class="mcp-book__bar" aria-hidden="true">
              <span :style="{ width: barWidth(holding) }" />
            </div>
          </div>

          <div class="mcp-book__detail">
            <div aria-live="polite">
              <p class="mcp-book__kicker">Analysts</p>
              <template v-if="countsFor(holding).length || brief[holding.symbol]?.target">
                <dl v-if="countsFor(holding).length" class="mcp-stance">
                  <div v-for="row in countsFor(holding)" :key="row.name" :class="stanceTone(row.name)">
                    <dt>Consensus {{ row.name }}</dt>
                    <dd>{{ formatAmount(row.count) }} <span>{{ row.count === 1 ? 'analyst' : 'analysts' }}</span></dd>
                  </div>
                </dl>
                <p v-else-if="brief[holding.symbol]?.consensus" class="mcp-book__fact">
                  Consensus {{ brief[holding.symbol].consensus }}
                  <template v-if="brief[holding.symbol].analysts"> · {{ formatAmount(brief[holding.symbol].analysts) }} analysts</template>
                </p>
                <div v-if="rangesFor(holding)" class="mcp-ranges" aria-label="Analyst target ranges">
                  <p v-if="rangesFor(holding).buying" class="mcp-range mcp-range--buy">
                    <span class="mcp-range__label">Start buying</span>
                    {{ rangesFor(holding).buying }}
                    <span v-if="rangesFor(holding).buyingValue" class="mcp-range__value">{{ rangesFor(holding).buyingValue }}</span>
                  </p>
                  <p v-if="rangesFor(holding).holding" class="mcp-range mcp-range--hold">
                    <span class="mcp-range__label">Hold</span>
                    {{ rangesFor(holding).holding }}
                    <span class="mcp-range__value">Keep the size in this band.</span>
                  </p>
                  <p v-if="rangesFor(holding).selling" class="mcp-range mcp-range--sell">
                    <span class="mcp-range__label">Start selling</span>
                    {{ rangesFor(holding).selling }}
                  </p>
                </div>
              </template>
              <p v-else-if="briefState === 'loading'" class="mcp-book__quiet">Checking the published target…</p>
              <p v-else-if="briefState === 'error'" class="mcp-book__quiet">Targets could not be loaded.</p>
              <p v-else class="mcp-book__quiet">No published NSE target for this symbol.</p>
            </div>
            <div>
              <p class="mcp-book__kicker">Recent headlines</p>
              <ul v-if="brief[holding.symbol]?.stories?.length" class="mcp-book__stories">
                <li v-for="story in brief[holding.symbol].stories" :key="story.url || story.title">
                  <span class="mcp-book__kind">{{ kindLabel[story.kind] || 'Story' }}</span>
                  <span class="mcp-book__story">
                    <strong v-if="brokerLine(story)" class="mcp-call" :class="brokerTone(story)">{{ brokerLine(story) }}</strong>
                    <a v-if="safeHttpUrl(story.url)" :href="safeHttpUrl(story.url)" target="_blank" rel="noopener noreferrer">{{ story.title }}</a>
                    <span v-else>{{ story.title }}</span><span v-if="story.source || storyWhen(story.publishedAt)" class="mcp-book__quiet"><template v-if="story.source"> · {{ story.source }}</template><template v-if="storyWhen(story.publishedAt)"> · {{ storyWhen(story.publishedAt) }}</template></span>
                  </span>
                </li>
              </ul>
              <p v-else-if="briefState === 'loading'" class="mcp-book__quiet">Looking for recent headlines…</p>
              <p v-else-if="briefState === 'error'" class="mcp-book__quiet">Headlines could not be loaded.</p>
              <p v-else class="mcp-book__quiet">No recent headline about a broker target, an investor move, a project, or a major event.</p>
            </div>
          </div>
          <div v-if="strategiesFor(holding)" class="mcp-strategies">
            <div class="mcp-strategy mcp-strategy--buy">
              <span class="mcp-strategy__label">Buying strategy</span>
              <ul class="mcp-strategy__points">
                <li v-for="point in strategiesFor(holding).buying" :key="point">{{ point }}</li>
              </ul>
            </div>
            <div class="mcp-strategy mcp-strategy--sell">
              <span class="mcp-strategy__label">Selling strategy</span>
              <ul class="mcp-strategy__points">
                <li v-for="point in strategiesFor(holding).selling" :key="point">{{ point }}</li>
              </ul>
            </div>
          </div>
        </li>
      </ol>
      <p v-if="top.length" class="mcp-note">These ranges are generated automatically from published analyst targets. They are a recommendation, not advice. Do your own research before taking any action. Start buying runs up to the lower of the mean and the median, and the value shown is the room up to the median target. Hold is the band between the mean and the median. Start selling begins above the higher of those two. When no median is published, start selling begins above the mean. The buying strategy and the selling strategy are staggered orders. Each order names how many shares. Neither one says to buy or to sell without a share count. A broker line repeats the buy or sell rating and the target named in that headline. Buy, Hold, and Sell remain the published analyst counts. In the strategies, Outperform is counted with Buy and Underperform with Sell.</p>
      <p v-else>No symbol has come back yet.</p>
    </template>

    <template v-else-if="panel === 'concentration'">
      <p class="mcp-lead">{{ notes.lead }}</p>
      <dl v-if="notes.weights" class="mcp-summary">
        <div>
          <dt>Largest</dt>
          <dd>{{ notes.weights.largest }}</dd>
        </div>
        <div>
          <dt>Top {{ notes.weights.topCount }}</dt>
          <dd>{{ notes.weights.topShare }}</dd>
        </div>
        <div>
          <dt>Half the amount</dt>
          <dd>{{ notes.weights.half }}</dd>
        </div>
        <div v-if="notes.weights.outside">
          <dt>Outside the top</dt>
          <dd>{{ notes.weights.outside }}</dd>
        </div>
      </dl>
      <p v-for="line in notes.lines" :key="line">{{ line }}</p>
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
      <p v-else-if="briefState === 'loading'">Checking sectors…</p>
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
      <p v-else-if="briefState === 'loading' && !notes.held.length">Checking sectors…</p>
      <p v-else-if="notes.held.length">Every listed sector already includes a holding.</p>
      <p v-else>Sectors you can add show up once a holding has a sector.</p>
    </template>

    <div class="mcp-actions">
      <button type="button" class="btn btn--ghost" :disabled="busy" @click="disconnect">Disconnect</button>
    </div>
  </section>
</template>
