<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchStepDetail } from '../services/actionPlan.service.js';
import StepDetailView from '../components/actionplan/StepDetailView.vue';
import PublishableDemo from '../components/ideas/PublishableDemo.vue';
import { loadDemo } from '../utils/ideaDemoMemory.js';
import { buildMicroStepKit } from '../utils/microStepKit.js';
import { verticalSnapshot, withCurrentTool } from '../utils/publishableDemo.js';
import { spokenLines } from '../utils/talkingStage.js';

const route = useRoute();
const router = useRouter();

const detail = ref(null);
const loading = ref(false);
const error = ref('');

const planId = computed(() => String(route.params.id || ''));
const stepKey = computed(() => String(route.params.stepKey || ''));
const path = computed(() => {
  const raw = typeof route.query.path === 'string' ? route.query.path : 'open_source';
  if (raw === 'paid') return 'paid';
  if (raw === 'free' || raw === 'free_not_os') return 'free';
  return 'open_source';
});

function stepLines(row, pathName) {
  if (!row) return [];
  if (pathName === 'paid') return row.paid?.microSteps || row.activeMicroSteps || [];
  if (pathName === 'free') {
    const freeSteps = row.free?.microSteps || [];
    if (freeSteps.length) return freeSteps;
  }
  return row.openSource?.microSteps || row.activeMicroSteps || [];
}

const demo = computed(() => {
  const saved = loadDemo(planId.value);
  const sample = verticalSnapshot({
    title: detail.value?.sampleTitle,
    lines: detail.value?.sampleLines,
  });
  const base = withCurrentTool(saved || sample);
  const primary = Array.isArray(base?.lines) ? base.lines : [];
  const story = buildMicroStepKit(stepLines(detail.value, path.value)).story.map((item) => item.body);
  const lines = spokenLines(primary, story);
  if (!lines.length) return null;
  if (primary.some((line) => String(line || '').trim())) return base;
  return verticalSnapshot({
    title: detail.value?.sampleTitle || detail.value?.title || 'Idea',
    lines,
  });
});
const pageTitle = computed(() => detail.value?.title || 'Step');
const pageKicker = computed(() => (
  detail.value?.order ? `Step ${detail.value.order}` : 'Plan step'
));

async function loadDetail() {
  if (!planId.value || !stepKey.value) {
    error.value = 'Missing plan or step.';
    detail.value = null;
    return;
  }
  const sameStep = detail.value?.stepKey === stepKey.value;
  error.value = '';
  if (!sameStep) {
    loading.value = true;
    detail.value = null;
  }
  try {
    detail.value = await fetchStepDetail(planId.value, stepKey.value, path.value);
  } catch (err) {
    error.value = err.message || 'Could not load step.';
  } finally {
    loading.value = false;
  }
}

function setPath(next) {
  const pathValue = next === 'paid' ? 'paid' : next === 'free' ? 'free' : 'open_source';
  if (pathValue === path.value) return;
  router.replace({ query: { ...route.query, path: pathValue } });
}

function goBack() {
  if (planId.value) {
    router.push({ name: 'action-plan', params: { id: planId.value } });
    return;
  }
  router.push({ name: 'research' });
}

onMounted(loadDetail);
watch(
  () => `${planId.value}|${stepKey.value}|${path.value}`,
  loadDetail,
);
</script>

<template>
  <main class="account-page step-detail-page">
    <button type="button" class="page-back" @click="goBack">← Back to plan</button>

    <header class="account-page__hero">
      <p class="account-page__kicker">{{ pageKicker }}</p>
      <h1>{{ pageTitle }}</h1>
    </header>

    <div class="step-detail-layout">
      <PublishableDemo v-if="demo" compact :snapshot="demo" />
      <StepDetailView
        :detail="detail"
        :loading="loading"
        :error="error"
        :path="path"
        @update:path="setPath"
      />
    </div>
  </main>
</template>
