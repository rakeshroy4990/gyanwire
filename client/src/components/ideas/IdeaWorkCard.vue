<script setup>
import { computed } from 'vue';
import {
  angleLabel,
  customerLine,
  effortTag,
  faceScores,
  ideaKey,
  offerLine,
  testLine,
  urgencyChip,
} from '../../services/ideaCards.js';

const props = defineProps({
  idea: { type: Object, required: true },
  best: { type: Boolean, default: false },
  open: { type: Boolean, default: false },
  dimmed: { type: Boolean, default: false },
  rating: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  saved: { type: Boolean, default: false },
  savedNote: { type: String, default: '' },
});

const emit = defineEmits(['use', 'not-useful', 'save']);

const who = computed(() => customerLine(props.idea));
const offer = computed(() => offerLine(props.idea));
const test = computed(() => testLine(props.idea));
const scores = computed(() => faceScores(props.idea));
const effort = computed(() => effortTag(props.idea.buildEffort));
const urgency = computed(() => urgencyChip(props.idea.timeWindow?.urgency));
const key = computed(() => ideaKey(props.idea));
</script>

<template>
  <article
    class="idea-card idea-work"
    :class="{
      'idea-card--best': best,
      'idea-work--open': open,
      'idea-work--dimmed': dimmed,
    }"
  >
    <div class="idea-card__top">
      <p class="idea-card__angle">{{ angleLabel(idea) }}</p>
      <div class="idea-card__tags">
        <p v-if="best" class="idea-card__tag idea-card__tag--best">Best bet</p>
        <p v-if="effort" class="idea-card__tag">{{ effort }}</p>
        <p v-if="urgency" class="idea-card__tag">{{ urgency }}</p>
      </div>
    </div>

    <h2 :id="`idea-${key}`">{{ idea.title }}</h2>
    <p v-if="who"><span class="idea-card__label">For:</span> {{ who }}</p>
    <p v-if="offer"><span class="idea-card__label">Offer:</span> {{ offer }}</p>
    <p v-if="idea.whyNow"><span class="idea-card__label">Why now:</span> {{ idea.whyNow }}</p>
    <p v-if="test"><span class="idea-card__label">First test:</span> {{ test }}</p>
    <p v-if="savedNote" class="idea-work__saved">{{ savedNote }}</p>

    <div v-if="scores.length" class="idea-score" aria-label="Estimated scores">
      <div class="idea-score__bars">
        <div v-for="bar in scores" :key="bar.key" class="idea-score__bar" :title="bar.tip">
          <span>{{ bar.label }}</span>
          <span class="idea-score__track">
            <span class="idea-score__fill" :style="{ width: `${bar.score * 20}%` }" />
          </span>
          <span v-if="bar.tip" class="idea-score__caption">{{ bar.tip }}</span>
        </div>
      </div>
    </div>

    <div class="idea-card__actions">
      <button
        type="button"
        class="btn btn--ghost"
        :disabled="rating"
        @click="emit('not-useful', idea)"
      >
        {{ rating ? 'Saving…' : 'Not useful' }}
      </button>
      <button
        type="button"
        class="btn btn--ghost"
        :disabled="saving || saved || !idea.id"
        @click="emit('save', idea)"
      >
        {{ saved ? 'Saved' : saving ? 'Saving…' : 'Save' }}
      </button>
      <button
        type="button"
        class="btn btn--primary"
        :aria-expanded="open"
        :aria-controls="open ? `idea-panel-${key}` : undefined"
        @click="emit('use', idea)"
      >
        {{ open ? 'Hide demo' : 'Use this idea' }}
      </button>
    </div>
  </article>
</template>
