<script setup>
import { badgeLabel, coverageLabel } from '../../services/newsBadges.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';

defineProps({
  item: { type: Object, required: true },
  /** The single strongest story, shown first and larger. */
  hero: { type: Boolean, default: false },
  showIdea: { type: Boolean, default: true },
});

const emit = defineEmits(['idea']);

const SIGNAL_LABELS = {
  launch: 'Launch',
  funding: 'Funding',
  approval: 'Approval',
  regulation: 'Regulation',
  pricing: 'Price',
  shortage: 'Shortage',
  research: 'Research',
  opinion: 'Opinion',
};

function whyLine(item) {
  return item.relevanceReason || item.whyIdea || item.why || item.description || '';
}
</script>

<template>
  <article class="must-card" :class="{ 'must-card--hero': hero }">
    <div class="result__meta">
      <span v-if="hero" class="must-card__eyebrow">{{ item.industry }} · Story of the moment</span>
      <span v-if="SIGNAL_LABELS[item.signalType]" class="signal-chip">{{ SIGNAL_LABELS[item.signalType] }}</span>
      <span
        v-for="badge in item.badges || []"
        :key="badge"
        class="impact-badge"
        :class="`impact-badge--${badge}`"
      >{{ badgeLabel(badge) }}</span>
      <time v-if="item.ageLabel" class="result__date" :datetime="item.publishedAt || undefined">{{ item.ageLabel }}</time>
    </div>
    <component :is="hero ? 'h2' : 'h3'" class="must-card__title">
      <a v-if="safeHttpUrl(item.url)" :href="safeHttpUrl(item.url)" target="_blank" rel="noopener noreferrer">{{ item.title }}</a>
      <span v-else>{{ item.title }}</span>
    </component>
    <p v-if="whyLine(item)" class="must-card__why">{{ whyLine(item) }}</p>
    <div class="must-card__foot">
      <p class="must-card__source">
        <span>{{ item.source || item.host }}</span>
        <span v-if="coverageLabel(item)"> · {{ coverageLabel(item) }}</span>
        <span v-if="item.impactScore != null" class="must-card__score" :title="'Impact score out of 100'"> · Impact {{ item.impactScore }}</span>
      </p>
      <div class="must-card__actions">
        <button
          v-if="showIdea && item.worthIdea"
          type="button"
          class="btn btn--primary"
          @click="emit('idea', item)"
        >Get ideas</button>
        <a v-if="safeHttpUrl(item.url)" class="btn btn--ghost" :href="safeHttpUrl(item.url)" target="_blank" rel="noopener noreferrer">Open</a>
      </div>
    </div>
  </article>
</template>
