<script setup>
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { AccordionContent, AccordionHeader, AccordionItem, AccordionRoot, AccordionTrigger } from 'reka-ui';
import { ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, FileText, LifeBuoy, Sparkles } from '@lucide/vue';
import ArticleLink from '../ui/ArticleLink.vue';
import WorkKit from './WorkKit.vue';
import ToolRows from './ToolRows.vue';
import PathSwitch from './PathSwitch.vue';
import OssStarterCard from './OssStarterCard.vue';
import LandingPreviewWidget from './LandingPreviewWidget.vue';
import PricingCalcWidget from './PricingCalcWidget.vue';
import OutreachCardsWidget from './OutreachCardsWidget.vue';

const StepDeepDivePanel = defineAsyncComponent(() => import('./StepDeepDivePanel.vue'));
import {
  checklistFor,
  fileChips,
  formatMinutes,
  inputSources,
  siteBrief,
  stepMinutes,
  toolsFor,
} from '../../utils/planView.js';

const props = defineProps({
  planId: { type: String, default: '' },
  step: { type: Object, default: null },
  steps: { type: Array, default: () => [] },
  detail: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  path: { type: String, default: 'open_source' },
  prev: { type: Object, default: null },
  next: { type: Object, default: null },
  pathMinutes: { type: Object, default: () => ({}) },
  /** Panel sits in the mobile drawer, so it skips its own heading. */
  inDrawer: { type: Boolean, default: false },
  plan: { type: Object, default: null },
  /** Every step's detail, keyed by step id. The full page reads all of them. */
  details: { type: Object, default: null },
});

const emit = defineEmits(['select', 'toggle', 'update:path']);
const deepDiveOpen = ref(false);
watch(() => props.step?.id, () => { deepDiveOpen.value = false; });

const artifactType = computed(() => props.detail?.artifactType || props.step?.artifactType || '');
const ossStarter = computed(() => props.detail?.ossStarter || props.step?.ossStarter || null);
const templates = computed(() => {
  const list = props.detail?.templates || props.step?.templates;
  return Array.isArray(list) ? list : [];
});
const landingSpec = computed(() => props.detail?.landingSpec || props.plan?.landingSpec || null);
const pricingSpec = computed(() => props.detail?.pricingSpec || props.plan?.pricingSpec || null);

const minutes = computed(() => (props.step ? stepMinutes(props.step, props.path) : 0));
const goal = computed(() => props.detail?.goal || props.step?.doneWhen || props.step?.title || '');
const doneWhen = computed(() => props.detail?.doneWhen || props.step?.doneWhen || '');
const sources = computed(() => (props.step ? inputSources(props.step, props.steps) : []));
const inputs = computed(() => fileChips(props.detail?.input || props.step?.input));
const outputs = computed(() => fileChips(props.detail?.output || props.step?.output));
const kit = computed(() => checklistFor(props.detail, props.step, props.path));
const brief = computed(() => siteBrief({
  plan: props.plan,
  steps: props.steps,
  details: props.details,
  path: props.path,
  currentId: props.step?.id,
}));
const example = computed(() => brief.value.steps.find((s) => s.current)?.example || null);
const tools = computed(() => toolsFor(props.detail, props.step, props.path));
const mistakes = computed(() => {
  const raw = props.detail?.commonMistakes;
  if (Array.isArray(raw)) return raw.filter(Boolean);
  return raw ? [String(raw)] : [];
});
const ifStuck = computed(() => props.detail?.ifStuck || props.step?.ifStuck || '');
const gainPct = computed(() => Number(props.detail?.gain?.pct ?? props.step?.gain?.pct) || 0);
const paidPrice = computed(() => {
  const priced = (props.detail?.paid?.tools || [props.step?.paidTool]).find((t) => Number(t?.priceInrMonth) > 0);
  return priced ? Number(priced.priceInrMonth) : 0;
});
const inputLinks = computed(() => {
  const srcSteps = sources.value.map((id) => props.steps.find((s) => s.id === id)).filter(Boolean);
  return inputs.value.map((file, i) => {
    const name = file.toLowerCase();
    const match = srcSteps.find((s) => fileChips(s.output).some((o) => o.toLowerCase() === name))
      || (srcSteps.length === 1 && i === 0 ? srcSteps[0] : null);
    return { file, source: match };
  });
});
</script>

<template>
  <article v-if="step" class="step-panel" :aria-labelledby="inDrawer ? undefined : 'step-panel-h'">
    <header class="step-panel__head">
      <p class="step-panel__kicker">
        Step {{ step.order }} of {{ steps.length }} · {{ formatMinutes(minutes) }}
        <span v-if="step.done" class="step-panel__done"><Check class="ui-icon" aria-hidden="true" /> Done</span>
      </p>
      <div class="step-panel__title-row">
        <h2 v-if="!inDrawer" id="step-panel-h" class="step-panel__title">{{ step.title }}</h2>
        <button
          v-if="planId"
          type="button"
          class="btn btn--ghost step-panel__deep-btn"
          :aria-expanded="deepDiveOpen"
          @click="deepDiveOpen = !deepDiveOpen"
        >
          <Sparkles class="ui-icon" aria-hidden="true" />
          {{ deepDiveOpen ? 'Hide In depth' : 'In depth' }}
        </button>
      </div>
      <ArticleLink
        v-if="inDrawer"
        class="step-panel__article"
        :href="brief.storyUrl"
        :label="brief.story ? `From: ${brief.story}` : 'Original article'"
      />
    </header>

    <section class="mission" aria-label="Goal">
      <p class="mission__goal">{{ goal }}</p>
      <label v-if="doneWhen" class="mission__done">
        <input type="checkbox" :checked="!!step.done" @change="emit('toggle', step.id, $event.target.checked)" />
        <span class="mission__box" aria-hidden="true"><Check class="ui-icon" /></span>
        <span><strong>Done when</strong> {{ doneWhen }}</span>
      </label>
      <div v-if="inputs.length || outputs.length" class="mission__io">
        <span class="mission__files">
          <template v-for="link in inputLinks" :key="`in-${link.file}`">
            <button
              v-if="link.source"
              type="button"
              class="file-chip file-chip--link"
              :aria-label="`${link.file}, made in step ${link.source.order}`"
              @click="emit('select', link.source.id)"
            >
              <FileText class="ui-icon" aria-hidden="true" />{{ link.file }}
              <small>step {{ link.source.order }}</small>
            </button>
            <span v-else class="file-chip"><FileText class="ui-icon" aria-hidden="true" />{{ link.file }}</span>
          </template>
        </span>
        <ArrowRight class="ui-icon mission__arrow" aria-label="makes" />
        <span class="mission__files">
          <span v-for="file in outputs" :key="`out-${file}`" class="file-chip file-chip--out">
            <FileText class="ui-icon" aria-hidden="true" />{{ file }}
          </span>
        </span>
      </div>
    </section>

    <section class="step-panel__tools" aria-labelledby="tools-h">
      <header class="step-panel__row-head">
        <h3 id="tools-h" class="step-panel__h">Tools</h3>
        <PathSwitch :model-value="path" :minutes="pathMinutes" @update:model-value="(v) => emit('update:path', v)" />
      </header>
      <ToolRows :tools="tools" />
      <p v-if="path === 'paid' && (gainPct > 0 || paidPrice)" class="step-panel__gain">
        <span v-if="gainPct > 0" class="step-panel__gain-chip">Saves {{ Math.round(gainPct) }}%</span>
        <span v-if="paidPrice" class="step-panel__gain-chip">₹{{ paidPrice.toLocaleString('en-IN') }}/mo</span>
        <span class="step-panel__muted">estimate</span>
      </p>
    </section>

    <OssStarterCard v-if="ossStarter" :repo="ossStarter" />
    <LandingPreviewWidget
      v-if="artifactType === 'landing_page' && landingSpec"
      :landing-spec="landingSpec"
      :summary="plan?.summary || {}"
      :plan="plan || {}"
    />
    <PricingCalcWidget v-if="artifactType === 'pricing_model' && pricingSpec" :pricing-spec="pricingSpec" />
    <OutreachCardsWidget v-if="templates.length" :templates="templates" />

    <StepDeepDivePanel
      v-if="deepDiveOpen && planId"
      :plan-id="planId"
      :step-key="step.id"
      :step-title="step.title"
    />

    <p v-if="loading && !detail" class="step-panel__loading" role="status">Loading the work kit…</p>
    <WorkKit
      :lines="kit.lines"
      :from-action="kit.fromAction"
      :storage-key="`${planId}:${step.id}:${path}`"
      :brief="brief"
      :plan-id="planId"
      :idea-id="plan?.ideaId || ''"
      :path="path"
      :example="example"
    />

    <AccordionRoot v-if="ifStuck || mistakes.length" type="single" collapsible class="studio-acc step-help">
      <AccordionItem value="help" class="studio-acc__item">
        <AccordionHeader as="div">
          <AccordionTrigger class="studio-acc__trigger">
            <span><LifeBuoy class="ui-icon" aria-hidden="true" /> Need help?</span>
            <ChevronDown class="ui-icon studio-acc__chev" aria-hidden="true" />
          </AccordionTrigger>
        </AccordionHeader>
        <AccordionContent class="studio-acc__content">
          <div class="step-help__body">
            <p v-if="ifStuck"><strong>If stuck:</strong> {{ ifStuck }}</p>
            <div v-if="mistakes.length">
              <strong>Common mistakes</strong>
              <ul>
                <li v-for="m in mistakes" :key="m">{{ m }}</li>
              </ul>
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>
    </AccordionRoot>

    <footer class="step-panel__foot">
      <button
        type="button"
        class="btn btn--ghost step-panel__nav"
        :disabled="!prev"
        aria-keyshortcuts="k"
        @click="prev && emit('select', prev.id)"
      >
        <ChevronLeft class="ui-icon" aria-hidden="true" /> <span>Previous</span>
      </button>
      <button
        type="button"
        class="btn"
        :class="step.done ? 'btn--ghost' : 'btn--primary'"
        @click="emit('toggle', step.id, !step.done)"
      >
        <Check class="ui-icon" aria-hidden="true" />
        {{ step.done ? 'Mark not done' : 'Mark done' }}
      </button>
      <button
        type="button"
        class="btn btn--ghost step-panel__nav"
        :disabled="!next"
        aria-keyshortcuts="j"
        @click="next && emit('select', next.id)"
      >
        <span>Next</span> <ChevronRight class="ui-icon" aria-hidden="true" />
      </button>
      <p class="step-panel__keys" aria-hidden="true"><kbd>k</kbd> previous · <kbd>j</kbd> next</p>
    </footer>
  </article>
</template>
