<script setup>
import AssessmentTiles from './AssessmentTiles.vue';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';

defineProps({
  model: { type: Object, required: true },
});

defineEmits(['sell-now', 'raise-cap', 'mark-done', 'remind', 'retry-assess']);

const { rupees, hidden } = useRupeePrivacy();

function rupee(value, digits = 2) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  if (hidden.value) return '₹••••';
  const formatted = Number(value).toLocaleString('en-IN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
  return `₹${formatted}`;
}

function formatShares(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-IN');
}

function formatPct(value) {
  if (value == null || !Number.isFinite(Number(value))) return '';
  const n = Number(value);
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(1)}%`;
}

function gaugeFill(model) {
  const now = Number(model.weightNow);
  if (!Number.isFinite(now) || now <= 0) return '0%';
  return `${Math.min(100, now)}%`;
}

function analystCaution(analysts) {
  if (!analysts || !analysts.total) return false;
  return analysts.positive / analysts.total >= 0.8;
}

function holdCount(analysts) {
  if (!analysts) return 0;
  return Math.max(0, analysts.total - analysts.positive - (analysts.sell || 0));
}

function kickerText(model) {
  const who = model?.name || model?.ticker || '';
  if (!who) return '';
  if (model.status === 'review') return `${who} · Look again`;
  if (model.status === 'add') return `${who} · Room to add`;
  return who;
}

function gainClass(model) {
  const gain = Number(model?.position?.gain);
  if (!Number.isFinite(gain) || gain === 0) return '';
  return gain > 0 ? 'is-up' : 'is-down';
}
</script>

<template>
  <article v-if="model" class="hac">
    <div class="hac-hero">
      <div class="hac-hero__main">
        <p v-if="model.ticker || model.name" class="hac-kicker" :class="{ 'is-ok': model.tone === 'keep' }">{{ kickerText(model) }}</p>
        <h2 v-if="model.headline" class="hac-headline">{{ model.headline }}</h2>
        <p v-if="model.subline" class="hac-subline">{{ rupees(model.subline) }}</p>

        <dl class="hac-facts">
          <div>
            <dt>You hold</dt>
            <dd>{{ model.position.shares != null ? `${formatShares(model.position.shares)} shares` : '—' }}</dd>
          </div>
          <div>
            <dt>You paid</dt>
            <dd>{{ rupee(model.position.avg) }}</dd>
          </div>
          <div>
            <dt>Price now</dt>
            <dd>{{ rupee(model.position.price) }}</dd>
          </div>
          <div>
            <dt>Gain</dt>
            <dd :class="gainClass(model)">
              {{ rupee(model.position.gain, 0) }}
              <span v-if="formatPct(model.position.gainPct)">{{ formatPct(model.position.gainPct) }}</span>
            </dd>
          </div>
        </dl>
      </div>

      <div class="hac-gauge" aria-label="Share of your book">
        <div class="hac-gauge__head">
          <span>Share of your book</span>
        </div>
        <div class="hac-gauge__track">
          <div
            class="hac-gauge__fill"
            :class="{ 'is-ok': model.tone === 'keep' }"
            :style="{ width: gaugeFill(model) }"
          />
        </div>
        <p class="hac-gauge__readout">
          <template v-if="model.weightNow != null && model.weightAfter != null && model.status === 'trim' && model.weightNow !== model.weightAfter">
            {{ model.weightNow }}% → {{ model.weightAfter }}%
          </template>
          <template v-else-if="model.weightNow != null">
            {{ model.weightNow }}%
          </template>
        </p>
        <p v-if="model.status === 'trim' && model.steps.length > 1" class="hac-gauge__hint">
          That change is the full plan. The first price does not get you there.
        </p>
      </div>
    </div>

    <section v-if="model.steps.length" class="hac-plan">
      <div class="hac-plan__head">
        <h3>One price at a time</h3>
        <p v-if="model.plan === 'buy'">Each buy waits for a lower price. Reaching the first price does not pull the later buys with it.</p>
        <p v-else>Each slice waits for its own price. Reaching the first price does not pull the later slices with it.</p>
      </div>
      <ol class="hac-slices">
        <li
          v-for="step in model.steps"
          :key="step.n"
          class="hac-slice"
          :class="{ 'is-next': step.state === 'next', 'is-done': step.state === 'done' }"
        >
          <div class="hac-slice__mark" aria-hidden="true" />
          <div class="hac-slice__body">
            <p class="hac-slice__when">{{ rupees(step.when) }}</p>
            <p class="hac-slice__title">
              {{ formatShares(step.shares) }} shares
              <template v-if="step.amount != null"> · about {{ rupee(step.amount, 0) }}</template>
            </p>
            <p v-if="step.note" class="hac-slice__note">{{ rupees(step.note) }}</p>
            <p v-if="step.state === 'done'" class="hac-slice__done">{{ model.plan === 'buy' ? 'Bought' : 'Trimmed' }}</p>
          </div>
        </li>
      </ol>
    </section>

    <section v-else-if="model.status === 'review'" class="hac-plan">
      <h3>Why this size needs a look</h3>
      <p>The reason is the quality score, the analysts' target, or both. The checks below are the detail.</p>
    </section>

    <section v-if="model.status === 'trim' && model.weightNow != null" class="hac-choice">
      <div>
        <h3>Meant to hold this much?</h3>
        <p>Keeping this size retires a sell plan. The shares stay.</p>
      </div>
      <button type="button" class="hac-btn" @click="$emit('raise-cap')">
        Keep this size
      </button>
    </section>

    <AssessmentTiles
      :assessments="model.assessments"
      @retry="$emit('retry-assess', $event)"
    />

    <div class="hac-cards">
      <section v-if="model.calls.length || model.analysts" class="hac-card">
        <h3>What analysts say</h3>
        <ul v-if="model.calls.length" class="hac-calls">
          <li v-for="call in model.calls" :key="call.name">
            <span class="hac-calls__name">
              {{ call.name }}
              <small v-if="call.date">{{ call.date }}</small>
            </span>
            <span v-if="call.stance" class="hac-calls__stance" :class="'is-' + call.stance.toLowerCase()">{{ call.stance }}</span>
            <span class="hac-calls__target">{{ rupee(call.target, 0) }}</span>
          </li>
        </ul>
        <template v-if="model.analysts">
          <div class="hac-card__bar" aria-hidden="true">
            <span class="is-buy" :style="{ flex: model.analysts.positive || 0.0001 }" />
            <span class="is-hold" :style="{ flex: holdCount(model.analysts) || 0.0001 }" />
            <span v-if="model.analysts.sell" class="is-sell" :style="{ flex: model.analysts.sell }" />
          </div>
          <p>
            {{ model.analysts.positive }} of {{ model.analysts.total }} are positive.<template v-if="model.analysts.sell"> {{ model.analysts.sell }} {{ model.analysts.sell === 1 ? 'is' : 'are' }} selling.</template><template v-if="analystCaution(model.analysts)"> That skew is a caution, not a reason to sell.</template>
          </p>
        </template>
      </section>

      <section v-if="model.afterSlice && model.afterSlice.target != null" class="hac-card">
        <h3>First sell price</h3>
        <p class="hac-card__figure">{{ rupee(model.afterSlice.target, 0) }}</p>
        <p>
          {{ formatShares(model.afterSlice.shares) }} shares, about {{ rupee(model.afterSlice.amount, 0) }}, only if the price reaches {{ rupee(model.afterSlice.target, 0) }}.
          <template v-if="model.steps.length > 1"> The other slices wait for higher prices.</template>
        </p>
      </section>

      <section v-else-if="model.room" class="hac-card">
        <h3>Room under the line</h3>
        <p class="hac-card__figure">{{ formatShares(model.room.shares) }} shares</p>
        <p>
          About {{ rupee(model.room.amount, 0) }} still fits
          before this name is larger than the quality and the analysts' target support.
        </p>
      </section>
    </div>

    <p v-if="model.footnote" class="hac-footnote">{{ model.footnote }}</p>
  </article>
</template>

<style scoped>
.hac {
  display: grid;
  gap: 1.25rem;
  color: #1a1a1a;
}

.hac-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(220px, 0.8fr);
  gap: 1.5rem;
  align-items: start;
  padding: 1.5rem 1.5rem 1.75rem;
  border-radius: 18px;
  background: #17231C;
  color: #F4F1EA;
}

.hac-kicker {
  margin: 0 0 0.65rem;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #F2B84B;
}

.hac-kicker.is-ok {
  color: #8FD3A6;
}

.hac-headline {
  margin: 0;
  font-family: "Fraunces", "Archivo", serif;
  font-size: 34px;
  font-weight: 600;
  line-height: 1.15;
  color: #F4F1EA;
}

.hac-subline {
  margin: 0.85rem 0 0;
  font-size: 16px;
  line-height: 1.45;
  color: color-mix(in oklab, #F4F1EA 82%, transparent);
  max-width: 42rem;
}

.hac-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.85rem 1rem;
  margin: 1.25rem 0 0;
}

.hac-facts div {
  min-width: 0;
}

.hac-facts dt {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in oklab, #F4F1EA 62%, transparent);
}

.hac-facts dd {
  margin: 0.2rem 0 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
}

.hac-facts dd span {
  display: block;
  font-size: 13px;
  font-weight: 600;
}

.hac-facts .is-up,
.hac-facts .is-up span {
  color: #8FD3A6;
}

.hac-facts .is-down,
.hac-facts .is-down span {
  color: #E5695A;
}

.hac-btn {
  min-height: 44px;
  padding: 0.65rem 1.1rem;
  border-radius: 10px;
  border: 1px solid transparent;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  background: #F2B84B;
  color: #17231C;
}

.hac-btn:focus-visible {
  outline: 2px solid #F2B84B;
  outline-offset: 2px;
}

.hac-gauge {
  display: grid;
  gap: 0.65rem;
  padding: 0.85rem 0 0;
}

.hac-gauge__head {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 13px;
  color: color-mix(in oklab, #F4F1EA 75%, transparent);
}

.hac-gauge__track {
  position: relative;
  height: 12px;
  border-radius: 999px;
  background: color-mix(in oklab, #F4F1EA 12%, transparent);
  overflow: hidden;
}

.hac-gauge__fill {
  height: 100%;
  background: #E5695A;
  border-radius: 999px;
}

.hac-gauge__fill.is-ok {
  background: #8FD3A6;
}

.hac-gauge__cap {
  position: absolute;
  top: -5px;
  bottom: -5px;
  width: 3px;
  border-radius: 2px;
  background: #F4F1EA;
  box-shadow: 0 0 0 1px #8FD3A6;
  transform: translateX(-1px);
}

.hac-gauge__readout {
  margin: 0;
  font-family: "Fraunces", "Archivo", serif;
  font-size: 28px;
  font-weight: 600;
  color: #F4F1EA;
}

.hac-gauge__hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.4;
  color: color-mix(in oklab, #F4F1EA 72%, transparent);
}

.hac-plan,
.hac-choice {
  display: grid;
  gap: 0.85rem;
  padding: 1.1rem 1.15rem 1.2rem;
  border-radius: 16px;
  border: 1px solid color-mix(in oklab, #17231C 10%, transparent);
  background: #fff;
}

.hac-plan__head h3,
.hac-plan h3,
.hac-choice h3 {
  margin: 0;
  font-size: 20px;
  font-family: "Fraunces", "Archivo", serif;
  font-weight: 600;
}

.hac-plan__head p,
.hac-plan > p,
.hac-choice p {
  margin: 0.35rem 0 0;
  font-size: 15px;
  line-height: 1.45;
  color: #445248;
}

.hac-slices {
  list-style: none;
  margin: 0.35rem 0 0;
  padding: 0;
  display: grid;
}

.hac-slice {
  display: grid;
  grid-template-columns: 1.25rem minmax(0, 1fr);
  gap: 0.85rem;
  position: relative;
}

.hac-slice__mark {
  width: 0.85rem;
  height: 0.85rem;
  margin-top: 0.35rem;
  border-radius: 999px;
  background: #d5ddd6;
  box-shadow: 0 0 0 4px #fff;
  z-index: 1;
}

.hac-slice.is-next .hac-slice__mark {
  background: #F2B84B;
}

.hac-slice.is-done .hac-slice__mark {
  background: #8FD3A6;
}

.hac-slice:not(:last-child) .hac-slice__mark::after {
  content: "";
  position: absolute;
  top: 1.35rem;
  bottom: 0;
  left: 0.35rem;
  width: 2px;
  background: color-mix(in oklab, #17231C 35%, transparent);
}

.hac-slice__body {
  display: grid;
  gap: 0.35rem;
  justify-items: start;
  padding-bottom: 1.15rem;
}

.hac-slice__when {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #5c675f;
}

.hac-slice.is-next .hac-slice__when {
  color: #8a5a12;
}

.hac-slice.is-next .hac-slice__body {
  background: color-mix(in oklab, #F2B84B 16%, #fff);
  border-radius: 12px;
  padding: 0.75rem 0.9rem 0.85rem;
  margin-bottom: 0.35rem;
}

.hac-slice__title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.3;
}

.hac-slice__note {
  margin: 0;
  max-width: 40rem;
  font-size: 15px;
  line-height: 1.45;
  color: #445248;
}

.hac-slice__done {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: #2f6b45;
}

.hac-choice {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 1rem;
  background: color-mix(in oklab, #F2B84B 18%, #fff);
  border-color: color-mix(in oklab, #F2B84B 45%, transparent);
}

.hac-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.85rem;
}

.hac-card {
  display: grid;
  gap: 0.65rem;
  align-content: start;
  padding: 1rem;
  border-radius: 12px;
  border: 1px solid color-mix(in oklab, #17231C 10%, transparent);
  background: #fff;
}

.hac-card h3 {
  margin: 0;
  font-size: 15px;
}

.hac-card__figure {
  margin: 0;
  font-family: "Fraunces", "Archivo", serif;
  font-size: 28px;
  font-weight: 600;
  line-height: 1.15;
  color: #17231C;
}

.hac-card p {
  margin: 0;
  font-size: 14px;
  line-height: 1.4;
  color: #445248;
}

.hac-card__bar {
  display: flex;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in oklab, #17231C 8%, transparent);
}

.hac-card__bar .is-buy { background: #8FD3A6; }
.hac-card__bar .is-hold { background: #F2B84B; }
.hac-card__bar .is-sell { background: #E07A6A; }

.hac-calls {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}

.hac-calls li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 0.65rem;
  align-items: baseline;
  font-size: 14px;
}

.hac-calls__name {
  font-weight: 600;
  color: #17231C;
}

.hac-calls__name small {
  display: block;
  font-weight: 400;
  font-size: 12px;
  color: #5c675f;
}

.hac-calls__stance.is-sell { color: #8C3A32; }
.hac-calls__stance.is-hold { color: #8a6a1a; }
.hac-calls__stance.is-buy { color: #2f6b45; }

.hac-calls__target {
  font-variant-numeric: tabular-nums;
  color: #17231C;
}

.hac-footnote {
  margin: 0;
  font-size: 13px;
  color: #5c675f;
  line-height: 1.4;
}

@media (max-width: 720px) {
  .hac-hero,
  .hac-facts,
  .hac-choice {
    grid-template-columns: 1fr 1fr;
  }

  .hac-hero {
    grid-template-columns: 1fr;
  }

  .hac-choice .hac-btn {
    grid-column: 1 / -1;
    width: 100%;
  }
}
</style>
