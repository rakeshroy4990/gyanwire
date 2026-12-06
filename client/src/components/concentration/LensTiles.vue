<script setup>
defineProps({
  lenses: { type: Object, required: true },
});

const order = [
  ['names', 'Names', 'lens-names'],
  ['sectors', 'Sectors', 'lens-sectors'],
  ['clusters', 'Risk clusters', 'lens-clusters'],
  ['macroStyle', 'Macro and style', 'lens-macro'],
  ['groups', 'Groups', 'lens-groups'],
];

function scrollTo(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function band(score) {
  if (score == null) return '';
  if (score >= 80) return 'conc-band--good';
  if (score >= 60) return 'conc-band--mid';
  return 'conc-band--low';
}
</script>

<template>
  <ul class="conc-lenses">
    <li v-for="[key, label, id] in order" :key="key">
      <button type="button" @click="scrollTo(id)">
        <span class="conc-kicker">{{ label }}</span>
        <strong :class="band(lenses[key].score)">{{ lenses[key].score == null ? '—' : lenses[key].score }}</strong>
        <small>{{ lenses[key].line }}</small>
      </button>
    </li>
  </ul>
</template>
