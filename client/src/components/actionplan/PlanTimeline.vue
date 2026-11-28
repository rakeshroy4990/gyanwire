<script setup>
import { computed } from 'vue';
import { Check } from '@lucide/vue';
import { formatMinutes, timeTicks } from '../../utils/planView.js';

const ROW = 48;

const props = defineProps({
  timeline: { type: Object, required: true },
  selected: { type: String, default: '' },
  locked: { type: Boolean, default: false },
});

const emit = defineEmits(['select', 'toggle']);

const ticks = computed(() => timeTicks(props.timeline.total));
const height = computed(() => props.timeline.rows.length * ROW);
const rowIndex = computed(() => new Map(props.timeline.rows.map((r, i) => [r.key, i])));

const paths = computed(() => props.timeline.links.map((link) => {
  const a = props.timeline.rows[rowIndex.value.get(link.from)];
  const b = props.timeline.rows[rowIndex.value.get(link.to)];
  if (!a || !b) return null;
  const x1 = a.x + a.w;
  const y1 = rowIndex.value.get(link.from) * ROW + ROW / 2;
  const x2 = b.x;
  const y2 = rowIndex.value.get(link.to) * ROW + ROW / 2;
  const bend = Math.max(2, Math.abs(x2 - x1) / 2);
  return {
    id: `${link.from}-${link.to}`,
    d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`,
    active: link.to === props.selected || link.from === props.selected,
  };
}).filter(Boolean));

function onKey(e, index) {
  const rows = props.timeline.rows;
  let next = -1;
  if (e.key === 'ArrowDown') next = Math.min(rows.length - 1, index + 1);
  if (e.key === 'ArrowUp') next = Math.max(0, index - 1);
  if (next < 0) return;
  e.preventDefault();
  emit('select', rows[next].key);
  e.currentTarget.closest('ol')?.querySelectorAll('.plan-tl__label')[next]?.focus();
}
</script>

<template>
  <section class="plan-tl" aria-label="Plan timeline">
    <div class="plan-tl__axis" aria-hidden="true">
      <span class="plan-tl__axis-spacer" />
      <span class="plan-tl__axis-track">
        <span v-for="t in ticks" :key="t.min" class="plan-tl__tick" :style="{ left: `${t.x}%` }">{{ t.label }}</span>
      </span>
    </div>

    <div class="plan-tl__body">
      <ol class="plan-tl__rows" :style="{ '--row': `${ROW}px` }">
        <li
          v-for="(row, i) in timeline.rows"
          :key="row.key"
          class="plan-tl__row"
          :class="{ 'is-done': row.done, 'is-current': row.current, 'is-selected': row.key === selected }"
        >
          <label class="plan-tl__check" :title="row.done ? 'Mark not done' : 'Mark done'">
            <input
              type="checkbox"
              :checked="row.done"
              :disabled="locked"
              :aria-label="`Step ${row.order} done`"
              @change="emit('toggle', row.key, $event.target.checked)"
            />
            <span class="plan-tl__box" aria-hidden="true"><Check class="ui-icon" /></span>
          </label>
          <button
            type="button"
            class="plan-tl__label"
            :aria-current="row.key === selected ? 'step' : undefined"
            :disabled="locked"
            @click="emit('select', row.key)"
            @keydown="onKey($event, i)"
          >
            <span class="plan-tl__num">{{ row.order }}</span>
            <span class="plan-tl__title">{{ row.title }}</span>
            <span class="plan-tl__min">{{ formatMinutes(row.duration) }}</span>
          </button>
          <span class="plan-tl__track" aria-hidden="true">
            <span class="plan-tl__bar" :style="{ left: `${row.x}%`, width: `${row.w}%` }" />
          </span>
        </li>
      </ol>

      <svg
        class="plan-tl__links"
        :viewBox="`0 0 100 ${height}`"
        preserveAspectRatio="none"
        :style="{ height: `${height}px` }"
        aria-hidden="true"
      >
        <path
          v-for="p in paths"
          :key="p.id"
          :d="p.d"
          class="plan-tl__link"
          :class="{ 'is-active': p.active }"
          vector-effect="non-scaling-stroke"
        />
      </svg>
    </div>
  </section>
</template>
