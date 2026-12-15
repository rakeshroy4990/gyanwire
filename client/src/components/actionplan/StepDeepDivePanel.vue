<script setup>
import { defineAsyncComponent, onMounted, ref, watch } from 'vue';
import { AlertTriangle, BookOpen, Cpu, RefreshCw, ShieldCheck, Sparkles, TrendingUp } from '@lucide/vue';
import { requestStepDeepDive } from '../../services/actionPlan.service.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';

const BlueprintDiagram = defineAsyncComponent(() => import('./BlueprintDiagram.vue'));

const props = defineProps({
  planId: { type: String, required: true },
  stepKey: { type: String, required: true },
  stepTitle: { type: String, default: '' },
});

const tab = ref('competitors');
const loading = ref(false);
const error = ref('');
const dossier = ref(null);

async function load(refresh = false) {
  if (!props.planId || !props.stepKey) return;
  loading.value = true;
  error.value = '';
  try {
    dossier.value = await requestStepDeepDive(props.planId, props.stepKey, refresh);
  } catch (err) {
    error.value = err?.message || 'Could not generate deep dive right now.';
  } finally {
    loading.value = false;
  }
}

onMounted(() => load(false));
watch(() => `${props.planId}:${props.stepKey}`, () => load(false));
</script>

<template>
  <section class="deep-dive" aria-label="Step execution deep dive">
    <header class="deep-dive__head">
      <div>
        <p class="deep-dive__kicker"><Sparkles class="ui-icon" aria-hidden="true" /> In-Depth Execution Dossier</p>
        <h4 class="deep-dive__title">{{ dossier?.headline || stepTitle || 'Loading dossier…' }}</h4>
      </div>
      <button type="button" class="btn btn--ghost deep-dive__refresh" :disabled="loading" @click="load(true)">
        <RefreshCw class="ui-icon" :class="{ 'is-spinning': loading }" aria-hidden="true" />
        Refresh
      </button>
    </header>

    <p v-if="loading && !dossier" class="deep-dive__status" role="status">
      Building competitor matrix, objection scripts, technical architecture, and risk signals…
    </p>
    <p v-else-if="error && !dossier" class="form-error" role="alert">{{ error }}</p>

    <template v-else-if="dossier">
      <div class="deep-dive__tabs" role="tablist" aria-label="Deep dive sections">
        <button type="button" role="tab" :aria-selected="tab === 'competitors'" class="deep-dive__tab" :class="{ 'is-active': tab === 'competitors' }" @click="tab = 'competitors'">
          <TrendingUp class="ui-icon" aria-hidden="true" /> Pricing & Competitors
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'proof'" class="deep-dive__tab" :class="{ 'is-active': tab === 'proof' }" @click="tab = 'proof'">
          <ShieldCheck class="ui-icon" aria-hidden="true" /> Buyer Proof & Objections
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'tech'" class="deep-dive__tab" :class="{ 'is-active': tab === 'tech' }" @click="tab = 'tech'">
          <Cpu class="ui-icon" aria-hidden="true" /> Tech Spec & Flow
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'risks'" class="deep-dive__tab" :class="{ 'is-active': tab === 'risks' }" @click="tab = 'risks'">
          <AlertTriangle class="ui-icon" aria-hidden="true" /> Kill Signals
        </button>
      </div>

      <div v-if="tab === 'competitors'" class="deep-dive__body">
        <p v-if="dossier.priceAnchorSummary" class="deep-dive__callout">{{ dossier.priceAnchorSummary }}</p>
        <div class="deep-dive__table-wrap">
          <table class="deep-dive__table">
            <thead>
              <tr><th>Alternative</th><th>Price Anchor</th><th>Gap</th><th>Your Edge</th></tr>
            </thead>
            <tbody>
              <tr v-for="(row, i) in dossier.competitorMatrix || []" :key="i">
                <td><strong>{{ row.name }}</strong></td>
                <td>{{ row.priceAnchor }}</td>
                <td>{{ row.gap }}</td>
                <td>{{ row.ourEdge }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else-if="tab === 'proof'" class="deep-dive__body">
        <div v-if="dossier.buyerProof" class="deep-dive__pulse">
          <span><strong>Signal:</strong> {{ dossier.buyerProof.status }}</span>
          <span v-if="dossier.buyerProof.lifecycle && dossier.buyerProof.lifecycle !== 'estimated'">
            <strong>Trend:</strong> {{ dossier.buyerProof.lifecycle }}
          </span>
          <span v-if="dossier.buyerProof.hnThreads"><strong>HN:</strong> {{ dossier.buyerProof.hnThreads }} threads</span>
          <span v-if="dossier.buyerProof.stackOverflowQuestions"><strong>Stack Overflow:</strong> {{ dossier.buyerProof.stackOverflowQuestions }} Qs</span>
          <span v-if="dossier.buyerProof.wikipediaMatches"><strong>Wikipedia:</strong> {{ dossier.buyerProof.wikipediaMatches }} refs</span>
          <span v-if="dossier.buyerProof.buyingIntentCount"><strong>Intent:</strong> {{ dossier.buyerProof.buyingIntentCount }} hits</span>
        </div>
        <div v-if="dossier.buyerProof?.papers?.length" class="deep-dive__papers">
          <p class="deep-dive__papers-h"><BookOpen class="ui-icon" aria-hidden="true" /> Verified arXiv / PubMed Research</p>
          <ul class="deep-dive__papers-list">
            <li v-for="p in dossier.buyerProof.papers" :key="p.url">
              <a :href="safeHttpUrl(p.url)" target="_blank" rel="noopener noreferrer">
                <strong>[{{ p.source }}]</strong> {{ p.title }}
                <span v-if="p.published"> ({{ p.published }})</span>
              </a>
            </li>
          </ul>
        </div>
        <div class="deep-dive__cards">
          <article v-for="(row, i) in dossier.objectionMatrix || []" :key="i" class="deep-dive__card">
            <p class="deep-dive__q"><strong>Objection:</strong> {{ row.objection }}</p>
            <p class="deep-dive__a"><strong>Counter:</strong> {{ row.counter }}</p>
          </article>
        </div>
      </div>

      <div v-else-if="tab === 'tech'" class="deep-dive__body">
        <ul v-if="dossier.technicalSpec?.stack?.length" class="deep-dive__chips">
          <li v-for="item in dossier.technicalSpec.stack" :key="item">{{ item }}</li>
        </ul>
        <BlueprintDiagram
          v-if="dossier.technicalSpec?.mermaidDiagram"
          :code="dossier.technicalSpec.mermaidDiagram"
          :title="`Execution flow for ${stepTitle}`"
        />
        <ul v-if="dossier.technicalSpec?.checklist?.length" class="deep-dive__list">
          <li v-for="c in dossier.technicalSpec.checklist" :key="c">{{ c }}</li>
        </ul>
      </div>

      <div v-else-if="tab === 'risks'" class="deep-dive__body">
        <div class="deep-dive__cards">
          <article v-for="(row, i) in dossier.failureModes || []" :key="i" class="deep-dive__card deep-dive__card--risk">
            <p><strong>Failure mode:</strong> {{ row.failure }}</p>
            <p><strong>Early warning:</strong> {{ row.earlySignal }}</p>
            <p><strong>Pivot or kill:</strong> {{ row.pivotOrKill }}</p>
          </article>
        </div>
      </div>
    </template>
  </section>
</template>
