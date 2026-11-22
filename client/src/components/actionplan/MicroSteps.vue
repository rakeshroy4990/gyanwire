<script setup>
import { computed, ref } from 'vue';
import { actionCue, buildMicroStepKit, copyText, displayNote, factDuty } from '../../utils/microStepKit.js';

const props = defineProps({
  steps: { type: Array, default: () => [] },
  /** List cards: chips only. Detail: full kit. */
  compact: { type: Boolean, default: false },
});

const kit = computed(() => buildMicroStepKit(props.steps));
const openPaste = ref('');
const openDo = ref('');
const openNote = ref('');
const copiedId = ref('');
const copyStatus = ref('');
let copyTimer = 0;

async function onCopy(item) {
  if (!item?.copyText) return;
  const ok = await copyText(item.copyText);
  if (copyTimer) window.clearTimeout(copyTimer);
  if (!ok) {
    copiedId.value = '';
    copyStatus.value = 'Copy failed — select the text and copy manually.';
    copyTimer = window.setTimeout(() => {
      if (copyStatus.value.startsWith('Copy failed')) copyStatus.value = '';
    }, 2800);
    return;
  }
  copiedId.value = item.id;
  copyStatus.value = `Copied ${item.label || 'text'}`;
  copyTimer = window.setTimeout(() => {
    if (copiedId.value === item.id) copiedId.value = '';
    if (copyStatus.value.startsWith('Copied')) copyStatus.value = '';
  }, 1600);
}

function togglePaste(id) {
  openPaste.value = openPaste.value === id ? '' : id;
}

function toggleDo(id) {
  openDo.value = openDo.value === id ? '' : id;
}

function toggleNote(id) {
  openNote.value = openNote.value === id ? '' : id;
}

function factStamps(item) {
  if (!/facts/i.test(item?.label || '')) return [];
  if (item.parts?.length) return item.parts;
  const body = String(item.body || '').trim();
  return body ? [body] : [];
}

function factCopy(item, part, index) {
  return {
    id: `${item.id}-f${index}`,
    copyText: part,
    label: `fact ${index + 1}`,
  };
}

function isFactList(item) {
  return /facts/i.test(item?.label || '') && factStamps(item).length > 0;
}

function cueFor(item) {
  return actionCue(item?.fullBody || item?.raw || item?.body || '');
}

function hasHiddenLine(item) {
  const full = String(item?.fullBody || item?.body || '').trim();
  return full.length > cueFor(item).verb.length + 1;
}
</script>

<template>
  <p v-if="!steps.length" class="micro-steps micro-steps--empty">No micro-steps for this path yet.</p>

  <!-- Compact: plan list preview — summary only, never bodies -->
  <div v-else-if="compact" class="micro-kit micro-kit--compact" aria-label="Step work kit preview">
    <p class="micro-kit__compact-line">{{ kit.compactSummary }}</p>
    <div v-if="kit.outline?.chapters?.length" class="micro-kit__beads" aria-hidden="true">
      <span
        v-for="ch in kit.outline.chapters.slice(0, 5)"
        :key="ch.n"
        class="micro-kit__bead"
      >{{ ch.n }}</span>
    </div>
  </div>

  <!-- Full kit: paste fields first so creators ship title/description/captions fast -->
  <div v-else class="micro-kit" aria-label="Work kit">
    <p class="sr-only" aria-live="polite">{{ copyStatus }}</p>
    <p v-if="copyStatus.startsWith('Copy failed')" class="micro-kit__copy-error" role="status">
      {{ copyStatus }}
    </p>

    <section v-if="kit.story.length" class="micro-kit__section">
      <header class="micro-kit__head">
        <p class="micro-kit__kicker">What this means</p>
      </header>
      <ol class="micro-kit__points">
        <li v-for="item in kit.story" :key="item.id">
          <p class="micro-kit__paste-label">{{ item.label }}</p>
          <ul v-if="isFactList(item)" class="micro-kit__stamps">
            <li v-for="(part, i) in factStamps(item)" :key="i">
              <span class="micro-kit__stamp">{{ i + 1 }}</span>
              <div class="micro-kit__point">
                <p class="micro-kit__point-mean">{{ part }}</p>
                <p class="micro-kit__point-duty">{{ factDuty(i, factStamps(item).length) }}</p>
              </div>
              <button
                type="button"
                class="micro-kit__copy"
                :class="{ 'is-copied': copiedId === factCopy(item, part, i).id }"
                :aria-label="`Copy fact ${i + 1}: ${part}`"
                @click.stop="onCopy(factCopy(item, part, i))"
              >
                {{ copiedId === factCopy(item, part, i).id ? 'Copied' : 'Copy' }}
              </button>
            </li>
          </ul>
          <template v-else>
            <p class="micro-kit__point-mean">{{ item.body }}</p>
            <p v-if="item.duty" class="micro-kit__point-duty">{{ item.duty }}</p>
          </template>
        </li>
      </ol>
    </section>

    <!-- Paste board: facts show the line and what it adds. Other fields stay a label until Line. -->
    <section v-if="kit.paste.length" class="micro-kit__section">
      <header class="micro-kit__head">
        <p class="micro-kit__kicker">Paste board</p>
      </header>
      <div class="micro-kit__paste-grid">
        <article
          v-for="item in kit.paste"
          :key="item.id"
          class="micro-kit__paste"
          :class="{ 'micro-kit__paste--wide': item.wide }"
        >
          <header class="micro-kit__paste-head">
            <p class="micro-kit__paste-label">{{ item.label }}</p>
            <button
              v-if="!factStamps(item).length"
              type="button"
              class="micro-kit__copy"
              :class="{ 'is-copied': copiedId === item.id }"
              @click.stop="onCopy(item)"
            >
              {{ copiedId === item.id ? 'Copied' : 'Copy' }}
            </button>
            <button
              v-if="!factStamps(item).length && !item.duty && item.body"
              type="button"
              class="micro-kit__more"
              :aria-expanded="openPaste === item.id"
              @click.stop="togglePaste(item.id)"
            >
              {{ openPaste === item.id ? 'Hide' : 'Line' }}
            </button>
          </header>
          <ul v-if="factStamps(item).length" class="micro-kit__stamps">
            <li v-for="(part, i) in factStamps(item)" :key="i">
              <span class="micro-kit__stamp">{{ i + 1 }}</span>
              <div class="micro-kit__point">
                <p class="micro-kit__point-mean">{{ part }}</p>
                <p class="micro-kit__point-duty">{{ factDuty(i, factStamps(item).length) }}</p>
              </div>
              <button
                type="button"
                class="micro-kit__copy"
                :class="{ 'is-copied': copiedId === factCopy(item, part, i).id }"
                :aria-label="`Copy fact ${i + 1}: ${part}`"
                @click.stop="onCopy(factCopy(item, part, i))"
              >
                {{ copiedId === factCopy(item, part, i).id ? 'Copied' : 'Copy' }}
              </button>
            </li>
          </ul>
          <template v-else-if="item.duty">
            <p class="micro-kit__point-mean">{{ item.body }}</p>
            <p class="micro-kit__point-duty">{{ item.duty }}</p>
          </template>
          <p v-else-if="openPaste === item.id" class="micro-kit__line">{{ item.body }}</p>
        </article>
      </div>
    </section>

    <!-- Thumbnail stage -->
    <section v-if="kit.thumbText || kit.thumbBrief" class="micro-kit__section">
      <header class="micro-kit__head">
        <p class="micro-kit__kicker">Thumbnail</p>
        <button
          v-if="kit.thumbText"
          type="button"
          class="micro-kit__copy"
          :class="{ 'is-copied': copiedId === kit.thumbText.id }"
          @click.stop="onCopy(kit.thumbText)"
        >
          {{ copiedId === kit.thumbText.id ? 'Copied' : 'Copy text' }}
        </button>
      </header>
      <div class="micro-kit__thumb">
        <div
          class="micro-kit__thumb-stage"
          role="img"
          :aria-label="kit.thumbText?.body || 'Thumbnail preview'"
        >
          <div class="micro-kit__thumb-face" aria-hidden="true" />
          <p class="micro-kit__thumb-line" aria-hidden="true">
            <span class="micro-kit__thumb-text">{{ kit.thumbText?.body || 'On-image text' }}</span>
          </p>
        </div>
        <button
          v-if="kit.thumbText?.brief || kit.thumbBrief"
          type="button"
          class="micro-kit__more"
          :aria-expanded="openNote === 'thumb'"
          @click.stop="toggleNote('thumb')"
        >
          {{ openNote === 'thumb' ? 'Hide' : 'Line' }}
        </button>
        <p v-if="openNote === 'thumb' && kit.thumbText?.brief" class="micro-kit__line">{{ displayNote(kit.thumbText.brief) }}</p>
        <p v-else-if="openNote === 'thumb' && kit.thumbBrief" class="micro-kit__line">{{ displayNote(kit.thumbBrief.body) }}</p>
      </div>
    </section>

    <!-- Chapter rail -->
    <section v-if="kit.outline?.chapters?.length" class="micro-kit__section">
      <header class="micro-kit__head">
        <p class="micro-kit__kicker">Chapters</p>
        <button
          type="button"
          class="micro-kit__copy"
          :class="{ 'is-copied': copiedId === kit.outline.id }"
          @click.stop="onCopy(kit.outline)"
        >
          {{ copiedId === kit.outline.id ? 'Copied' : 'Copy outline' }}
        </button>
      </header>
      <ol class="micro-kit__chapters">
        <li v-for="ch in kit.outline.chapters" :key="ch.n">
          <span class="micro-kit__chapter-n">{{ ch.n }}</span>
          <span class="micro-kit__chapter-copy">
            <span>{{ ch.title }}</span>
            <span v-if="ch.duty" class="micro-kit__point-duty">{{ ch.duty }}</span>
          </span>
        </li>
      </ol>
      <button
        v-if="kit.outline.note"
        type="button"
        class="micro-kit__more"
        :aria-expanded="openNote === 'outline'"
        @click.stop="toggleNote('outline')"
      >
        {{ openNote === 'outline' ? 'Hide' : 'Line' }}
      </button>
      <p v-if="openNote === 'outline' && kit.outline.note" class="micro-kit__line">{{ displayNote(kit.outline.note) }}</p>
    </section>

    <!-- Spoken blocks -->
    <section v-if="kit.speaks.length" class="micro-kit__section">
      <header class="micro-kit__head">
        <p class="micro-kit__kicker">Say this</p>
      </header>
      <ol class="micro-kit__speak">
        <li v-for="item in kit.speaks" :key="item.id">
          <div class="micro-kit__speak-meta">
            <time class="micro-kit__speak-range">{{ item.range }}</time>
            <button
              type="button"
              class="micro-kit__copy"
              :class="{ 'is-copied': copiedId === item.id }"
              :aria-label="`Copy ${item.range}`"
              @click.stop="onCopy(item)"
            >
              {{ copiedId === item.id ? 'Copied' : 'Copy' }}
            </button>
          </div>
          <p class="micro-kit__point-mean">{{ item.body }}</p>
          <p v-if="item.duty" class="micro-kit__point-duty">{{ item.duty }}</p>
        </li>
      </ol>
    </section>

    <!-- Do next: a verb and a control. The sentence stays behind Line. -->
    <section v-if="kit.dos.length" class="micro-kit__section">
      <header class="micro-kit__head">
        <p class="micro-kit__kicker">Do next</p>
      </header>
      <ol class="micro-kit__dos">
        <li v-for="item in kit.dos" :key="item.id">
          <p class="micro-kit__verb">{{ cueFor(item).verb }}</p>
          <div class="micro-kit__do-actions">
            <a
              v-if="cueFor(item).url"
              class="micro-kit__copy"
              :href="cueFor(item).url"
              target="_blank"
              rel="noopener noreferrer"
            >Open</a>
            <button
              v-if="item.copyable"
              type="button"
              class="micro-kit__copy micro-kit__copy--inline"
              :class="{ 'is-copied': copiedId === item.id }"
              @click.stop="onCopy(item)"
            >
              {{ copiedId === item.id ? 'Copied' : 'Copy' }}
            </button>
            <button
              v-if="hasHiddenLine(item)"
              type="button"
              class="micro-kit__more"
              :aria-expanded="openDo === item.id"
              @click.stop="toggleDo(item.id)"
            >
              {{ openDo === item.id ? 'Hide' : 'Line' }}
            </button>
          </div>
          <p v-if="openDo === item.id" class="micro-kit__line">{{ item.fullBody || item.body }}</p>
        </li>
      </ol>
    </section>
  </div>
</template>
