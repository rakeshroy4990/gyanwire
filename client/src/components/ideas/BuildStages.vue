<script setup>
import { computed } from 'vue';
import { Check, LoaderCircle } from '@lucide/vue';
import { BUILD_STAGES, buildStageIndex } from '../../composables/actionPlanSession.js';

const props = defineProps({
  stage: { type: String, default: '' },
});

const at = computed(() => Math.max(0, buildStageIndex(props.stage)));
</script>

<template>
  <ol class="build-stages" aria-live="polite">
    <li
      v-for="(row, i) in BUILD_STAGES"
      :key="row.id"
      class="build-stages__row"
      :class="{ 'is-done': i < at, 'is-active': i === at }"
    >
      <span class="build-stages__dot" aria-hidden="true">
        <Check v-if="i < at" class="ui-icon" />
        <LoaderCircle v-else-if="i === at" class="ui-icon build-stages__spin" />
      </span>
      <span>{{ row.label }}</span>
      <span v-if="i === at" class="sr-only">, in progress</span>
    </li>
  </ol>
</template>
