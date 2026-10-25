<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  BEAT_MS,
  beatIndexAt,
  captionBeats,
  eyesClosed,
  headBob,
  mouthOpen,
  pickVoice,
} from '../../utils/talkingStage.js';

const props = defineProps({
  lines: { type: Array, default: () => [] },
  title: { type: String, default: '' },
  /** Vertical short draws a person. Other formats flip one card. */
  spoken: { type: Boolean, default: true },
});

const beats = computed(() => captionBeats(props.lines));
const index = ref(0);
const playing = ref(true);
const reduced = ref(false);
const canvasRef = ref(null);

const caption = computed(() => beats.value[index.value] || '');
const stageLabel = computed(() => props.title || (props.spoken ? 'Spoken short' : 'Idea card'));

let raf = 0;
let last = 0;
let elapsed = 0;
let motionQuery;
let generation = 0;
let voiced = false;
let utterance = null;

function synth() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  if (typeof SpeechSynthesisUtterance === 'undefined') return null;
  return window.speechSynthesis;
}

function silence() {
  generation += 1;
  utterance = null;
  const speaker = synth();
  if (!speaker) return;
  speaker.cancel();
  speaker.resume();
}

function speakLine() {
  silence();
  const token = generation;
  const text = beats.value[index.value];
  const speaker = synth();
  if (!text || !playing.value || reduced.value || !speaker) {
    voiced = false;
    return;
  }
  window.setTimeout(() => {
    if (token !== generation || !playing.value) return;
    const line = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(speaker.getVoices());
    if (voice) {
      line.voice = voice;
      line.lang = voice.lang;
    } else {
      line.lang = 'en-US';
    }
    line.rate = 1;
    line.onend = () => {
      if (token !== generation || !playing.value) return;
      const count = beats.value.length;
      if (count > 1) {
        index.value = (index.value + 1) % count;
        elapsed = index.value * BEAT_MS;
      }
      speakLine();
    };
    line.onerror = (event) => {
      const reason = event?.error || '';
      if (reason === 'interrupted' || reason === 'canceled') return;
      voiced = false;
      if (reason === 'not-allowed') playing.value = false;
    };
    utterance = line;
    voiced = true;
    speaker.resume();
    speaker.speak(line);
  }, 40);
}

function go(next) {
  const count = beats.value.length;
  if (!count) return;
  const i = ((next % count) + count) % count;
  index.value = i;
  elapsed = i * BEAT_MS;
  if (playing.value && !reduced.value) speakLine();
  else silence();
  if (props.spoken) paint(elapsed);
}

function toggle() {
  if (reduced.value) return;
  playing.value = !playing.value;
  last = 0;
  if (playing.value) speakLine();
  else silence();
  if (props.spoken) paint(elapsed);
}

function paint(timeMs) {
  const canvas = canvasRef.value;
  if (!canvas || !props.spoken) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const moving = playing.value && !reduced.value;
  drawPerson(ctx, canvas.width, canvas.height, {
    mouth: mouthOpen(timeMs, moving),
    blink: eyesClosed(timeMs, moving),
    bob: headBob(timeMs, moving),
  });
}

function tick(now) {
  if (!last) last = now;
  const delta = now - last;
  last = now;
  if (playing.value && !reduced.value && !voiced && beats.value.length > 1) {
    elapsed += delta;
    const next = beatIndexAt(elapsed, beats.value.length);
    if (next !== index.value) index.value = next;
  }
  if (props.spoken) paint(elapsed);
  raf = window.requestAnimationFrame(tick);
}

function stop() {
  if (raf) window.cancelAnimationFrame(raf);
  raf = 0;
  last = 0;
}

function start() {
  stop();
  if (reduced.value) {
    playing.value = false;
    silence();
    paint(0);
    return;
  }
  playing.value = true;
  if (props.spoken) paint(elapsed);
  speakLine();
  raf = window.requestAnimationFrame(tick);
}

function onMotion() {
  reduced.value = !!motionQuery?.matches;
  start();
}

onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  reduced.value = motionQuery.matches;
  if (reduced.value) playing.value = false;
  motionQuery.addEventListener?.('change', onMotion);
  synth()?.addEventListener?.('voiceschanged', onVoices);
  start();
});

onBeforeUnmount(() => {
  silence();
  stop();
  motionQuery?.removeEventListener?.('change', onMotion);
  synth()?.removeEventListener?.('voiceschanged', onVoices);
});

function onVoices() {
  if (!playing.value || reduced.value) return;
  const speaker = synth();
  if (speaker && !speaker.speaking && !speaker.pending) speakLine();
}

watch(beats, () => {
  elapsed = 0;
  index.value = 0;
  if (props.spoken) paint(0);
  if (playing.value && !reduced.value) speakLine();
  else silence();
});

function drawPerson(ctx, w, h, { mouth, blink, bob }) {
  const cx = w / 2;
  const r = w * 0.16;
  const headY = h * 0.36 + bob;

  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1c4638');
  bg.addColorStop(0.55, '#143028');
  bg.addColorStop(1, '#0c1915');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#12795a';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.7, w * 0.38, h * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e7c7ad';
  ctx.fillRect(cx - r * 0.22, headY + r * 0.82, r * 0.44, r * 0.55);

  ctx.fillStyle = '#f0d2bb';
  ctx.beginPath();
  ctx.arc(cx, headY, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, headY, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#241f1c';
  ctx.fillRect(cx - r, headY - r, r * 2, r * 0.62);
  ctx.restore();

  const eyeY = headY + r * 0.08;
  const eyeDx = r * 0.34;
  ctx.strokeStyle = '#2a2420';
  ctx.fillStyle = '#2a2420';
  ctx.lineWidth = Math.max(3, r * 0.06);
  ctx.lineCap = 'round';
  if (blink) {
    ctx.beginPath();
    ctx.moveTo(cx - eyeDx - r * 0.14, eyeY);
    ctx.lineTo(cx - eyeDx + r * 0.14, eyeY);
    ctx.moveTo(cx + eyeDx - r * 0.14, eyeY);
    ctx.lineTo(cx + eyeDx + r * 0.14, eyeY);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx - eyeDx, eyeY, r * 0.09, r * 0.11, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + eyeDx, eyeY, r * 0.09, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const mouthY = headY + r * 0.48;
  const open = r * (0.05 + mouth * 0.28);
  ctx.fillStyle = '#7a403c';
  ctx.beginPath();
  ctx.ellipse(cx, mouthY, r * 0.22, open, 0, 0, Math.PI * 2);
  ctx.fill();
}
</script>

<template>
  <figure
    v-if="beats.length"
    class="talk-stage"
    :class="{ 'talk-stage--card': !spoken, 'is-paused': !playing || reduced }"
    :aria-label="stageLabel"
  >
    <canvas
      v-if="spoken"
      ref="canvasRef"
      class="talk-stage__canvas"
      width="540"
      height="960"
      aria-hidden="true"
    />
    <p class="talk-stage__caption" aria-live="polite">{{ caption }}</p>
    <div class="talk-stage__bar">
      <button
        v-if="!reduced"
        type="button"
        class="talk-stage__play"
        :aria-pressed="playing"
        @click="toggle"
      >
        {{ playing ? 'Pause' : 'Play' }}
      </button>
      <div class="talk-stage__dots" role="tablist" aria-label="Lines">
        <button
          v-for="(beat, i) in beats"
          :key="i"
          type="button"
          class="talk-stage__dot"
          role="tab"
          :aria-selected="index === i"
          :aria-label="`Line ${i + 1}`"
          :class="{ 'is-active': index === i }"
          @click="go(i)"
        />
      </div>
    </div>
  </figure>
</template>
