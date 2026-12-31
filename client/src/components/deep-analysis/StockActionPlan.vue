<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
import {checkBadgeStatus,checkStatus} from '../../utils/deepAnalysisDetailStatus.js';
import {actionStatus,zoneStatus,taxTimingStatus,checklistStatus,observedDirection,ratingStatus,regimeStatus} from '../../utils/deepAnalysisWorkspaceStatus.js';
import FinancialGrowthCard from './FinancialGrowthCard.vue';
import StandingPeerComparison from './StandingPeerComparison.vue';
import { computed, nextTick, ref } from 'vue';
import SectionExit from './SectionExit.vue';
import { Info } from '@lucide/vue';
import AppDrawer from '../ui/AppDrawer.vue';
import AnalystTargetsCard from './AnalystTargetsCard.vue';
import StockDividendCard from './StockDividendCard.vue';
import StockForecastCard from './StockForecastCard.vue';
import {
  RISK_STYLE_OPTIONS,
  formatInrPlain,
  formatPricePlain,
  formatPriceRange,
  formatSharesLabel,
} from '../../utils/deepAnalysisPlan.js';
import { scoreLabel } from '../../utils/deepAnalysisScoreLabel.js';
import { displayPrivateValue, maskPositionText } from '../../utils/rupeePrivacy.js';

const YEAR_OPTIONS = [20, 15, 10, 5, 3, 1];

const props = defineProps({
  compact: Boolean,
  analysisSummary: { type: Object, default: null },
  plan: { type: Object, default: null },
  financialGrowth: { type: Object, default: null },
  sectorAgg: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  years: { type: Number, default: 10 },
  riskStyle: { type: String, default: 'balanced' },
  valuesHidden: { type: Boolean, default: false },
  analystTargets: { type: Object, default: null },
  stockForecast: { type: Object, default: null },
  dividendQuote: { type: Object, default: null },
  marketProvenance: { type: Object, default: null },
  allowSellBelowAverage: { type: Boolean, default: false },
  portfolioConnected: { type: Boolean, default: false },
});

const emit = defineEmits([
  'update:years',
  'update:riskStyle',
  'refresh',
  'toggle-values',
  'open-screener',
  'select-stock',
  'update:allowSellBelowAverage',
]);

const openSections = ref({
  hero: true,
  rating: true,
  zones: !props.compact,
  staggered: !props.compact,
  steps: !props.compact,
  guardrails: !props.compact,
  sectors: true,
});
const staggeredTabChoice = ref(null);
const activeStaggeredTab = computed(
  () => staggeredTabChoice.value || props.plan?.staggeredStrategy?.defaultTab || 'profit',
);
const selectedSectorKey = ref(null);
const verdictDetailsOpen = ref(false);
const ratingSections = computed(() => {
  const sections = props.plan?.ratingSections ?? [];
  if (sections.some(({ id }) => id === 'finance') || props.dividendQuote?.data?.dividendPerShare == null) return sections;

  const finance = { id: 'finance', label: 'Finance', checks: [] };
  const nextArea = sections.findIndex(({ id }) => ['price', 'value', 'standing'].includes(id));
  return nextArea < 0 ? [...sections, finance] : [
    ...sections.slice(0, nextArea), finance, ...sections.slice(nextArea),
  ];
});

function toggleSection(key) {
  const open = !openSections.value[key];
  if (props.compact) openSections.value = {};
  openSections.value[key] = open;
}

async function closeSubsection(key, event) {
  const trigger = event.currentTarget.closest('section')?.querySelector('.section-head__trigger');
  openSections.value[key] = false;
  await nextTick();
  trigger?.focus({preventScroll:true});
  trigger?.scrollIntoView({block:'start'});
}

const comfortProfile = computed(
  () => RISK_STYLE_OPTIONS.find((opt) => opt.id === props.riskStyle) || RISK_STYLE_OPTIONS[1],
);

const comfortCapNote = computed(
  () => `Keep any one company under ${comfortProfile.value.maxSinglePct}% of your portfolio.`,
);

const historyStatus = computed(() => {
  if (props.loading) return `Checking the last ${props.years} ${props.years === 1 ? 'year' : 'years'}…`;
  const effectiveYears = props.plan?.yearsRequested ?? props.years;
  const checked = props.plan?.historyLabel || `${effectiveYears} ${effectiveYears === 1 ? 'year' : 'years'}`;
  return `Verdict uses ${checked} of available history.`;
});

function bucketKey(b) {
  return `${b?.sector || ''}|${b?.cap_tier || ''}`;
}

function toggleSector(b) {
  const key = bucketKey(b);
  selectedSectorKey.value = selectedSectorKey.value === key ? null : key;
}

const toneClass = computed(() => {
  const t = actionStatus(props.plan,props.valuesHidden);
  return `tone--${t}`;
});

function maskableInr(value) {
  return displayPrivateValue(value, props.valuesHidden, formatInrPlain, '₹••••');
}

function privateCopy(value) {
  const liquidityNote = props.plan?.decision?.advNote;
  const text = props.valuesHidden && liquidityNote ? String(value ?? '').replace(liquidityNote, '').trim() : value;
  return maskPositionText(text, props.valuesHidden);
}

function positionTrigger(value) {
  return maskPositionText(value, props.valuesHidden && props.plan?.position?.owned);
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

function sectionObservation(id) {
  return props.analysisSummary?.rows?.find(row=>row.id===id);
}

function isScored(item) {
  return checkStatus(item)!=='unknown';
}

function displayedRating(plan) {
  return plan?.overallRating?.score != null ? plan.overallRating : (plan?.researchRating || plan?.overallRating);
}

function headlineScore(plan) {
  return displayedRating(plan)?.score ?? null;
}

function ratingTitle(plan) {
  return displayedRating(plan) === plan?.researchRating && plan?.researchRating ? 'Research rating' : 'Overall rating';
}

function weightTitle(plan, id) {
  return plan?.healthChecks?.find((check) => check.id === id)?.title || id;
}

</script>

<template>
  <div v-if="plan" class="plan-wrap">
    <div v-if="!compact" class="filter-bar" role="group" aria-label="Stock Plan filters">
      <div class="filter-bar__group">
        <span id="history-filter-label" class="filter-bar__label">Judge this stock using</span>
        <div class="seg-group" role="group" aria-labelledby="history-filter-label">
          <button
            v-for="option in YEAR_OPTIONS"
            :key="option"
            type="button"
            class="seg-btn"
            :class="{ 'seg-btn--active': years === option }"
            :aria-pressed="years === option"
            :disabled="loading"
            @click="emit('update:years', option)"
          >
            {{ option }} {{ option === 1 ? 'year' : 'years' }}
          </button>
        </div>
        <small>Longer history includes more crashes, so growth and worst-fall scores can change.</small>
        <small class="history-status" role="status" aria-live="polite">{{ historyStatus }}</small>
      </div>

      <div class="filter-bar__group">
        <span id="taste-filter-label" class="filter-bar__label">How much of one company feels safe?</span>
        <div class="seg-group" role="group" aria-labelledby="taste-filter-label">
          <button
            v-for="opt in RISK_STYLE_OPTIONS"
            :key="opt.id"
            type="button"
            class="seg-btn"
            :class="{ 'seg-btn--active': riskStyle === opt.id }"
            :aria-pressed="riskStyle === opt.id"
            @click="emit('update:riskStyle', opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>
        <small>{{ comfortCapNote }}</small>
      </div>

      <button type="button" class="btn btn--ghost filter-bar__refresh" :disabled="loading" @click="emit('refresh')">
        {{ loading ? 'Updating…' : 'Refresh prices' }}
      </button>
    </div>

    <!-- 1. Decision Hero: Verdict + Action + Rupee Ranges -->
    <section class="hero-card" :class="toneClass" :data-da-status="actionStatus(plan, valuesHidden)" :aria-label="compact ? 'Position and rating details' : 'Stock verdict and next step summary'" >
      <div class="hero-card__top">
        <div class="hero-card__bar">
          <div v-if="!compact" class="pill-row">
            <AnalysisStatus :status="plan.isSampleData?'unknown':ratingStatus(headlineScore(plan))" :label="plan.verdict.score == null ? (headlineScore(plan) == null ? 'Not enough data' : `${displayedRating(plan).label} · ${headlineScore(plan)}/100`) : `${plan.verdict.label} · ${plan.verdict.score}/100`" :provisional="displayedRating(plan)?.provisional || ratingTitle(plan)==='Research rating'"/>
            <AnalysisStatus class="status-pill--action" :status="actionStatus(plan,valuesHidden)" :label="plan.action.badge"/>
            <AnalysisStatus :status="regimeStatus(plan.guardrails.marketMoodCode)" :label="regimeStatus(plan.guardrails.marketMoodCode)==='unknown'?'Market mood unavailable':'Market mood: '+plan.guardrails.marketMoodLabel"/>
          </div>
          <div class="hero-card__actions">
            <button
              type="button"
              class="verdict-info"
              aria-label="Why this verdict"
              title="Why this verdict"
              aria-haspopup="dialog"
              :aria-expanded="verdictDetailsOpen"
              @click="verdictDetailsOpen = true"
            >
              <Info class="ui-icon" aria-hidden="true" />
            </button>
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
        </div>
        <div class="hero-card__meta">
          <span>{{ plan.symbol }} · {{ plan.sector }}</span>
          <span v-if="plan.asOfDate">History through {{ plan.asOfDate }}</span>
          <span>{{ plan.dataSourceLabel }}</span>
          <span v-if="marketProvenance?.provider">
            {{ marketProvenance.provider }}
            <template v-if="marketProvenance.effectiveDate || marketProvenance.effectiveAt">
              · {{ String(marketProvenance.effectiveDate || marketProvenance.effectiveAt).slice(0, 10) }}
            </template>
            <template v-if="marketProvenance.datasetRevision != null">
              · Dataset revision {{ marketProvenance.datasetRevision }}
            </template>
          </span>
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
          <h3 v-if="!compact">{{ plan.action.title }}</h3>
          <h3 v-else>Position details</h3>
          <p v-if="!compact || !plan.actionAdviceBlocked">{{ privateCopy(plan.action.subtitle) }}</p>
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
        <article v-if="!plan.actionAdviceBlocked" class="money-box money-box--primary">
          <span class="money-box__label">{{ plan.amountRange.label }}</span>
          <strong class="money-box__value">
            <template v-if="plan.amountRange.kind === 'hold'">
              Keep holding
            </template>
            <template v-else-if="plan.amountRange.kind === 'none'">
              Do not add now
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
            {{ positionTrigger(formatPricePlain(plan.amountRange.sharePrice || plan.position.currentPrice)) }}/share
          </span>
          <p class="money-box__note">{{ privateCopy(plan.amountRange.note) }}</p>
          <p v-if="plan.decision?.remainingNote" class="money-box__note">{{ privateCopy(plan.decision.remainingNote) }}</p>
          <p v-if="!valuesHidden && plan.decision?.advNote" class="money-box__note">{{ plan.decision.advNote }}</p>
        </article>

        <article v-if="!plan.actionAdviceBlocked && (!plan.stockInput?.snapshot || headlineScore(plan) != null)" class="money-box">
          <span class="money-box__label">Safe total holding size for {{ plan.symbol }}</span>
          <strong class="money-box__value">
            {{ maskableRange(plan.position.targetValueMinInr, plan.position.targetValueMaxInr) }}
          </strong>
          <span class="money-box__sub">
            {{ plan.position.targetWeightMinPct }}% – {{ plan.position.targetWeightMaxPct }}% of your portfolio
          </span>
          <p class="money-box__note">
            Safe ceiling for any one company ({{ plan.position.riskLabel }}):
            {{ plan.position.maxSinglePct }}% ({{ maskableInr(plan.position.hardCapInr) }}).
          </p>
        </article>

        <article class="money-box">
          <span class="money-box__label">What you hold right now</span>
          <template v-if="plan.position.owned && plan.position.currentValue != null">
            <strong class="money-box__value">
              {{ maskableInr(plan.position.currentValue) }}
            </strong>
            <span class="money-box__sub">
              {{ valuesHidden ? '•••' : plan.position.shares.toLocaleString('en-IN') }} shares ·
              <template v-if="plan.position.currentWeightPct != null">{{ valuesHidden ? '••••%' : plan.position.currentWeightPct.toFixed(1)+'%' }} of portfolio</template>
            </span>
            <p class="money-box__note">
              <template v-if="plan.position.avgBuyPrice != null">
                Avg buy {{ displayPrivateValue(plan.position.avgBuyPrice, valuesHidden, formatPricePlain, '₹••••') }} ·
              </template>
              <template v-if="plan.position.profitLossInr != null">
                <span :data-da-status="valuesHidden?'unknown':observedDirection(plan.position.profitLossInr)" class="semantic-text">
                  {{ valuesHidden?'P&L':plan.position.profitLossInr < 0 ? 'Loss' : 'Gain' }}
                  {{ maskableSignedInr(plan.position.profitLossInr) }}
                  <template v-if="!valuesHidden && plan.position.profitLossPct != null">
                    ({{ plan.position.profitLossPct >= 0 ? '+' : '' }}{{ plan.position.profitLossPct }}%)
                  </template>
                </span>
              </template>
            </p>
          </template>
          <template v-else-if="plan.actionAdviceBlocked && plan.position.shares">
            <strong class="money-box__value">{{ valuesHidden ? '•••' : plan.position.shares.toLocaleString('en-IN') }} shares</strong>
            <span class="money-box__sub">
              Current share price: {{ plan.position.currentPrice == null ? 'Not available' : formatPricePlain(plan.position.currentPrice) }}
            </span>
          </template>
          <template v-else>
            <strong class="money-box__value">Not owned yet</strong>
            <span class="money-box__sub">
              Current share price: {{ plan.position.currentPrice == null ? 'Not available' : formatPricePlain(plan.position.currentPrice) }}
            </span>
            <p class="money-box__note">
              {{ portfolioConnected
                ? 'Rupee ranges follow your connected portfolio and the taste you picked above.'
                : 'Rupee ranges follow the taste you picked above.' }}
            </p>
          </template>
        </article>
      </div>
      </div>
      <SectionExit v-if="openSections.hero" title="Position details" label="Collapse section" :sticky="!compact" @close="closeSubsection('hero',$event)"/>
    </section>

    <StockForecastCard
      v-if="!compact && stockForecast && stockForecast.symbol === plan.symbol"
      :view="stockForecast"
      :rating-enabled="!plan.isSampleData && (!analysisSummary || Boolean(sectionObservation('outlook')?.sectionRating))"
    />

    <AnalystTargetsCard
      v-if="analystTargets && analystTargets.symbol === plan.symbol"
      :view="plan.actionAdviceBlocked && !plan.ratingAdviceBlocked ? { ...analystTargets, rank: null, buying: '', holding: '', selling: '' } : analystTargets"
    />

    <section v-if="!compact" class="card rating-card" aria-label="Stock rating by core area">
      <div class="section-head rating-card__head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.rating"
          @click="toggleSection('rating')"
        >
          <h4>Rating by core area</h4>
          <p>
            Area scores use {{ plan.historyLabel || `${plan.yearsRequested} years` }} of price history and company reports, with clearly labelled current provider observations where available. Coverage counts the checks that could be scored in each area.
          </p>
        </button>
        <div class="section-head__actions">
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.rating"
            @click="toggleSection('rating')"
          >
            <span>{{ openSections.rating ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.rating ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="openSections.rating" class="section-body">
        <aside
          class="overall-rating"
          :class="`overall-rating--${displayedRating(plan)?.tone || plan.verdict.code}`"
          :aria-label="headlineScore(plan) == null ? 'Overall rating: Not enough data' : `${ratingTitle(plan)}: ${headlineScore(plan)} out of 100, ${displayedRating(plan)?.label || plan.verdict.label}`"
        >
          <div class="overall-rating__metric">
            <span class="overall-rating__label">{{ ratingTitle(plan) }}</span>
            <span class="overall-rating__score-row">
              <strong v-if="headlineScore(plan) == null" class="overall-rating__score">Not enough data</strong>
              <template v-else>
                <strong class="overall-rating__score">{{ headlineScore(plan) }}<small>/100</small></strong>
                <AnalysisStatus :status="ratingStatus(headlineScore(plan))" :label="displayedRating(plan)?.label || plan.verdict.label" :provisional="displayedRating(plan)?.provisional || ratingTitle(plan)==='Research rating'"/>
              </template>
            </span>
            <span v-if="headlineScore(plan) != null" class="score-track overall-rating__track" role="img" :aria-label="`${ratingTitle(plan)} bar: ${headlineScore(plan)} out of 100`">
              <span
                class="score-fill"
                :data-da-status="ratingStatus(headlineScore(plan))"
                :style="{ width: `${headlineScore(plan)}%` }"
              />
            </span>
          </div>
          <div v-if="displayedRating(plan)?.summary || displayedRating(plan)?.basisNote" class="overall-rating__copy">
            <span v-if="displayedRating(plan)?.summary" class="overall-rating__summary">{{ displayedRating(plan).summary }}</span>
            <span v-if="displayedRating(plan)?.basisNote" class="overall-rating__basis">{{ displayedRating(plan).basisNote }}</span>
            <span v-if="headlineScore(plan) == null && plan.overallRating?.availableEvidenceScore != null" class="overall-rating__summary">
              Available-evidence score: {{ plan.overallRating.availableEvidenceScore }}/100 (partial assessment, not an overall rating).
            </span>
            <span v-if="plan.overallRating?.score == null && plan.researchRating" class="overall-rating__basis">
              Applicable checks: {{ plan.overallRating.coverageUsed }} / {{ plan.overallRating.coverageApplicable }} checks.
            </span>
            <span v-if="plan.overallRating?.score == null && plan.overallRating?.missingCheckTitles?.length" class="overall-rating__basis">
              Evidence still needed: {{ plan.overallRating.missingCheckTitles.join(', ') }}.
            </span>
          </div>
        </aside>

        <div v-if="plan.overallRating?.score == null && plan.researchRating?.companyChecks?.length" class="checks-grid" aria-label="Common financial research checks">
          <article v-for="metric in plan.researchRating.companyChecks" :key="metric.id" class="check-card">
            <div class="check-card__top"><strong>{{ metric.title }}</strong><AnalysisStatus :status="ratingStatus(metric.score)" :label="metric.score+'/100'" provisional/></div>
            <p>{{ metric.value.toFixed(2) }}% · {{ metric.period }}</p>
            <small>{{ metric.source }}</small>
          </article>
        </div>

        <p v-if="!ratingSections.length" class="rating-empty" role="status">
          Area ratings could not be loaded for {{ plan.symbol }} yet. Refresh prices to try again.
        </p>
        <ul v-if="plan.scoreWeights" class="score-weights" aria-label="Score weights for this business type">
          <li v-for="(weight, id) in plan.scoreWeights" :key="id">{{ weightTitle(plan, id) }} {{ weight }}</li>
        </ul>
        <div v-if="ratingSections.length" class="rating-sections">
          <article
            v-for="section in ratingSections"
            :key="section.id"
            class="rating-section"
            :aria-label="section.checks.length === 0 ? section.label : isScored(section) ? `${section.label} rating: ${section.score} out of 100, ${scoreLabel(section.score).label}` : `${section.label} rating: ${section.labelText || 'Not enough data'}`"
          >
            <header class="rating-section__head">
              <div class="rating-section__title">
                <h5>{{ section.label }}</h5>
                <p v-if="isScored(section)" class="rating-section__score">
                  {{ section.score }}<small>/100</small>
                </p>
              </div>
              <AnalysisStatus v-if="isScored(section)" :status="ratingStatus(section.score)" :label="scoreLabel(section.score).label" :provisional="section.provisional"/>
              <AnalysisStatus v-else-if="sectionObservation(section.id)?.sectionRating && section.id !== 'growth'" :status="sectionObservation(section.id).sectionRating.status" :label="sectionObservation(section.id).sectionRating.label" :provisional="sectionObservation(section.id).sectionRating.provisional"/>
              <AnalysisStatus v-else-if="section.checks.length" status="unknown" :label="section.labelText || 'Not enough data'"/>
              <p v-if="!isScored(section) && sectionObservation(section.id)?.sectionRating && section.id !== 'growth'" class="rating-section__coverage">{{ sectionObservation(section.id).reason }}</p>
              <p v-if="section.coverageApplicable > 0" class="rating-section__coverage">
                {{ section.hasUnscoredReportedChecks ? `Reported ${section.reportedChecksCount} / ${section.coverageApplicable} · Scored ${section.coverageLabel}` : `Coverage ${section.coverageLabel}` }}
              </p>
            </header>
            <div
              v-if="isScored(section)"
              class="score-track rating-section__track"
              role="img"
              :aria-label="`${section.label}: ${section.score} out of 100`"
            >
              <span class="score-fill" :data-da-status="ratingStatus(section.score)" :style="{ width: `${section.score}%` }" />
            </div>
            <FinancialGrowthCard v-if="section.id === 'growth'" :growth="financialGrowth" />
            <div class="checks-grid">
              <article v-for="check in section.checks" :key="check.id" class="check-card" :class="{ 'check-card--standing': check.id === 'peerRank' }">
                <div class="check-card__top">
                  <strong>{{ check.title }}</strong>
                  <AnalysisStatus :status="checkBadgeStatus(check)" :label="check.statusLabel || (isScored(check)?check.score+'/100':(check.hasData?'Reported figure':'Evidence needed'))" :provisional="check.provisional"/>
                </div>
                <div v-if="isScored(check)" class="score-bar-row">
                  <div class="score-track" role="img" :aria-label="`${check.title}: ${check.score} out of 100`">
                    <span class="score-fill" :data-da-status="checkStatus(check)" :style="{ width: `${check.score}%` }" />
                  </div>
                  <span class="score-num">{{ check.score }}/100</span>
                </div>
                <p v-else-if="check.hasData && check.status === 'ok'" class="score-unscored">Reported figure · rating basis incomplete</p>
                <p v-if="check.headlineValue !== check.statusLabel" class="check-card__headline">{{ check.headlineValue }}</p>
                <p class="check-card__meaning">{{ check.plainMeaning }}</p>
                <StandingPeerComparison v-if="check.id === 'peerRank'" :check="check" :values-hidden="valuesHidden" />
                <a v-if="check.sourceUrl" :href="check.sourceUrl" :aria-label="`View filing for ${check.title}`" target="_blank" rel="noopener noreferrer">View filing</a>
                <a v-if="check.comparisonSourceUrl" :href="check.comparisonSourceUrl" :aria-label="`View comparison filing for ${check.title}`" target="_blank" rel="noopener noreferrer">Comparison filing</a>
                <p v-if="check.exampleSentence" class="check-card__example">{{ check.exampleSentence }}</p>
              </article>
              <StockDividendCard
                v-if="section.id === 'finance' && dividendQuote"
                :quote="dividendQuote"
                :section-rating="sectionObservation('dividend')?.sectionRating"
                :plan="plan"
                :values-hidden="valuesHidden"
              />
            </div>
          </article>
        </div>
      </div>
      <SectionExit v-if="openSections.rating" title="Stock rating" label="Collapse section" :sticky="!compact" @close="closeSubsection('rating',$event)"/>
    </section>

    <!-- 3. Visual Price Zones Map -->
    <section v-if="!plan.actionAdviceBlocked" class="card" aria-label="Price zones for buying, holding, and reviewing valuation">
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
              Observed trading range (up to 1 year): {{ formatPricePlain(plan.priceZones.low52w) }} to {{ formatPricePlain(plan.priceZones.high52w) }}.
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
        <article class="zone-tile zone-tile--caution" :data-da-status="zoneStatus('review',plan.priceZones.reviewLevelPrice)">
          <AnalysisStatus :status="zoneStatus('review',plan.priceZones.reviewLevelPrice)" label="Review level"/>
          <strong>
            <template v-if="plan.priceZones.reviewLevelPrice">
              {{ plan.priceZones.reviewLevelLabel }} {{ formatPricePlain(plan.priceZones.reviewLevelPrice) }}
            </template>
            <template v-else>Not available</template>
          </strong>
          <p>This review line is the history low. It is not a band and not an automatic sale.</p>
        </article>

        <article v-if="plan.priceZones.buyRangeHigh" class="zone-tile zone-tile--accent" :data-da-status="zoneStatus('add',plan.priceZones.buyRangeHigh)">
          <AnalysisStatus :status="zoneStatus('add',plan.priceZones.buyRangeHigh)" label="Add range"/>
          <strong>
            {{ formatPriceRange(plan.priceZones.buyRangeLow, plan.priceZones.buyRangeHigh) }}
          </strong>
          <p>This analyst target scenario spans the published low to the mean divided by 1.10.</p>
        </article>

        <article v-if="plan.priceZones.holdRangeHigh" class="zone-tile zone-tile--hold" :data-da-status="zoneStatus('hold',plan.priceZones.holdRangeHigh)">
          <AnalysisStatus :status="zoneStatus('hold',plan.priceZones.holdRangeHigh)" label="Hold range"/>
          <strong>
            {{ formatPriceRange(plan.priceZones.holdRangeLow, plan.priceZones.holdRangeHigh) }}
          </strong>
          <p>Hold while the price is in this range.</p>
        </article>

        <article class="zone-tile zone-tile--current" :data-da-status="zoneStatus('current',plan.priceZones.currentPrice)">
          <AnalysisStatus :status="zoneStatus('current',plan.priceZones.currentPrice)" :label="plan.stockInput?.snapshot?.executionPrice?.status==='ok'?'Today’s share price':'Reference price'"/>
          <strong>{{ formatPricePlain(plan.priceZones.currentPrice) }}</strong>
          <p>
            2.5-month avg: {{ formatPricePlain(plan.priceZones.avg50) }} ·
            1-year avg: {{ formatPricePlain(plan.priceZones.avg200) }}
          </p>
        </article>

        <article v-if="plan.priceZones.trimReviewPrice" class="zone-tile zone-tile--mixed" :data-da-status="zoneStatus('valuation',plan.priceZones.trimReviewPrice)">
          <AnalysisStatus :status="zoneStatus('valuation',plan.priceZones.trimReviewPrice)" label="Review valuation"/>
          <strong>
            {{ formatPricePlain(plan.priceZones.trimReviewPrice) }}
            <template v-if="plan.priceZones.stretchSellPrice">
              – {{ formatPricePlain(plan.priceZones.stretchSellPrice) }}
            </template>
          </strong>
          <p v-if="plan.priceZones.zoneLabel === 'Above all analyst targets'">
            Above all analyst targets. Do not add.
          </p>
          <p v-else>
            Review valuation when the price is above the mean target.
          </p>
        </article>

        <p v-if="plan.priceZones.historyOnly" class="zone-history-note">
          No buy, hold, or sell bands. Price history only.
        </p>
      </div>
      <SectionExit v-if="openSections.zones" title="Price zones" label="Collapse section" :sticky="!compact" @close="closeSubsection('zones',$event)"/>
    </section>

    <!-- 3b. Staggered Buy & Profit-Booking Plan -->
    <section
      v-if="plan.staggeredStrategy && !plan.actionAdviceBlocked"
      class="card staggered-card"
      :aria-label="`Staggered buy and ${plan.staggeredStrategy.profitLadder.title.toLowerCase()} strategy for ${plan.symbol}`"
    >
      <div class="section-head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.staggered"
          @click="toggleSection('staggered')"
        >
          <h4>Staggered Buy &amp; {{ plan.staggeredStrategy.profitLadder.title }} Plan</h4>
          <p>
            {{ activeStaggeredTab === 'profit'
              ? privateCopy(plan.staggeredStrategy.profitLadder.summary)
              : privateCopy(plan.staggeredStrategy.buyLadder.summary) }}
          </p>
        </button>
        <div class="section-head__actions">
          <div class="staggered-tabs" role="tablist" aria-label="Staggered strategy view">
            <button
              type="button"
              role="tab"
              class="staggered-tab"
              :class="{ 'staggered-tab--active': activeStaggeredTab === 'profit' }"
              :aria-selected="activeStaggeredTab === 'profit'"
              @click="staggeredTabChoice = 'profit'"
            >
              {{ plan.staggeredStrategy.profitLadder.tabLabel }}
            </button>
            <button
              v-if="plan.action.code !== 'sell'"
              type="button"
              role="tab"
              class="staggered-tab"
              :class="{ 'staggered-tab--active': activeStaggeredTab === 'buy' }"
              :aria-selected="activeStaggeredTab === 'buy'"
              @click="staggeredTabChoice = 'buy'"
            >
              Buy Ladder (30/35/35%)
            </button>
          </div>
          <button
            type="button"
            class="btn btn--ghost section-toggle-btn"
            :aria-expanded="openSections.staggered"
            @click="toggleSection('staggered')"
          >
            <span>{{ openSections.staggered ? 'Hide' : 'Show' }}</span>
            <span class="section-toggle-btn__chevron" aria-hidden="true">{{ openSections.staggered ? '▾' : '▸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="openSections.staggered && activeStaggeredTab === 'profit'" class="staggered-body">
        <p v-if="plan.staggeredStrategy.profitLadder.taxNudge" class="staggered-tax-nudge">
          {{ privateCopy(plan.staggeredStrategy.profitLadder.taxNudge) }}
        </p>
        <ol class="staggered-list">
          <li
            v-for="tranche in plan.staggeredStrategy.profitLadder.tranches"
            :key="tranche.id"
            class="staggered-row"
          >
            <div class="staggered-row__top">
              <strong class="staggered-row__title">{{ tranche.label }}</strong>
              <AnalysisStatus :status="valuesHidden?'unknown':'forecast'" :label="valuesHidden?'Sell slice hidden':'Sell '+tranche.pct+'%'"/>
            </div>
            <div class="staggered-row__facts">
              <div>
                <span class="fact-key">Trigger price</span>
                <span class="fact-val">{{ positionTrigger(tranche.triggerText) }}</span>
              </div>
              <div v-if="tranche.shares > 0">
                <span class="fact-key">Estimated slice</span>
                <span class="fact-val">
                  {{ valuesHidden ? '₹•••' : formatInrPlain(tranche.estInr) }}
                  <small>({{ valuesHidden ? '••• shares' : `${tranche.shares.toLocaleString('en-IN')} ${tranche.shares === 1 ? 'share' : 'shares'}` }})</small>
                </span>
              </div>
            </div>
            <p class="staggered-row__note"><strong>Why:</strong> {{ privateCopy(tranche.purpose) }}</p>
            <p class="staggered-row__note"><AnalysisStatus status="mixed" label="Pause / skip:"/> {{ privateCopy(tranche.pauseIf) }}</p>
          </li>

          <li v-if="plan.staggeredStrategy.profitLadder.showCore" class="staggered-row staggered-row--core">
            <div class="staggered-row__top">
              <strong class="staggered-row__title">Core Hold · Never sell 100%</strong>
              <AnalysisStatus :status="valuesHidden?'unknown':'forecast'" :label="valuesHidden?'Core slice hidden':'Keep '+plan.staggeredStrategy.profitLadder.coreHoldPct+'%'"/>
            </div>
            <div class="staggered-row__facts">
              <div>
                <span class="fact-key">Safety trail</span>
                <span class="fact-val">Hold while above {{ positionTrigger(formatPricePlain(plan.staggeredStrategy.profitLadder.trailPrice)) }}</span>
              </div>
              <div v-if="plan.staggeredStrategy.profitLadder.coreShares > 0">
                <span class="fact-key">Core stake kept</span>
                <span class="fact-val">
                  {{ valuesHidden ? '₹•••' : formatInrPlain(plan.staggeredStrategy.profitLadder.coreEstInr) }}
                  <small>({{ valuesHidden ? '••• shares' : `${plan.staggeredStrategy.profitLadder.coreShares.toLocaleString('en-IN')} ${plan.staggeredStrategy.profitLadder.coreShares === 1 ? 'share' : 'shares'}` }})</small>
                </span>
              </div>
            </div>
            <p class="staggered-row__note">
              <strong>Why:</strong> {{ plan.staggeredStrategy.profitLadder.coreWhy }}
            </p>
          </li>
        </ol>
      </div>

      <div v-else-if="openSections.staggered && activeStaggeredTab === 'buy'" class="staggered-body">
        <ol class="staggered-list">
          <li
            v-for="tranche in plan.staggeredStrategy.buyLadder.tranches"
            :key="tranche.id"
            class="staggered-row"
          >
            <div class="staggered-row__top">
              <strong class="staggered-row__title">{{ tranche.label }}</strong>
              <AnalysisStatus status="forecast" :label="tranche.pct+'% of budget'"/>
            </div>
            <div class="staggered-row__facts">
              <div>
                <span class="fact-key">Trigger price</span>
                <span class="fact-val">{{ positionTrigger(tranche.triggerText) }}</span>
              </div>
              <div v-if="tranche.amountInr > 0">
                <span class="fact-key">Planned slice</span>
                <span class="fact-val">
                  {{ valuesHidden ? '₹•••' : formatInrPlain(tranche.amountInr) }}
                  <small v-if="tranche.shares > 0">({{ valuesHidden ? '••• shares' : `about ${tranche.shares.toLocaleString('en-IN')} ${tranche.shares === 1 ? 'share' : 'shares'}` }})</small>
                </span>
              </div>
            </div>
            <p class="staggered-row__note"><strong>Why:</strong> {{ privateCopy(tranche.purpose) }}</p>
            <p class="staggered-row__note"><AnalysisStatus status="mixed" label="Pause / skip:"/> {{ privateCopy(tranche.pauseIf) }}</p>
          </li>
        </ol>
      </div>
      <SectionExit v-if="openSections.staggered" title="Staggered strategy" label="Collapse section" :sticky="!compact" @close="closeSubsection('staggered',$event)"/>
    </section>

    <!-- 4. Exact Step-by-Step Next Actions -->
    <section v-if="!plan.actionAdviceBlocked" class="card" aria-label="Step-by-step next actions">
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
              <AnalysisStatus status="forecast" :label="'Step '+step.stepNumber"/>
              <span class="step-card__timing">{{ step.timing }}</span>
            </div>
            <strong class="step-card__title">{{ step.actionLabel }}</strong>
          </div>

          <div class="step-card__facts">
            <div>
              <span class="fact-label">Price / trigger</span>
              <span class="fact-val">{{ positionTrigger(step.triggerText) }}</span>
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
            <p class="step-card__why"><strong>Why:</strong> {{ privateCopy(step.reason) }}</p>
            <p class="step-card__cancel"><AnalysisStatus status="mixed" label="When to skip or cancel:"/> {{ privateCopy(step.cancelIf) }}</p>
          </div>
        </li>
      </ol>
      <SectionExit v-if="openSections.steps" title="Next actions" label="Collapse section" :sticky="!compact" @close="closeSubsection('steps',$event)"/>
    </section>

    <!-- 6. Before You Place Any Order: Tax, Safety & Change-My-Mind Checklist -->
    <section v-if="!plan.actionAdviceBlocked" class="card" aria-label="Safety checks, tax rules, and what could change this plan">
      <div class="section-head">
        <button
          type="button"
          class="section-head__trigger"
          :aria-expanded="openSections.guardrails"
          @click="toggleSection('guardrails')"
        >
          <h4>Before You Place Any Order</h4>
          <p>Tax timing for this holding, then only the checks that are triggered for this stock.</p>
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
        <article class="guardrail-tile">
          <span class="guardrail-tile__label">Tax timing</span>
          <AnalysisStatus :status="taxTimingStatus(plan.guardrails.taxBadge,valuesHidden)" :label="valuesHidden?'Tax timing hidden':plan.guardrails.taxBadge"/>
          <p>{{ privateCopy(plan.guardrails.taxNote) }}</p>
        </article>
        <ul v-if="plan.checklist?.length" class="checklist">
          <li v-for="(item, idx) in plan.checklist.filter(item => !valuesHidden || !['configured-cap','rating-cap','rating-risk'].includes(item.kind))" :key="idx"><AnalysisStatus :status="checklistStatus(item)" label="Review"/> {{ privateCopy(item.text) }}</li>
        </ul>
        <p v-else class="deep-disclosure">No checks triggered for this stock.</p>
      </div>
      <SectionExit v-if="openSections.guardrails" title="Safety and tax checks" label="Collapse section" :sticky="!compact" @close="closeSubsection('guardrails',$event)"/>
    </section>

    <AppDrawer
      v-model:open="verdictDetailsOpen"
      title="Why this verdict"
      description="Overall rating and every health check behind this verdict."
      wide
    >
      <p class="verdict-drawer__lead">
        Available checks are scored from 0 to 100 using {{ plan.historyLabel || `${plan.yearsRequested} years` }} of price history and company reports.
      </p>
      <aside
        class="overall-rating"
        :class="`overall-rating--${displayedRating(plan)?.tone || plan.verdict.code}`"
        :aria-label="headlineScore(plan) == null ? 'Overall rating: Not enough data' : `${ratingTitle(plan)}: ${headlineScore(plan)} out of 100, ${displayedRating(plan)?.label || plan.verdict.label}`"
      >
        <div class="overall-rating__metric">
          <span class="overall-rating__label">{{ ratingTitle(plan) }}</span>
          <span class="overall-rating__score-row">
            <strong v-if="headlineScore(plan) == null" class="overall-rating__score">Not enough data</strong>
            <template v-else>
              <strong class="overall-rating__score">{{ headlineScore(plan) }}<small>/100</small></strong>
              <AnalysisStatus :status="ratingStatus(headlineScore(plan))" :label="displayedRating(plan)?.label || plan.verdict.label" :provisional="displayedRating(plan)?.provisional || ratingTitle(plan)==='Research rating'"/>
            </template>
          </span>
          <span v-if="headlineScore(plan) != null" class="score-track overall-rating__track" role="img" :aria-label="`${ratingTitle(plan)} bar: ${headlineScore(plan)} out of 100`">
            <span
              class="score-fill"
              :data-da-status="ratingStatus(headlineScore(plan))"
              :style="{ width: `${headlineScore(plan)}%` }"
            />
          </span>
        </div>
        <div v-if="displayedRating(plan)?.summary || displayedRating(plan)?.basisNote" class="overall-rating__copy">
          <span v-if="displayedRating(plan)?.summary" class="overall-rating__summary">{{ displayedRating(plan).summary }}</span>
          <span v-if="displayedRating(plan)?.basisNote" class="overall-rating__basis">{{ displayedRating(plan).basisNote }}</span>
          <span v-if="headlineScore(plan) == null && plan.overallRating?.availableEvidenceScore != null" class="overall-rating__summary">
            Available-evidence score: {{ plan.overallRating.availableEvidenceScore }}/100 (partial assessment, not an overall rating).
          </span>
          <span v-if="plan.overallRating?.score == null && plan.researchRating" class="overall-rating__basis">
              Applicable checks: {{ plan.overallRating.coverageUsed }} / {{ plan.overallRating.coverageApplicable }} checks.
            </span>
            <span v-if="plan.overallRating?.score == null && plan.overallRating?.missingCheckTitles?.length" class="overall-rating__basis">
            Evidence still needed: {{ plan.overallRating.missingCheckTitles.join(', ') }}.
          </span>
        </div>
      </aside>

      <p v-if="!plan.healthChecks?.length" class="score-unscored">
        Health checks could not be loaded for {{ plan.symbol }} yet. Refresh prices to try again.
      </p>
      <div v-else class="checks-grid">
        <article v-for="check in plan.healthChecks" :key="check.id" class="check-card" :class="{ 'check-card--standing': check.id === 'peerRank' }">
          <div class="check-card__top">
            <strong>{{ check.title }}</strong>
            <AnalysisStatus :status="checkBadgeStatus(check)" :label="check.statusLabel || (isScored(check)?check.score+'/100':(check.hasData?'Reported figure':'Evidence needed'))" :provisional="check.provisional"/>
          </div>

          <div v-if="isScored(check)" class="score-bar-row">
            <div class="score-track" role="img" :aria-label="`${check.title}: ${check.score} out of 100`">
              <span class="score-fill" :data-da-status="checkStatus(check)" :style="{ width: `${check.score}%` }" />
            </div>
            <span class="score-num">{{ check.score }}/100</span>
          </div>
          <p v-else-if="check.hasData && check.status === 'ok'" class="score-unscored">Reported figure · rating basis incomplete</p>

          <p v-if="check.headlineValue !== check.statusLabel" class="check-card__headline">{{ check.headlineValue }}</p>
          <p class="check-card__meaning">{{ check.plainMeaning }}</p>
          <StandingPeerComparison v-if="check.id === 'peerRank'" :check="check" :values-hidden="valuesHidden" />
          <a v-if="check.sourceUrl" :href="check.sourceUrl" :aria-label="`View filing for ${check.title}`" target="_blank" rel="noopener noreferrer">View filing</a>
                <a v-if="check.comparisonSourceUrl" :href="check.comparisonSourceUrl" :aria-label="`View comparison filing for ${check.title}`" target="_blank" rel="noopener noreferrer">Comparison filing</a>
          <p v-if="check.exampleSentence" class="check-card__example">{{ check.exampleSentence }}</p>
        </article>
      </div>
    </AppDrawer>
  </div>
</template>

<style scoped>
.hero-card[data-da-status]{border-left-color:var(--da-signal)}
.zone-tile[data-da-status][data-da-status]{border-top-color:var(--da-signal)}
.score-fill[data-da-status]{background:var(--da-signal)}
.semantic-text{color:var(--da-signal);font-weight:600}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.9rem 1.5rem;
  padding: 0.75rem 0.9rem;
  border-radius: 10px;
  background: var(--canvas-lift);
}

.filter-bar__group {
  flex: 1 1 18rem;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  font-size: 0.83rem;
  color: var(--ink-soft);
}

.filter-bar__label {
  color: var(--ink);
  font-weight: 650;
}

.filter-bar__group small {
  font-size: 0.78rem;
  line-height: 1.4;
}

.filter-bar__group .history-status {
  color: var(--accent-text);
  font-weight: 650;
}

.filter-bar__refresh {
  align-self: center;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .filter-bar .seg-btn {
    flex: 1 1 auto;
  }

  .filter-bar__refresh {
    width: 100%;
  }
}

.verdict-info {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -0.45rem 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-soft);
  cursor: pointer;
}

.verdict-info:hover,
.verdict-info:focus-visible {
  color: var(--ink);
  background: var(--canvas-lift);
}

.verdict-info:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -4px;
}

.verdict-drawer__lead {
  margin: 0 0 0.9rem;
  color: var(--ink-soft);
  font-size: 0.9rem;
  line-height: 1.45;
}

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

.hero-card.tone--good:not([data-da-status]) { border-left-color: var(--good); }
.hero-card.tone--mixed:not([data-da-status]) { border-left-color: var(--warn); }
.hero-card.tone--caution:not([data-da-status]) { border-left-color: var(--danger); }

.hero-card__top {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.65rem;
}

.hero-card__bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.65rem;
}

.hero-card__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-left: auto;
  flex-shrink: 0;
}

.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
  min-width: 0;
}

@media (min-width: 430px) {
  .hero-card__bar {
    flex-wrap: nowrap;
    align-items: flex-start;
  }

  .pill-row {
    flex: 1 1 auto;
  }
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

.section-head p {
  margin: 0.2rem 0 0;
  font-size: 0.87rem;
  color: var(--ink-soft);
  max-width: 72ch;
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

.hero-card__top .hero-card__headline {
  flex: none;
  width: 100%;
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

.staggered-tabs {
  display: inline-flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.staggered-tab {
  padding: 0.38rem 0.72rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--ink-soft);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.staggered-tab--active {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.staggered-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.staggered-tax-nudge {
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface-2, var(--surface));
  font-size: 0.84rem;
  color: var(--ink);
}

.staggered-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 0.75rem;
}

.staggered-row {
  padding: 0.9rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2, var(--surface));
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.staggered-row--core {
  border-style: dashed;
}

.staggered-row__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.staggered-row__title {
  font-size: 0.92rem;
  color: var(--ink);
}

.staggered-row__pct {
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  color: var(--ink);
  white-space: nowrap;
}

.staggered-row__pct--core {
  color: var(--good);
  border-color: var(--good);
}

.staggered-row__pct--buy {
  color: var(--accent-text, var(--accent));
}

.staggered-row__facts {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.staggered-row__note {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-soft);
  line-height: 1.4;
}

.staggered-row__note strong {
  color: var(--ink);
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

.rating-card__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.75rem;
}

.rating-card__head .section-head__trigger {
  min-width: 0;
  flex: none;
}

.rating-empty {
  margin: 0;
  padding: 0.75rem 0.9rem;
  border-radius: 10px;
  border: 1px dashed var(--line);
  background: var(--canvas-lift);
  color: var(--ink-soft);
  font-size: 0.9rem;
  line-height: 1.45;
}

.rating-sections {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.rating-section {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  min-width: 0;
  padding: 0.95rem 1.05rem;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--canvas);
}

.rating-section__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem 0.85rem;
}

.rating-section__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4rem 0.7rem;
  min-width: 0;
}

.rating-section__head h5 {
  margin: 0;
  font-size: 1.05rem;
}

.rating-section__score {
  margin: 0;
  font-size: 1.28rem;
  font-weight: 750;
  letter-spacing: -0.02em;
  line-height: 1;
}

.rating-section__score small {
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0;
  color: var(--ink-soft);
}

.rating-section__track {
  width: 100%;
}

.rating-section__empty {
  flex: 1 1 100%;
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.86rem;
  line-height: 1.4;
}

.score-weights {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.8rem;
  margin: 0 0 0.8rem;
  padding: 0;
  list-style: none;
  color: var(--ink-soft);
  font-size: 0.78rem;
}

.rating-section__coverage {
  flex: 1 1 100%;
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.82rem;
}

.checks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
  gap: 0.85rem;
  min-width: 0;
}

.check-card {
  min-width: 0;
  padding: 0.95rem 1.05rem;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--canvas-lift);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.check-card--standing {
  grid-column: 1 / -1;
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
