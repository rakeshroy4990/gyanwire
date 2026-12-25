<script setup>
import { computed, ref } from 'vue';
import { percent, points } from '../../services/concentration/format.js';

const props = defineProps({
  sectors: { type: Array, required: true },
  intent: { type: Object, default: () => ({}) },
});

defineEmits(['select']);

const mode = ref('bars');
const held = computed(() => props.sectors.filter((sector) => sector.weight > 0 || sector.status === 'MISSING'));

function bar(active) {
  const width = Math.min(50, (Math.abs(active) / 0.2) * 50);
  return `${width}%`;
}

function tone(sector) {
  if (props.intent[sector.id] && (sector.status === 'OVER' || sector.status === 'WATCH')) return 'intent';
  if (sector.status === 'OVER') return 'over';
  if (sector.status === 'WATCH') return 'watch';
  if (sector.status === 'UNDER' || sector.status === 'MISSING') return 'gap';
  return 'ok';
}
</script>

<template>
  <section id="lens-sectors" class="conc-section">
    <div class="conc-toolbar">
      <h3>Where the weight sits</h3>
      <div class="conc-toolbar__toggle">
        <button type="button" :aria-pressed="mode === 'bars'" @click="mode = 'bars'">Bars</button>
        <button type="button" :aria-pressed="mode === 'tree'" @click="mode = 'tree'">Treemap</button>
      </div>
    </div>
    <p>Each bar is your weight minus the benchmark. The centre line is a match. A name that is not on the sector map stays in Unclassified.</p>
    <ul class="conc-legend" aria-label="Colour key">
      <li><i class="is-over" /> Over the limit</li>
      <li><i class="is-watch" /> Watch</li>
      <li><i class="is-ok" /> In line</li>
      <li><i class="is-gap" /> Under or missing</li>
      <li><i class="is-intent" /> Marked intentional</li>
    </ul>
    <div v-if="mode === 'bars'" class="conc-map">
      <button
        v-for="sector in held"
        :key="sector.id"
        type="button"
        class="conc-row"
        :class="[`conc-row--${tone(sector)}`, { 'is-intent': intent[sector.id] }]"
        @click="$emit('select', sector.id)"
      >
        <span class="conc-name">{{ sector.name }}</span>
        <b class="conc-weight">{{ percent(sector.weight) }}</b>
        <span class="conc-bench conc-num">{{ percent(sector.bench) }}</span>
        <span class="conc-div" aria-hidden="true">
          <i />
          <span
            class="conc-div__bar"
            :class="[`conc-div__bar--${tone(sector)}`, sector.active >= 0 ? 'is-pos' : 'is-neg']"
            :style="{ width: bar(sector.active) }"
          />
        </span>
        <span class="conc-num conc-active">{{ points(sector.active) }}</span>
        <span class="conc-status" :class="`conc-status--${intent[sector.id] ? 'INTENT' : sector.status}`">
          {{ intent[sector.id] ? 'INTENTIONAL' : sector.status }}
        </span>
      </button>
    </div>
    <div v-else class="conc-tree">
      <button
        v-for="sector in held.filter((sector) => sector.weight > 0)"
        :key="sector.id"
        type="button"
        :class="`conc-tree__${tone(sector)}`"
        :style="{ width: `${Math.max(8, sector.weight * 100)}%` }"
        @click="$emit('select', sector.id)"
      >
        <span>{{ sector.name }}</span>
        <b>{{ percent(sector.weight) }}</b>
      </button>
    </div>
  </section>
</template>
