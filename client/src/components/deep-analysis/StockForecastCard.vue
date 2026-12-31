<script setup>
import DisclosureEnd from './DisclosureEnd.vue';
import AnalysisStatus from './AnalysisStatus.vue';
import { computed } from 'vue';
import { stockForecastHeadline, trendForecastSuppressed, historicalTrendHeadline, analystForecastReason } from '../../utils/deepAnalysisStockForecast.js';

const props = defineProps({
  view: { type: Object, default: null },
  ratingEnabled: { type: Boolean, default: true },
});

import { outlookRating } from '../../utils/deepAnalysisSectionRatings.js';
const rating = computed(() => props.ratingEnabled ? outlookRating(props.view) : null);

const headline = computed(() => stockForecastHeadline(props.view));
const trend = computed(() => historicalTrendHeadline(props.view));
const analystReason = computed(() => analystForecastReason(props.view));
const money = n => Number.isFinite(n) ? new Intl.NumberFormat('en-IN', {
  style:'currency', currency:'INR', maximumFractionDigits:2,
}).format(n) : 'Unavailable';

const heading = computed(() => {
  const symbol = props.view?.symbol || '';
  return symbol ? `1-year forecast for ${symbol}` : '1-year forecast';
});
</script>

<template>
  <section v-if="view" class="card stock-forecast" :aria-label="heading">
    <div class="stock-forecast__row">
      <h4>{{ heading }}</h4>
      <div v-if="headline" class="stock-forecast__value">
        <p
          v-if="headline.label"
          class="stock-forecast__rise"
          data-da-status="forecast"
        >{{ headline.label }}</p>
      </div>
    </div>

    <template v-if="headline">
      <p class="stock-forecast__basis">{{ headline.basis }}</p>
      <div class="stock-forecast__signals">
        <AnalysisStatus status="forecast" label="Projected price change"/>
        <AnalysisStatus v-if="rating" :status="rating.status" :label="rating.label" :provisional="rating.provisional"/>
        <AnalysisStatus :status="headline.pct<0?'weak':'info'" :label="headline.pct<0?'Projected downside':headline.pct>0?'Projected upside':'Flat projection'"/>
        <AnalysisStatus :status="view.status==='ready'&&view.dateBasis==='consensus'?'info':'mixed'" :label="view.status==='ready'&&view.dateBasis==='consensus'?'Dated targets · forecast uncertainty remains':'Low confidence / date unconfirmed'"/>
      </div>
      <p class="stock-forecast__note">{{ headline.description }}</p>
      <div class="stock-forecast__metrics">
        <div>
          <span>Analyst target comparison</span>
          <strong>{{ view.status === 'ready' ? view.riseLabel : 'Not verified' }}</strong>
          <span v-if="view.status === 'ready'">{{ view.targetSource || 'Research provider' }} · {{ view.method }} · {{ view.analystCount }} analysts</span>
          <span v-else>{{ analystReason }}</span>
        </div>
        <div v-if="trend">
          <span>Historical trend scenario</span>
          <strong>{{ trend.label }}</strong>
          <span>Conditional continuation, not an analyst forecast</span>
        </div>
      </div>
      <p v-if="rating" class="stock-forecast__note">{{ rating.method }}</p>
    </template>
    <p v-else-if="trendForecastSuppressed(view)" class="stock-forecast__note" role="status">
      <AnalysisStatus status="mixed" label="Unreliable trend."/> Extreme extrapolation withheld. Review actual price history.
    </p>
    <p v-else-if="view.status === 'loading'" class="stock-forecast__note" role="status">
      {{ view.message || `Reading the 1-year forecast for ${view.symbol}…` }}
    </p>
    <p v-else-if="view.status === 'error'" class="account-notice form-error" role="alert">
      {{ view.message }}
    </p>
    <p v-else-if="view.status === 'unavailable'" class="stock-forecast__note" role="status">
      <template v-if="view.historical">
        A reliable percentage is unavailable. See the historical data below.
      </template>
      <template v-else>{{ view.message || `A 1-year forecast is unavailable for ${view.symbol} because analyst targets were not published.` }}</template>
    </p>

    <details v-if="headline || view.historical || view.targetPrice || view.separateMedian" class="stock-forecast__details" :key="view.symbol">
      <summary>Forecast details</summary>
      <div class="stock-forecast__detail-body">
        <template v-if="view.targetPrice">
          <h5>Analyst target inputs</h5>
          <div class="stock-forecast__metrics">
            <div><span>Reference share price</span><strong>{{ money(view.referencePrice) }}</strong></div>
            <div><span>Reported {{ view.method }} target</span><strong>{{ money(view.targetPrice) }}</strong></div>
            <div><span>Reported target range</span><strong>{{ money(view.targetLow) }} – {{ money(view.targetHigh) }}</strong></div>
          </div>
          <p class="stock-forecast__note">{{ view.targetSource || 'Research provider' }} · {{ view.analystCount ?? 'Unknown' }} analysts · {{ view.dateBasis === 'consensus' ? 'Target date' : 'Related research date' }}: {{ view.asOf || 'Unavailable' }}.</p>
          <p v-if="view.status === 'ready'" class="stock-forecast__note">Upside = ({{ money(view.targetPrice) }} ÷ {{ money(view.referencePrice) }} − 1) × 100 = {{ view.riseLabel }}. Price change only; excludes dividends.</p>
          <p v-else class="stock-forecast__note">{{ analystReason }}. Raw target shown for transparency, not used as a forecast.</p>
        </template>
        <p v-if="view.separateMedian" class="stock-forecast__note">Separate {{ view.separateMedianSource }} median: {{ money(view.separateMedian) }}. Not combined with another provider’s range or analyst count.</p>
        <template v-if="trend">
          <p class="stock-forecast__note">Illustrative price in 1 year: <strong>{{ trend.projectedPrice }}</strong></p>
          <p class="stock-forecast__note">Method: annualized log-linear trend fitted to the past year of split-adjusted daily closes and applied to the latest web price. No earnings or valuation assumptions; not a validated predictive model.</p>
          <p class="stock-forecast__note" v-if="view.status === 'loading'">Checking analyst consensus…</p>
          <p class="stock-forecast__note" v-else-if="view.status !== 'ready'">{{ analystReason }}. The historical scenario is not a substitute for consensus.</p>
        </template>
        <template v-if="view.status === 'ready'">
          <p v-if="view.method && view.asOf" class="stock-forecast__note">
            <template v-if="view.dateBasis === 'relatedResearch'">Indicative comparison with the reported {{ view.method }} analyst target. Latest related research: {{ view.asOf }}; the aggregate target's publication date is not confirmed.</template>
            <template v-else>Compare the share price with the {{ view.method }} analyst target dated {{ view.asOf }}.</template>
          </p>
          <p class="stock-forecast__note">
            {{ view.note || 'Based on analyst 1-year targets. Informational only. Not investment advice.' }}
          </p>
        </template>

        <div v-if="view.historical" class="stock-forecast__history">
          <h5>Past-year price performance</h5>
          <div class="stock-forecast__metrics">
            <div><span>Price return</span><strong>{{ view.historical.priceReturn }}</strong></div>
            <div><span>Annualized volatility</span><strong>{{ view.historical.annualizedVolatility }}</strong></div>
            <div><span>Closing price range</span><strong>{{ view.historical.closeRange }}</strong></div>
          </div>
          <p class="stock-forecast__note">{{ view.historical.start }} to {{ view.historical.end }} · {{ view.historical.observations }} sessions · Split-adjusted price history (excludes dividends) · {{ view.historical.historySource }}</p>
          <template v-if="view.historical.scenario">
            <h5>1-year volatility stress illustration</h5>
            <div class="stock-forecast__metrics">
              <div><span>Lower stress level</span><strong>{{ view.historical.scenario.lower }}</strong><span>{{ view.historical.scenario.lowerChange }}</span></div>
              <div><span>Latest web price</span><strong>{{ view.historical.scenario.current }}</strong></div>
              <div><span>Upper stress level</span><strong>{{ view.historical.scenario.upper }}</strong><span>{{ view.historical.scenario.upperChange }}</span></div>
            </div>
            <p class="stock-forecast__note">{{ view.historical.scenario.quoteSource }} · {{ view.historical.scenario.quoteSession }}</p>
            <p class="stock-forecast__note">{{ view.historical.methodology }}</p>
          </template>
        </div>
      </div>
    <DisclosureEnd/>
      </details>
  </section>
</template>

<style scoped>
.card {
  padding: 1rem 1.3rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.stock-forecast__row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem 1rem;
}

.stock-forecast__row h4 {
  margin: 0;
  font-size: 1.02rem;
  padding-top: 0.25rem;
}

.stock-forecast__value {
  margin-left: auto;
  text-align: right;
}

.stock-forecast__rise {
  margin: 0;
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--da-forecast);
}

.stock-forecast__signals{display:flex;gap:5px;flex-wrap:wrap;}

.stock-forecast__note {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-soft);
  line-height: 1.45;
}

.stock-forecast__basis {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 650;
}

.stock-forecast__details {
  border-top: 1px solid var(--line);
  margin-top: 0.4rem;
  padding-top: 0.6rem;
}

.stock-forecast__details summary {
  cursor: pointer;
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--accent-text);
}

.stock-forecast__detail-body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding-top: 0.7rem;
}

.stock-forecast__history {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  border-top: 1px solid var(--line);
  padding-top: 0.8rem;
  margin-top: 0.15rem;
}

.stock-forecast__history h5 {
  margin: 0;
  font-size: 0.92rem;
}

.stock-forecast__metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr));
  gap: 0.5rem;
}

.stock-forecast__metrics > div {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.65rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.stock-forecast__metrics span {
  font-size: 0.78rem;
  color: var(--ink-soft);
}

.stock-forecast__metrics strong {
  font-size: 1rem;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 560px) {
  .stock-forecast__value {
    margin-left: 0;
    text-align: left;
  }
}
</style>
