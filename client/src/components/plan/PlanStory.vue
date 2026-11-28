<script setup>
import { computed, ref, watch } from 'vue';
import { catalogExplain } from '../../composables/catalogExplain.js';
import {
  phaseLabel,
  storyTools,
  weekDetail,
  weekOutputSamples,
  weekRailLabel,
} from '../../composables/usePlanStory.js';

const props = defineProps({
  plan: { type: Object, default: null },
});

const activeWeek = ref(null);

const weeks = computed(() => [...(props.plan?.weeks || [])]
  .filter((week) => week && week.weekNo != null)
  .sort((a, b) => a.weekNo - b.weekNo));

const tools = computed(() => storyTools(props.plan));
const newsUrl = computed(() => String(props.plan?.newsUrl || '').trim());
const newsTitle = computed(() => String(props.plan?.newsTitle || '').trim());

const lineById = computed(() => {
  const map = new Map();
  for (const line of props.plan?.lines || []) {
    if (line?.id) map.set(line.id, line);
  }
  return map;
});

const nodes = computed(() => weeks.value.map((week, i) => {
  const prev = i > 0 ? weeks.value[i - 1] : null;
  const detail = weekDetail(week, weeks.value, lineById.value);
  const explain = catalogExplain(week.toolId, {
    url: detail.toolUrl,
    blurb: detail.toolBlurb,
  }, {
    newsUrl: newsUrl.value,
    newsTitle: newsTitle.value,
  });
  return {
    week,
    rail: weekRailLabel(week, prev) || phaseLabel(week.phase) || '',
    detail: {
      ...detail,
      toolUrl: explain.url,
      toolBlurb: explain.blurb,
      opensNews: explain.opensNews,
    },
    samples: weekOutputSamples(week),
    effort: effortLine(week),
    last: i === weeks.value.length - 1,
  };
}));

const selected = computed(() => nodes.value.find((node) => node.week.weekNo === activeWeek.value) || null);

function effortLine(week) {
  const parts = [];
  const sittings = Number(week?.sittings);
  if (sittings > 0) parts.push(`${sittings} sitting${sittings === 1 ? '' : 's'}`);
  const hours = Number(week?.baseHours);
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

function selectWeek(weekNo) {
  activeWeek.value = weekNo;
}

function toolOn(tool) {
  const week = selected.value?.week;
  if (!week || !tool) return false;
  if (week.toolId && tool.id === week.toolId) return true;
  return Boolean(week.toolName) && tool.name === week.toolName;
}

watch(weeks, (list) => {
  if (!list.some((week) => week.weekNo === activeWeek.value)) {
    activeWeek.value = null;
  }
});
</script>

<template>
  <section v-if="weeks.length" class="plan-story" aria-label="How this plan finishes">
    <div class="plan-story__head">
      <h2>How this plan finishes</h2>
    </div>

    <div class="plan-story__layout">
      <div
        id="plan-story-detail"
        class="plan-story__detail"
        :class="{ 'is-empty': !selected }"
        aria-live="polite"
      >
        <p v-if="!selected" class="plan-story__prompt">Select an item to get more details.</p>
        <article v-else class="plan-story__read">
          <p class="plan-story__kicker">Week {{ selected.week.weekNo }} · {{ selected.detail.kicker }}</p>
          <h3>{{ selected.detail.title }}</h3>
          <p v-if="selected.effort" class="plan-story__effort">{{ selected.effort }}</p>
          <div v-if="selected.detail.tasks.length" class="plan-story__block">
            <h4>What you do</h4>
            <ul class="plan-story__tasks">
              <li v-for="(task, ti) in selected.detail.tasks" :key="ti">{{ task }}</li>
            </ul>
          </div>
          <p v-else-if="selected.detail.body" class="plan-story__body">{{ selected.detail.body }}</p>
          <p v-if="selected.detail.toolName" class="plan-story__tool">
            <a
              v-if="selected.detail.toolUrl"
              :href="selected.detail.toolUrl"
              target="_blank"
              rel="noopener noreferrer"
              :title="selected.detail.opensNews ? (newsTitle || 'Open source news') : selected.detail.toolName"
            >{{ selected.detail.toolName }}</a>
            <template v-else>{{ selected.detail.toolName }}</template>
          </p>
          <p v-if="selected.detail.toolBlurb" class="plan-story__blurb">{{ selected.detail.toolBlurb }}</p>
          <p v-if="selected.detail.metric" class="plan-story__metric">
            Done when: {{ selected.detail.metric }}.
          </p>
          <div v-if="selected.samples.length" class="plan-story__samples">
            <h4>Output samples</h4>
            <figure v-for="sample in selected.samples" :key="sample.label" class="plan-story__sample">
              <figcaption>{{ sample.label }}</figcaption>
              <blockquote>{{ sample.text }}</blockquote>
            </figure>
          </div>
        </article>
      </div>

      <div class="plan-story__rail">
        <ol class="plan-story__tree" aria-label="Week path">
          <li
            v-for="node in nodes"
            :key="node.week.weekNo"
            class="plan-story__node is-lit"
            :class="{
              'is-active': node.week.weekNo === activeWeek,
              'is-last': node.last,
            }"
          >
            <button
              type="button"
              class="plan-story__branch"
              :aria-expanded="node.week.weekNo === activeWeek"
              :aria-controls="node.week.weekNo === activeWeek ? 'plan-story-detail' : undefined"
              :aria-current="node.week.weekNo === activeWeek ? 'step' : undefined"
              :aria-label="`Week ${node.week.weekNo}: ${node.week.goal || 'Details'}`"
              @click="selectWeek(node.week.weekNo)"
            >
              <span class="plan-story__dot" aria-hidden="true">{{ node.week.weekNo }}</span>
              <span class="plan-story__branch-copy">
                <span class="plan-story__branch-week">Week {{ node.week.weekNo }}</span>
                <span v-if="node.rail" class="plan-story__week-label">{{ node.rail }}</span>
              </span>
            </button>
          </li>
        </ol>

        <ul v-if="tools.length" class="plan-story__tools" aria-label="Tools in this plan">
          <li
            v-for="tool in tools"
            :key="tool.id"
            class="plan-story__chip"
            :class="{ 'is-on': toolOn(tool) }"
          >
            {{ tool.name }}
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
