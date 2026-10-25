<script setup>
import { computed } from 'vue';
import ToolChip from '../actionplan/ToolChip.vue';
import TalkingStage from './TalkingStage.vue';
import {
  DEMO_BUDGETS,
  DEMO_FORMATS,
  buildDemo,
  buildSampleKit,
  withCurrentTool,
} from '../../utils/publishableDemo.js';

const props = defineProps({
  idea: { type: Object, default: null },
  facts: { type: Array, default: () => [] },
  format: { type: String, default: 'short_vertical' },
  budgetMinutes: { type: Number, default: 240 },
  snapshot: { type: Object, default: null },
  compact: { type: Boolean, default: false },
  submitting: { type: Boolean, default: false },
  error: { type: String, default: '' },
});

const emit = defineEmits(['update:format', 'update:budgetMinutes', 'build']);

const frame = computed(() => withCurrentTool(props.snapshot || buildDemo(props.idea, props.format, props.facts)));
const kit = computed(() => (
  frame.value?.tool?.id === 'davinci_resolve' ? buildSampleKit(frame.value) : null
));
const CARD_FORMATS = new Set(['carousel', 'linkedin_post', 'youtube_long']);
const CARD_KINDS = new Set(['slides', 'chapters', 'post']);
const spokenShort = computed(() => {
  const kind = frame.value?.kind;
  const format = frame.value?.format;
  if (CARD_KINDS.has(kind) || CARD_FORMATS.has(format)) return false;
  return true;
});

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadSrt() {
  if (!kit.value) return;
  saveBlob(new Blob([kit.value.srt], { type: 'text/plain' }), kit.value.srtName);
}

function downloadCards() {
  if (!kit.value) return;
  kit.value.cards.forEach((card, index) => {
    window.setTimeout(() => saveBlob(renderCard(card), card.name), index * 150);
  });
}

function renderCard(card) {
  const canvas = document.createElement('canvas');
  canvas.width = card.width;
  canvas.height = card.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#101412';
  ctx.fillRect(0, 0, card.width, card.height);
  ctx.fillStyle = '#eef3ef';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const maxWidth = card.width - 160;
  let size = 72;
  let lines = wrapText(ctx, card.text, maxWidth, size);
  while (size > 40 && (lines.length > 8 || lines.some((line) => ctx.measureText(line).width > maxWidth))) {
    size -= 4;
    lines = wrapText(ctx, card.text, maxWidth, size);
  }
  ctx.font = `700 ${size}px Outfit, system-ui, sans-serif`;
  const lineHeight = Math.round(size * 1.25);
  const blockHeight = lines.length * lineHeight;
  const top = (card.height * 0.42) - (blockHeight / 2);
  lines.forEach((line, index) => {
    ctx.fillText(line, card.width / 2, top + (index * lineHeight));
  });
  const data = canvas.toDataURL('image/png');
  const bytes = Uint8Array.from(atob(data.split(',')[1]), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: 'image/png' });
}

function wrapText(ctx, text, maxWidth, size) {
  ctx.font = `700 ${size}px Outfit, system-ui, sans-serif`;
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  words.forEach((word) => {
    const next = current ? `${current} ${word}` : word;
    if (current && ctx.measureText(next).width > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  });
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}
</script>

<template>
  <section class="publish-demo" :class="{ 'publish-demo--compact': compact }" aria-label="Publishable demo">
    <header class="publish-demo__head">
      <p class="idea-card__label">Demo</p>
      <ToolChip v-if="frame.tool" :tool="frame.tool" />
    </header>

    <TalkingStage
      v-if="frame.lines?.length"
      :lines="frame.lines"
      :title="frame.title"
      :spoken="spokenShort"
    />

    <div v-if="kit" class="publish-demo__kit">
      <div class="publish-demo__downloads">
        <button type="button" class="btn btn--ghost" @click="downloadSrt">Download captions.srt</button>
        <button type="button" class="btn btn--ghost" @click="downloadCards">
          Download {{ kit.cards.length }} title {{ kit.cards.length === 1 ? 'card' : 'cards' }}
        </button>
      </div>
    </div>

    <template v-if="!compact">
      <fieldset class="publish-demo__group">
        <legend>Format</legend>
        <div class="publish-demo__options" role="radiogroup">
          <label v-for="opt in DEMO_FORMATS" :key="opt.id" class="publish-demo__option">
            <input
              type="radio"
              name="demo-format"
              :value="opt.id"
              :checked="format === opt.id"
              @change="emit('update:format', opt.id)"
            />
            {{ opt.label }}
          </label>
        </div>
      </fieldset>

      <fieldset class="publish-demo__group">
        <legend>Time</legend>
        <div class="publish-demo__options">
          <label v-for="opt in DEMO_BUDGETS" :key="opt.value" class="publish-demo__option">
            <input
              type="radio"
              name="demo-budget"
              :value="opt.value"
              :checked="budgetMinutes === opt.value"
              @change="emit('update:budgetMinutes', Number(opt.value))"
            />
            {{ opt.label }}
          </label>
        </div>
      </fieldset>

      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <button
        type="button"
        class="btn btn--primary"
        :disabled="submitting"
        @click="emit('build')"
      >
        {{ submitting ? 'Building…' : 'Build plan' }}
      </button>
    </template>
  </section>
</template>
