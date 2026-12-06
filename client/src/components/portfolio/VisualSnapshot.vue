<script setup>
import { computed, ref } from 'vue';
import { percentText } from '../../services/portfolio/metrics.js';
import { formatChange } from '../../utils/mcpView.js';

const props = defineProps({
  visuals: { type: Object, required: true },
  money: { type: Function, required: true },
});

const emit = defineEmits(['open']);
const showAll = ref(false);

const COLORS = ['#6ecfad', '#d7c4a3', '#8fb39a', '#e0b090', '#9bb8c9', '#c9a3b0', '#12795a'];

const slices = computed(() => {
  const parts = (props.visuals.sectorAlloc || []).map((sector, index) => ({
    name: sector.name,
    weight: sector.weight,
    color: COLORS[index % COLORS.length],
  }));
  if (props.visuals.unclassified > 0.005) {
    parts.push({ name: 'No sector on file', weight: props.visuals.unclassified, color: 'var(--slice-empty)' });
  }
  return parts;
});

const donut = computed(() => {
  let cursor = 0;
  const stops = slices.value.map((slice) => {
    const start = cursor;
    cursor += slice.weight * 100;
    return `${slice.color} ${start}% ${cursor}%`;
  });
  return stops.length ? `conic-gradient(${stops.join(', ')})` : '';
});

const concentration = computed(() => props.visuals.concentration);
const gainers = computed(() => (showAll.value ? props.visuals.topGainers : props.visuals.topGainers.slice(0, 3)));
const losers = computed(() => (showAll.value ? props.visuals.topLosers : props.visuals.topLosers.slice(0, 3)));
const more = computed(() => props.visuals.topGainers.length > 3 || props.visuals.topLosers.length > 3);

const BADGE = { sgb: 'Gold bond', mf: 'Mutual fund', etf: 'ETF', other: 'Other' };
const coverageNote = computed(() => {
  const coverage = props.visuals.sectorCoverage;
  if (coverage == null) return '';
  return `Sector data covers ${percentText(coverage)} of equity.`;
});

function signed(ratio) {
  if (ratio == null) return '';
  return formatChange(ratio * 100);
}

</script>

<template>
  <section v-if="slices.length || visuals.topGainers.length || visuals.topLosers.length || concentration" class="portfolio-visual" aria-label="Snapshot">
    <div v-if="slices.length" class="portfolio-donut">
      <div class="portfolio-donut__ring" :style="{ background: donut }" aria-hidden="true">
        <span class="portfolio-donut__hole" />
      </div>
      <div class="portfolio-donut__legend">
        <ul>
          <li v-for="slice in slices" :key="slice.name">
            <span class="portfolio-swatch" :style="{ background: slice.color }" aria-hidden="true" />
            <span>{{ slice.name }}</span>
            <span>{{ percentText(slice.weight) }}</span>
          </li>
        </ul>
        <p v-if="coverageNote" class="portfolio-quiet">{{ coverageNote }}</p>
      </div>
    </div>
    <div v-if="visuals.topGainers.length || visuals.topLosers.length" class="portfolio-movers">
      <section v-if="gainers.length" class="portfolio-movers__up" aria-label="Winners">
        <h3>Winners</h3>
        <table class="portfolio-evidence">
          <caption class="sr-only">Winners by rupee gain</caption>
          <thead>
            <tr>
              <th scope="col">Symbol</th>
              <th scope="col">Return %</th>
              <th scope="col">Gain ₹</th>
              <th scope="col">Weight</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in gainers" :key="row.symbol">
              <th scope="row">
                <button type="button" @click="emit('open', { text: row.symbol, symbols: [row.symbol] })">{{ row.symbol }}</button>
                <span v-if="BADGE[row.assetClass]" class="portfolio-flag">{{ BADGE[row.assetClass] }}</span>
              </th>
              <td class="is-up">{{ signed(row.returnPct) }}</td>
              <td>{{ row.pnl == null ? '—' : money(row.pnl) }}</td>
              <td>{{ percentText(row.weight) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
      <section v-if="losers.length" class="portfolio-movers__down" aria-label="Losers">
        <h3>Losers</h3>
        <table class="portfolio-evidence">
          <caption class="sr-only">Losers by rupee loss</caption>
          <thead>
            <tr>
              <th scope="col">Symbol</th>
              <th scope="col">Return %</th>
              <th scope="col">Loss ₹</th>
              <th scope="col">Weight</th>
              <th scope="col">Break-even</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in losers" :key="row.symbol">
              <th scope="row">
                <button type="button" @click="emit('open', { text: row.symbol, symbols: [row.symbol] })">{{ row.symbol }}</button>
                <span v-if="BADGE[row.assetClass]" class="portfolio-flag">{{ BADGE[row.assetClass] }}</span>
              </th>
              <td class="is-down">{{ signed(row.returnPct) }}</td>
              <td>{{ row.pnl == null ? '—' : money(row.pnl) }}</td>
              <td>{{ percentText(row.weight) }}</td>
              <td>{{ row.breakEven == null ? '—' : percentText(row.breakEven) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
    <button v-if="more" type="button" class="portfolio-text-button" @click="showAll = !showAll">{{ showAll ? 'Show top 3' : 'Show all' }}</button>
  </section>
</template>
