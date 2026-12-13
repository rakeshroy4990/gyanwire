<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
  assessments: { type: Object, default: null },
});
const emit = defineEmits(['retry']);
const open = ref(null);

const tiles = computed(() => {
  const a = props.assessments || {};
  return [
    { key: 'valuation', label: 'Valuation', row: a.valuation },
    { key: 'quality', label: 'Quality', row: a.quality },
    { key: 'trend', label: 'Trend', row: a.trend },
  ];
});

const meta = computed(() => {
  const rows = tiles.value.map((t) => t.row).filter((r) => r && r.state === 'ready');
  if (!rows.length) return null;
  const asOf = rows[0].asOf;
  const source = rows[0].source;
  const savedCount = rows.filter((row) => row.saved).length;
  const saved = savedCount === rows.length ? 'all' : savedCount ? 'some' : '';
  return { asOf, source, saved };
});

function mosCaption(detail) {
  if (!detail || detail.marginOfSafety == null) return '';
  const x = Math.round(detail.marginOfSafety);
  if (x >= 0) return `Margin of safety ${x}%`;
  return `Priced ${Math.abs(x)}% above fair`;
}

function priceMarker(detail) {
  if (!detail || detail.low == null || detail.high == null || detail.price == null) return '50%';
  const span = detail.high - detail.low;
  if (!(span > 0)) return '50%';
  const pct = ((detail.price - detail.low) / span) * 100;
  return `${Math.max(0, Math.min(100, pct))}%`;
}

function drawerText(row) {
  if (!row) return '';
  const bits = [row.headline, ...(row.reasons || [])].filter(Boolean);
  return bits.join('. ').split(/\s+/).slice(0, 60).join(' ');
}
</script>

<template>
  <div class="at">
    <div class="at-row">
      <button
        v-for="tile in tiles"
        :key="tile.key"
        type="button"
        class="at-tile"
        @click="open = open === tile.key ? null : tile.key"
      >
        <span class="at-label">{{ tile.label }}</span>

        <template v-if="!tile.row || tile.row.state === 'loading'">
          <span class="at-shimmer" aria-hidden="true" />
          <span class="at-shimmer at-shimmer--short" aria-hidden="true" />
        </template>

        <template v-else-if="tile.row.state === 'error'">
          <span class="at-pill is-neutral">Couldn't load</span>
          <span class="at-head">Couldn't load</span>
          <span
            class="at-retry"
            role="button"
            tabindex="0"
            @click.stop="$emit('retry', tile.key)"
            @keydown.enter.prevent="$emit('retry', tile.key)"
          >Retry</span>
        </template>

        <template v-else>
          <span class="at-pill" :class="`is-${tile.row.tone}`">{{ tile.row.verdict }}</span>
          <span class="at-head">{{ tile.row.headline }}</span>
          <span v-for="(reason, i) in (tile.row.reasons || []).slice(0, 2)" :key="i" class="at-reason">{{ reason }}</span>

          <div v-if="tile.key === 'valuation' && tile.row.detail" class="at-range" aria-hidden="true">
            <span class="at-range__bar" />
            <span class="at-range__mark" :style="{ left: priceMarker(tile.row.detail) }" />
          </div>
          <span v-if="tile.key === 'valuation'" class="at-cap">{{ mosCaption(tile.row.detail) }}</span>

          <div v-if="tile.key === 'quality' && tile.row.detail" class="at-seg" aria-hidden="true">
            <span
              v-for="bucket in tile.row.detail.buckets || []"
              :key="bucket.key"
              class="at-seg__bit"
              :style="{ opacity: bucket.ratio == null ? 0.25 : 0.35 + 0.65 * bucket.ratio }"
            />
          </div>
          <span v-if="tile.key === 'quality' && tile.row.detail?.score != null" class="at-cap">{{ tile.row.detail.score }}/100</span>

          <div v-if="tile.key === 'trend'" class="at-flags">
            <span v-if="tile.row.detail?.intoStrength" class="at-chip">Into strength</span>
            <span v-if="tile.row.detail?.weak" class="at-chip">Weak</span>
            <span v-if="tile.row.detail?.highVol" class="at-chip">Volatile</span>
          </div>
        </template>

        <p v-if="open === tile.key && tile.row?.state === 'ready'" class="at-drawer">{{ drawerText(tile.row) }}</p>
      </button>
    </div>
    <p v-if="meta" class="at-meta">
      Updated {{ meta.asOf }} · {{ meta.source }}
      <template v-if="meta.saved === 'all'"> · last saved copy</template>
      <template v-else-if="meta.saved === 'some'"> · some figures are a last saved copy</template>
    </p>
    <p class="at-disclaimer">Screening aid, not investment advice.</p>
  </div>
</template>

<style scoped>
.at { display: grid; gap: 0.55rem; }
.at-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}
.at-tile {
  display: grid;
  gap: 0.4rem;
  align-content: start;
  text-align: left;
  min-height: 44px;
  padding: 0.9rem;
  border-radius: 12px;
  border: 1px solid color-mix(in oklab, #17231C 10%, transparent);
  background: #fff;
  font: inherit;
  cursor: pointer;
}
.at-label { font-size: 13px; font-weight: 600; color: #5c675f; text-transform: uppercase; letter-spacing: 0.04em; }
.at-pill {
  display: inline-flex;
  width: fit-content;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  text-transform: capitalize;
}
.is-good { background: color-mix(in oklab, #8FD3A6 35%, #fff); color: #1d4a33; }
.is-warn { background: color-mix(in oklab, #F2B84B 35%, #fff); color: #6a4a10; }
.is-bad { background: color-mix(in oklab, #E5695A 30%, #fff); color: #6a241c; }
.is-neutral { background: #eceae4; color: #445248; }
.at-head { font-size: 15px; font-weight: 600; color: #17231C; }
.at-reason, .at-cap { font-size: 13px; color: #5c675f; line-height: 1.35; }
.at-shimmer {
  display: block;
  height: 12px;
  border-radius: 6px;
  background: linear-gradient(90deg, #eceae4, #f7f5f0, #eceae4);
  background-size: 200% 100%;
  animation: shimmer 1.2s linear infinite;
}
.at-shimmer--short { width: 55%; }
@keyframes shimmer { to { background-position: -200% 0; } }
.at-retry {
  font-size: 13px;
  font-weight: 700;
  color: #17231C;
  text-decoration: underline;
}
.at-range { position: relative; height: 8px; margin-top: 0.25rem; }
.at-range__bar { display: block; height: 100%; border-radius: 999px; background: #eceae4; }
.at-range__mark {
  position: absolute; top: -3px; bottom: -3px; width: 2px; background: #E5695A; transform: translateX(-1px);
}
.at-seg { display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; height: 8px; }
.at-seg__bit { background: #8FD3A6; border-radius: 2px; }
.at-flags { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.at-chip {
  font-size: 13px; padding: 0.1rem 0.45rem; border-radius: 999px; background: #eceae4; color: #445248;
}
.at-drawer { margin: 0.35rem 0 0; font-size: 13px; color: #445248; line-height: 1.35; }
.at-meta, .at-disclaimer { margin: 0; font-size: 13px; color: #5c675f; }
@media (max-width: 720px) {
  .at-row { grid-template-columns: 1fr; }
}
</style>
