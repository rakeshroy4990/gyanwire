<script setup>
defineProps({
  open: { type: Boolean, default: false },
});

const emit = defineEmits(['toggle']);
</script>

<template>
  <section class="guide-box" aria-label="How to use Deep Analysis">
    <div class="guide-box__bar">
      <button
        type="button"
        class="guide-box__trigger"
        :aria-expanded="open"
        @click="emit('toggle')"
      >
        <h3 class="guide-box__title">How to use Deep Analysis in 3 simple steps</h3>
        <p v-if="!open" class="guide-box__teaser">
          Pick a stock, check the Good/Caution verdict &amp; rupee range, then act in calm steps.
        </p>
      </button>
      <button type="button" class="btn btn--ghost guide-box__btn" @click="emit('toggle')">
        {{ open ? 'Hide guide' : 'Show guide' }}
      </button>
    </div>

    <ol v-if="open" class="guide-steps">
      <li class="guide-step">
        <span class="guide-step__num">1</span>
        <div>
          <strong>Pick a stock you own — or search any company</strong>
          <p>
            Start with one of your top 5 holdings below, or type any NSE/BSE stock symbol to check a new idea.
          </p>
        </div>
      </li>
      <li class="guide-step">
        <span class="guide-step__num">2</span>
        <div>
          <strong>Check the Verdict, Action &amp; Rupee Range</strong>
          <p>
            See immediately whether the stock looks <em>Good</em>, <em>Mixed</em>, or <em>Risky</em>, whether to
            buy, hold, or trim, and the exact rupee range that fits your portfolio safely.
          </p>
        </div>
      </li>
      <li class="guide-step">
        <span class="guide-step__num">3</span>
        <div>
          <strong>Follow the 3-step price plan — never rush all at once</strong>
          <p>
            Use the price zones, step-by-step share counts, and tax timing check before placing a fixed-price order
            (limit order) on your broker app.
          </p>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.guide-box {
  padding: 1rem 1.15rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.guide-box__bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
}

.guide-box__trigger {
  flex: 1 1 240px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.guide-box__title {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 600;
}

.guide-box__trigger:hover .guide-box__title {
  color: var(--accent-text);
}

.guide-box__teaser {
  margin: 0.2rem 0 0;
  font-size: 0.86rem;
  color: var(--ink-soft);
}

.guide-box__btn {
  padding: 0.35rem 0.75rem;
  font-size: 0.84rem;
}

.guide-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.85rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.guide-step {
  display: flex;
  gap: 0.7rem;
  align-items: flex-start;
  padding: 0.75rem 0.85rem;
  border-radius: 10px;
  background: var(--canvas-lift);
  border: 1px solid var(--edge);
}

.guide-step__num {
  flex: 0 0 1.65rem;
  height: 1.65rem;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 700;
  font-size: 0.82rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 0.1rem;
}

.guide-step strong {
  display: block;
  font-size: 0.9rem;
  line-height: 1.35;
}

.guide-step p {
  margin: 0.25rem 0 0;
  font-size: 0.84rem;
  color: var(--ink-soft);
  line-height: 1.48;
}
</style>
