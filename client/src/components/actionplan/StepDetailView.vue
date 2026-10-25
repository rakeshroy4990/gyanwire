<script setup>
import { computed, ref, watch } from 'vue';
import MicroSteps from './MicroSteps.vue';
import ToolTabs from './ToolTabs.vue';
import PaidBenefit from './PaidBenefit.vue';

const props = defineProps({
  detail: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  path: { type: String, default: 'open_source' },
});

const emit = defineEmits(['update:path']);

const toolTab = ref(normalizePath(props.path));

const microSteps = computed(() => {
  if (!props.detail) return [];
  if (toolTab.value === 'paid') {
    return props.detail.paid?.microSteps || props.detail.activeMicroSteps || [];
  }
  if (toolTab.value === 'free') {
    const freeSteps = props.detail.free?.microSteps || [];
    if (freeSteps.length) return freeSteps;
    return props.detail.openSource?.microSteps || props.detail.activeMicroSteps || [];
  }
  return props.detail.openSource?.microSteps || props.detail.activeMicroSteps || [];
});

const paidCost = computed(() => {
  const tools = props.detail?.paid?.tools || [];
  const priced = tools.find((t) => Number(t?.priceInrMonth) > 0);
  return priced?.priceInrMonth ?? null;
});

const gain = computed(() => props.detail?.gain || {});

watch(
  () => props.path,
  (path) => {
    toolTab.value = normalizePath(path);
  },
);

function normalizePath(path) {
  const p = String(path || 'open_source').toLowerCase();
  if (p === 'paid') return 'paid';
  if (p === 'free' || p === 'free_not_os' || p === 'freemium') return 'free';
  return 'open_source';
}

function onToolTab(tab) {
  toolTab.value = tab;
  const next = normalizePath(tab);
  if (next !== normalizePath(props.path)) {
    emit('update:path', next);
  }
}
</script>

<template>
  <div class="step-detail-view">
    <p v-if="loading" class="step-detail-view__status">Loading step…</p>
    <p v-else-if="error" class="error">{{ error }}</p>

    <template v-else-if="detail">
      <div class="step-mission" aria-label="Step mission">
        <div>
          <p class="step-card__label">Goal</p>
          <p class="step-mission__goal">{{ detail.goal }}</p>
        </div>
        <div v-if="detail.doneWhen">
          <p class="step-card__label">Done when</p>
          <p class="step-mission__done">{{ detail.doneWhen }}</p>
        </div>
        <p v-if="detail.input || detail.output" class="step-mission__io">
          <span>{{ detail.input }}</span>
          <span class="step-mission__arrow" aria-hidden="true">→</span>
          <span>{{ detail.output }}</span>
        </p>
      </div>

      <MicroSteps :steps="microSteps" />

      <div v-if="detail.commonMistakes || detail.ifStuck" class="step-side-notes">
        <details v-if="detail.commonMistakes" class="step-side-notes__item">
          <summary>Common mistakes</summary>
          <p>{{ detail.commonMistakes }}</p>
        </details>
        <details v-if="detail.ifStuck" class="step-side-notes__item">
          <summary>If stuck</summary>
          <p>{{ detail.ifStuck }}</p>
        </details>
      </div>

      <p class="step-card__label">Tools</p>
      <ToolTabs
        :open-source-tools="detail.openSource?.tools || []"
        :paid-tools="detail.paid?.tools || []"
        :free-tools="detail.freeNotOpenSource || []"
        :initial-tab="toolTab"
        @update:tab="onToolTab"
      />

      <PaidBenefit
        v-if="toolTab === 'paid'"
        :cost-inr-month="paidCost"
        :open-source-minutes="detail.openSourceMinutes"
        :paid-minutes="detail.paidMinutes"
        :gain-pct="gain.pct"
        :gain-basis="gain.basis || gain.label || 'estimate'"
        :what-changes="detail.paid?.whatChanges || ''"
        :give-up="detail.paid?.giveUp || ''"
      />
    </template>
  </div>
</template>
