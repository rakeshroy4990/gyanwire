<script setup>
import { percent } from '../../services/concentration/format.js';

defineProps({
  clusters: { type: Array, required: true },
  lens: { type: Object, required: true },
});
</script>

<template>
  <section id="lens-clusters" class="conc-section">
    <h3>Risk clusters</h3>
    <p>{{ lens.line }}</p>
    <ul v-if="clusters.length" class="conc-bars">
      <li v-for="cluster in clusters" :key="cluster.id">
        <span>{{ cluster.members.join(', ') }}</span>
        <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, cluster.weight * 100)}%` }" /></span>
        <span>{{ percent(cluster.weight) }} · corr {{ cluster.avgCorr.toFixed(2) }}</span>
      </li>
    </ul>
  </section>
</template>
