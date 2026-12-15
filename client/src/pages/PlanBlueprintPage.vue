<script setup>
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  FileArchive,
  FileText,
  Presentation,
  Printer,
  Shapes,
  Sparkles,
} from '@lucide/vue';
import { useActionPlan } from '../composables/useActionPlan.js';
import FlowRail from '../components/flow/FlowRail.vue';
import PageSkeleton from '../components/ui/PageSkeleton.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import LeanCanvasGrid from '../components/actionplan/LeanCanvasGrid.vue';
import LandingPreviewWidget from '../components/actionplan/LandingPreviewWidget.vue';
import PricingCalcWidget from '../components/actionplan/PricingCalcWidget.vue';
import OutreachCardsWidget from '../components/actionplan/OutreachCardsWidget.vue';

const BlueprintDiagram = defineAsyncComponent(() => import('../components/actionplan/BlueprintDiagram.vue'));
const StepDeepDivePanel = defineAsyncComponent(() => import('../components/actionplan/StepDeepDivePanel.vue'));
import {
  downloadBlueprintMarkdown,
  exportCalendarIcs,
  exportExcalidrawFile,
  exportPitchDeckPptx,
  exportStarterKitZip,
} from '../utils/starterKitExport.js';
import { formatMinutes } from '../utils/planView.js';

defineOptions({ name: 'PlanBlueprintPage' });

const route = useRoute();
const router = useRouter();
const { plan, loading, error, steps, load } = useActionPlan();

const diagramMode = ref('funnel');
const expandedKeys = ref({});
const deepDiveKey = ref('');
const exportingZip = ref(false);
const exportingPptx = ref(false);

onMounted(() => route.params.id && load(route.params.id));
watch(() => route.params.id, (id, old) => id && id !== old && load(id));

const summary = computed(() => plan.value?.summary || {
  title: plan.value?.label || 'Week-1 Business Launch Blueprint',
  buyer: plan.value?.angle?.forWhom || '',
  pricePoint: plan.value?.money?.honestLine || '',
  week1Gate: plan.value?.angle?.test || '',
  whyNow: plan.value?.angle?.whyNow || '',
});

const safeLabel = (txt) => String(txt || 'Step')
  .replace(/["`<>\\n\\r]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 34);

const funnelDiagram = computed(() => {
  const buyer = safeLabel(summary.value.buyer || 'Target Buyers');
  const price = safeLabel(summary.value.pricePoint || 'Pilot Price');
  const gate = safeLabel(summary.value.week1Gate || '3 Paying Pilots');
  return [
    'flowchart LR',
    `  A["News Trigger"] --> B["${buyer}"]`,
    `  B --> C["Day 1: 5 Buyer Interviews"]`,
    `  C --> D["Day 2-4: Demo + Landing Page"]`,
    `  D --> E["Pilot Ask (${price})"]`,
    `  E --> F["Week-1 Gate: ${gate}"]`,
  ].join('\n');
});

const archDiagram = computed(() => {
  const list = steps.value || [];
  if (!list.length) return funnelDiagram.value;
  const lines = ['flowchart LR'];
  list.forEach((s, idx) => {
    const id = `S${idx + 1}`;
    lines.push(`  ${id}["${safeLabel(`${s.day || `Step ${idx + 1}`}: ${s.title}`)}"]`);
    if (idx > 0) lines.push(`  S${idx} --> ${id}`);
  });
  return lines.join('\n');
});

const allExpanded = computed(() => steps.value.length > 0
  && steps.value.every((s) => expandedKeys.value[s.id]));

function toggleExpandAll() {
  const next = !allExpanded.value;
  const map = {};
  steps.value.forEach((s) => { map[s.id] = next; });
  expandedKeys.value = map;
}

function toggleStepOpen(id) {
  expandedKeys.value = { ...expandedKeys.value, [id]: !expandedKeys.value[id] };
}

async function onZip() {
  if (!plan.value) return;
  exportingZip.value = true;
  try {
    await exportStarterKitZip(plan.value);
  } finally {
    exportingZip.value = false;
  }
}

function onIcs() {
  if (plan.value) exportCalendarIcs(plan.value);
}

async function onPptx() {
  if (!plan.value) return;
  exportingPptx.value = true;
  try {
    await exportPitchDeckPptx(plan.value);
  } finally {
    exportingPptx.value = false;
  }
}

function onExcalidraw() {
  if (plan.value) exportExcalidrawFile(plan.value);
}

function onMarkdown() {
  if (plan.value) downloadBlueprintMarkdown(plan.value);
}

function onPrint() {
  window.print();
}
</script>

<template>
  <main class="page blueprint-page">
    <div class="studio-page__bar blueprint-page__bar">
      <button
        type="button"
        class="page-back"
        @click="router.push({ name: 'action-plan', params: { id: route.params.id } })"
      >
        <ArrowLeft class="ui-icon" aria-hidden="true" /> Back to Plan Board
      </button>
      <FlowRail current="plan" :links="{ story: { name: 'research' } }" />
    </div>

    <PageSkeleton v-if="loading && !plan" variant="list" label="Loading full blueprint" />

    <EmptyState v-else-if="error && !plan" title="Blueprint not found" :text="error">
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Back to news</RouterLink>
    </EmptyState>

    <template v-else-if="plan">
      <header class="blueprint-hero">
        <div class="blueprint-hero__main">
          <p class="blueprint-hero__kicker">{{ plan.trackLabel || '7-Day Business Launch Blueprint' }}</p>
          <h1 class="blueprint-hero__title">{{ summary.title }}</h1>
          <p v-if="summary.whyNow" class="blueprint-hero__sub">{{ summary.whyNow }}</p>
        </div>
        <div class="blueprint-export" role="toolbar" aria-label="Export blueprint">
          <button type="button" class="btn btn--primary" :disabled="exportingZip" @click="onZip">
            <FileArchive class="ui-icon" aria-hidden="true" />
            {{ exportingZip ? 'Bundling…' : 'Starter Kit (.zip)' }}
          </button>
          <button type="button" class="btn btn--ghost" :disabled="exportingPptx" @click="onPptx">
            <Presentation class="ui-icon" aria-hidden="true" />
            {{ exportingPptx ? 'Building…' : 'Pitch Deck (.pptx)' }}
          </button>
          <button type="button" class="btn btn--ghost" @click="onExcalidraw">
            <Shapes class="ui-icon" aria-hidden="true" /> Whiteboard (.excalidraw)
          </button>
          <button type="button" class="btn btn--ghost" @click="onIcs">
            <Calendar class="ui-icon" aria-hidden="true" /> Calendar (.ics)
          </button>
          <button type="button" class="btn btn--ghost" @click="onMarkdown">
            <FileText class="ui-icon" aria-hidden="true" /> Markdown
          </button>
          <button type="button" class="btn btn--ghost" @click="onPrint">
            <Printer class="ui-icon" aria-hidden="true" /> Print / PDF
          </button>
        </div>
      </header>

      <dl class="blueprint-kpis">
        <div v-if="summary.buyer"><dt>Target Buyer</dt><dd>{{ summary.buyer }}</dd></div>
        <div v-if="summary.pricePoint"><dt>Price Anchor</dt><dd>{{ summary.pricePoint }}</dd></div>
        <div v-if="summary.week1Gate"><dt>Week-1 Gate</dt><dd>{{ summary.week1Gate }}</dd></div>
        <div><dt>Sprint Effort</dt><dd>{{ formatMinutes(plan.totalOpenSourceMinutes || plan.budgetMinutes || 1200) }}</dd></div>
      </dl>

      <section class="blueprint-sec" aria-label="Visual architecture diagram">
        <header class="blueprint-sec__head">
          <h2 class="blueprint-sec__h">Visual Architecture & Funnel</h2>
          <div class="blueprint-toggle">
            <button type="button" class="category" :class="{ 'is-active': diagramMode === 'funnel' }" @click="diagramMode = 'funnel'">
              Revenue Funnel
            </button>
            <button type="button" class="category" :class="{ 'is-active': diagramMode === 'arch' }" @click="diagramMode = 'arch'">
              7-Day Execution Flow
            </button>
          </div>
        </header>
        <BlueprintDiagram
          :code="diagramMode === 'funnel' ? funnelDiagram : archDiagram"
          :title="diagramMode === 'funnel' ? 'Revenue funnel diagram' : '7-day execution flow'"
        />
      </section>

      <LeanCanvasGrid :canvas="plan.leanCanvas" />

      <section v-if="plan.landingSpec || plan.pricingSpec" class="blueprint-widgets">
        <PricingCalcWidget v-if="plan.pricingSpec" :pricing-spec="plan.pricingSpec" />
        <LandingPreviewWidget v-if="plan.landingSpec" :landing-spec="plan.landingSpec" :summary="summary" :plan="plan" />
      </section>

      <section class="blueprint-sec" aria-label="7-day execution roadmap">
        <header class="blueprint-sec__head">
          <h2 class="blueprint-sec__h">7-Day Execution Roadmap ({{ steps.length }} steps)</h2>
          <button type="button" class="btn btn--ghost" @click="toggleExpandAll">
            <component :is="allExpanded ? ChevronUp : ChevronDown" class="ui-icon" aria-hidden="true" />
            {{ allExpanded ? 'Collapse all' : 'Expand all' }}
          </button>
        </header>

        <ol class="blueprint-roadmap">
          <li v-for="step in steps" :key="step.id" class="blueprint-step">
            <div class="blueprint-step__bar">
              <button type="button" class="blueprint-step__toggle" @click="toggleStepOpen(step.id)">
                <span class="blueprint-step__day">{{ step.day || `Step ${step.order}` }}</span>
                <strong class="blueprint-step__title">{{ step.title }}</strong>
                <span class="blueprint-step__meta">{{ formatMinutes(step.durationMin || 60) }}</span>
              </button>
              <button
                type="button"
                class="btn btn--ghost blueprint-step__deep"
                @click="deepDiveKey = deepDiveKey === step.id ? '' : step.id"
              >
                <Sparkles class="ui-icon" aria-hidden="true" />
                {{ deepDiveKey === step.id ? 'Hide In depth' : 'In depth' }}
              </button>
            </div>

            <div v-if="expandedKeys[step.id]" class="blueprint-step__body">
              <p v-if="step.goal">{{ step.goal }}</p>
              <p v-if="step.doneWhen"><strong>Done when:</strong> {{ step.doneWhen }}</p>
              <ul v-if="step.microSteps?.length" class="blueprint-step__checks">
                <li v-for="m in step.microSteps" :key="m">{{ m }}</li>
              </ul>
              <OutreachCardsWidget v-if="step.templates?.length" :templates="step.templates" />
            </div>

            <StepDeepDivePanel
              v-if="deepDiveKey === step.id && plan.planId"
              :plan-id="plan.planId"
              :step-key="step.id"
              :step-title="step.title"
            />
          </li>
        </ol>
      </section>
    </template>
  </main>
</template>
