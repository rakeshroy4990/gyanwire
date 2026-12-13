<script setup>
import { computed, onMounted, onUnmounted, ref, useId } from 'vue';
import { usePreferredReducedMotion } from '@vueuse/core';
import { motion } from 'motion-v';
import { layoutTreemap, tileInk } from '../../services/portfolio/holdingsTreemap.js';
import { percentText } from '../../services/portfolio/metrics.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  caption: { type: String, default: 'Each block is one holding. Bigger means more of the book.' },
});

const WIDTH = 800;
const HEIGHT = 280;
const clipPrefix = `tile${useId().replace(/\W/g, '')}`;
const frame = ref(null);
const scale = ref(guessScale());
const reduced = usePreferredReducedMotion();
const motionOk = computed(() => reduced.value !== 'reduce');
let observer;

function guessScale() {
  if (typeof window === 'undefined') return 1;
  const width = Math.min(window.innerWidth, 1200);
  return width > 0 ? width / WIDTH : 1;
}

function readScale() {
  const width = frame.value?.getBoundingClientRect().width || 0;
  if (width > 0) scale.value = width / WIDTH;
}

onMounted(() => {
  readScale();
  if (typeof ResizeObserver === 'undefined' || !frame.value) return;
  observer = new ResizeObserver(() => readScale());
  observer.observe(frame.value);
});

onUnmounted(() => observer?.disconnect());

const tiles = computed(() => {
  const laid = layoutTreemap(props.rows, WIDTH, HEIGHT);
  const byId = new Map(props.rows.map((row) => [row.id, row]));
  return laid.map((tile) => {
    const row = byId.get(tile.id);
    const move = row?.dayRupees != null ? row.dayRupees : row?.pnl;
    const tone = move > 0 ? 'up' : move < 0 ? 'down' : 'flat';
    const name = row?.symbol || row?.name || row?.id || '';
    return {
      ...tile,
      tone,
      ...tileInk({
        width: tile.width,
        height: tile.height,
        label: name,
        share: percentText(row?.weight),
        scale: scale.value,
      }),
    };
  });
});

function fill(tone) {
  if (tone === 'up') return 'var(--good)';
  if (tone === 'down') return 'var(--danger)';
  return 'color-mix(in oklab, var(--ink) 28%, transparent)';
}
</script>

<template>
  <figure v-if="tiles.length" ref="frame" class="book-map">
    <motion.div
      :initial="motionOk ? { opacity: 0, y: 6 } : false"
      :animate="{ opacity: 1, y: 0 }"
      :transition="{ duration: 0.35 }"
    >
      <svg :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" role="group" aria-label="Holdings sized by current value">
        <defs>
          <clipPath
            v-for="(tile, index) in tiles"
            :id="`${clipPrefix}-${index}`"
            :key="`${tile.id}-clip`"
          >
            <rect :x="tile.x" :y="tile.y" :width="tile.width" :height="tile.height" />
          </clipPath>
        </defs>
        <g v-for="(tile, index) in tiles" :key="tile.id">
          <title>{{ tile.title }}</title>
          <rect
            :x="tile.x"
            :y="tile.y"
            :width="tile.width"
            :height="tile.height"
            :fill="fill(tile.tone)"
            rx="4"
          />
          <g :clip-path="`url(#${clipPrefix}-${index})`">
            <text
              v-if="tile.label"
              :x="tile.x + 8"
              :y="tile.y + tile.labelDy"
              :font-size="tile.labelSize"
              class="book-map__label"
              :class="{ 'is-flat': tile.tone === 'flat' }"
            >
              {{ tile.label }}
            </text>
            <text
              v-if="tile.share"
              :x="tile.x + 8"
              :y="tile.y + tile.shareDy"
              :font-size="tile.shareSize"
              class="book-map__share"
              :class="{ 'is-flat': tile.tone === 'flat' }"
            >
              {{ tile.share }}
            </text>
          </g>
        </g>
      </svg>
    </motion.div>
    <figcaption>{{ caption }}</figcaption>
  </figure>
</template>

<style scoped>
.book-map {
  margin: 0;
  display: grid;
  gap: 0.4rem;
}

.book-map svg {
  width: 100%;
  height: auto;
  display: block;
}

.book-map__label,
.book-map__share {
  /* Dark theme fills are light, so the label is dark. */
  fill: #121816;
  font-family: Outfit, system-ui, sans-serif;
  font-weight: 600;
  letter-spacing: 0;
}

:root[data-theme="light"] .book-map__label:not(.is-flat),
:root[data-theme="light"] .book-map__share:not(.is-flat) {
  fill: #fff;
}

.book-map__label.is-flat,
.book-map__share.is-flat {
  fill: var(--ink);
}

.book-map__share {
  font-weight: 500;
  opacity: 0.9;
}

.book-map figcaption {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.85rem;
}
</style>
