<script setup>
import { computed, nextTick, ref } from 'vue';
import { buildNextStepCards } from '../../../services/portfolio/summaryCopy.js';
import { useRupeePrivacy } from '../../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../../composables/useShareMarket.js';
import StepCard from './StepCard.vue';
import SpreadDrawer from './SpreadDrawer.vue';

const props = defineProps({
  model: { type: Object, required: true },
});

const { profile } = useShareMarket();
const { rupees } = useRupeePrivacy();
const pack = computed(() => buildNextStepCards(props.model));
const spreadOpen = ref(false);
const spreadCardEl = ref(null);

const stockRouteName = computed(() => profile.value?.routes?.analyst || '');

function isSpread(card) {
  return card?.kind === 'spread';
}

function openSpread(event) {
  spreadCardEl.value = event?.currentTarget || null;
  spreadOpen.value = true;
}

async function closeSpread() {
  spreadOpen.value = false;
  await nextTick();
  spreadCardEl.value?.focus?.();
}
</script>

<template>
  <section id="next-steps" class="hs-next" :aria-label="pack.heading">
    <h2>{{ pack.heading }}</h2>
    <div class="hs-next__row">
      <StepCard
        v-for="card in pack.cards"
        :key="card.tag + card.title"
        :tag="card.tag"
        :title="card.title"
        :body="rupees(card.body)"
        :tag-color="card.tagColor"
        :clickable="isSpread(card)"
        @open="openSpread"
      />
    </div>
    <SpreadDrawer
      :open="spreadOpen"
      :model="model"
      :stock-route-name="stockRouteName"
      @close="closeSpread"
    />
  </section>
</template>

<style scoped>
.hs-next {
  display: flex;
  flex-direction: column;
  gap: 14px;
  scroll-margin-top: 7rem;
}

.hs-next h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: var(--hs-ink);
  font-family: 'DM Sans', sans-serif;
}

.hs-next__row {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}
</style>
