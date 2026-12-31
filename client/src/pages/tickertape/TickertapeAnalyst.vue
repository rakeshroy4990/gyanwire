<script setup>
import { computed, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useHoldingBrief } from '../../composables/useHoldingBrief.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { analystHouses, analystNotes, currentBrief, ratingMix, recentStories } from '../../utils/holdingStep.js';
import { formatAmount, formatChange, holdingAmount } from '../../utils/mcpView.js';
import { analystTargetView } from '../../utils/deepAnalysisAnalyst.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';

const route = useRoute();
const { profile, connected, ready, model } = useShareMarket();
const { money } = useRupeePrivacy();
const { location } = useTickertapeBook();
const { brief, loading, error, load } = useHoldingBrief();
const symbol = computed(() => String(route.params.symbol || '').toUpperCase());
const holding = computed(() => model.value.holdings.find((row) => row.symbol === symbol.value && (!route.query.exchange || row.exchange === route.query.exchange) && (!route.query.isin || row.isin === route.query.isin)) || null);
const amount = computed(() => (holding.value ? holdingAmount(holding.value) : null));
const holdingsTo = computed(() => location({ name: profile.value.routes.holdings }));

const visibleBrief = computed(() => currentBrief(brief.value));
const notes = computed(() => analystNotes(visibleBrief.value));
const houses = computed(() => analystHouses(notes.value));
const stories = computed(() => recentStories(visibleBrief.value?.stories));
const ratings = computed(() => (visibleBrief.value?.ratings || []).filter((row) => row?.name));
const mix = computed(() => ratingMix(ratings.value));

const targetView = computed(() => analystTargetView({symbol: symbol.value, brief: visibleBrief.value, price: holding.value?.price}));
const figures = computed(() => {
  const view = targetView.value;
  if (view.status !== 'ready') return [];
  return [
    ...view.figures.map(row => ({label:row.label, value:row.valueLabel || row.value || row.amountLabel || ''})),
    ...(!view.historicalOnly ? [{label:'Consensus',value:view.consensus},{label:'Analysts',value:view.analysts}] : []),
  ].filter(row => row.value !== '');
});

watch([symbol, holding], ([next, row]) => {
  if (next) load(next, row);
}, { immediate: true });

function present(value) {
  return value != null && value !== '';
}

function stanceClass(stance) {
  const key = String(stance || '').toLowerCase();
  if (key === 'buy') return 'is-buy';
  if (key === 'sell') return 'is-sell';
  if (key === 'hold') return 'is-hold';
  return '';
}

function noteHref(row) {
  return safeHttpUrl(row?.url);
}

function storyDay(value) {
  const text = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : '';
}
</script>

<template>
  <section v-if="ready && !connected" class="account-card">
    <RouterLink class="page-back" :to="holdingsTo">← Holdings</RouterLink>
    <h2>What analysts has to say?</h2>
    <p>Connect {{ profile.title }} to see this share in the book.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else-if="ready" class="analyst-page" aria-label="What analysts has to say?">
    <RouterLink class="page-back" :to="holdingsTo">← Holdings</RouterLink>

    <header class="analyst-page__head">
      <p class="account-page__kicker">{{ visibleBrief?.sector ? `${symbol} · ${visibleBrief.sector}` : symbol }}</p>
      <h2>{{ visibleBrief?.name || holding?.name || symbol }}</h2>
      <p v-if="holding" class="analyst-page__book">
        <span v-if="present(holding.quantity)">{{ formatAmount(holding.quantity) }} shares</span>
        <span v-if="present(holding.price)"> · {{ money(holding.price) }}</span>
        <span v-if="amount != null"> · {{ money(amount) }}</span>
        <span v-if="present(holding.change)"> · {{ formatChange(holding.change) }}</span>
      </p>
    </header>

    <p v-if="loading" class="mcp-note">Looking up analyst notes…</p>
    <p v-else-if="error" class="account-notice form-error" role="alert">{{ error }}</p>

    <template v-else>
      <RouterLink :to="location({name: profile.routes.deepAnalysis, query: {symbol}})">Open Deep Analysis</RouterLink>
      <p v-if="targetView.status !== 'ready'" class="mcp-note">{{ targetView.message }}</p>
      <p v-else class="mcp-note">Targets dated {{ targetView.asOf }} · {{ targetView.statusLabel }}. Targets are estimates, not guaranteed returns.</p>
      <dl v-if="figures.length" class="mcp-summary analyst-page__figures">
        <div v-for="row in figures" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>

      <section v-if="mix.total && targetView.status === 'ready'" class="analyst-page__mix" aria-label="Rating mix">
        <div class="analyst-page__bar" aria-hidden="true">
          <span class="is-buy" :style="{ flex: mix.buy || 0.0001 }" />
          <span class="is-hold" :style="{ flex: mix.hold || 0.0001 }" />
          <span class="is-sell" :style="{ flex: mix.sell || 0.0001 }" />
        </div>
        <p>
          <span class="is-buy">{{ mix.buy }} buy</span>
          <span class="is-hold">{{ mix.hold }} hold</span>
          <span class="is-sell">{{ mix.sell }} sell</span>
        </p>
      </section>

      <section v-if="houses.length" class="analyst-page__houses" aria-label="House calls">
        <div class="analyst-page__houses-head">
          <h3>Houses</h3>
          <p>{{ houses.length }} {{ houses.length === 1 ? 'house' : 'houses' }} · {{ notes.length }} {{ notes.length === 1 ? 'note' : 'notes' }}</p>
        </div>
        <ul>
          <li v-for="house in houses" :key="house.name">
            <div class="analyst-page__call">
              <div>
                <strong>{{ house.name }}</strong>
                <small v-if="house.latest.date">{{ house.latest.date }}</small>
              </div>
              <span class="analyst-page__stance" :class="stanceClass(house.latest.stance)">{{ house.latest.stance || '—' }}</span>
              <span class="analyst-page__target">{{ house.latest.target ? formatAmount(house.latest.target) : '—' }}</span>
              <a
                v-if="noteHref(house.latest)"
                class="analyst-page__pdf"
                :href="noteHref(house.latest)"
                target="_blank"
                rel="noopener noreferrer"
              >Note</a>
              <span v-else class="analyst-page__pdf is-empty">—</span>
            </div>
            <p v-if="house.latest.heading" class="analyst-page__heading">{{ house.latest.heading }}</p>
            <details v-if="house.earlier.length">
              <summary>{{ house.earlier.length }} earlier {{ house.earlier.length === 1 ? 'note' : 'notes' }}</summary>
              <div
                v-for="(row, index) in house.earlier"
                :key="`${row.date || ''}|${row.target || ''}|${row.url || ''}|${index}`"
                class="analyst-page__call is-earlier"
              >
                <div>
                  <small>{{ row.date || 'Undated' }}</small>
                </div>
                <span class="analyst-page__stance" :class="stanceClass(row.stance)">{{ row.stance || '—' }}</span>
                <span class="analyst-page__target">{{ row.target ? formatAmount(row.target) : '—' }}</span>
                <a
                  v-if="noteHref(row)"
                  class="analyst-page__pdf"
                  :href="noteHref(row)"
                  target="_blank"
                  rel="noopener noreferrer"
                >Note</a>
                <span v-else class="analyst-page__pdf is-empty">—</span>
              </div>
            </details>
          </li>
        </ul>
      </section>

      <section v-if="stories.length" class="analyst-page__news" aria-label="Headlines">
        <h3>Headlines</h3>
        <ul>
          <li v-for="row in stories" :key="`${row.url || ''}|${row.title}`">
            <a v-if="safeHttpUrl(row.url)" :href="safeHttpUrl(row.url)" target="_blank" rel="noopener noreferrer">{{ row.title }}</a>
            <span v-else>{{ row.title }}</span>
            <small>{{ [row.source || 'News', storyDay(row.publishedAt)].filter(Boolean).join(' · ') }}</small>
          </li>
        </ul>
      </section>

      <p v-if="!figures.length && !mix.total && !houses.length && !stories.length" class="mcp-note">
        No published analyst view is on file for {{ symbol }} yet.
      </p>
    </template>
  </section>
</template>

<style scoped>
.analyst-page {
  display: grid;
  gap: 1.25rem;
  width: 100%;
}

.analyst-page__head h2 {
  margin: 0.15rem 0 0;
}

.analyst-page__book {
  margin: 0.35rem 0 0;
  color: var(--ink-soft);
}

.analyst-page__figures {
  grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
  margin: 0;
}

.analyst-page__mix {
  display: grid;
  gap: 0.55rem;
}

.analyst-page__bar {
  display: flex;
  height: 10px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in oklab, var(--ink) 8%, transparent);
}

.analyst-page__bar .is-buy { background: #2f8f5b; }
.analyst-page__bar .is-hold { background: #c4922a; }
.analyst-page__bar .is-sell { background: #b55248; }

.analyst-page__mix p {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem 1.25rem;
  margin: 0;
  font-size: 0.92rem;
}

.analyst-page__mix .is-buy { color: #2f8f5b; }
.analyst-page__mix .is-hold { color: #8a6a1a; }
.analyst-page__mix .is-sell { color: #8c3a32; }

.analyst-page__houses,
.analyst-page__news {
  display: grid;
  gap: 0.75rem;
}

.analyst-page__houses-head {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: baseline;
}

.analyst-page__houses-head h3,
.analyst-page__news h3 {
  margin: 0;
  font-size: 1.05rem;
}

.analyst-page__houses-head p {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.92rem;
}

.analyst-page__houses ul,
.analyst-page__news ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.15rem;
}

.analyst-page__houses li {
  border-top: 1px solid var(--line);
  padding: 0.7rem 0;
}

.analyst-page__call {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) 4.5rem 5.5rem 3.2rem;
  gap: 0.75rem;
  align-items: baseline;
}

.analyst-page__call strong {
  display: block;
}

.analyst-page__call small {
  display: block;
  color: var(--ink-soft);
  font-size: 0.82rem;
}

.analyst-page__stance {
  font-weight: 650;
}

.analyst-page__stance.is-buy { color: #2f8f5b; }
.analyst-page__stance.is-hold { color: #8a6a1a; }
.analyst-page__stance.is-sell { color: #8c3a32; }

.analyst-page__target {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.analyst-page__pdf {
  justify-self: end;
  color: var(--accent-text);
  text-decoration: none;
  font-size: 0.92rem;
}

.analyst-page__pdf.is-empty {
  color: var(--ink-soft);
}

.analyst-page details {
  margin-top: 0.45rem;
}

.analyst-page summary {
  cursor: pointer;
  color: var(--ink-soft);
  font-size: 0.88rem;
}

.analyst-page__heading {
  margin: 0.35rem 0 0;
  color: var(--ink-soft);
  font-size: 0.88rem;
  line-height: 1.35;
}

.analyst-page__call.is-earlier {
  margin-top: 0.45rem;
  padding-left: 0.15rem;
}

.analyst-page__news li {
  display: grid;
  gap: 0.15rem;
  padding: 0.45rem 0;
  border-top: 1px solid var(--line);
}

.analyst-page__news a {
  color: var(--ink);
  text-decoration: none;
}

.analyst-page__news small {
  color: var(--ink-soft);
}

@media (max-width: 640px) {
  .analyst-page__call {
    grid-template-columns: minmax(0, 1fr) auto auto;
  }

  .analyst-page__pdf {
    grid-column: 1 / -1;
    justify-self: start;
  }
}
</style>
