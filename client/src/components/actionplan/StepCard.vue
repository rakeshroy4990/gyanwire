<script setup>
import { computed } from 'vue';
import ToolChip from './ToolChip.vue';
import GainBadge from './GainBadge.vue';
import MicroSteps from './MicroSteps.vue';

const props = defineProps({
  step: { type: Object, required: true },
  path: { type: String, default: 'open_source' },
  /** False while the plan is still writing — list shows stage in-row instead. */
  interactive: { type: Boolean, default: true },
});

const emit = defineEmits(['toggle', 'open']);

const durationMin = computed(() => {
  if (props.path === 'paid' && props.step.paidDurationMin != null) {
    return Number(props.step.paidDurationMin) || 0;
  }
  return Number(props.step.durationMin) || 0;
});

const activeTool = computed(() => {
  if (props.path === 'paid' && props.step.paidTool) return props.step.paidTool;
  return props.step.tool;
});

const microSteps = computed(() => {
  if (props.path === 'paid' && Array.isArray(props.step.paidMicroSteps) && props.step.paidMicroSteps.length) {
    return props.step.paidMicroSteps;
  }
  if (Array.isArray(props.step.microSteps) && props.step.microSteps.length) {
    return props.step.microSteps;
  }
  return [];
});

const gain = computed(() => props.step.gain || null);

function formatStart(min) {
  const n = Number(min) || 0;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function onRowActivate() {
  if (!props.interactive) return;
  emit('open', props.step.id);
}

function onCheck(e) {
  e.stopPropagation();
  if (!props.interactive) {
    e.target.checked = !!props.step.done;
    return;
  }
  emit('toggle', props.step.id, e.target.checked);
}

function onKey(e) {
  if (!props.interactive) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'A' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    onRowActivate();
  }
}
</script>

<template>
  <article
    class="step-card"
    :class="{
      'step-card--clickable': interactive,
      'step-card--locked': !interactive,
      'is-done': step.done,
    }"
    :role="interactive ? 'button' : undefined"
    :tabindex="interactive ? 0 : undefined"
    :aria-disabled="interactive ? undefined : 'true'"
    @click="onRowActivate"
    @keydown="onKey"
  >
    <header class="step-card__head">
      <label class="step-card__check" @click.stop>
        <input
          type="checkbox"
          :checked="!!step.done"
          :disabled="!interactive"
          @change="onCheck"
        />
        <span>{{ step.order }}. {{ step.title }}</span>
      </label>
      <div class="step-card__meta">
        <GainBadge
          v-if="gain && path === 'paid'"
          :pct="gain.pct"
          :basis="gain.basis || gain.label || 'estimate'"
        />
        <p class="step-card__time">{{ formatStart(step.startMin) }} · {{ durationMin }} min</p>
      </div>
    </header>

    <template v-if="!interactive">
      <p class="step-card__pending">
        <span class="step-card__pending-dot" aria-hidden="true" />
        In progress — opens when writing finishes
      </p>
    </template>
    <template v-else>
      <p v-if="step.doneWhen" class="step-card__done">{{ step.doneWhen }}</p>

      <MicroSteps :steps="microSteps" compact />

      <div class="step-card__tools">
        <ToolChip :tool="activeTool" />
        <ToolChip v-if="path !== 'paid' && step.captionTool" :tool="step.captionTool" />
        <ToolChip v-if="path !== 'paid' && step.altTool" :tool="step.altTool" alt />
        <ToolChip v-if="path === 'mix' && step.paidTool" :tool="step.paidTool" alt />
      </div>
    </template>
  </article>
</template>
