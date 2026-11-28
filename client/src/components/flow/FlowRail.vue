<script setup>
import { Check } from '@lucide/vue';

const STEPS = [
  { key: 'story', label: 'Story' },
  { key: 'idea', label: 'Idea' },
  { key: 'plan', label: 'Plan' },
];

const props = defineProps({
  current: { type: String, default: 'idea' },
  /** Optional router locations so finished steps can be revisited. */
  links: { type: Object, default: () => ({}) },
});

function state(key) {
  const at = STEPS.findIndex((s) => s.key === props.current);
  const i = STEPS.findIndex((s) => s.key === key);
  if (i < at) return 'done';
  return i === at ? 'current' : 'next';
}
</script>

<template>
  <nav class="flow-rail" aria-label="Progress">
    <ol class="flow-rail__list">
      <li v-for="(step, i) in STEPS" :key="step.key" class="flow-rail__step" :class="`is-${state(step.key)}`">
        <component
          :is="links[step.key] && state(step.key) === 'done' ? 'RouterLink' : 'span'"
          class="flow-rail__item"
          :to="links[step.key] && state(step.key) === 'done' ? links[step.key] : undefined"
          :aria-current="state(step.key) === 'current' ? 'step' : undefined"
        >
          <span class="flow-rail__dot" aria-hidden="true">
            <Check v-if="state(step.key) === 'done'" class="ui-icon" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <span class="flow-rail__label">{{ step.label }}</span>
        </component>
      </li>
    </ol>
  </nav>
</template>
