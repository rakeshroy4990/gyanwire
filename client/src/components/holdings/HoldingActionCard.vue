<script setup>
defineProps({
  model: { type: Object, required: true },
});

defineEmits(['sell-now', 'raise-cap', 'mark-done', 'remind', 'estimate-tax', 'run-checks']);

function formatAvg(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatPrice(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function gaugeFill(model) {
  const now = Number(model.weightNow);
  if (!Number.isFinite(now) || now <= 0) return '0%';
  return `${Math.min(100, (now / Math.max(now, Number(model.weightCap) || now)) * 100)}%`;
}

function gaugeCap(model) {
  const now = Number(model.weightNow);
  const cap = Number(model.weightCap);
  if (!Number.isFinite(now) || !Number.isFinite(cap) || now <= 0) return '0%';
  return `${Math.min(100, (cap / Math.max(now, cap)) * 100)}%`;
}

function missingChecks(checks) {
  if (!checks) return [];
  const labels = [];
  if (checks.fair === 'missing') labels.push('fair value');
  if (checks.quality === 'missing') labels.push('quality');
  if (checks.trend === 'missing') labels.push('trend');
  return labels;
}

function analystCaution(analysts) {
  if (!analysts || !analysts.total) return false;
  return analysts.positive / analysts.total >= 0.8;
}

function kickerText(model) {
  if (!model?.ticker) return '';
  if (model.status === 'trim') return `${model.ticker} · ACTION NEEDED`;
  if (model.status === 'review') return `${model.ticker} · REVIEW`;
  return `${model.ticker} · INSIDE CAP`;
}

function overCap(model) {
  const now = Number(model?.weightNow);
  const cap = Number(model?.weightCap);
  return Number.isFinite(now) && Number.isFinite(cap) && now > cap;
}
</script>

<template>
  <article v-if="model" class="hac">
    <!-- Step 4: dark hero -->
    <div class="hac-hero">
      <div class="hac-hero__main">
        <p v-if="model.ticker" class="hac-kicker" :class="{ 'is-ok': model.status === 'ok' }">{{ kickerText(model) }}</p>
        <h2 v-if="model.headline" class="hac-headline">{{ model.headline }}</h2>
        <p v-if="model.subline" class="hac-subline">{{ model.subline }}</p>
        <div v-if="model.status === 'trim' && model.steps.length" class="hac-actions">
          <button
            type="button"
            class="hac-btn hac-btn--primary"
            @click="$emit('sell-now')"
          >
            <!-- TODO(wire): sell-now handler -->
            Sell {{ model.steps[0].shares }} shares now
          </button>
          <button
            type="button"
            class="hac-btn hac-btn--ghost"
            @click="$emit('raise-cap')"
          >
            <!-- TODO(wire): raise-cap → existing threshold handler when parent wires it -->
            Raise my cap instead
          </button>
        </div>
        <p
          v-else-if="model.position && (model.position.shares != null || model.position.price != null)"
          class="hac-position"
        >
          <template v-if="model.position.shares != null">{{ model.position.shares }} shares</template>
          <template v-if="model.position.avg != null"> · avg {{ formatAvg(model.position.avg) }}</template>
          <template v-if="model.position.price != null"> · now {{ formatPrice(model.position.price) }}</template>
        </p>
      </div>
      <div class="hac-gauge" aria-label="Share of your book">
        <div class="hac-gauge__head">
          <span>Share of your book</span>
          <span v-if="model.weightCap != null">Cap {{ model.weightCap }}%</span>
        </div>
        <div class="hac-gauge__track">
          <div
            class="hac-gauge__fill"
            :class="{ 'is-ok': !overCap(model) }"
            :style="{ width: gaugeFill(model) }"
          />
          <div
            v-if="model.weightCap != null"
            class="hac-gauge__cap"
            :style="{ left: gaugeCap(model) }"
          />
        </div>
        <p class="hac-gauge__readout">
          <template v-if="model.weightNow != null && model.weightAfter != null">
            {{ model.weightNow }}% → {{ model.weightAfter }}%
          </template>
        </p>
      </div>
    </div>

    <!-- Step 5: steps list -->
    <section v-if="model.steps.length" class="hac-steps">
      <div class="hac-steps__head">
        <h3>Your {{ model.steps.length }} steps</h3>
        <p class="hac-steps__meta">
          <template v-if="model.position.shares != null">{{ model.position.shares }} shares</template>
          <template v-if="model.position.avg != null"> · avg {{ formatAvg(model.position.avg) }}</template>
          <template v-if="model.position.price != null"> · now {{ formatPrice(model.position.price) }}</template>
        </p>
      </div>
      <ol class="hac-steps__list">
        <li
          v-for="step in model.steps"
          :key="step.n"
          class="hac-step"
          :class="{ 'is-next': step.state === 'next' }"
        >
          <span class="hac-step__n" aria-hidden="true">{{ step.n }}</span>
          <div class="hac-step__body">
            <p class="hac-step__title">
              Sell {{ step.shares }} shares · {{ step.when }}
            </p>
            <p v-if="step.note || (step.state !== 'done' && model.reviewOn && step.n === model.steps[model.steps.length - 1].n)" class="hac-step__note">
              <template v-if="step.note">{{ step.note }}</template>
              <template v-if="model.reviewOn && step.n === model.steps[model.steps.length - 1].n">
                <template v-if="step.note"> · </template>Review on {{ model.reviewOn }}
              </template>
            </p>
          </div>
          <button
            v-if="step.state === 'next'"
            type="button"
            class="hac-btn hac-btn--small"
            @click="$emit('mark-done', step)"
          >
            <!-- TODO(wire): mark-done -->
            Mark done
          </button>
          <button
            v-else
            type="button"
            class="hac-btn hac-btn--small hac-btn--quiet"
            @click="$emit('remind', step)"
          >
            <!-- TODO(wire): remind -->
            Remind me
          </button>
        </li>
      </ol>
    </section>

    <!-- Step 6: three small cards -->
    <div class="hac-cards">
      <section v-if="model.analysts" class="hac-card">
        <h3>What analysts say</h3>
        <div class="hac-card__bar" aria-hidden="true">
          <span class="is-buy" :style="{ flex: model.analysts.positive || 0.0001 }" />
          <span class="is-hold" :style="{ flex: Math.max(0, model.analysts.total - model.analysts.positive) || 0.0001 }" />
        </div>
        <p>
          {{ model.analysts.positive }} of {{ model.analysts.total }} are positive.<template v-if="analystCaution(model.analysts)"> Treat that skew as a caution, not proof.</template>
        </p>
      </section>

      <section class="hac-card">
        <h3>Tax on selling</h3>
        <template v-if="model.checks.tax === 'missing'">
          <p>Not estimated yet.</p>
          <button type="button" class="hac-btn hac-btn--small" @click="$emit('estimate-tax')">
            <!-- TODO(wire): estimate-tax -->
            Estimate tax
          </button>
        </template>
        <p v-else>Estimate ready.</p>
      </section>

      <section v-if="missingChecks(model.checks).length" class="hac-card">
        <h3>Not checked yet</h3>
        <p>{{ missingChecks(model.checks).join(', ') }}</p>
        <button type="button" class="hac-btn hac-btn--small" @click="$emit('run-checks')">
          <!-- TODO(wire): run-checks -->
          Run checks
        </button>
      </section>
    </div>

    <!-- Step 7: footnote -->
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

.hac-position {
  margin: 1rem 0 0;
  font-size: 14px;
  color: color-mix(in oklab, #F4F1EA 72%, transparent);
}

.hac-headline {
  margin: 0;
  font-family: "Fraunces", "Archivo", serif;
  font-size: 36px;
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

.hac-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.25rem;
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
}

.hac-btn--primary {
  background: #F2B84B;
  color: #17231C;
}

.hac-btn--ghost {
  background: transparent;
  color: #F4F1EA;
  border-color: color-mix(in oklab, #F4F1EA 35%, transparent);
}

.hac-btn--small {
  min-height: 44px;
  padding: 0.45rem 0.85rem;
  background: #F4F1EA;
  color: #17231C;
  border: 1px solid color-mix(in oklab, #17231C 12%, transparent);
  white-space: nowrap;
}

.hac-btn--quiet {
  background: transparent;
  color: #445248;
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
  top: -3px;
  bottom: -3px;
  width: 2px;
  background: #8FD3A6;
  transform: translateX(-1px);
}

.hac-gauge__readout {
  margin: 0;
  font-family: "Fraunces", "Archivo", serif;
  font-size: 28px;
  font-weight: 600;
  color: #F4F1EA;
}

.hac-steps {
  display: grid;
  gap: 0.85rem;
}

.hac-steps__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  align-items: baseline;
}

.hac-steps__head h3 {
  margin: 0;
  font-size: 18px;
}

.hac-steps__meta {
  margin: 0;
  font-size: 13px;
  color: #5c675f;
}

.hac-steps__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.65rem;
}

.hac-step {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) auto;
  gap: 0.75rem;
  align-items: center;
  padding: 0.75rem 0.85rem;
  border: 1px solid color-mix(in oklab, #17231C 10%, transparent);
  border-radius: 12px;
  background: #fff;
}

.hac-step__n {
  display: inline-grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  background: color-mix(in oklab, #17231C 8%, transparent);
  color: #445248;
}

.hac-step.is-next .hac-step__n {
  background: #E5695A;
  color: #fff;
}

.hac-step__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
}

.hac-step__note {
  margin: 0.2rem 0 0;
  font-size: 13px;
  color: #5c675f;
  line-height: 1.35;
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

.hac-footnote {
  margin: 0;
  font-size: 13px;
  color: #5c675f;
  line-height: 1.4;
}

@media (max-width: 720px) {
  .hac-hero {
    grid-template-columns: 1fr;
  }

  .hac-actions .hac-btn {
    width: 100%;
  }

  .hac-step {
    grid-template-columns: 2rem minmax(0, 1fr);
  }

  .hac-step .hac-btn {
    grid-column: 2;
    width: 100%;
  }
}
</style>
