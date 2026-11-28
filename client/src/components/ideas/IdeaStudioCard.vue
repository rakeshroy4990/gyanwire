<script setup>
import { computed } from 'vue';
import {
  AccordionContent, AccordionHeader, AccordionItem, AccordionRoot, AccordionTrigger,
} from 'reka-ui';
import { Bookmark, BookmarkCheck, ChevronDown, Clock, Columns3, Sparkles, ThumbsDown, Trophy } from '@lucide/vue';
import { angleLabel, ideaKey, offerLine } from '../../services/ideaCards.js';
import { hasDetails, ideaChips, ideaDetails, studioBars, urgencyBadge } from '../../utils/ideaView.js';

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
const bars = computed(() => studioBars(props.idea));
const urgency = computed(() => urgencyBadge(props.idea));
const offer = computed(() => offerLine(props.idea));
const details = computed(() => ideaDetails(props.idea));
const showDetails = computed(() => hasDetails(props.idea));
</script>

<template>
  <article
    class="studio-card"
    :class="{ 'is-best': best, 'is-open': open, 'is-dimmed': dimmed }"
    :aria-labelledby="`idea-${key}`"
  >
    <header class="studio-card__top">
      <span class="studio-card__angle">{{ angleLabel(idea) }}</span>
      <span v-if="best" class="studio-card__badge studio-card__badge--best">
        <Trophy class="ui-icon" aria-hidden="true" /> Best bet
      </span>
      <span v-if="urgency" class="studio-card__badge" :class="`studio-card__badge--${urgency.tone}`">
        <Clock class="ui-icon" aria-hidden="true" /> {{ urgency.text }}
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

    <dl v-if="chips.length" class="studio-card__chips">
      <div v-for="chip in chips" :key="chip.key" class="studio-chip">
        <dt>{{ chip.label }}</dt>
        <dd>{{ chip.text }}</dd>
      </div>
    </dl>

    <p v-if="idea.whyNow" class="studio-card__why">
      <span class="studio-card__why-label">Why now</span> {{ idea.whyNow }}
    </p>

    <ul v-if="bars.length" class="studio-bars" aria-label="Scores out of 5">
      <li v-for="bar in bars" :key="bar.key" class="studio-bar" :title="bar.tip || undefined">
        <span class="studio-bar__label">{{ bar.label }}</span>
        <span class="studio-bar__track" role="img" :aria-label="`${bar.label} ${bar.score} of 5`">
          <span v-for="n in 5" :key="n" class="studio-bar__seg" :class="{ 'is-on': n <= bar.score }" />
        </span>
        <span class="studio-bar__tip">{{ bar.tip }}</span>
      </li>
    </ul>

    <AccordionRoot v-if="showDetails" type="single" collapsible class="studio-acc">
      <AccordionItem value="details" class="studio-acc__item">
        <AccordionHeader as="div">
          <AccordionTrigger class="studio-acc__trigger">
            First week, test and risks
            <ChevronDown class="ui-icon studio-acc__chev" aria-hidden="true" />
          </AccordionTrigger>
        </AccordionHeader>
        <AccordionContent class="studio-acc__content">
          <div class="studio-acc__grid">
            <section v-if="details.firstWeek.length">
              <h3>First week</h3>
              <ol class="studio-acc__steps">
                <li v-for="step in details.firstWeek" :key="step">{{ step }}</li>
              </ol>
            </section>
            <section v-if="details.test">
              <h3>Prove it first</h3>
              <p v-if="details.test.action">{{ details.test.action }}</p>
              <p v-if="details.test.metric" class="studio-acc__metric">Pass if: {{ details.test.metric }}</p>
            </section>
            <section v-if="details.whyTheyPay || details.money">
              <h3>How it makes money</h3>
              <p v-if="details.whyTheyPay">{{ details.whyTheyPay }}</p>
              <p v-if="details.money" class="studio-acc__muted">{{ details.money }}</p>
            </section>
            <section v-if="details.risks.length">
              <h3>Risks</h3>
              <ul class="studio-acc__risks">
                <li v-for="risk in details.risks" :key="risk">{{ risk }}</li>
              </ul>
            </section>
          </div>
        </AccordionContent>
      </AccordionItem>
    </AccordionRoot>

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
