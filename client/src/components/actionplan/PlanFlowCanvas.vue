<script setup>
import { computed } from 'vue';
import { VueFlow } from '@xyflow/vue';
import '@xyflow/vue/dist/style.css';
import { usePreferredReducedMotion } from '@vueuse/core';
import { Check } from '@lucide/vue';
import { formatMinutes } from '../../utils/planView.js';

const props = defineProps({
  steps: { type: Array, default: () => [] },
  selected: { type: String, default: '' },
  locked: { type: Boolean, default: false },
});

const emit = defineEmits(['select']);

const reducedMotion = usePreferredReducedMotion();

const PHASE_COLORS = {
  validate: '#0ea5e9',
  build: '#8b5cf6',
  package: '#f59e0b',
  sell: '#10b981',
};

const nodes = computed(() => (props.steps || []).map((step, i) => {
  const col = i % 3;
  const row = Math.floor(i / 3);
  const phase = String(step.phase || (i === 0 ? 'validate' : i < 3 ? 'build' : i < 5 ? 'package' : 'sell'));
  const active = step.id === props.selected;
  return {
    id: String(step.id),
    position: { x: col * 245, y: row * 124 },
    data: {
      step,
      day: step.day || `Step ${step.order || i + 1}`,
      phase,
      title: step.title || `Step ${i + 1}`,
      duration: formatMinutes(Number(step.durationMin) || 60),
      done: !!step.done,
      active,
      color: PHASE_COLORS[phase] || '#64748b',
    },
    selectable: !props.locked,
    draggable: false,
  };
}));

const edges = computed(() => {
  const list = props.steps || [];
  const ids = new Set(list.map((s) => String(s.id)));
  const out = [];
  list.forEach((step, i) => {
    const deps = Array.isArray(step.dependsOn) && step.dependsOn.length
      ? step.dependsOn.map(String).filter((d) => ids.has(d))
      : (i > 0 ? [String(list[i - 1].id)] : []);
    deps.forEach((source) => {
      out.push({
        id: `e-${source}-${step.id}`,
        source,
        target: String(step.id),
        animated: reducedMotion.value !== 'reduce' && !step.done,
        style: {
          stroke: step.done ? '#10b981' : '#94a3b8',
          strokeWidth: 2,
        },
      });
    });
  });
  return out;
});

function onNodeClick({ node }) {
  if (!props.locked && node?.id) {
    emit('select', node.id);
  }
}
</script>

<template>
  <section class="flow-canvas-wrap" aria-label="Interactive 7-day execution flow">
    <div class="flow-canvas__head">
      <span class="flow-canvas__title">7-Day Execution Flow</span>
      <span class="flow-canvas__legend">
        <span class="flow-dot flow-dot--validate">Validate</span>
        <span class="flow-dot flow-dot--build">Build</span>
        <span class="flow-dot flow-dot--package">Package</span>
        <span class="flow-dot flow-dot--sell">Sell</span>
      </span>
    </div>
    <div class="flow-canvas">
      <VueFlow
        :nodes="nodes"
        :edges="edges"
        :fit-view-on-init="true"
        :nodes-draggable="false"
        :nodes-connectable="false"
        :zoom-on-scroll="false"
        :pan-on-drag="true"
        @node-click="onNodeClick"
      >
        <template #node-default="{ data }">
          <button
            type="button"
            class="flow-node"
            :class="{ 'is-active': data.active, 'is-done': data.done }"
            :style="{ '--phase-color': data.color }"
            @click.stop="emit('select', data.step.id)"
          >
            <span class="flow-node__top">
              <span class="flow-node__day">{{ data.day }}</span>
              <span class="flow-node__dur">
                <Check v-if="data.done" class="ui-icon" aria-hidden="true" />
                {{ data.duration }}
              </span>
            </span>
            <span class="flow-node__title">{{ data.title }}</span>
          </button>
        </template>
      </VueFlow>
    </div>
  </section>
</template>
