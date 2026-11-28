<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useActiveElement, useMagicKeys, useMediaQuery, whenever } from '@vueuse/core';
import { useActionPlan } from '../composables/useActionPlan.js';
import FlowRail from '../components/flow/FlowRail.vue';
import PlanSummary from '../components/actionplan/PlanSummary.vue';
import PlanTimeline from '../components/actionplan/PlanTimeline.vue';
import StepPanel from '../components/actionplan/StepPanel.vue';
import BuildStages from '../components/ideas/BuildStages.vue';
import ArticleLink from '../components/ui/ArticleLink.vue';
import PageSkeleton from '../components/ui/PageSkeleton.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppDrawer from '../components/ui/AppDrawer.vue';
import { usePageNav } from '../composables/usePageNav.js';
import {
  formatMinutes,
  neighbours,
  nextOpenStep,
  planSummary,
  remainingMinutes,
  timeline,
} from '../utils/planView.js';

defineOptions({ name: 'ActionPlanPage' });

const route = useRoute();
const router = useRouter();
const { goPrevious } = usePageNav();
const {
  plan,
  loading,
  error,
  buildStopped,
  activeStage,
  stageText,
  isBuilding,
  isReady,
  path,
  setPath,
  steps,
  load,
  toggleStep,
  details,
  detailsLoading,
  detailsError,
  loadDetails,
} = useActionPlan();

const isNarrow = useMediaQuery('(max-width: 1023px)');
const drawerOpen = ref(false);

const summary = computed(() => planSummary(plan.value));
const board = computed(() => timeline(steps.value, path.value));
const remaining = computed(() => remainingMinutes(steps.value, path.value));
const locked = computed(() => !isReady.value);
const pathMinutes = computed(() => ({
  open_source: formatMinutes(summary.value.osMin),
  free: formatMinutes(summary.value.osMin),
  paid: formatMinutes(summary.value.paidMin),
}));

const selectedKey = computed(() => {
  const q = typeof route.query.step === 'string' ? route.query.step : '';
  if (q && steps.value.some((s) => s.id === q)) return q;
  return nextOpenStep(steps.value)?.id || steps.value[0]?.id || '';
});
const selected = computed(() => steps.value.find((s) => s.id === selectedKey.value) || null);
const around = computed(() => neighbours(steps.value, selectedKey.value));
const selectedDetail = computed(() => details.value?.[selectedKey.value] || null);

function readQueryPath() {
  const q = typeof route.query.path === 'string' ? route.query.path : '';
  setPath(q === 'mix' ? 'open_source' : q || 'open_source');
}

async function boot(id) {
  if (!id) return;
  readQueryPath();
  try {
    await load(id);
  } catch {
    return;
  }
  if (isNarrow.value && typeof route.query.step === 'string') drawerOpen.value = true;
}

onMounted(() => boot(route.params.id));

watch(() => route.params.id, (id, old) => {
  if (id && id !== old) boot(id);
});

watch([() => plan.value?.planId, isReady, path], () => {
  if (isReady.value) loadDetails();
}, { immediate: true });

function select(key) {
  if (!key || locked.value) return;
  router.replace({ query: { ...route.query, step: key } });
  if (isNarrow.value) drawerOpen.value = true;
}

function onPath(value) {
  setPath(value);
  const query = { ...route.query };
  if (path.value === 'open_source') delete query.path;
  else query.path = path.value;
  router.replace({ query });
}

async function onToggle(key, done) {
  if (locked.value) return;
  await toggleStep(key, done);
  if (done && key === selectedKey.value && typeof route.query.step === 'string') {
    const next = nextOpenStep(steps.value);
    if (next) router.replace({ query: { ...route.query, step: next.id } });
  }
}

const keys = useMagicKeys();
const active = useActiveElement();
const notTyping = computed(() => {
  const tag = active.value?.tagName;
  return tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !active.value?.isContentEditable;
});
whenever(computed(() => keys.j.value && notTyping.value), () => around.value.next && select(around.value.next.id));
whenever(computed(() => keys.k.value && notTyping.value), () => around.value.prev && select(around.value.prev.id));

function goBack() {
  goPrevious();
}
</script>

<template>
  <main class="page studio-page plan-board-page">
    <div class="studio-page__bar">
      <button type="button" class="page-back" @click="goBack">← Back</button>
      <FlowRail current="plan" :links="{ story: { name: 'research' } }" />
      <ArticleLink class="studio-page__article" :href="summary.storyUrl" />
    </div>

    <PageSkeleton v-if="loading && !plan" variant="list" label="Loading plan" />

    <EmptyState v-else-if="error && !plan" title="Plan not found" :text="error">
      <RouterLink class="btn btn--primary" :to="{ name: 'my-ideas' }">Open my ideas</RouterLink>
    </EmptyState>

    <template v-else-if="plan">
      <PlanSummary :summary="summary" :remaining-min="remaining" />

      <section v-if="isBuilding && !buildStopped" class="plan-board__building" aria-label="Plan build progress">
        <p class="plan-board__building-h">{{ stageText || 'Building your plan' }}…</p>
        <BuildStages :stage="activeStage" />
        <p class="plan-board__muted">Steps open when the build finishes.</p>
      </section>
      <p v-else-if="buildStopped || plan.buildStatus === 'failed'" class="plan-board__stopped" role="alert">
        This build stopped. Go back to the idea and choose Build plan again. We search related articles when the original page is blocked.
      </p>

      <div class="plan-board">
        <div class="plan-board__left">
          <PlanTimeline
            :timeline="board"
            :selected="selectedKey"
            :locked="locked"
            @select="select"
            @toggle="onToggle"
          />
          <button
            v-if="isNarrow && !locked && selected"
            type="button"
            class="btn btn--primary btn--block"
            @click="drawerOpen = true"
          >
            {{ selected.done ? 'Open' : 'Start' }} step {{ selected.order }}: {{ selected.title }}
          </button>
          <p v-if="detailsError" class="plan-board__muted" role="status">{{ detailsError }} Showing the plan's own steps.</p>
        </div>

        <aside v-if="!isNarrow && !locked" class="plan-board__right" aria-live="polite">
          <StepPanel
            :key="selectedKey"
            :plan-id="plan.planId || ''"
            :step="selected"
            :steps="steps"
            :detail="selectedDetail"
            :loading="detailsLoading"
            :path="path"
            :path-minutes="pathMinutes"
            :prev="around.prev"
            :next="around.next"
            :plan="plan"
            :details="details"
            @select="select"
            @toggle="onToggle"
            @update:path="onPath"
          />
        </aside>
      </div>

      <AppDrawer
        v-if="isNarrow && selected"
        v-model:open="drawerOpen"
        :title="`${selected.order}. ${selected.title}`"
        description="Step goal, work kit and tools"
      >
        <StepPanel
          :plan-id="plan.planId || ''"
          :step="selected"
          :steps="steps"
          :detail="selectedDetail"
          :loading="detailsLoading"
          :path="path"
          :path-minutes="pathMinutes"
          :prev="around.prev"
          :next="around.next"
          :plan="plan"
          :details="details"
          in-drawer
          @select="select"
          @toggle="onToggle"
          @update:path="onPath"
        />
      </AppDrawer>
    </template>
  </main>
</template>
