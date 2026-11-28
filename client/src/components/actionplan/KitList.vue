<script setup>
import { computed, ref } from 'vue';
import { useClipboard, useStorage } from '@vueuse/core';
import { Check, ClipboardCopy, ExternalLink, Image, ListOrdered, Mic, Newspaper, Play } from '@lucide/vue';
import { actionCue, foldRepeatedNews, parseMicroStep, shortenUrls, summaryReveal } from '../../utils/microStepKit.js';

const props = defineProps({
  lines: { type: Array, default: () => [] },
  /** localStorage key for ticked rows; UI state only. */
  storageKey: { type: String, default: '' },
  fromAction: { type: Boolean, default: false },
  /** Full page shows every line. The side kit clamps long lines. */
  expanded: { type: Boolean, default: false },
  emptyText: { type: String, default: 'No checklist for this step. Use the goal and tools above.' },
});

const ICONS = { paste: ClipboardCopy, speak: Mic, outline: ListOrdered, story: Newspaper, claims: Newspaper, thumbText: Image, thumbBrief: Image, do: Play };

const folded = computed(() => foldRepeatedNews(props.lines
  .map((line, i) => parseMicroStep(line, i))
  .filter(Boolean)
  .map((item) => {
      const full = item.fullBody || item.body || '';
      const cue = item.kind === 'do' ? actionCue(item.raw) : { url: '' };
      return {
        ...item,
        full,
        display: shortenUrls(full),
        reveal: item.kind === 'story' ? summaryReveal(full) : null,
        url: cue.url,
        icon: ICONS[item.kind] || Play,
        long: full.length > 140,
      };
  })));

const claims = computed(() => folded.value.find((row) => row.kind === 'claims') || null);
const rows = computed(() => folded.value.filter((row) => row.kind !== 'claims'));

const ticked = useStorage(computed(() => `gw-kit:${props.storageKey || 'none'}`), {});
const open = ref({});
const copiedId = ref('');
const { copy, isSupported } = useClipboard({ legacy: true });

function toggle(id) {
  ticked.value = { ...ticked.value, [id]: !ticked.value[id] };
}

async function onCopy(row) {
  await copy(row.copyText || row.full);
  copiedId.value = row.id;
  setTimeout(() => {
    if (copiedId.value === row.id) copiedId.value = '';
  }, 1600);
}
</script>

<template>
  <div class="kit-list">
    <p v-if="fromAction" class="kit__note">Checklist from the step instructions.</p>
    <section v-if="claims" class="kit__facts">
      <p class="kit__label">
        <Newspaper class="ui-icon" aria-hidden="true" />
        <span>From the article</span>
      </p>
      <ul class="kit__claims">
        <li v-for="(claim, index) in claims.claims" :key="index">{{ claim }}</li>
      </ul>
    </section>
    <p v-if="!rows.length && !claims" class="kit__empty">{{ emptyText }}</p>
    <ol v-else class="kit__list">
      <li
        v-for="(row, i) in rows"
        :key="row.id"
        class="kit__row"
        :class="[`kit__row--${row.kind}`, { 'is-ticked': ticked[row.id] }]"
      >
        <button
          type="button"
          class="kit__tick"
          :aria-pressed="!!ticked[row.id]"
          :aria-label="`Item ${i + 1} ${ticked[row.id] ? 'done' : 'not done'}`"
          @click="toggle(row.id)"
        >
          <Check v-if="ticked[row.id]" class="ui-icon" aria-hidden="true" />
          <template v-else>{{ i + 1 }}</template>
        </button>

        <div class="kit__main">
          <p class="kit__label">
            <component :is="row.icon" class="ui-icon" aria-hidden="true" />
            <span>{{ row.kind === 'do' && row.label === 'Do' ? 'Do' : row.label }}</span>
            <span v-if="row.kind === 'speak'" class="kit__pill">{{ row.range }}</span>
          </p>

          <ol v-if="row.kind === 'outline' && row.chapters?.length" class="kit__chapters">
            <li v-for="ch in row.chapters" :key="ch.n"><span>{{ ch.n }}</span>{{ ch.title }}</li>
          </ol>
          <p v-else-if="row.reveal" class="kit__body">{{ expanded || open[row.id] ? row.reveal.full : row.reveal.preview }} <button
            v-if="!expanded && row.reveal.restricted"
            type="button"
            class="kit__dots"
            :aria-expanded="!!open[row.id]"
            :aria-label="open[row.id] ? 'Show the shorter summary' : 'Read the entire summary'"
            @click="open = { ...open, [row.id]: !open[row.id] }"
          >{{ open[row.id] ? 'less' : '...' }}</button></p>
          <p
            v-else
            class="kit__body"
            :class="{ 'is-clamped': !expanded && row.long && !open[row.id] }"
          >{{ row.display }}</p>
          <button
            v-if="!row.reveal && !expanded && row.long && row.kind !== 'outline'"
            type="button"
            class="kit__more"
            :aria-expanded="!!open[row.id]"
            :aria-label="open[row.id] ? 'Show the shorter summary' : 'Read the entire summary'"
            @click="open = { ...open, [row.id]: !open[row.id] }"
          >
            {{ open[row.id] ? 'less' : '...' }}
          </button>
        </div>

        <div class="kit__ctl">
          <button
            v-if="row.copyable && isSupported !== false && row.kind !== 'do'"
            type="button"
            class="kit__btn"
            :aria-label="`Copy ${row.label}`"
            @click="onCopy(row)"
          >
            <Check v-if="copiedId === row.id" class="ui-icon" aria-hidden="true" />
            <ClipboardCopy v-else class="ui-icon" aria-hidden="true" />
            <span>{{ copiedId === row.id ? 'Copied' : 'Copy' }}</span>
          </button>
          <a
            v-else-if="row.url"
            class="kit__btn"
            :href="row.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink class="ui-icon" aria-hidden="true" />
            <span>Open</span>
          </a>
        </div>
      </li>
    </ol>
  </div>
</template>
