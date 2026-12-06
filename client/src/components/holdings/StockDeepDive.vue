<script setup>
import PlaybookSteps from './PlaybookSteps.vue';
import StreetView from './StreetView.vue';
import { callTone, signedTone } from './tone.js';

defineProps({
  position: { type: Object, required: true },
  playbook: { type: Object, required: true },
  open: { type: Boolean, default: false },
  thesis: { type: String, default: '' },
  money: { type: Function, required: true },
});
defineEmits(['toggle', 'thesis']);

function percent(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}
</script>

<template>
  <article class="play-card" :class="callTone(playbook.call)" :id="`holding-${playbook.symbol}`">
    <button type="button" class="play-card__head" @click="$emit('toggle')">
      <span class="play-card__name">{{ position.name }} <span class="play-quiet">{{ playbook.symbol }}</span></span>
      <span class="play-call" :class="callTone(playbook.call)">{{ playbook.label }}</span>
    </button>
    <div v-if="open" class="play-card__body">
      <p class="play-span">{{ playbook.summary }}</p>
      <p class="play-span">
        <template v-if="position.sector">{{ position.sector }} · </template>
        <template v-if="position.price != null">{{ money(position.price) }}</template>
        <template v-if="position.quantity != null"> · {{ position.quantity }} shares</template>
        <template v-if="position.averagePrice != null"> · average {{ money(position.averagePrice) }}</template>
        <template v-if="position.value != null"> · {{ money(position.value) }}</template>
        · {{ percent(playbook.weight) }} of the book
      </p>
      <section>
      <h3>Playbook</h3>
      <PlaybookSteps :steps="playbook.steps" :money="money" />
      <p v-if="playbook.reviewOn">Review on {{ playbook.reviewOn }}.</p>
      </section>
      <section>
      <h3>Valuation</h3>
      <p v-if="playbook.detail.valuation">
        Fair value {{ money(playbook.detail.valuation.low) }} – {{ money(playbook.detail.valuation.base) }} – {{ money(playbook.detail.valuation.high) }}.
        Margin of safety <span :class="signedTone(playbook.detail.valuation.marginOfSafety)">{{ percent(playbook.detail.valuation.marginOfSafety) }}</span>.
        <template v-if="playbook.detail.valuation.lowConfidence"> The methods disagree, so this range is low confidence.</template>
      </p>
      <p v-else>Fair value not assessed.</p>
      <h3>Quality</h3>
      <p v-if="playbook.detail.quality.assessed" :class="playbook.detail.quality.passed ? 'is-add' : 'is-trim'">
        {{ playbook.detail.quality.passed ? 'Gate passed.' : `Gate failed: ${playbook.detail.quality.failed.join(', ')}.` }}
        <template v-if="playbook.detail.quality.skipped.length"> Skipped: {{ playbook.detail.quality.skipped.join(', ') }}.</template>
      </p>
      <p v-else>Quality gate not assessed.</p>
      <h3>Trend</h3>
      <p v-if="playbook.detail.trend" :class="playbook.detail.trend === 'downtrend' ? 'is-trim' : (playbook.detail.trend === 'uptrend' ? 'is-add' : 'is-hold')">{{ playbook.detail.trend }}</p>
      <p v-else>Trend not assessed.</p>
      <h3>Street</h3>
      <StreetView :published="playbook.published" />
      <h3>Risk</h3>
      <p>Risk share {{ percent(playbook.detail.riskShare) }}. Days to exit {{ playbook.detail.metrics.daysToExit == null ? '—' : playbook.detail.metrics.daysToExit.toFixed(1) }}.</p>
      <h3>Scenarios</h3>
      <p v-if="playbook.detail.scenarios">
        Reward to risk {{ playbook.detail.scenarios.rewardToRisk?.toFixed(2) ?? '—' }}.
        Expected return {{ percent(playbook.detail.scenarios.expectedReturn) }}.
      </p>
      <p v-else>Scenarios not assessed.</p>
      <h3>Tax</h3>
      <p>{{ playbook.detail.tax?.note || 'Tax impact not estimated.' }}</p>
      <p v-if="playbook.detail.tax?.longTermInDays">Next lot turns long-term in {{ playbook.detail.tax.longTermInDays }} days.</p>
      </section>
      <section class="play-span">
      <h3>Headlines</h3>
      <ul v-if="playbook.detail.news?.headlines?.length">
        <li v-for="story in playbook.detail.news.headlines" :key="story.title">
          <span :class="story.polarity > 0 ? 'is-add' : (story.polarity < 0 ? 'is-trim' : '')">{{ story.title }}</span>
          <span class="play-quiet"> · {{ story.eventType }}</span>
        </li>
      </ul>
      <p v-else>No headline was assessed.</p>
      <h3>Why I own this</h3>
      <label class="play-field">
        Your reason
        <textarea :value="thesis" rows="3" @change="$emit('thesis', $event.target.value)" />
      </label>
      <ul v-if="playbook.breakTriggers.length">
        <li v-for="line in playbook.breakTriggers" :key="line">{{ line }}</li>
      </ul>
      <p v-if="playbook.notAssessed.length" class="play-quiet">Not assessed: {{ playbook.notAssessed.join(', ') }}.</p>
      </section>
    </div>
  </article>
</template>
