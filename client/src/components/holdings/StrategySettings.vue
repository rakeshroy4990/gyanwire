<script setup>
defineProps({
  open: { type: Boolean, default: false },
  preset: { type: String, default: 'balanced' },
  thresholds: { type: Object, required: true },
});
defineEmits(['close', 'preset', 'threshold']);

const fields = [
  ['W_CAP', 'Weight cap', 0.01],
  ['MOS_ADD', 'Margin of safety to consider adding', 0.01],
  ['SCORE_ADD', 'Score to consider adding', 1],
];
</script>

<template>
  <div v-if="open" class="play-drawer">
    <p class="mcp-book__kicker">Rules</p>
    <div class="play-presets">
      <button v-for="name in ['conservative', 'balanced', 'aggressive']" :key="name" type="button" class="play-chip" :class="[`is-${name}`, { 'is-on': preset === name }]" @click="$emit('preset', name)">
        {{ name }}
      </button>
    </div>
    <label v-for="[key, label, step] in fields" :key="key" class="play-field">
      {{ label }}
      <input :value="thresholds[key]" type="number" :step="step" @change="$emit('threshold', key, $event.target.value)">
    </label>
    <button type="button" class="btn btn--ghost" @click="$emit('close')">Close</button>
  </div>
</template>
