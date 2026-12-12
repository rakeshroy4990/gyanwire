<script setup>
import { computed } from 'vue';
import {
  AlertTriangle, ArrowRight, Bookmark, BookmarkCheck, CheckCircle2, Columns3,
  Info, ShieldAlert, Sparkles, ThumbsDown,
} from '@lucide/vue';
import { angleLabel, ideaKey, offerLine } from '../../services/ideaCards.js';
import { ideaChips, ideaDetails, studioBars, urgencyBadge } from '../../utils/ideaView.js';

const props = defineProps({
  idea: { type: Object, required: true },
  best: { type: Boolean, default: false },
  open: { type: Boolean, default: false },
  dimmed: { type: Boolean, default: false },
  rating: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  saved: { type: Boolean, default: false },
  comparing: { type: Boolean, default: false },
  compareFull: { type: Boolean, default: false },
});

const emit = defineEmits(['use', 'not-useful', 'save', 'compare']);

const key = computed(() => ideaKey(props.idea));
const angle = computed(() => angleLabel(props.idea));
const urgency = computed(() => urgencyBadge(props.idea));
const chips = computed(() => ideaChips(props.idea));
const bars = computed(() => studioBars(props.idea));
const details = computed(() => ideaDetails(props.idea));
const offer = computed(() => offerLine(props.idea));
const projects = computed(() => (Array.isArray(props.idea.projects) ? props.idea.projects : []).slice(0, 3));
const evidenceStatus = computed(() => {
  if (props.idea.evidenceStatus === 'verified' || props.idea.scores?.label === 'verified') return 'verified';
  if (props.idea.evidenceStatus === 'partial') return 'partial';
  return 'estimated';
});
const githubNote = computed(() => {
  if (props.idea.githubStatus === 'not_applicable') return '';
  if (props.idea.githubStatus === 'unverified') return 'GitHub lookup unavailable right now';
  if (props.idea.githubStatus === 'gap') return props.idea.githubGap || 'No active OSS starter found (greenfield build).';
  return '';
});
const hasDisclosure = computed(() => Boolean(details.value.risks.length || details.value.test?.action));

function pushedLabel(value) {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value).slice(0, 10);
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
</script>

<template>
  <article
    class="studio-card"
    :class="{ 'is-best': best, 'is-open': open, 'is-dimmed': dimmed }"
    :aria-labelledby="`idea-${key}`"
  >
    <header class="studio-card__top">
      <span v-if="best" class="studio-card__badge studio-card__badge--best">Best fit</span>
      <span class="studio-card__angle">{{ angle }}</span>
      <span v-if="urgency" class="studio-card__urgency" :class="`is-${urgency.tone}`">
        {{ urgency.text }}
      </span>
      <span
        class="studio-card__provenance"
        :class="`is-${evidenceStatus}`"
        :title="evidenceStatus === 'verified' ? 'Backed by live HN/Reddit signals' : 'Estimated from article signals'"
      >
        <component :is="evidenceStatus === 'verified' ? CheckCircle2 : Info" class="ui-icon" aria-hidden="true" />
        {{ evidenceStatus === 'verified' ? 'Verified demand' : evidenceStatus === 'partial' ? 'Partial proof' : 'Estimated' }}
      </span>
      <button
        type="button"
        class="icon-btn studio-card__compare"
        :class="{ 'is-on': comparing }"
        :aria-pressed="comparing"
        :disabled="!comparing && compareFull"
        :title="comparing ? 'Remove from compare' : compareFull ? 'Compare holds 3 ideas' : 'Add to compare'"
        :aria-label="comparing ? 'Remove from compare' : 'Add to compare'"
        @click="emit('compare', idea)"
      >
        <Columns3 class="ui-icon" aria-hidden="true" />
      </button>
    </header>

    <h2 :id="`idea-${key}`" class="studio-card__title">{{ idea.title }}</h2>
    <p v-if="offer" class="studio-card__offer">{{ offer }}</p>

    <ul v-if="bars.length" class="studio-scores" aria-label="Opportunity scores">
      <li v-for="bar in bars" :key="bar.key" class="studio-score" :title="bar.tip">
        <span class="studio-score__label">{{ bar.label }}</span>
        <span class="studio-score__segs" :aria-label="`${bar.label} ${bar.score} out of 5`">
          <span v-for="n in 5" :key="n" class="studio-score__seg" :class="{ 'is-on': n <= bar.score }" />
        </span>
      </li>
    </ul>

    <dl v-if="chips.length" class="studio-card__chips">
      <div v-for="chip in chips" :key="chip.key" class="studio-chip">
        <dt>{{ chip.label }}</dt>
        <dd>{{ chip.text }}</dd>
      </div>
    </dl>

    <p v-if="idea.whyNow" class="studio-card__why">
      <span class="studio-card__why-label">Why now</span> {{ idea.whyNow }}
    </p>

    <div v-if="idea.dependsOnUnconfirmed || idea.disclaimer" class="studio-trust">
      <span v-if="idea.dependsOnUnconfirmed" class="studio-trust__pill studio-trust__pill--warn">
        <AlertTriangle class="ui-icon" aria-hidden="true" /> Based on unconfirmed specs
      </span>
      <span v-if="idea.disclaimer" class="studio-trust__pill">
        <ShieldAlert class="ui-icon" aria-hidden="true" /> {{ idea.disclaimer }}
      </span>
    </div>

    <section v-if="projects.length || githubNote" class="studio-repos" aria-label="Open source starters">
      <p class="studio-repos__label">Open-source building blocks</p>
      <ul v-if="projects.length" class="studio-repos__list">
        <li v-for="repo in projects" :key="repo.url || repo.repo">
          <a :href="repo.url" target="_blank" rel="noopener noreferrer">{{ repo.repo }}</a>
          <span class="studio-repos__meta">
            {{ repo.stars }} stars
            <template v-if="repo.licence"> · {{ repo.licence }}</template>
            <template v-if="pushedLabel(repo.pushedAt)"> · {{ pushedLabel(repo.pushedAt) }}</template>
          </span>
          <span v-if="repo.fit" class="studio-repos__fit">{{ repo.fit }}</span>
        </li>
      </ul>
      <p v-else class="studio-repos__note">{{ githubNote }}</p>
    </section>

    <details v-if="hasDisclosure" class="studio-details">
      <summary>First validation test &amp; risks</summary>
      <div class="studio-details__body">
        <p v-if="details.test?.action">
          <strong>Test:</strong> {{ details.test.action }}
          <template v-if="details.test.metric"> — <em>Pass if: {{ details.test.metric }}</em></template>
        </p>
        <ul v-if="details.risks.length" class="studio-details__risks">
          <li v-for="risk in details.risks" :key="risk">{{ risk }}</li>
        </ul>
      </div>
    </details>

    <footer class="studio-card__foot">
      <button
        type="button"
        class="icon-btn"
        :disabled="rating"
        aria-label="Not useful, hide this idea"
        title="Not useful"
        @click="emit('not-useful', idea)"
      >
        <ThumbsDown class="ui-icon" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="btn btn--ghost studio-card__save"
        :disabled="saving || saved || !idea.id"
        @click="emit('save', idea)"
      >
        <component :is="saved ? BookmarkCheck : Bookmark" class="ui-icon" aria-hidden="true" />
        {{ saved ? 'Saved' : saving ? 'Saving…' : 'Save' }}
      </button>
      <button
        type="button"
        class="btn btn--primary studio-card__use"
        :aria-expanded="open"
        :aria-controls="`launch-${key}`"
        @click="emit('use', idea)"
      >
        <Sparkles v-if="!open" class="ui-icon" aria-hidden="true" />
        <span>{{ open ? 'Close' : 'Build Week-1 Plan' }}</span>
        <ArrowRight v-if="!open" class="ui-icon" aria-hidden="true" />
      </button>
    </footer>
    <slot />
  </article>
</template>
