<script setup>
import { computed, ref, watch } from 'vue';
import { Check, Clock } from '@lucide/vue';
import ArticleLink from '../ui/ArticleLink.vue';
import { formatMinutes } from '../../utils/planView.js';
import { novelBrief } from '../../utils/microStepKit.js';
import { fieldLabel, useStoryBrief } from '../../composables/useStoryBrief.js';
import KitList from './KitList.vue';
import OutputExample from './OutputExample.vue';

const props = defineProps({
  brief: { type: Object, required: true },
  planId: { type: String, default: '' },
  ideaId: { type: String, default: '' },
  path: { type: String, default: 'open_source' },
});

defineEmits(['back']);

const depthId = ref('');
const { lines: storyLines, status: storyStatus, load: loadStory } = useStoryBrief();
const openStep = computed(() => props.brief.steps?.find((step) => step.id === depthId.value) || null);
const briefView = computed(() => novelBrief(
  storyLines.value,
  openStep.value?.lines || [],
  props.brief.story,
));

watch(() => props.brief, () => {
  if (depthId.value && !props.brief.steps?.some((s) => s.id === depthId.value)) depthId.value = '';
});

async function toggle(id) {
  const opening = depthId.value !== id;
  depthId.value = opening ? id : '';
  if (opening) {
    await loadStory({ ideaId: props.ideaId, headline: props.brief.story });
  }
}
</script>

<template>
  <div class="kit-page">
    <div class="kit-page__sheet">
    <button type="button" class="page-back kit-page__back" @click="$emit('back')">← Back</button>
    <header class="kit-page__summary">
      <p class="kit-page__kicker">Whole plan</p>
      <h2 class="kit-page__title">{{ brief.title }}</h2>
      <ArticleLink
        class="kit-page__article"
        :href="brief.storyUrl"
        :label="brief.story ? `From: ${brief.story}` : 'Original article'"
      />
      <dl class="kit-page__facts">
        <div v-if="brief.forWhom">
          <dt>For</dt>
          <dd>{{ brief.forWhom }}</dd>
        </div>
        <div v-if="brief.whyNow">
          <dt>Why now</dt>
          <dd>{{ brief.whyNow }}</dd>
        </div>
        <div v-if="brief.test">
          <dt>Pass if</dt>
          <dd>{{ brief.test }}</dd>
        </div>
        <div v-if="brief.story && !brief.storyUrl">
          <dt>Story</dt>
          <dd>{{ brief.story }}</dd>
        </div>
        <div>
          <dt>Progress</dt>
          <dd>{{ brief.done }} of {{ brief.total }}</dd>
        </div>
        <div>
          <dt>Time left</dt>
          <dd><Clock class="ui-icon" aria-hidden="true" /> {{ formatMinutes(brief.remainingMin) }}</dd>
        </div>
      </dl>
    </header>

    <ol class="kit-page__steps">
      <li
        v-for="step in brief.steps"
        :key="step.id"
        class="kit-page__step"
        :class="{ 'is-here': step.current, 'is-open': depthId === step.id, 'is-done': step.done }"
      >
        <div class="kit-page__line">
          <p class="kit-page__step-title">
            <Check v-if="step.done" class="ui-icon" aria-hidden="true" />
            <span v-else class="kit-page__num">{{ step.order }}</span>
            {{ step.title }}
            <span v-if="step.current" class="kit-page__here">You are here</span>
          </p>
          <p v-if="step.goal && step.goal !== step.title" class="kit-page__goal">{{ step.goal }}</p>
          <p class="kit-page__meta">
            {{ formatMinutes(step.minutes) }}
            <template v-if="step.lineCount"> · {{ step.lineCount }} items</template>
            <template v-if="step.tools.length"> · {{ step.tools.join(', ') }}</template>
          </p>
          <button
            type="button"
            class="kit-page__depth"
            :aria-expanded="depthId === step.id"
            @click="toggle(step.id)"
          >
            {{ depthId === step.id ? 'Summary' : 'In depth' }}
          </button>
        </div>
        <OutputExample v-if="step.example" :example="step.example" />
        <div v-if="depthId === step.id" class="story-brief">
          <p v-if="storyStatus === 'loading'" class="story-brief__note" role="status">Looking up this story…</p>
          <p v-else-if="storyStatus === 'empty'" class="story-brief__note">Couldn't find other pages for this headline.</p>
          <ul v-else-if="briefView.fresh.length" class="story-brief__list">
            <li v-for="(line, index) in briefView.fresh" :key="`${line.field}-${index}`" class="story-brief__line">
              <p class="story-brief__field">{{ fieldLabel(line.field) }}</p>
              <p class="story-brief__text">{{ line.sentence || line.text }}</p>
              <ArticleLink :href="line.url" label="Source" />
            </li>
          </ul>
          <div v-else-if="briefView.repeated" class="story-brief__repeat">
            <p class="story-brief__note">These pages repeat the facts already in this step.</p>
            <p class="story-brief__sources">
              <ArticleLink v-for="url in briefView.sources" :key="url" :href="url" label="Source" />
            </p>
          </div>
        </div>
        <KitList
          v-if="depthId === step.id"
          :lines="step.lines"
          :from-action="step.fromAction"
          :storage-key="`${planId}:${step.id}:${path}`"
          empty-text="No checklist for this step."
          expanded
        />
      </li>
    </ol>
    </div>
  </div>
</template>
