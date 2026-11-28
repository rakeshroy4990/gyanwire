<script setup>
import { computed } from 'vue';
import { Clock, Target, Users, Zap } from '@lucide/vue';
import ArticleLink from '../ui/ArticleLink.vue';
import { formatMinutes } from '../../utils/planView.js';

const props = defineProps({
  summary: { type: Object, required: true },
  remainingMin: { type: Number, default: 0 },
});

const ring = computed(() => {
  const r = 18;
  const c = 2 * Math.PI * r;
  return { r, c, offset: c * (1 - (props.summary.pct || 0) / 100) };
});

const articleLabel = computed(() => (
  props.summary.story ? `From: ${props.summary.story}` : 'Original article'
));
</script>

<template>
  <header class="plan-summary">
    <div class="plan-summary__head">
      <svg class="plan-summary__ring" viewBox="0 0 44 44" role="img" :aria-label="`${summary.done} of ${summary.total} steps done`">
        <circle cx="22" cy="22" :r="ring.r" class="plan-summary__ring-track" />
        <circle
          cx="22"
          cy="22"
          :r="ring.r"
          class="plan-summary__ring-fill"
          :stroke-dasharray="ring.c"
          :stroke-dashoffset="ring.offset"
        />
        <text x="22" y="26" text-anchor="middle">{{ summary.done }}/{{ summary.total }}</text>
      </svg>
      <div class="plan-summary__titles">
        <p class="plan-summary__kicker">{{ summary.kicker }}</p>
        <h1 class="plan-summary__title">{{ summary.title }}</h1>
        <ArticleLink
          class="plan-summary__story"
          :href="summary.storyUrl"
          :label="articleLabel"
        />
      </div>
    </div>

    <dl class="plan-summary__chips">
      <div v-if="summary.forWhom" class="plan-chip">
        <dt><Users class="ui-icon" aria-hidden="true" /> For</dt>
        <dd>{{ summary.forWhom }}</dd>
      </div>
      <div v-if="summary.whyNow" class="plan-chip">
        <dt><Zap class="ui-icon" aria-hidden="true" /> Why now</dt>
        <dd>{{ summary.whyNow }}</dd>
      </div>
      <div v-if="summary.test" class="plan-chip plan-chip--kpi">
        <dt><Target class="ui-icon" aria-hidden="true" /> Pass if</dt>
        <dd>{{ summary.test }}</dd>
      </div>
      <div class="plan-chip">
        <dt><Clock class="ui-icon" aria-hidden="true" /> Time left</dt>
        <dd>{{ formatMinutes(remainingMin) }}</dd>
      </div>
    </dl>

    <div class="plan-split" aria-label="Time by tool path">
      <div class="plan-split__row">
        <span class="plan-split__label">Open source</span>
        <span class="plan-split__track"><span class="plan-split__bar" style="width: 100%" /></span>
        <span class="plan-split__val">{{ formatMinutes(summary.osMin) }}</span>
      </div>
      <div class="plan-split__row">
        <span class="plan-split__label">Paid</span>
        <span class="plan-split__track">
          <span class="plan-split__bar plan-split__bar--paid" :style="{ width: `${summary.paidShare}%` }" />
        </span>
        <span class="plan-split__val">{{ formatMinutes(summary.paidMin) }}</span>
      </div>
      <p v-if="summary.gainPct > 0" class="plan-split__gain">Paid tools save about {{ Math.round(summary.gainPct) }}% of the time (estimate)</p>
    </div>
  </header>
</template>
