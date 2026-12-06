<script setup>
import { computed } from 'vue';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { points } from '../../services/concentration/format.js';

const props = defineProps({
  sectors: { type: Array, required: true },
  intent: { type: Object, default: () => ({}) },
});

defineEmits(['toggle', 'open']);

const cards = computed(() => props.sectors.filter((sector) => (
  sector.status === 'OVER' || sector.status === 'WATCH' || sector.status === 'UNDER'
)));
const { rupees } = useRupeePrivacy();
</script>

<template>
  <section class="conc-section">
    <h3>Is that good or bad?</h3>
    <p>A tilt is not automatically a mistake. Mark one as intentional and the score penalty is halved. The flag stays, and the page says when earnings and valuation are missing.</p>
    <div v-if="cards.length" class="conc-cards">
      <article
        v-for="sector in cards"
        :key="sector.id"
        class="conc-card"
        :class="[`conc-card--${sector.status}`, { 'is-intent': intent[sector.id] }]"
      >
        <header>
          <button type="button" class="conc-textbtn" @click="$emit('open', sector.id)">{{ sector.name }}</button>
          <span class="conc-decision" :class="`conc-decision--${sector.verdict.decision}`">{{ sector.verdict.decision }}</span>
        </header>
        <p>{{ rupees(sector.verdict.text) }}</p>
        <p class="conc-meta">Active {{ points(sector.active) }} · limit {{ Math.round(sector.limit * 100) }}%</p>
        <button
          type="button"
          class="conc-textbtn conc-intent"
          :aria-pressed="Boolean(intent[sector.id])"
          @click="$emit('toggle', sector.id)"
        >
          {{ intent[sector.id] ? 'Marked intentional' : 'Mark as intentional' }}
        </button>
      </article>
    </div>
    <p v-else>No sector is over its limit, missing, or well under the benchmark.</p>
  </section>
</template>
