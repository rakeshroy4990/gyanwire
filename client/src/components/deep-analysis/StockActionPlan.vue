<script setup>
import { computed, ref, watch } from 'vue';
import AnalystTargetsCard from './AnalystTargetsCard.vue';
import {
  RISK_STYLE_OPTIONS,
  formatInrPlain,
  formatPricePlain,
  formatSharesLabel,
} from '../../utils/deepAnalysisPlan.js';

const props = defineProps({
  plan: { type: Object, default: null },
  sectorAgg: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  years: { type: Number, default: 10 },
  riskStyle: { type: String, default: 'balanced' },
  budgetInr: { type: Number, default: 500000 },
  cashInr: { type: Number, default: 50000 },
  budgetFromAccount: { type: Boolean, default: false },
  valuesHidden: { type: Boolean, default: false },
  analystTargets: { type: Object, default: null },
  allowSellBelowAverage: { type: Boolean, default: false },
});

const emit = defineEmits([
  'update:years',
  'update:riskStyle',
  'update:budgetInr',
  'update:cashInr',
  'refresh',
  'toggle-values',
  'open-screener',
  'select-stock',
  'update:allowSellBelowAverage',
]);

const openSections = ref({
  hero: true,
  planner: false,
  zones: true,
  steps: true,
  verdict: true,
  guardrails: true,
  sectors: true,
});
const selectedSectorKey = ref(null);
const planUpdated = ref(false);

function toggleSection(key) {
  openSections.value[key] = !openSections.value[key];
  if (key === 'planner' && !openSections.value.planner) planUpdated.value = false;
}

const comfortProfile = computed(
  () => RISK_STYLE_OPTIONS.find((opt) => opt.id === props.riskStyle) || RISK_STYLE_OPTIONS[1],
);

const comfortCapNote = computed(
  () => `Keep any one company under ${comfortProfile.value.maxSinglePct}% of your stock budget.`,
);

const assumptionSummary = computed(() => {
  const style = comfortProfile.value.label;
  const budget = props.plan?.position?.portfolioBaseInr ?? props.budgetInr;
  const cash = props.plan?.position?.cashAvailableInr ?? props.cashInr;
  const sized = props.valuesHidden
    ? `Sized to your hidden stock budget, hidden cash, ${style}. Change these if they are not your numbers.`
    : `Sized to ${formatInrPlain(budget)} stock budget, ${formatInrPlain(cash)} cash, ${style}. Change these if they are not your numbers.`;
  return props.budgetFromAccount ? `${sized} Budget is from your connected account.` : sized;
});

watch(
  () => [props.budgetInr, props.cashInr, props.riskStyle],
  (next, prev) => {
    if (!prev) return;
    if (next[0] === prev[0] && next[1] === prev[1] && next[2] === prev[2]) return;
    if (openSections.value.planner) planUpdated.value = true;
  },
);

function bucketKey(b) {
  return `${b?.sector || ''}|${b?.cap_tier || ''}`;
}

function toggleSector(b) {
  const key = bucketKey(b);
  selectedSectorKey.value = selectedSectorKey.value === key ? null : key;
}

const toneClass = computed(() => {
  const t = props.plan?.action?.tone || props.plan?.verdict?.code || 'mixed';
  return `tone--${t}`;
});

function maskableInr(value) {
  if (props.valuesHidden) return '₹••••';
  return formatInrPlain(value);
}

function maskableRange(minInr, maxInr) {
  if (props.valuesHidden) return '₹•••• – ₹••••';
  if (minInr <= 0 && maxInr <= 0) return '₹0';
  if (minInr === maxInr) return formatInrPlain(maxInr);
  return `${formatInrPlain(minInr)} – ${formatInrPlain(maxInr)}`;
}

function maskableSignedInr(value) {
  if (value == null) return '—';
  if (props.valuesHidden) return '₹••••';
  const sign = value > 0 ? '+' : (value < 0 ? '−' : '');
  return `${sign}${formatInrPlain(Math.abs(value))}`;
}

function formatCapTier(raw) {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'LARGE' || upper === 'LARGECAP') return 'Large company';
  if (upper === 'MID' || upper === 'MIDCAP') return 'Mid-size company';
  if (upper === 'SMALL' || upper === 'SMALLCAP') return 'Small company';
  return raw || 'All sizes';
}

function onBudgetInput(event) {
  const raw = String(event.target.value ?? '').trim();
  if (raw === '') {
    emit('update:budgetInr', null);
    return;
  }
  const val = Number(raw);
  if (Number.isFinite(val)) emit('update:budgetInr', Math.max(0, val));
}

function onCashInput(event) {
  const raw = String(event.target.value ?? '').trim();
  if (raw === '') {
    emit('update:cashInr', 0);
    return;
  }
  const val = Number(raw);
  if (Number.isFinite(val)) emit('update:cashInr', Math.max(0, val));
}
</script>

<template>
  <div v-if="plan" class="plan-wrap">
    <!-- 1. Decision Hero: Verdict + Action + Rupee Ranges -->
    <section class="hero-card" :class="toneClass" aria-label="Stock verdict and next step summary">
      <div class="hero-card__top">
        <div class="pill-row">
          <span class="status-pill" :class="`status-pill--${plan.verdict.code}`">
            {{ plan.verdict.label }} · {{ plan.verdict.score }}/100
          </span>
          <span class="status-pill status-pill--action" :class="`status-pill--${plan.action.tone}`">
            {{ plan.action.badge }}
          </span>
          <span class="status-pill status-pill--neutral">
            Market mood: {{ plan.guardrails.marketMoodLabel }}
          </span>
        </div>
        <div class="hero-card__meta">
          <span>{{ plan.symbol }} · {{ plan.sector }}</span>
          <span v-if="plan.asOfDate">Updated {{ plan.asOfDate }}</span>
          <span>{{ plan.dataSourceLabel }}</span>
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.hero"
            @click="toggleSection('hero')"
          >
            <span>{{ openSections.hero ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.hero ? '▾' : '▸' }}</span>
          </button>
        </div>
        <p v-if="plan.isSampleData" class="hero-card__sample-warning" role="alert">
          Live prices for {{ plan.symbol }} could not be loaded, so this plan uses practice sample prices.
          Do not trade on these numbers. Try again in a few minutes.
        </p>
        <button
          type="button"
          class="section-head__trigger hero-card__headline"
          :aria-expanded="openSections.hero"
          @click="toggleSection('hero')"
        >
          <h3>{{ plan.action.title }}</h3>
          <p>{{ plan.action.subtitle }}</p>
        </button>
      </div>

      <div v-if="openSections.hero" class="section-body">

      <div v-if="valuesHidden" class="privacy-bar" role="status">
        <span>Your personal rupee amounts are hidden by the "Hide values" toggle in the header.</span>
        <button type="button" class="btn btn--ghost privacy-bar__btn" @click="emit('toggle-values')">
          Show rupee amounts
        </button>
      </div>

      <!-- 3-Column Rupee Range & Position Strip -->
      <div class="money-strip">
        <article class="money-box money-box--primary">
          <span class="money-box__label">{{ plan.amountRange.label }}</span>
          <strong class="money-box__value">
            <template v-if="plan.amountRange.kind === 'hold'">
              ₹0 today (Keep holding)
            </template>
            <template v-else-if="plan.amountRange.kind === 'none'">
              ₹0 (Do not buy now)
            </template>
            <template v-else>
              {{ maskableRange(plan.amountRange.minInr, plan.amountRange.maxInr) }}
            </template>
          </strong>
          <span
            v-if="plan.amountRange.kind === 'buy' || plan.amountRange.kind === 'sell'"
            class="money-box__sub"
          >
            {{ valuesHidden ? '••• shares' : formatSharesLabel(plan.amountRange.minShares, plan.amountRange.maxShares) }} at
            {{ formatPricePlain(plan.position.currentPrice) }}/share
          </span>
          <p class="money-box__note">{{ plan.amountRange.note }}</p>
        </article>

        <article class="money-box">
          <span class="money-box__label">Safe total holding size for {{ plan.symbol }}</span>
          <strong class="money-box__value">
            {{ maskableRange(plan.position.targetValueMinInr, plan.position.targetValueMaxInr) }}
          </strong>
          <span class="money-box__sub">
            {{ plan.position.targetWeightMinPct }}% – {{ plan.position.targetWeightMaxPct }}% of your stock budget
          </span>
          <p class="money-box__note">
            Safe ceiling for any one company ({{ plan.position.riskLabel }}):
            {{ plan.position.maxSinglePct }}% ({{ maskableInr(plan.position.hardCapInr) }}).
          </p>
        </article>

        <article class="money-box">
          <span class="money-box__label">What you hold right now</span>
          <template v-if="plan.position.owned">
            <strong class="money-box__value">
              {{ maskableInr(plan.position.currentValue) }}
            </strong>
            <span class="money-box__sub">
              {{ valuesHidden ? '•••' : plan.position.shares.toLocaleString('en-IN') }} shares ·
              {{ plan.position.currentWeightPct.toFixed(1) }}% of portfolio
            </span>
            <p class="money-box__note">
              <template v-if="plan.position.avgBuyPrice != null">
                Avg buy {{ formatPricePlain(plan.position.avgBuyPrice) }} ·
              </template>
              <template v-if="plan.position.profitLossInr != null">
                <span :class="plan.position.profitLossInr >= 0 ? 'txt-good' : 'txt-caution'">
                  {{ maskableSignedInr(plan.position.profitLossInr) }}
                  <template v-if="plan.position.profitLossPct != null">
                    ({{ plan.position.profitLossPct >= 0 ? '+' : '' }}{{ plan.position.profitLossPct }}%)
                  </template>
                </span>
              </template>
            </p>
          </template>
          <template v-else>
            <strong class="money-box__value">Not owned yet</strong>
            <span class="money-box__sub">
              Current share price: {{ formatPricePlain(plan.position.currentPrice) }}
            </span>
            <p class="money-box__note">
              Rupee ranges are sized to your {{ maskableInr(plan.position.portfolioBaseInr) }} stock budget and
              {{ maskableInr(plan.position.cashAvailableInr) }} ready cash.
            </p>
          </template>
        </article>
      </div>
      </div>
    </section>

    <!-- 2. Interactive Strategy Planner Settings -->
    <section class="card planner-bar" aria-label="These rupee amounts use your money">
      <div class="planner-bar__head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.planner"
          @click="toggleSection('planner')"
        >
          <h4>These rupee amounts use your money</h4>
          <p>{{ assumptionSummary }}</p>
        </button>
        <div class="section-head__actions">
          <button v-if="openSections.planner" type="button" class="btn btn--ghost" :disabled="loading" @click="emit('refresh')">
            {{ loading ? 'Updating…' : 'Refresh prices' }}
          </button>
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.planner"
            @click="toggleSection('planner')"
          >
            <span>{{ openSections.planner ? 'Hide' : 'Change my amounts' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.planner ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="openSections.planner" class="planner-open">
        <p class="planner-open__help">The buy, hold, and sell ranges above are shares of these numbers. Change a field and the plan updates immediately.</p>
        <p v-if="planUpdated" class="planner-updated" role="status">Plan updated.</p>
        <div class="planner-controls">
          <label class="ctrl-field">
            <span>
              How much money is in your stock portfolio?
              <em v-if="budgetFromAccount" class="ctrl-hint">from connected account</em>
            </span>
            <span class="ctrl-input">
              <span class="ctrl-input__rupee" aria-hidden="true">₹</span>
              <input
                type="number"
                min="50000"
                step="25000"
                :value="budgetInr"
                @input="onBudgetInput"
              />
            </span>
            <small>Used to decide a safe rupee size for this one company.</small>
          </label>

          <label class="ctrl-field">
            <span>How much cash can you invest right now?</span>
            <span class="ctrl-input">
              <span class="ctrl-input__rupee" aria-hidden="true">₹</span>
              <input
                type="number"
                min="0"
                step="5000"
                :value="cashInr"
                @input="onCashInput"
              />
            </span>
            <small>A buy plan will not suggest more than this.</small>
          </label>

          <div class="ctrl-field">
            <span>How much of one company feels safe?</span>
            <div class="seg-group" role="group" aria-label="How much of one company feels safe?">
              <button
                v-for="opt in RISK_STYLE_OPTIONS"
                :key="opt.id"
                type="button"
                class="seg-btn"
                :class="{ 'seg-btn--active': riskStyle === opt.id }"
                @click="emit('update:riskStyle', opt.id)"
              >
                {{ opt.label }}
              </button>
            </div>
            <small>{{ comfortCapNote }}</small>
          </div>
        </div>
      </div>
    </section>

    <AnalystTargetsCard
      v-if="analystTargets && analystTargets.symbol === plan.symbol"
      :view="analystTargets"
    />

    <!-- 3. Visual Price Zones Map -->
    <section class="card" aria-label="Price zones for buying, holding, and taking profit">
      <div class="section-head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.zones"
          @click="toggleSection('zones')"
        >
          <h4>Price Zones Map for {{ plan.symbol }}</h4>
          <p>
            Exact price levels to help you avoid buying at stretched peaks or panicking on small dips.
            <template v-if="plan.priceZones.low52w && plan.priceZones.high52w">
              1-year range: {{ formatPricePlain(plan.priceZones.low52w) }} to {{ formatPricePlain(plan.priceZones.high52w) }}.
            </template>
            <template v-else>
              1-year high and low need daily trading ranges, which are not available for this stock yet.
            </template>
          </p>
        </button>
        <div class="section-head__actions">
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.zones"
            @click="toggleSection('zones')"
          >
            <span>{{ openSections.zones ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.zones ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="openSections.zones" class="zone-grid">
        <article class="zone-tile zone-tile--caution">
          <span class="zone-tile__tag">Safety alert floor</span>
          <strong>Below {{ formatPricePlain(plan.priceZones.safetyFloorPrice) }}</strong>
          <p>Pause buying and re-check quarterly results &amp; company news before holding further.</p>
        </article>

        <article class="zone-tile zone-tile--good">
          <span class="zone-tile__tag">Strong dip buy zone</span>
          <strong>
            {{ formatPricePlain(plan.priceZones.strongBuyLow) }} –
            {{ formatPricePlain(plan.priceZones.strongBuyHigh) }}
          </strong>
          <p>Best discount area for your final buying slice if the market pulls back.</p>
        </article>

        <article class="zone-tile zone-tile--accent">
          <span class="zone-tile__tag">Normal buying zone</span>
          <strong>
            {{ formatPricePlain(plan.priceZones.normalBuyLow) }} –
            {{ formatPricePlain(plan.priceZones.normalBuyHigh) }}
          </strong>
          <p>Reasonable zone for calm, step-by-step fixed-price buy orders when the stock looks healthy.</p>
        </article>

        <article class="zone-tile zone-tile--current">
          <span class="zone-tile__tag">Today’s share price</span>
          <strong>{{ formatPricePlain(plan.priceZones.currentPrice) }}</strong>
          <p>
            2.5-month avg: {{ formatPricePlain(plan.priceZones.avg50) }} ·
            1-year avg: {{ formatPricePlain(plan.priceZones.avg200) }}
          </p>
        </article>

        <article class="zone-tile zone-tile--mixed">
          <span class="zone-tile__tag">Profit-booking review</span>
          <strong>
            {{ formatPricePlain(plan.priceZones.trimReviewPrice) }} –
            {{ formatPricePlain(plan.priceZones.stretchSellPrice) }}
          </strong>
          <p>Consider trimming extra shares here if {{ plan.symbol }} grows larger than your safe cap.</p>
        </article>
      </div>
    </section>

    <!-- 4. Exact Step-by-Step Next Actions -->
    <section class="card" aria-label="Step-by-step next actions">
      <div class="section-head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.steps"
          @click="toggleSection('steps')"
        >
          <h4>Your Exact Next Steps</h4>
          <p>Follow these steps in order so you stay disciplined and never put all your money in on a single day.</p>
        </button>
        <div class="section-head__actions">
          <button
            v-if="openSections.steps && (plan.action.code === 'avoid' || plan.action.code === 'sell')"
            type="button"
            class="btn btn--primary"
            @click="emit('open-screener')"
          >
            Find stronger stocks
          </button>
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.steps"
            @click="toggleSection('steps')"
          >
            <span>{{ openSections.steps ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.steps ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="openSections.steps && plan.waitForAverageAvailable" class="avg-sell-toggle">
        <label>
          <input
            type="checkbox"
            :checked="allowSellBelowAverage"
            @change="emit('update:allowSellBelowAverage', $event.target.checked)"
          >
          <span>I am willing to sell below my average</span>
        </label>
        <p>Off means sell steps wait until the price is back at your average buy price.</p>
      </div>

      <ol v-if="openSections.steps" class="step-list">
        <li v-for="step in plan.nextSteps" :key="step.stepNumber" class="step-card">
          <div class="step-card__head">
            <div class="step-card__meta">
              <span class="step-card__badge">Step {{ step.stepNumber }}</span>
              <span class="step-card__timing">{{ step.timing }}</span>
            </div>
            <strong class="step-card__title">{{ step.actionLabel }}</strong>
          </div>

          <div class="step-card__facts">
            <div>
              <span class="fact-label">Price / trigger</span>
              <span class="fact-val">{{ step.triggerText }}</span>
            </div>
            <div v-if="step.amountMaxInr > 0">
              <span class="fact-label">Rupee amount range</span>
              <span class="fact-val">
                {{ maskableRange(step.amountMinInr, step.amountMaxInr) }}
                <small v-if="step.maxShares > 0">
                  ({{ valuesHidden ? '••• shares' : formatSharesLabel(step.minShares, step.maxShares) }})
                </small>
              </span>
            </div>
          </div>

          <div class="step-card__notes">
            <p class="step-card__why"><strong>Why:</strong> {{ step.reason }}</p>
            <p class="step-card__cancel"><strong>When to skip or cancel:</strong> {{ step.cancelIf }}</p>
          </div>
        </li>
      </ol>
    </section>

    <!-- 5. Why This Verdict? Plain-English Health Breakdown -->
    <section class="card" aria-label="Plain-English stock health breakdown">
      <div class="section-head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.verdict"
          @click="toggleSection('verdict')"
        >
          <h4>Why We Gave This Verdict (Every Number Explained Simply)</h4>
          <p>Each check scores 0 to 100 from {{ plan.historyLabel || `${plan.yearsRequested} years` }} of price history, trading activity, and published company filings — translated into everyday English. The overall rating combines every scored check below into one simple score, so you can judge the stock at a glance.</p>
        </button>
        <div class="section-head__actions">
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.verdict"
            @click="toggleSection('verdict')"
          >
            <span>{{ openSections.verdict ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.verdict ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <label class="history-window">
        <span>Judge this stock using</span>
        <select :value="years" @change="emit('update:years', Number($event.target.value))">
          <option :value="1">Last 1 year</option>
          <option :value="3">Last 3 years</option>
          <option :value="5">Last 5 years</option>
          <option :value="10">Last 10 years</option>
        </select>
        <small>Longer history includes more crashes, so growth and worst-fall scores can change.</small>
      </label>

      <div v-if="openSections.verdict" class="section-body">
        <aside
        class="overall-rating"
        :class="`overall-rating--${plan.overallRating?.tone || plan.verdict.code}`"
        :aria-label="`Overall rating: ${plan.overallRating?.score ?? plan.verdict.score} out of 100, ${plan.overallRating?.label || plan.verdict.label}`"
      >
        <div class="overall-rating__metric">
          <span class="overall-rating__label">Overall rating</span>
          <span class="overall-rating__score-row">
            <strong class="overall-rating__score">{{ plan.overallRating?.score ?? plan.verdict.score }}<small>/100</small></strong>
            <span class="status-pill" :class="`status-pill--${plan.overallRating?.tone || plan.verdict.code}`">
              {{ plan.overallRating?.label || plan.verdict.label }}
            </span>
          </span>
          <span class="score-track overall-rating__track" role="img" :aria-label="`Overall rating bar: ${plan.overallRating?.score ?? plan.verdict.score} out of 100`">
            <span
              class="score-fill"
              :class="`score-fill--${plan.overallRating?.tone || plan.verdict.code}`"
              :style="{ width: `${plan.overallRating?.score ?? plan.verdict.score}%` }"
            />
          </span>
        </div>
        <div v-if="plan.overallRating?.summary || plan.overallRating?.basisNote" class="overall-rating__copy">
          <span v-if="plan.overallRating?.summary" class="overall-rating__summary">{{ plan.overallRating.summary }}</span>
          <span v-if="plan.overallRating?.basisNote" class="overall-rating__basis">{{ plan.overallRating.basisNote }}</span>
        </div>
      </aside>

      <div class="checks-grid">
        <article v-for="check in plan.healthChecks" :key="check.id" class="check-card">
          <div class="check-card__top">
            <strong>{{ check.title }}</strong>
            <span class="status-pill" :class="`status-pill--${check.tone}`">
              {{ check.statusLabel }}
            </span>
          </div>

          <div v-if="check.hasData !== false && check.score != null" class="score-bar-row">
            <div class="score-track" :aria-label="`${check.title}: ${check.score} out of 100`">
              <span class="score-fill" :class="`score-fill--${check.tone}`" :style="{ width: `${check.score}%` }" />
            </div>
            <span class="score-num">{{ check.score }}/100</span>
          </div>
          <p v-else class="score-unscored">Not scored — excluded from the overall rating</p>

          <p class="check-card__headline">{{ check.headlineValue }}</p>
          <p class="check-card__meaning">{{ check.plainMeaning }}</p>
          <p v-if="check.exampleSentence" class="check-card__example">{{ check.exampleSentence }}</p>
        </article>
      </div>
      </div>
    </section>

    <!-- 6. Before You Place Any Order: Tax, Safety & Change-My-Mind Checklist -->
    <section class="card" aria-label="Safety checks, tax rules, and what could change this plan">
      <div class="section-head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.guardrails"
          @click="toggleSection('guardrails')"
        >
          <h4>Before You Place Any Order</h4>
          <p>Four practical checks that protect real investors from avoidable mistakes.</p>
        </button>
        <div class="section-head__actions">
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.guardrails"
            @click="toggleSection('guardrails')"
          >
            <span>{{ openSections.guardrails ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.guardrails ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="openSections.guardrails" class="section-body">
        <div class="guardrail-grid">
        <article class="guardrail-tile">
          <span class="guardrail-tile__label">Tax timing</span>
          <strong class="guardrail-tile__badge">{{ plan.guardrails.taxBadge }}</strong>
          <p>{{ plan.guardrails.taxNote }}</p>
        </article>

        <article class="guardrail-tile">
          <span class="guardrail-tile__label">Portfolio balance</span>
          <p>{{ plan.guardrails.concentrationNote }}</p>
        </article>

        <article class="guardrail-tile">
          <span class="guardrail-tile__label">Market mood check</span>
          <p>{{ plan.guardrails.marketMoodNote }}</p>
        </article>

        <article class="guardrail-tile">
          <span class="guardrail-tile__label">How to place the order</span>
          <p>{{ plan.guardrails.liquidityNote }}</p>
        </article>
      </div>

      <div class="triggers-split">
        <div class="trigger-col trigger-col--good">
          <h5>What makes this plan even stronger</h5>
          <ul>
            <li v-for="(item, idx) in plan.guardrails.upgradeTriggers" :key="idx">{{ item }}</li>
          </ul>
        </div>
        <div class="trigger-col trigger-col--caution">
          <h5>Warning signs to pause or exit</h5>
          <ul>
            <li v-for="(item, idx) in plan.guardrails.downgradeTriggers" :key="idx">{{ item }}</li>
          </ul>
        </div>
      </div>
      </div>
    </section>

    <!-- 7. Sector Context (Collapsible so main plan stays clean) -->
    <section v-if="sectorAgg && sectorAgg.buckets?.length" class="card" aria-label="How Indian sectors are performing">
      <div class="section-head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.sectors"
          @click="toggleSection('sectors')"
        >
          <h4>How Different Indian Sectors Are Performing</h4>
          <p>Compare average returns, price bumps, and daily trading activity across sectors. Click any sector to see its best-performing stocks.</p>
        </button>
        <div class="section-head__actions">
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.sectors"
            @click="toggleSection('sectors')"
          >
            <span>{{ openSections.sectors ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.sectors ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="openSections.sectors" class="table-wrap">
        <table class="plain-table">
          <thead>
            <tr>
              <th>Sector</th>
              <th>Company Size</th>
              <th>Stocks Checked</th>
              <th>Average Total Return</th>
              <th>Typical Yearly Swing</th>
              <th>Daily Trading Volume (₹ Cr)</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(b, idx) in sectorAgg.buckets" :key="bucketKey(b) || idx">
              <tr
                class="sector-row"
                :class="{ 'sector-row--open': selectedSectorKey === bucketKey(b) }"
                role="button"
                tabindex="0"
                :aria-expanded="selectedSectorKey === bucketKey(b)"
                @click="toggleSector(b)"
                @keydown.enter.prevent="toggleSector(b)"
                @keydown.space.prevent="toggleSector(b)"
              >
                <td data-label="Sector">
                  <span class="sector-row__chevron" aria-hidden="true">{{ selectedSectorKey === bucketKey(b) ? '▾' : '▸' }}</span>
                  <strong>{{ b.sector }}</strong>
                </td>
                <td data-label="Company Size">{{ formatCapTier(b.cap_tier) }}</td>
                <td data-label="Stocks Checked">{{ b.stock_count }}</td>
                <td data-label="Average Total Return" :class="Number(b.avg_total_return_pct) >= 0 ? 'txt-good' : 'txt-caution'">
                  {{ Number(b.avg_total_return_pct) >= 0 ? '+' : '' }}{{ Number(b.avg_total_return_pct || 0).toFixed(1) }}%
                </td>
                <td data-label="Typical Yearly Swing">±{{ Number(b.avg_ann_vol_pct || 0).toFixed(1) }}%</td>
                <td data-label="Daily Trading Volume (₹ Cr)">₹{{ Number(b.total_adv20_cr || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 }) }} Cr</td>
              </tr>
              <tr v-if="selectedSectorKey === bucketKey(b)" class="sector-detail-row">
                <td colspan="6">
                  <div class="sector-stocks">
                    <div class="sector-stocks__head">
                      <strong>Best stocks in {{ b.sector }} · {{ formatCapTier(b.cap_tier) }}</strong>
                      <span>Ranked by historical total return. Tap Open Plan for exact buy/sell steps.</span>
                    </div>
                    <div v-if="b.top_stocks && b.top_stocks.length" class="sector-stocks__grid">
                      <div v-for="(s, sIdx) in b.top_stocks" :key="s.symbol" class="sector-stock-card">
                        <div class="sector-stock-card__top">
                          <span class="sector-stock-card__rank">#{{ sIdx + 1 }}</span>
                          <strong class="sector-stock-card__sym">{{ s.symbol }}</strong>
                          <span
                            class="sector-stock-card__ret"
                            :class="Number(s.total_return_pct) >= 0 ? 'txt-good' : 'txt-caution'"
                          >
                            {{ Number(s.total_return_pct) >= 0 ? '+' : '' }}{{ Number(s.total_return_pct || 0).toFixed(1) }}%
                          </span>
                        </div>
                        <div class="sector-stock-card__meta">
                          <span>Yearly swing: ±{{ Number(s.ann_vol_pct || 0).toFixed(1) }}%</span>
                          <span>Daily vol: ₹{{ Number(s.adv20_cr || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 }) }} Cr</span>
                        </div>
                        <button
                          type="button"
                          class="btn btn--ghost sector-stock-card__btn"
                          @click.stop="emit('select-stock', s.symbol)"
                        >
                          Open Plan
                        </button>
                      </div>
                    </div>
                    <p v-else class="sector-stocks__empty">No individual stock breakdown available for this sector yet.</p>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.plan-wrap {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.hero-card,
.card {
  padding: 1.2rem 1.3rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.hero-card {
  border-left-width: 4px;
}

.hero-card.tone--good { border-left-color: var(--good); }
.hero-card.tone--mixed { border-left-color: var(--warn); }
.hero-card.tone--caution { border-left-color: var(--danger); }

.hero-card__top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.65rem;
}

.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.24rem 0.68rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.01em;
  border: 1px solid var(--line);
}

.status-pill--good {
  color: var(--good);
  border-color: color-mix(in oklab, var(--good) 45%, var(--line));
  background: color-mix(in oklab, var(--good) 12%, transparent);
}

.status-pill--mixed {
  color: var(--warn);
  border-color: color-mix(in oklab, var(--warn) 45%, var(--line));
  background: color-mix(in oklab, var(--warn) 12%, transparent);
}

.status-pill--caution {
  color: var(--danger);
  border-color: color-mix(in oklab, var(--danger) 45%, var(--line));
  background: color-mix(in oklab, var(--danger) 12%, transparent);
}

.status-pill--neutral {
  color: var(--ink-soft);
  background: var(--canvas-lift);
}

.status-pill--action {
  font-size: 0.82rem;
}

.hero-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  font-size: 0.8rem;
  color: var(--ink-soft);
}

.hero-card__sample-warning {
  margin: 0.6rem 0 0;
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  border: 1px solid #e0a43a;
  background: #fff6e5;
  color: #6b4500;
  font-size: 0.85rem;
}

.hero-card__headline h3 {
  margin: 0;
  font-size: 1.35rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.hero-card__headline p {
  margin: 0.35rem 0 0;
  color: var(--ink-soft);
  max-width: 74ch;
  font-size: 0.96rem;
}

.privacy-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.85rem;
  border-radius: 10px;
  background: var(--canvas-lift);
  border: 1px dashed var(--line);
  font-size: 0.86rem;
  color: var(--ink-soft);
}

.privacy-bar__btn {
  padding: 0.3rem 0.7rem;
  font-size: 0.82rem;
}

.money-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.85rem;
}

.money-box {
  padding: 0.95rem 1.05rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.money-box--primary {
  border-color: color-mix(in oklab, var(--accent) 45%, var(--line));
  background: color-mix(in oklab, var(--accent) 8%, var(--canvas-lift));
}

.money-box__label {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  font-weight: 600;
}

.money-box__value {
  font-size: 1.32rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.money-box__sub {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--accent-text);
}

.money-box__note {
  margin: 0.25rem 0 0;
  font-size: 0.83rem;
  color: var(--ink-soft);
  line-height: 1.45;
}

.section-head,
.planner-bar__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.section-head h4,
.planner-bar__head h4 {
  margin: 0;
  font-size: 1.05rem;
}

.section-head p,
.planner-bar__head p {
  margin: 0.2rem 0 0;
  font-size: 0.87rem;
  color: var(--ink-soft);
  max-width: 72ch;
}

.planner-bar__head p {
  max-width: none;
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

.section-head__trigger:hover h4,
.section-head__trigger:hover h3 {
  color: var(--accent-text);
}

.section-head__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}

.section-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  white-space: nowrap;
}

.section-toggle-btn__chevron {
  font-size: 0.85em;
  line-height: 1;
}

.section-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.overall-rating {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(210px, 260px) 1fr;
  align-items: center;
  gap: 0.75rem 1.25rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--line);
  border-left: 4px solid var(--warn);
  border-radius: 10px;
  background: var(--canvas-lift);
}

.overall-rating--good { border-left-color: var(--good); }
.overall-rating--caution { border-left-color: var(--danger); }

.overall-rating__metric {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.overall-rating__copy {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding-left: 1.25rem;
  border-left: 1px solid var(--line);
}

.overall-rating__label {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  font-weight: 700;
}

.overall-rating__score-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.overall-rating__score {
  font-size: 1.55rem;
  line-height: 1;
  letter-spacing: -0.02em;
}

.overall-rating__score small {
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0;
  color: var(--ink-soft);
}

.overall-rating__track {
  width: 100%;
}

.overall-rating__summary {
  font-size: 0.86rem;
  color: var(--ink);
  line-height: 1.45;
}

.overall-rating__basis {
  font-size: 0.78rem;
  color: var(--ink-soft);
  line-height: 1.35;
}

@media (max-width: 640px) {
  .overall-rating {
    grid-template-columns: 1fr;
  }

  .overall-rating__copy {
    padding-left: 0;
    padding-top: 0.65rem;
    border-left: none;
    border-top: 1px solid var(--line);
  }
}

.planner-open {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.planner-open__help,
.planner-updated {
  margin: 0;
  font-size: 0.87rem;
  color: var(--ink-soft);
  max-width: none;
}

.planner-updated {
  color: var(--accent-text);
  font-weight: 600;
}

.planner-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0.85rem;
  align-items: start;
}

.ctrl-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.83rem;
  color: var(--ink-soft);
}

.ctrl-field small,
.history-window small {
  font-size: 0.78rem;
  line-height: 1.4;
  color: var(--ink-soft);
}

.history-window {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.75rem;
  font-size: 0.83rem;
  color: var(--ink-soft);
}

.history-window small {
  flex: 1 0 100%;
}

.history-window select {
  width: 14rem;
  max-width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--canvas);
  color: var(--ink);
  font: inherit;
  font-size: 0.92rem;
}

@media (max-width: 640px) {
  .history-window select {
    width: 100%;
  }
}

.ctrl-input {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 44px;
  padding: 0 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--canvas);
}

.ctrl-input__rupee {
  color: var(--ink-soft);
  font-size: 0.92rem;
  font-weight: 600;
}

.ctrl-field input,
.ctrl-field select {
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--canvas);
  color: var(--ink);
  font: inherit;
  font-size: 0.92rem;
}

.ctrl-input input {
  flex: 1;
  min-width: 0;
  align-self: stretch;
  padding-left: 0;
  padding-right: 0;
  border: 0;
  background: transparent;
}

.ctrl-hint {
  font-style: normal;
  font-size: 0.75rem;
  color: var(--accent-text);
  margin-left: 0.3rem;
}

.seg-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.seg-btn {
  min-height: 44px;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--canvas);
  color: var(--ink-soft);
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.seg-btn--active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 700;
}

.zone-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.75rem;
}

.zone-tile {
  padding: 0.85rem 0.95rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  border-top-width: 3px;
  background: var(--canvas-lift);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.zone-tile--caution { border-top-color: var(--danger); }
.zone-tile--good { border-top-color: var(--good); }
.zone-tile--accent { border-top-color: var(--accent); }
.zone-tile--current {
  border-top-color: var(--ink);
  background: color-mix(in oklab, var(--accent) 10%, var(--surface));
}
.zone-tile--mixed { border-top-color: var(--warn); }

.zone-tile__tag {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  font-weight: 700;
}

.zone-tile strong {
  font-size: 1.05rem;
}

.zone-tile p {
  margin: 0.15rem 0 0;
  font-size: 0.82rem;
  color: var(--ink-soft);
  line-height: 1.42;
}

.avg-sell-toggle {
  margin: 0 0 0.9rem;
}

.avg-sell-toggle label {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  font-weight: 650;
  cursor: pointer;
}

.avg-sell-toggle input {
  margin-top: 0.2rem;
}

.avg-sell-toggle p {
  margin: 0.3rem 0 0 1.45rem;
  font-size: 0.84rem;
  color: var(--ink-soft);
  line-height: 1.42;
}

.step-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));
  gap: 0.85rem;
}

.step-card {
  padding: 0.95rem 1.05rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  display: grid;
  grid-template-rows: auto auto 1fr;
  align-content: start;
  gap: 0.7rem;
  min-width: 0;
  text-align: left;
}

@supports (grid-template-rows: subgrid) {
  .step-card {
    grid-row: span 3;
    grid-template-rows: subgrid;
  }
}

.step-card__head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.4rem;
  min-width: 0;
}

.step-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  width: 100%;
}

.step-card__badge {
  flex-shrink: 0;
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
}

.step-card__title {
  font-size: 0.98rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.step-card__timing {
  font-size: 0.78rem;
  color: var(--ink-soft);
  text-align: right;
  line-height: 1.3;
}

.step-card__facts {
  display: flex;
  flex-direction: column;
  align-self: stretch;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--edge);
}

.fact-label {
  display: block;
  font-size: 0.74rem;
  color: var(--ink-soft);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.fact-val {
  display: block;
  margin-top: 0.1rem;
  font-size: 0.93rem;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.fact-val small {
  display: block;
  font-weight: 500;
  color: var(--ink-soft);
}

.step-card__notes {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.step-card__why,
.step-card__cancel {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-soft);
  line-height: 1.45;
}

.step-card__why strong,
.step-card__cancel strong {
  color: var(--ink);
}

.checks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 0.85rem;
}

.check-card {
  padding: 0.95rem 1.05rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.check-card__top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
}

.score-bar-row {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 0.6rem;
}

.score-track {
  height: 0.45rem;
  border-radius: 999px;
  background: color-mix(in oklab, var(--ink) 12%, transparent);
  overflow: hidden;
}

.score-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
}

.score-fill--good { background: var(--good); }
.score-fill--mixed { background: var(--warn); }
.score-fill--caution { background: var(--danger); }

.score-num {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-soft);
}

.score-unscored {
  margin: 0;
  font-size: 0.78rem;
  font-style: italic;
  color: var(--ink-soft);
}

.check-card__headline {
  margin: 0.1rem 0 0;
  font-size: 0.96rem;
  font-weight: 700;
}

.check-card__meaning {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-soft);
  line-height: 1.48;
}

.check-card__example {
  margin: 0.15rem 0 0;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--edge);
  font-size: 0.82rem;
  color: var(--ink);
  line-height: 1.45;
}

.guardrail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 0.75rem;
}

.guardrail-tile {
  padding: 0.85rem 0.95rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.guardrail-tile__label {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  font-weight: 700;
}

.guardrail-tile__badge {
  font-size: 0.88rem;
  color: var(--accent-text);
}

.guardrail-tile p {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-soft);
  line-height: 1.48;
}

.triggers-split {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.85rem;
}

.trigger-col {
  padding: 0.85rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  border-left-width: 3px;
  background: var(--canvas-lift);
}

.trigger-col--good { border-left-color: var(--good); }
.trigger-col--caution { border-left-color: var(--danger); }

.trigger-col h5 {
  margin: 0 0 0.45rem;
  font-size: 0.9rem;
}

.trigger-col ul {
  margin: 0;
  padding-left: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.84rem;
  color: var(--ink-soft);
}

.table-wrap {
  overflow-x: auto;
}

.plain-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.87rem;
}

.plain-table th,
.plain-table td {
  text-align: left;
  padding: 0.55rem 0.65rem;
  border-bottom: 1px solid var(--edge);
  white-space: nowrap;
}

.plain-table th {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--ink-soft);
}

.txt-good { color: var(--good); font-weight: 600; }
:root[data-theme="light"] .txt-good { color: #2f6b16; }
.txt-caution { color: var(--danger); font-weight: 600; }

.sector-row {
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.sector-row:hover,
.sector-row:focus-visible {
  background: var(--canvas-lift);
  outline: none;
}

.sector-row--open {
  background: var(--canvas-lift);
}

.sector-row__chevron {
  display: inline-block;
  width: 1rem;
  color: var(--ink-soft);
  font-size: 0.82rem;
}

.sector-detail-row td {
  white-space: normal;
  padding: 0.85rem 0.9rem;
  background: var(--canvas-lift);
}

.sector-stocks {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.sector-stocks__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.45rem;
}

.sector-stocks__head strong {
  font-size: 0.9rem;
}

.sector-stocks__head span {
  font-size: 0.8rem;
  color: var(--ink-soft);
}

.sector-stocks__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(215px, 1fr));
  gap: 0.65rem;
}

.sector-stock-card {
  padding: 0.7rem 0.8rem;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.sector-stock-card__top {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.sector-stock-card__rank {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.12rem 0.42rem;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
}

.sector-stock-card__sym {
  font-size: 0.92rem;
}

.sector-stock-card__ret {
  margin-left: auto;
  font-size: 0.86rem;
}

.sector-stock-card__meta {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.78rem;
  color: var(--ink-soft);
}

.sector-stock-card__btn {
  align-self: flex-start;
  margin-top: 0.15rem;
  padding: 0.3rem 0.65rem;
  font-size: 0.8rem;
}

.sector-stocks__empty {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-soft);
}

@media (max-width: 1023px), (max-height: 500px) and (orientation: landscape) {
  .table-wrap:has([data-label]) {
    overflow: visible;
  }

  .plain-table:has([data-label]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
    width: 100%;
    max-width: 100%;
  }

  .plain-table:has([data-label]) thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
  }

  .plain-table:has([data-label]) tbody,
  .plain-table:has([data-label]) tr,
  .plain-table:has([data-label]) td {
    display: block;
    width: 100%;
    max-width: 100%;
    min-width: 0;
  }

  .plain-table:has([data-label]) tbody tr.sector-row {
    padding: 0.85rem 1rem;
    border: 1px solid var(--line);
    border-radius: var(--radius, 12px);
    background: var(--canvas-lift);
  }

  .plain-table:has([data-label]) td {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.28rem 0;
    border: 0;
    white-space: normal;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .plain-table:has([data-label]) [data-label]::before {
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

  .plain-table:has([data-label]) button,
  .plain-table:has([data-label]) a {
    min-height: 2.75rem;
  }

  .plain-table:has([data-label]) tr.sector-detail-row td {
    display: block;
    text-align: left;
    padding: 0.35rem 0 0;
  }
}
</style>
