<script setup>
import { RouterLink } from 'vue-router';
import { percentText, rupeeWhole } from '../../services/portfolio/metrics.js';

defineProps({
  card: { type: Object, required: true },
});

const emit = defineEmits(['stocks', 'reviewed']);

function cell(row, key) {
  const value = row[key];
  if (value == null || value === '') return '—';
  if (key === 'weight' || key === 'returnPct' || key === 'breakEven' || key === 'benchmark' || key === 'yours' || key === 'gap') {
    return percentText(value);
  }
  if (key === 'value' || key === 'pnl' || key === 'locked' || key === 'excess' || key === 'line') return rupeeWhole(value);
  return value;
}
</script>

<template>
  <article class="portfolio-card">
    <header>
      <h3>{{ card.title }}</h3>
      <p class="portfolio-flag">{{ card.control === 'data' ? 'Data' : card.control === 'market' ? 'Watch' : 'Your decision' }} · {{ card.effort }} effort</p>
    </header>
    <p>{{ card.why }}</p>
    <p v-if="card.pointsAtStake">+{{ card.pointsAtStake }} pts if this is the only change. The ladder may count a different gain once earlier steps are in.</p>
    <p v-else-if="card.control === 'market'">Score effect is under Watch. Exiting does not raise the score.</p>
    <ol>
      <li v-for="(step, index) in card.how" :key="index">{{ step }}</li>
    </ol>
    <div v-if="card.evidence.length" class="portfolio-evidence__scroll">
      <table class="portfolio-evidence">
        <caption class="sr-only">Holdings behind this step</caption>
        <thead>
          <tr>
            <th scope="col">{{ card.id === 'add-sectors' ? 'Sector' : 'Symbol' }}</th>
            <th v-if="card.id === 'add-sectors'" scope="col">Nifty 50</th>
            <th v-if="card.id === 'add-sectors'" scope="col">Yours</th>
            <th v-if="card.id === 'add-sectors'" scope="col">Gap</th>
            <th v-if="card.id !== 'add-sectors'" scope="col">Weight</th>
            <th v-if="card.id !== 'add-sectors'" scope="col">Return %</th>
            <th v-if="card.id === 'review-losers'" scope="col">Break-even</th>
            <th v-if="card.id === 'trim-oversized'" scope="col">Above 7%</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in card.evidence" :key="row.symbol">
            <th scope="row">{{ row.symbol }}</th>
            <template v-if="card.id === 'add-sectors'">
              <td>{{ cell(row, 'benchmark') }}</td>
              <td>{{ cell(row, 'yours') }}</td>
              <td>{{ cell(row, 'gap') }}</td>
            </template>
            <template v-else>
              <td>{{ cell(row, 'weight') }}</td>
              <td>{{ cell(row, 'returnPct') }}</td>
              <td v-if="card.id === 'review-losers'">{{ cell(row, 'breakEven') }}</td>
              <td v-if="card.id === 'trim-oversized'">{{ cell(row, 'excess') }}</td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="card.note" class="portfolio-quiet">{{ card.note }}</p>
    <p class="portfolio-card__actions">
      <button v-if="card.control !== 'data' && card.id !== 'add-sectors'" type="button" @click="emit('stocks', card)">See stocks</button>
      <RouterLink
        v-if="card.researchPrompt"
        :to="{ name: 'research', query: { industry: 'Share Market', q: card.researchPrompt } }"
      >
        Research this
      </RouterLink>
      <button v-if="card.control === 'you'" type="button" @click="emit('reviewed', card.id)">Mark reviewed</button>
    </p>
  </article>
</template>
