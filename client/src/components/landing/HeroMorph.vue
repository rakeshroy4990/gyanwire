<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { AnimatePresence, motion } from 'motion-v';
import { usePreferredReducedMotion } from '@vueuse/core';
import { Check, Lightbulb, ListChecks, Newspaper, Pause, Play } from '@lucide/vue';
import { effortLabel } from '../../composables/useShowcase.js';

const props = defineProps({
  items: { type: Array, required: true },
  isExample: { type: Boolean, default: false },
});

const STAGES = [
  { key: 'story', label: 'Story', icon: Newspaper },
  { key: 'idea', label: 'Idea', icon: Lightbulb },
  { key: 'plan', label: 'Plan', icon: ListChecks },
];
const STAGE_MS = 3400;

const reduced = usePreferredReducedMotion();
const motionOk = computed(() => reduced.value !== 'reduce');
const index = ref(0);
const stage = ref(0);
const paused = ref(false);
const hovering = ref(false);
let timer = null;

const item = computed(() => props.items[index.value % Math.max(props.items.length, 1)] || props.items[0]);
const stageKey = computed(() => STAGES[stage.value].key);
const ease = [0.23, 1, 0.32, 1];

function advance() {
  if (stage.value < STAGES.length - 1) {
    stage.value += 1;
  } else {
    stage.value = 0;
    index.value = (index.value + 1) % Math.max(props.items.length, 1);
  }
}

function schedule() {
  clearTimeout(timer);
  if (!motionOk.value || paused.value || hovering.value) return;
  timer = setTimeout(() => {
    advance();
    schedule();
  }, STAGE_MS);
}

function pick(i) {
  stage.value = i;
  paused.value = true;
}

watch([paused, hovering, motionOk], schedule);
watch(() => props.items, () => {
  index.value = 0;
  stage.value = 0;
});
onMounted(schedule);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div
    class="morph"
    :class="{ 'morph--static': !motionOk }"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
    @focusin="hovering = true"
    @focusout="hovering = false"
  >
    <div class="morph__rail" role="tablist" aria-label="How a story becomes a plan">
      <button
        v-for="(s, i) in STAGES"
        :key="s.key"
        type="button"
        role="tab"
        class="morph__pill"
        :class="{ 'is-on': motionOk && stage === i }"
        :aria-selected="motionOk && stage === i"
        @click="pick(i)"
      >
        <motion.span
          v-if="motionOk && stage === i"
          layout-id="morph-pill"
          class="morph__pill-bg"
          :transition="{ type: 'spring', stiffness: 420, damping: 34 }"
        />
        <component :is="s.icon" class="ui-icon" aria-hidden="true" />
        <span>{{ s.label }}</span>
      </button>
      <button
        v-if="motionOk"
        type="button"
        class="icon-btn morph__pause"
        :aria-label="paused ? 'Play the example' : 'Pause the example'"
        @click="paused = !paused"
      >
        <component :is="paused ? Play : Pause" class="ui-icon" aria-hidden="true" />
      </button>
    </div>

    <!-- Motion: one card that morphs from story to idea to plan. -->
    <motion.div
      v-if="motionOk"
      layout
      class="morph__card"
      :data-stage="stageKey"
      :transition="{ layout: { duration: 0.45, ease } }"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        <motion.div
          :key="`${index}-${stageKey}`"
          class="morph__body"
          :initial="{ opacity: 0, y: 14, filter: 'blur(4px)' }"
          :animate="{ opacity: 1, y: 0, filter: 'blur(0px)' }"
          :exit="{ opacity: 0, y: -10, filter: 'blur(4px)' }"
          :transition="{ duration: 0.32, ease }"
        >
          <template v-if="stageKey === 'story'">
            <p class="morph__kicker"><Newspaper class="ui-icon" aria-hidden="true" /> Today's news<span v-if="item.story.industry"> · {{ item.story.industry }}</span></p>
            <p class="morph__headline">{{ item.story.title }}</p>
            <p v-if="item.story.source" class="morph__muted">{{ item.story.source }}</p>
          </template>
          <template v-else-if="stageKey === 'idea'">
            <p class="morph__kicker morph__kicker--accent"><Lightbulb class="ui-icon" aria-hidden="true" /> Business idea</p>
            <p class="morph__title">{{ item.idea.title }}</p>
            <p class="morph__muted">{{ item.idea.oneLiner }}</p>
            <ul class="morph__chips">
              <li v-if="item.idea.forWhom"><span>For</span>{{ item.idea.forWhom }}</li>
              <li v-if="item.idea.price"><span>Price</span>{{ item.idea.price }}</li>
              <li v-if="effortLabel(item.idea.effort)"><span>Effort</span>{{ effortLabel(item.idea.effort) }}</li>
            </ul>
          </template>
          <template v-else>
            <p class="morph__kicker morph__kicker--accent"><ListChecks class="ui-icon" aria-hidden="true" /> Your first week</p>
            <ol class="morph__steps">
              <motion.li
                v-for="(step, i) in item.steps"
                :key="i"
                :initial="{ opacity: 0, x: -8 }"
                :animate="{ opacity: 1, x: 0 }"
                :transition="{ delay: 0.12 + i * 0.14, duration: 0.3, ease }"
              >
                <span class="morph__step-dot"><Check class="ui-icon" aria-hidden="true" /></span>
                {{ step }}
              </motion.li>
            </ol>
          </template>
        </motion.div>
      </AnimatePresence>
    </motion.div>

    <!-- Reduced motion: all three stages at once. -->
    <div v-else class="morph__static">
      <article class="morph__card">
        <p class="morph__kicker"><Newspaper class="ui-icon" aria-hidden="true" /> Today's news</p>
        <p class="morph__headline">{{ item.story.title }}</p>
      </article>
      <article class="morph__card">
        <p class="morph__kicker morph__kicker--accent"><Lightbulb class="ui-icon" aria-hidden="true" /> Business idea</p>
        <p class="morph__title">{{ item.idea.title }}</p>
        <p v-if="item.idea.price" class="morph__muted">{{ item.idea.forWhom }} · {{ item.idea.price }}</p>
      </article>
      <article class="morph__card">
        <p class="morph__kicker morph__kicker--accent"><ListChecks class="ui-icon" aria-hidden="true" /> Your first week</p>
        <ol class="morph__steps">
          <li v-for="(step, i) in item.steps" :key="i"><span class="morph__step-dot"><Check class="ui-icon" aria-hidden="true" /></span>{{ step }}</li>
        </ol>
      </article>
    </div>

    <p v-if="isExample" class="morph__example">Example. Live stories appear here once today's ideas are in.</p>
  </div>
</template>
