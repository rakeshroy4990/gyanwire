import { describe, expect, it } from 'vitest';
import {
  BEAT_MS,
  beatIndexAt,
  captionBeats,
  eyesClosed,
  headBob,
  mouthOpen,
  pickVoice,
  spokenLines,
} from '../talkingStage.js';

describe('captionBeats', () => {
  it('keeps a short hook as one beat', () => {
    expect(captionBeats(['The round closed'])).toEqual(['The round closed']);
  });

  it('splits a long brief into captions of about 12 words', () => {
    const words = Array.from({ length: 30 }, (_, index) => `w${index + 1}`);
    const beats = captionBeats([words.join(' ')]);
    expect(beats).toHaveLength(3);
    beats.forEach((beat) => {
      expect(beat.split(' ').length).toBeLessThanOrEqual(12);
    });
    expect(beats[0].split(' ')).toHaveLength(12);
    expect(beats[2].split(' ')).toHaveLength(6);
    expect(beats.join(' ')).toBe(words.join(' '));
  });

  it('keeps a one-word tail on the previous caption', () => {
    const words = Array.from({ length: 13 }, (_, index) => `w${index + 1}`);
    expect(captionBeats([words.join(' ')])).toEqual([words.join(' ')]);
  });

  it('keeps each short line as its own beat and drops blanks', () => {
    expect(captionBeats(['Hook line', '   ', 'Second point'])).toEqual([
      'Hook line',
      'Second point',
    ]);
    expect(captionBeats(null)).toEqual([]);
  });
});

describe('spokenLines', () => {
  it('uses the demo lines and falls back to the story only when those are empty', () => {
    expect(spokenLines(['The round closed'], ['Story sentence'])).toEqual(['The round closed']);
    expect(spokenLines(['  '], ['What happened today'])).toEqual(['What happened today']);
    expect(spokenLines([], [])).toEqual([]);
  });
});

describe('pickVoice', () => {
  it('picks an English voice and prefers a named one', () => {
    const chosen = pickVoice([
      { name: 'Amelie', lang: 'fr-FR', localService: true },
      { name: 'Samantha', lang: 'en-US', localService: true },
      { name: 'Alex', lang: 'en-US', localService: true },
    ]);
    expect(chosen.name).toBe('Samantha');
    expect(pickVoice([{ name: 'Alex', lang: 'en-GB', localService: false }]).name).toBe('Alex');
    expect(pickVoice([])).toBeNull();
  });
});

describe('frame timing', () => {
  it('advances one beat about every 2 seconds and loops', () => {
    expect(beatIndexAt(0, 4)).toBe(0);
    expect(beatIndexAt(BEAT_MS, 4)).toBe(1);
    expect(beatIndexAt(BEAT_MS * 2, 4)).toBe(2);
    expect(beatIndexAt(BEAT_MS * 4, 4)).toBe(0);
    expect(beatIndexAt(BEAT_MS, 1)).toBe(0);
  });

  it('closes the mouth and holds the head on a paused frame', () => {
    expect(mouthOpen(0, true)).toBe(0);
    expect(mouthOpen(80, true)).toBe(1);
    expect(mouthOpen(80, false)).toBe(0);
    expect(headBob(200, false)).toBe(0);
    expect(headBob(200, true)).not.toBe(0);
  });

  it('blinks only while the loop is playing', () => {
    expect(eyesClosed(3000, true)).toBe(true);
    expect(eyesClosed(1000, true)).toBe(false);
    expect(eyesClosed(3000, false)).toBe(false);
  });
});
