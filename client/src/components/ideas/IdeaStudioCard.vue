<script setup>
import { computed } from 'vue';
import { Bookmark, BookmarkCheck, Columns3, Sparkles, ThumbsDown } from '@lucide/vue';
import { ideaKey, offerLine } from '../../services/ideaCards.js';
import { ideaChips } from '../../utils/ideaView.js';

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
const chips = computed(() => ideaChips(props.idea));
const offer = computed(() => offerLine(props.idea));
const projects = computed(() => (Array.isArray(props.idea.projects) ? props.idea.projects : []).slice(0, 3));
const githubNote = computed(() => {
  if (props.idea.githubStatus === 'unverified') return 'GitHub unverified';
  if (props.idea.githubStatus === 'gap') return props.idea.githubGap || 'Nothing current on GitHub for this offer.';
  return '';
});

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
      <span v-if="best" class="studio-card__badge studio-card__badge--best">Start here</span>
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

    <dl v-if="chips.length" class="studio-card__chips">
      <div v-for="chip in chips" :key="chip.key" class="studio-chip">
        <dt>{{ chip.label }}</dt>
        <dd>{{ chip.text }}</dd>
      </div>
    </dl>

    <p v-if="idea.whyNow" class="studio-card__why">
      <span class="studio-card__why-label">Why now</span> {{ idea.whyNow }}
    </p>

    <section v-if="projects.length || githubNote" class="studio-repos" aria-label="Open source">
      <p class="studio-repos__label">Open source</p>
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
        {{ open ? 'Close' : 'Use this idea' }}
      </button>
    </footer>
    <slot />
  </article>
</template>
