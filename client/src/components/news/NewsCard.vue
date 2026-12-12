<script setup>
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui';
import {
  ArrowRight, BadgeCheck, Banknote, BookmarkPlus, Cpu, Ellipsis, ExternalLink, EyeOff, FlaskConical, Info, Library, Lock,
  MessageSquareQuote, PackageX, Rocket, Scale, Sparkles, Star, Tag, ThumbsDown, ThumbsUp, Wrench, X,
} from '@lucide/vue';
import MetaLine from '../ui/MetaLine.vue';
import { safeHttpUrl } from '../../utils/safeUrl.js';
import { leadBadge, metaItems, normalizeSignal, opportunityScore, signalLabel, whyLine, worthIdea } from '../../utils/newsCard.js';
import { rejectedStoryReason } from '../../utils/rejectedStories.js';

const SIGNAL_ICONS = {
  launch: Rocket,
  funding: Banknote,
  approval: BadgeCheck,
  regulation: Scale,
  pricing: Tag,
  shortage: PackageX,
  research: FlaskConical,
  opinion: MessageSquareQuote,
  fyi: Info,
  stars: Star,
  tool: Wrench,
  tech: Cpu,
};

const props = defineProps({
  item: { type: Object, required: true },
  /** list | lead | top | compact */
  variant: { type: String, default: 'list' },
  showIdea: { type: Boolean, default: true },
  ideaLabel: { type: String, default: 'Get an idea' },
  limitReached: { type: Boolean, default: false },
  allowDismiss: { type: Boolean, default: false },
  allowFeedback: { type: Boolean, default: false },
  vote: { type: [Number, String, null], default: null },
  returned: { type: Boolean, default: false },
  showCountry: { type: Boolean, default: true },
  eyebrow: { type: String, default: '' },
  headingLevel: { type: Number, default: 3 },
  /** Set when this story is already a collection. */
  collectionId: { type: String, default: '' },
  collecting: { type: Boolean, default: false },
});

const emit = defineEmits(['idea', 'limit', 'dismiss', 'hide-source', 'feedback', 'collect', 'uncollect']);

const url = computed(() => safeHttpUrl(props.item.url));
const signalKey = computed(() => normalizeSignal(props.item.signalType));
const signal = computed(() => signalLabel(signalKey.value));
const signalIcon = computed(() => SIGNAL_ICONS[signalKey.value] || null);
const badge = computed(() => leadBadge(props.item));
const score = computed(() => opportunityScore(props.item));
const meta = computed(() => metaItems(props.item, { showCountry: props.showCountry }));
const why = computed(() => whyLine(props.item));
const rejectedReason = computed(() => rejectedStoryReason(props.item.url));
const worth = computed(() => worthIdea(props.item));
const ctaLabel = computed(() => {
  if (props.limitReached) return props.ideaLabel;
  return props.ideaLabel === 'Get an idea' ? 'See business ideas' : props.ideaLabel;
});
const canHideSource = computed(() => props.allowDismiss && (props.item.sourceId || props.item.id));
const hasMenu = computed(() => Boolean(url.value || canHideSource.value || props.allowDismiss
  || props.collectionId
  || (props.allowFeedback && props.item.signalType)));

function onIdea() {
  emit(props.limitReached ? 'limit' : 'idea', props.item);
}

function sendVote(value, reason) {
  emit('feedback', {
    url: props.item.url,
    vote: value,
    reason: reason || undefined,
    itemId: props.item.id,
    signalType: props.item.signalType,
    industry: props.item.industry,
  });
}
</script>

<template>
  <article
    class="news-card"
    :class="[`news-card--${variant}`, { 'is-return': returned, 'is-quiet': !worth }]"
  >
    <header class="news-card__top">
      <p v-if="eyebrow" class="news-card__eyebrow">{{ eyebrow }}</p>
      <span v-if="signal" class="news-card__signal">
        <component :is="signalIcon" v-if="signalIcon" class="ui-icon" aria-hidden="true" />
        {{ signal }}
      </span>
      <span v-if="badge" class="impact-badge" :class="`impact-badge--${badge.key}`">
        {{ badge.label }}
      </span>
      <span v-if="worth && score > 0" class="news-card__score" :title="`Opportunity score ${score}/100`">
        <span class="news-card__score-val">{{ score }}</span>
        <span class="news-card__score-bar" aria-hidden="true">
          <span class="news-card__score-fill" :style="{ width: `${score}%` }" />
        </span>
      </span>
      <MetaLine class="news-card__meta" :items="meta" />
      <DropdownMenuRoot v-if="hasMenu" :modal="false">
        <DropdownMenuTrigger class="icon-btn news-card__more" aria-label="More actions">
          <Ellipsis class="ui-icon" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="ui-menu" align="end" :side-offset="4">
            <DropdownMenuItem v-if="url" as-child>
              <a class="ui-menu__item" :href="url" target="_blank" rel="noopener noreferrer">
                <ExternalLink class="ui-icon" aria-hidden="true" /> Read the article
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="collectionId"
              class="ui-menu__item"
              @select="emit('uncollect', { item, collectionId })"
            >
              <X class="ui-icon" aria-hidden="true" /> Remove from my ideas
            </DropdownMenuItem>
            <DropdownMenuItem v-if="allowFeedback && item.signalType" class="ui-menu__item" @select="sendVote(-1, 'not_relevant')">
              <X class="ui-icon" aria-hidden="true" /> Not my industry
            </DropdownMenuItem>
            <DropdownMenuItem v-if="canHideSource" class="ui-menu__item" @select="emit('hide-source', item)">
              <EyeOff class="ui-icon" aria-hidden="true" /> Hide this source
            </DropdownMenuItem>
            <DropdownMenuItem v-if="allowDismiss" class="ui-menu__item" @select="emit('dismiss', item)">
              <X class="ui-icon" aria-hidden="true" /> Remove from list
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </header>

    <component :is="`h${headingLevel}`" class="news-card__title">
      <a v-if="url" :href="url" target="_blank" rel="noopener noreferrer">{{ item.title }}</a>
      <span v-else>{{ item.title }}</span>
    </component>
    <p v-if="why" class="news-card__why">
      <span class="news-card__shift-tag">Shift</span>
      {{ why }}
    </p>

    <footer class="news-card__foot">
      <div class="news-card__actions">
        <button
          v-if="showIdea && worth"
          type="button"
          class="btn btn--primary news-card__idea"
          @click="onIdea"
        >
          <component :is="limitReached ? Lock : Sparkles" class="ui-icon" aria-hidden="true" />
          <span>{{ ctaLabel }}</span>
          <ArrowRight v-if="!limitReached" class="ui-icon" aria-hidden="true" />
        </button>
        <span v-else-if="showIdea" class="news-card__quiet" :title="rejectedReason || item.why || undefined">
          {{ rejectedReason || item.scoredBy === 'gate_rejected' || item.scoredBy === 'llm'
            ? 'No strong opportunity'
            : 'News only, no clear buyer' }}
        </span>
        <RouterLink
          v-if="collectionId"
          class="btn btn--ghost news-card__keep"
          :to="{ name: 'idea-collection', params: { id: collectionId } }"
        >
          <Library class="ui-icon" aria-hidden="true" />
          In my ideas
        </RouterLink>
        <button
          v-else-if="url"
          type="button"
          class="btn btn--ghost news-card__keep"
          :disabled="collecting"
          @click="emit('collect', item)"
        >
          <BookmarkPlus class="ui-icon" aria-hidden="true" />
          {{ collecting ? 'Starting…' : 'Start a collection' }}
        </button>
      </div>
      <div v-if="allowFeedback" class="news-card__votes" role="group" aria-label="Was this story useful?">
        <button
          type="button"
          class="icon-btn"
          :class="{ 'is-on': vote === 1 }"
          :aria-pressed="vote === 1"
          aria-label="Useful"
          title="Useful"
          @click="sendVote(1)"
        >
          <ThumbsUp class="ui-icon" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="icon-btn"
          :class="{ 'is-on': vote === -1 || vote === 'not_relevant' }"
          :aria-pressed="vote === -1 || vote === 'not_relevant'"
          aria-label="Not useful"
          title="Not useful"
          @click="sendVote(-1)"
        >
          <ThumbsDown class="ui-icon" aria-hidden="true" />
        </button>
      </div>
    </footer>
  </article>
</template>
