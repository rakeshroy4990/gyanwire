/** Speakable captions and GIF-style frame timing for the plan stage. */

export const WORDS_PER_BEAT = 12;
export const BEAT_MS = 2200;
const MOUTH_CYCLE_MS = 160;
const BLINK_CYCLE_MS = 3200;

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

/**
 * Split source lines into captions of about 12 words.
 * A short hook stays one beat. Blank lines are dropped.
 */
export function captionBeats(lines) {
  const source = Array.isArray(lines) ? lines : [];
  const beats = [];
  source.forEach((line) => {
    const words = clean(line).split(' ').filter(Boolean);
    if (!words.length) return;
    const chunks = [];
    for (let i = 0; i < words.length; i += WORDS_PER_BEAT) {
      chunks.push(words.slice(i, i + WORDS_PER_BEAT));
    }
    // A leftover of one or two words reads as a fragment, so it stays with the previous caption.
    if (chunks.length > 1 && chunks[chunks.length - 1].length < 4) {
      const tail = chunks.pop();
      chunks[chunks.length - 1] = chunks[chunks.length - 1].concat(tail);
    }
    chunks.forEach((chunk) => beats.push(chunk.join(' ')));
  });
  return beats;
}

/** Demo lines win. Story sentences fill in only when the short has no hook yet. */
export function spokenLines(primary, fallback) {
  const main = (Array.isArray(primary) ? primary : []).map(clean).filter(Boolean);
  if (main.length) return main;
  return (Array.isArray(fallback) ? fallback : []).map(clean).filter(Boolean);
}

/** Beat index after `elapsedMs`, looping over `count` captions. */
export function beatIndexAt(elapsedMs, count, beatMs = BEAT_MS) {
  const total = Number(count) || 0;
  if (total <= 1) return 0;
  const steps = Math.floor(Math.max(0, Number(elapsedMs) || 0) / beatMs);
  return steps % total;
}

/** Mouth openness 0..1. A paused frame keeps the mouth closed. */
export function mouthOpen(timeMs, playing) {
  if (!playing) return 0;
  const phase = (Math.max(0, Number(timeMs) || 0) % MOUTH_CYCLE_MS) / MOUTH_CYCLE_MS;
  return phase < 0.5 ? phase * 2 : (1 - phase) * 2;
}

/** A short blink inside each 3.2s loop. A still frame keeps the eyes open. */
export function eyesClosed(timeMs, playing) {
  if (!playing) return false;
  const phase = Math.max(0, Number(timeMs) || 0) % BLINK_CYCLE_MS;
  return phase > 2920 && phase < 3080;
}

/** Slight head bob in pixels while the loop is playing. */
export function headBob(timeMs, playing) {
  if (!playing) return 0;
  return Math.sin((Math.max(0, Number(timeMs) || 0) / 280)) * 3;
}

/** Prefer an English voice the browser can speak with. */
export function pickVoice(voices) {
  const list = (Array.isArray(voices) ? voices : []).filter((voice) => voice && voice.lang);
  const english = list.filter((voice) => /^en/i.test(String(voice.lang)));
  const pool = english.length ? english : list;
  if (!pool.length) return null;
  const named = pool.find((voice) => /samantha|google uk english female|google us english|daniel/i.test(voice.name || ''));
  return named || pool.find((voice) => voice.localService) || pool[0];
}
