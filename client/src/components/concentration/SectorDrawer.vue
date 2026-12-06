<script setup>
import { percent, points } from '../../services/concentration/format.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';

defineProps({
  sector: { type: Object, default: null },
});

defineEmits(['close']);

const { money, rupees } = useRupeePrivacy();
</script>

<template>
  <aside v-if="sector" class="conc-drawer" aria-label="Sector detail">
    <header class="conc-card__line">
      <h3>{{ sector.name }}</h3>
      <button type="button" class="conc-textbtn" @click="$emit('close')">Close</button>
    </header>
    <p>
      <span class="conc-decision" :class="`conc-decision--${sector.verdict.decision}`">{{ sector.verdict.decision }}</span>
      {{ ' ' }}You {{ percent(sector.weight) }} · benchmark {{ percent(sector.bench) }} · active {{ points(sector.active) }}
    </p>
    <p>{{ rupees(sector.verdict.text) }}</p>
    <div v-if="sector.holdings.length">
      <p class="conc-kicker">Holdings</p>
      <ul class="conc-bars">
        <li v-for="holding in sector.holdings" :key="holding.symbol">
          <span>{{ holding.symbol }}</span>
          <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, holding.weight * 100)}%` }" /></span>
          <span>{{ percent(holding.weight) }}<template v-if="holding.pnl != null"> · {{ money(holding.pnl) }}</template></span>
        </li>
      </ul>
    </div>
    <div v-if="sector.industries.length">
      <p class="conc-kicker">Industry</p>
      <ul class="conc-bars">
        <li v-for="industry in sector.industries" :key="industry.name">
          <span>{{ industry.name }}</span>
          <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, industry.weight * 100)}%` }" /></span>
          <span>{{ percent(industry.weight) }}</span>
        </li>
      </ul>
    </div>
    <p>Sector P/E, earnings revisions, the 200-day average, and correlation with the rest of the book are not assessed. Those inputs are not on file.</p>
    <div>
      <p class="conc-kicker">What to check</p>
      <ul>
        <li v-for="check in sector.verdict.checks" :key="check">{{ check }}</li>
      </ul>
    </div>
  </aside>
</template>
