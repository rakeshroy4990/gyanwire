<script setup>
import { percent } from '../../services/concentration/format.js';

defineProps({
  exposures: { type: Object, required: true },
  lens: { type: Object, required: true },
  groups: { type: Object, required: true },
});
</script>

<template>
  <section id="lens-macro" class="conc-section">
    <h3>Macro, style, and groups</h3>
    <p>{{ lens.line }}</p>
    <p id="lens-groups">{{ groups.line }}</p>
    <div v-if="exposures.themes.length">
      <p class="conc-kicker">Themes</p>
      <ul class="conc-bars">
        <li v-for="theme in exposures.themes" :key="theme.name">
          <span>{{ theme.name }}</span>
          <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, theme.weight * 100)}%` }" /></span>
          <span>{{ percent(theme.weight) }}</span>
        </li>
      </ul>
    </div>
    <div v-if="exposures.groups.length">
      <p class="conc-kicker">Business groups</p>
      <ul class="conc-bars">
        <li v-for="group in exposures.groups" :key="group.name" :class="{ 'is-flag': group.flag }">
          <span>{{ group.name }}<template v-if="group.flag"> · review</template></span>
          <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, group.weight * 100)}%` }" /></span>
          <span>{{ percent(group.weight) }}</span>
        </li>
      </ul>
    </div>
    <div v-if="exposures.capBuckets.length">
      <p class="conc-kicker">Market cap</p>
      <ul class="conc-bars">
        <li v-for="bucket in exposures.capBuckets" :key="bucket.name">
          <span>{{ bucket.name }}</span>
          <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, bucket.weight * 100)}%` }" /></span>
          <span>{{ percent(bucket.weight) }}</span>
        </li>
      </ul>
    </div>
    <p v-if="!exposures.factors">Factor sensitivities are not assessed.</p>
    <ul v-else class="conc-bars">
      <li v-for="factor in exposures.factors" :key="factor.name">
        <span>{{ factor.name }}</span>
        <span />
        <span>{{ factor.beta.toFixed(2) }}</span>
      </li>
    </ul>
  </section>
</template>
