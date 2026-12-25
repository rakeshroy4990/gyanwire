<script setup>
import { percent, points } from '../../services/concentration/format.js';

defineProps({
  gaps: { type: Array, required: true },
});
</script>

<template>
  <section class="conc-section">
    <h3>What you are missing</h3>
    <p>Sectors at zero, or under half the benchmark, where the gap is at least 2 percentage points.</p>
    <div v-if="gaps.length" class="conc-table-wrap">
      <table class="conc-table">
        <caption class="conc-meta">Benchmark weight, your weight, and the gap.</caption>
        <thead>
          <tr>
            <th>Sector</th>
            <th>Benchmark</th>
            <th>You</th>
            <th>Gap</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="gap in gaps" :key="gap.sector" :class="`conc-gap--${gap.status}`">
            <td data-label="Sector">{{ gap.sector }}</td>
            <td data-label="Benchmark">{{ percent(gap.bench, 1) }}</td>
            <td data-label="You">{{ percent(gap.yours, 1) }}</td>
            <td class="conc-gapnum" data-label="Gap">{{ points(gap.gap) }}</td>
            <td data-label="Status"><span class="conc-status" :class="`conc-status--${gap.status}`">{{ gap.status }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else>No major sector is missing or under half its benchmark weight.</p>
  </section>
</template>
