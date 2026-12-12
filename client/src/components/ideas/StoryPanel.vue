<script setup>
import { computed } from 'vue';
import { Activity, BookOpen, ExternalLink, HandCoins } from '@lucide/vue';
import MetaLine from '../ui/MetaLine.vue';
import { safeHttpUrl } from '../../utils/safeUrl.js';
import { signalLabel, whyLine } from '../../utils/newsCard.js';
import { sourceHost, storyFacts } from '../../utils/storyFacts.js';

const props = defineProps({
  story: { type: Object, required: true },
  verifiedFacts: { type: Array, default: () => [] },
  demandPulse: { type: Object, default: null },
  scholarEvidence: { type: Object, default: null },
});

const url = computed(() => safeHttpUrl(props.story.url));
const host = computed(() => sourceHost(props.story.url, props.story.source));
const signal = computed(() => signalLabel(props.story.signalType));
const whoPays = computed(() => whyLine({ why: props.story.why || props.story.whyIdea }));
const facts = computed(() => {
  if (Array.isArray(props.verifiedFacts) && props.verifiedFacts.length) {
    return props.verifiedFacts.slice(0, 3);
  }
  const skip = new Set([whoPays.value, props.story.title].map((t) => String(t || '').trim().toLowerCase()));
  return storyFacts(props.story).filter((fact) => !skip.has(fact.toLowerCase())).slice(0, 3);
});
const meta = computed(() => [
  signal.value && { text: signal.value, accent: true },
  props.story.industry && { text: props.story.industry },
  host.value && { text: host.value },
].filter(Boolean));

const pulseMetrics = computed(() => {
  const p = props.demandPulse;
  if (!p || p.status === 'estimated') return [];
  const items = [];
  if (p.hnThreads > 0) items.push({ label: 'HN threads', value: `${p.hnThreads}` });
  if (p.stackOverflowQuestions > 0) items.push({ label: 'Stack Overflow', value: `${p.stackOverflowQuestions}` });
  if (p.wikipediaMatches > 0) items.push({ label: 'Wikipedia', value: `${p.wikipediaMatches}` });
  if (p.buyingIntentCount > 0) items.push({ label: 'Buying intent', value: `${p.buyingIntentCount}` });
  if (p.npmMonthlyDownloads > 0) {
    const k = p.npmMonthlyDownloads >= 1000 ? `${Math.round(p.npmMonthlyDownloads / 1000)}k/mo` : `${p.npmMonthlyDownloads}/mo`;
    items.push({ label: 'npm', value: k });
  }
  return items;
});

const lifecycleLabel = computed(() => {
  const lc = String(props.demandPulse?.lifecycle || '').toLowerCase();
  if (lc === 'rising') return 'Rising wave';
  if (lc === 'steady') return 'Steady demand';
  if (lc === 'early') return 'Early window';
  return '';
});

const pulseSnippets = computed(() => (Array.isArray(props.demandPulse?.snippets) ? props.demandPulse.snippets.slice(0, 3) : []));
const scholarPapers = computed(() => (Array.isArray(props.scholarEvidence?.papers) ? props.scholarEvidence.papers.slice(0, 3) : []));
</script>

<template>
  <aside class="story-panel" aria-labelledby="story-title">
    <p class="story-panel__kicker">The story</p>
    <MetaLine v-if="meta.length" :items="meta" />
    <h1 id="story-title" class="story-panel__title">{{ story.title || 'This story' }}</h1>

    <ul v-if="facts.length" class="story-panel__facts">
      <li v-for="fact in facts" :key="fact">{{ fact }}</li>
    </ul>

    <div v-if="whoPays" class="story-panel__pays">
      <HandCoins class="ui-icon" aria-hidden="true" />
      <div>
        <p class="story-panel__pays-label">Buyer shift</p>
        <p class="story-panel__pays-text">{{ whoPays }}</p>
      </div>
    </div>

    <section v-if="pulseMetrics.length || pulseSnippets.length" class="story-pulse" aria-label="Live demand pulse">
      <p class="story-pulse__label">
        <Activity class="ui-icon" aria-hidden="true" /> Live demand pulse
        <span v-if="lifecycleLabel" class="story-pulse__lifecycle">{{ lifecycleLabel }}</span>
        <span class="story-pulse__status">{{ demandPulse.status }}</span>
      </p>
      <dl v-if="pulseMetrics.length" class="story-pulse__grid">
        <div v-for="m in pulseMetrics" :key="m.label" class="story-pulse__stat">
          <dt>{{ m.label }}</dt>
          <dd>{{ m.value }}</dd>
        </div>
      </dl>
      <ul v-if="pulseSnippets.length" class="story-pulse__links">
        <li v-for="s in pulseSnippets" :key="s.url">
          <a :href="safeHttpUrl(s.url)" target="_blank" rel="noopener noreferrer">
            <span class="story-pulse__src">{{ s.source }}</span> {{ s.title }}
          </a>
        </li>
      </ul>
    </section>

    <section v-if="scholarPapers.length" class="story-pulse story-pulse--scholar" aria-label="Verified research papers">
      <p class="story-pulse__label">
        <BookOpen class="ui-icon" aria-hidden="true" /> Peer-reviewed & preprint proof
        <span class="story-pulse__status">{{ scholarPapers.length }} papers</span>
      </p>
      <ul class="story-pulse__links">
        <li v-for="paper in scholarPapers" :key="paper.url">
          <a :href="safeHttpUrl(paper.url)" target="_blank" rel="noopener noreferrer">
            <span class="story-pulse__src">{{ paper.source }}</span> {{ paper.title }}
            <span v-if="paper.published" class="story-pulse__date">({{ paper.published }})</span>
          </a>
        </li>
      </ul>
    </section>

    <a v-if="url" class="story-panel__link" :href="url" target="_blank" rel="noopener noreferrer">
      Read the article <ExternalLink class="ui-icon" aria-hidden="true" />
    </a>
  </aside>
</template>
