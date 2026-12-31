<script setup>
import DisclosureEnd from './DisclosureEnd.vue';
import AnalysisStatus from './AnalysisStatus.vue';
import { computed, nextTick, ref } from 'vue';
import SectionExit from './SectionExit.vue';

const props = defineProps({
  view: { type: Object, default: null },
});

const open = ref(true);
const card = ref(null);
async function closeTargets() {
  open.value = false;
  await nextTick();
  const trigger = card.value?.querySelector('.section-head__trigger');
  trigger?.focus({preventScroll:true});
  trigger?.scrollIntoView({block:'start'});
}

const heading = computed(() => {
  const symbol = props.view?.symbol || '';
  return symbol ? `Analyst targets for ${symbol}` : 'Analyst targets';
});

const analystsLabel = computed(() => {
  const raw = String(props.view?.analysts || '').trim();
  if (!raw) return '';
  if (/analyst/i.test(raw)) return raw;
  return raw === '1' ? '1 analyst' : `${raw} analysts`;
});
</script>

<template>
  <section v-if="view" ref="card" class="card analyst-targets" :aria-label="heading">
    <div class="section-head">
      <button
        type="button"
        class="section-head__trigger"
        :aria-expanded="open"
        @click="open = !open"
      >
        <h4>{{ heading }}</h4>
        <p>{{ view.providerExchange ? `Research basis · ${view.providerExchange}` : view.historicalOnly ? 'Published target history' : 'Published analyst targets' }}</p>
      </button>
      <button
        type="button"
        class="btn btn--ghost section-toggle-btn"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span>{{ open ? 'Hide' : 'Show' }}</span>
        <span class="section-toggle-btn__chevron" aria-hidden="true">{{ open ? '▾' : '▸' }}</span>
      </button>
    </div>

    <div v-if="open" class="analyst-targets__body">
      <p v-if="view.status === 'loading'" class="analyst-targets__note" role="status">
        {{ view.message }}
      </p>
      <p v-else-if="view.status === 'error'" class="account-notice form-error" role="alert">
        {{ view.message }}
      </p>
      <p v-else-if="view.status === 'unavailable'" class="analyst-targets__note" role="status">
        {{ view.research?.reports?.length ? 'No verified current consensus. Individual dated targets are available below.' : (view.message || `Analyst targets were not published for ${view.symbol}.`) }}
      </p>

      <template v-else-if="view.status === 'ready'">
        <div v-if="view.rank || view.priceLabel" class="analyst-targets__rank-row">
          <AnalysisStatus v-if="view.rank" :status="view.statusLabel==='Stale'||!view.asOf?'unknown':'forecast'" :label="view.rank+' · Analyst view'"/>
          <span v-if="view.priceLabel" class="analyst-targets__price">
            Today’s share price {{ view.priceLabel }}
          </span>
        </div>
        <p v-if="view.asOf || view.statusLabel" class="analyst-targets__meta">
          <template v-if="view.asOf">Targets dated {{ view.asOf }}</template>
          <template v-else>Target date not available</template>
          <template v-if="view.statusLabel === 'Stale'"> · Stale</template>
        </p>

        <div v-if="view.buying || view.holding || view.selling" class="range-grid">
          <article v-if="view.buying" class="range-tile range-tile--buying" data-da-status="forecast">
            <span class="range-tile__tag">Add range</span>
            <strong>{{ view.buying }}</strong>
          </article>
          <article v-if="view.holding" class="range-tile range-tile--hold" data-da-status="mixed">
            <span class="range-tile__tag">Hold range</span>
            <strong>{{ view.holding }}</strong>
          </article>
          <article v-if="view.selling" class="range-tile range-tile--selling" data-da-status="weak">
            <span class="range-tile__tag">Review valuation</span>
            <strong>{{ view.selling }}</strong>
          </article>
        </div>

        <dl v-if="view.figures?.length" class="analyst-figures">
          <div v-for="row in view.figures" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}<span v-if="row.pctLabel"> · {{ row.pctLabel }}</span></dd>
          </div>
        </dl>

        <p v-if="view.consensus || analystsLabel" class="analyst-targets__meta">
          <template v-if="view.consensus">Consensus {{ view.consensus }}</template>
          <template v-if="view.consensus && analystsLabel"> · </template>
          <template v-if="analystsLabel">{{ analystsLabel }}</template>
        </p>

        <p class="analyst-targets__note">
          {{ view.zoneLabel === 'Above all analyst targets' ? 'Above all analyst targets. ' : '' }}These figures come from published analyst targets. Informational only. Not investment advice.
        </p>
      </template>
      <details v-if="view.research?.reports?.length || view.research?.links?.length" class="analyst-research" :key="view.symbol" :open="view.status !== 'ready'">
        <summary>Individual research<template v-if="view.research.reports.length"> · {{ view.research.reports.length }} dated broker target(s)</template></summary>
        <p class="analyst-targets__note">Individual reports are separate from consensus. Older targets are historical references, not current forecasts.</p>
        <div v-for="report in view.research.reports" :key="report.broker" class="analyst-research__row">
          <div>
            <strong>{{ report.broker }}</strong>
            <p class="analyst-targets__meta">{{ report.date }}<template v-if="report.stale"> · Historical (&gt;90 days)</template><template v-if="report.stance"> · {{ report.stance }}</template></p>
          </div>
          <div class="analyst-research__target">
            <strong>{{ report.target }}</strong>
            <a v-if="report.url" :href="report.url" target="_blank" rel="noopener noreferrer">Report</a>
          </div>
        </div>
        <template v-if="view.research.links.length">
          <p class="analyst-targets__meta">Related research coverage · source-reported headlines, not verified price targets</p>
          <div v-for="link in view.research.links" :key="link.url" class="analyst-research__link">
            <a :href="link.url" target="_blank" rel="noopener noreferrer">{{ link.title }}</a>
            <p class="analyst-targets__meta">{{ link.date }}<template v-if="link.source"> · {{ link.source }}</template></p>
          </div>
        </template>
      <DisclosureEnd/>
      </details>
      <SectionExit :title="heading" label="Collapse targets" :sticky="false" @close="closeTargets"/>
    </div>
  </section>
</template>

<style scoped>
.analyst-research { border-top: 1px solid var(--line); padding-top: .8rem; }
.analyst-research summary { cursor: pointer; font-weight: 650; font-size: .9rem; color: var(--accent-text); }
.analyst-research > p { margin: .55rem 0; }
.analyst-research__row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .55rem 0; border-bottom: 1px solid var(--line); }
.analyst-research__target { text-align: right; display: grid; gap: .2rem; }
.analyst-research__row p, .analyst-research__link p { margin: .15rem 0 0; }
.analyst-research__link { padding: .4rem 0; font-size: .86rem; }

.card {
  padding: 1.2rem 1.3rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.section-head h4 {
  margin: 0;
  font-size: 1.05rem;
}

.section-head__trigger {
  flex: 1 1 240px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.section-head__trigger:hover h4 {
  color: var(--accent-text);
}

.section-head p {
  margin: 0.2rem 0 0;
  font-size: 0.87rem;
  color: var(--ink-soft);
  max-width: 72ch;
}

.section-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  white-space: nowrap;
}

.analyst-targets__body {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.analyst-targets__rank-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.rank-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  font-size: 0.82rem;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.rank-pill--buying {
  background: color-mix(in oklab, var(--good) 18%, var(--surface));
  color: var(--good);
}

.rank-pill--hold {
  background: color-mix(in oklab, var(--warn) 18%, var(--surface));
  color: var(--warn);
}

.rank-pill--selling {
  background: color-mix(in oklab, var(--danger) 18%, var(--surface));
  color: var(--danger);
}

.analyst-targets__price {
  font-size: 0.9rem;
  color: var(--ink);
}

.range-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.75rem;
}

.range-tile {
  padding: 0.85rem 0.95rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  border-top-width: 3px;
  background: var(--canvas-lift);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.range-tile--buying { border-top-color: var(--da-forecast); }
.range-tile--hold { border-top-color: var(--da-mixed); }
.range-tile--selling { border-top-color: var(--da-weak); }

.range-tile__tag {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  font-weight: 700;
}

.range-tile strong {
  font-size: 1.05rem;
}

.analyst-figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 0.65rem;
  margin: 0;
}

.analyst-figures div {
  padding: 0.55rem 0.7rem;
  border-radius: 8px;
  border: 1px solid var(--line);
}

.analyst-figures dt {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  font-weight: 700;
}

.analyst-figures dd {
  margin: 0.15rem 0 0;
  font-weight: 650;
}

.analyst-targets__meta,
.analyst-targets__note {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-soft);
  line-height: 1.45;
}
</style>
