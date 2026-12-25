<script setup>
import { percent } from '../../services/concentration/format.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';

defineProps({
  plan: { type: Object, required: true },
  targets: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['target']);
const { money } = useRupeePrivacy();

function shown(list) {
  return (list?.sectors || []).slice(0, 8);
}

function onTarget(sector, event) {
  const value = Number(event.target.value);
  emit('target', sector, Number.isFinite(value) ? value / 100 : null);
}
</script>

<template>
  <section class="conc-section">
    <h3>Rebalance plan</h3>
    <p>Trades appear only when a sector is more than 3 percentage points from its target. Monthly turnover is capped at 10%. Edit a target to run the plan again. This is a worksheet, not an order.</p>
    <div v-if="plan.trades.length" class="conc-split">
      <div>
        <p class="conc-kicker">Before</p>
        <ul class="conc-bars">
          <li v-for="sector in shown(plan.before)" :key="sector.id">
            <span>{{ sector.id }}</span>
            <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, sector.weight * 100)}%` }" /></span>
            <span>{{ percent(sector.weight) }}</span>
          </li>
        </ul>
      </div>
      <div>
        <p class="conc-kicker">After this month’s cap</p>
        <ul class="conc-bars">
          <li v-for="sector in shown(plan.after)" :key="sector.id">
            <span>{{ sector.id }}</span>
            <span class="conc-track" aria-hidden="true"><span :style="{ width: `${Math.min(100, sector.weight * 100)}%` }" /></span>
            <span>{{ percent(sector.weight) }}</span>
          </li>
        </ul>
      </div>
    </div>
    <p v-else>Nothing is far enough from its target to trade.</p>
    <ul class="conc-chips" aria-label="Plan cost">
      <li>Turnover {{ percent(plan.turnoverPct, 1) }}</li>
      <li>Estimated cost {{ plan.costEstimate == null ? '—' : money(plan.costEstimate) }}</li>
      <li>Estimated tax {{ plan.taxEstimate == null ? 'Unavailable' : money(plan.taxEstimate) }}</li>
    </ul>
    <p v-if="plan.taxNote" class="conc-meta">{{ plan.taxNote }}</p>
    <div v-if="plan.trades.length" class="conc-table-wrap">
      <table class="conc-table">
        <caption class="conc-meta">Review list. Share counts appear when a lot and a price are on file.</caption>
        <thead>
          <tr>
            <th>Side</th>
            <th>Sector</th>
            <th>Name</th>
            <th>Amount</th>
            <th>Why this lot</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(trade, index) in plan.trades" :key="`${trade.side}-${trade.sector}-${trade.lotId || index}`" :class="trade.side === 'sell' ? 'conc-trade--sell' : 'conc-trade--buy'">
            <td data-label="Side">{{ trade.side === 'sell' ? 'Review selling' : 'Review adding' }}</td>
            <td data-label="Sector">{{ trade.sector }}</td>
            <td data-label="Name">{{ trade.symbol || 'Sector index fund' }}</td>
            <td data-label="Amount">{{ money(trade.value) }}<template v-if="trade.shares"> · {{ Math.round(trade.shares) }} shares</template></td>
            <td data-label="Why this lot">{{ trade.reason }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="plan.targets.length" class="conc-fields">
      <label v-for="target in plan.targets.filter((row) => Math.abs(row.current - row.target) >= 0.02 || targets[row.sector] != null)" :key="target.sector">
        {{ target.sector }} target %
        <input
          class="conc-target-input"
          type="number"
          min="0"
          max="100"
          step="0.1"
          :value="((targets[target.sector] ?? target.target) * 100).toFixed(1)"
          @change="onTarget(target.sector, $event)"
        >
      </label>
    </div>
  </section>
</template>
