import { describe, expect, it } from 'vitest';
import {
  checklistFor,
  fileChips,
  formatMinutes,
  inputSources,
  neighbours,
  outputExample,
  planSummary,
  siteBrief,
  splitAction,
  tierBadge,
  timeTicks,
  timeline,
  toolsFor,
} from '../planView.js';

const steps = [
  { id: 's1', order: 1, title: 'Facts', startMin: 0, durationMin: 30, paidDurationMin: 20, output: 'facts.md', done: true },
  { id: 's2', order: 2, title: 'Script', startMin: 30, durationMin: 45, paidDurationMin: 20, input: 'facts.md (from s1)', output: 'script.md' },
  { id: 's3', order: 3, title: 'Voice', startMin: 75, durationMin: 20, input: 'script.md (from s2)', output: 'voiceover.wav' },
  { id: 's4', order: 4, title: 'Cards', startMin: 75, durationMin: 30, paidDurationMin: 10, input: 'script.md (from s2)', output: 'cards/' },
  { id: 's5', order: 5, title: 'Edit', startMin: 105, durationMin: 60, input: 'voiceover.wav + cards/ (from s3, s4)', output: 'short.mp4' },
];

describe('planView', () => {
  it('formats minutes', () => {
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(120)).toBe('2h');
    expect(formatMinutes(135)).toBe('2h 15m');
  });

  it('parses file chips and source links', () => {
    expect(fileChips('voiceover.wav + cards/ (from s3, s4)')).toEqual(['voiceover.wav', 'cards/']);
    expect(inputSources(steps[4], steps)).toEqual(['s3', 's4']);
    expect(inputSources(steps[0], steps)).toEqual([]);
  });

  it('links by file name when there is no "(from …)"', () => {
    const yt = [
      { id: 'a', output: 'outline.md + description.md' },
      { id: 'b', input: 'outline.md + description.md', output: 'script.md' },
      { id: 'c', input: 'script.md', output: 'raw.mkv' },
    ];
    expect(inputSources(yt[1], yt)).toEqual(['a']);
    expect(inputSources(yt[2], yt)).toEqual(['b']);
  });

  it('lays out the open-source timeline from startMin', () => {
    const t = timeline(steps, 'open_source');
    expect(t.total).toBe(165);
    expect(t.rows[3].start).toBe(75);
    expect(t.rows[1].current).toBe(true);
    expect(t.rows[0].done).toBe(true);
    expect(t.links).toContainEqual({ from: 's3', to: 's5' });
    expect(t.rows[4].x).toBeCloseTo((105 / 165) * 100);
  });

  it('schedules the paid timeline after source steps', () => {
    const t = timeline(steps, 'paid');
    expect(t.rows[1].start).toBe(20);
    expect(t.rows[2].start).toBe(40);
    expect(t.rows[3].start).toBe(40);
    expect(t.rows[4].start).toBe(60);
    expect(t.total).toBe(120);
  });

  it('builds ticks within six labels', () => {
    const ticks = timeTicks(240);
    expect(ticks.length).toBeLessThanOrEqual(6);
    expect(ticks[0].label).toBe('0m');
  });

  it('summarises a plan', () => {
    const s = planSummary({
      label: 'Quick short',
      angle: { oneLine: 'Explain it', forWhom: 'Lab owners', whyNow: 'March', test: '100 views in 48 h' },
      pathTotals: { openSourceMinutes: 200, paidMinutes: 120, gainPct: 40 },
      newsBrief: { headline: 'Source headline', publisherUrl: 'https://news.example/a' },
      steps,
    });
    expect(s.title).toBe('Explain it');
    expect(s.paidShare).toBe(60);
    expect(s.done).toBe(1);
    expect(s.pct).toBe(20);
    expect(s.story).toBe('Source headline');
    expect(s.storyUrl).toBe('https://news.example/a');
  });

  it('falls back to top-level newsUrl for the article link', () => {
    const s = planSummary({
      newsUrl: 'https://news.example/fallback',
      newsTitle: 'Fallback title',
      steps: [],
    });
    expect(s.storyUrl).toBe('https://news.example/fallback');
    expect(s.story).toBe('Fallback title');
  });

  it('falls back to the action text as a checklist', () => {
    const step = { id: 'x', action: 'Open LinkedIn. Paste the hook; add the link.' };
    expect(splitAction(step.action)).toEqual(['Open LinkedIn', 'Paste the hook', 'add the link']);
    const result = checklistFor({ openSource: { microSteps: [] } }, step, 'open_source');
    expect(result.fromAction).toBe(true);
    expect(result.lines).toHaveLength(3);
    expect(checklistFor({ paid: { microSteps: ['A'] } }, step, 'paid').lines).toEqual(['A']);
  });

  it('picks tools and tier badges', () => {
    const step = { tool: { name: 'CapCut', tier: 'free' }, paidTool: { name: 'Descript', tier: 'paid', priceInrMonth: 1200 } };
    expect(toolsFor(null, step, 'paid')[0].name).toBe('Descript');
    expect(tierBadge({ tier: 'paid', priceInrMonth: 1200 }).label).toBe('Paid ₹1,200/mo');
    expect(tierBadge({ openSource: true }).label).toBe('Open source');
  });

  it('briefs the whole plan onto one page', () => {
    const brief = siteBrief({
      plan: {
        label: 'Quick short',
        angle: { oneLine: 'Explain it', forWhom: 'Lab owners', whyNow: 'The filing date is days away', test: '100 views in 48 h' },
        newsBrief: {
          headline: 'Labs told to file logs',
          publisherUrl: 'https://news.example/labs',
        },
      },
      steps,
      details: {
        s2: {
          goal: 'Turn the facts into a spoken script.',
          openSource: {
            microSteps: ['Hook: open on the date', 'Point 1: who pays'],
            tools: [{ name: 'CapCut', tier: 'free' }],
          },
        },
      },
      path: 'open_source',
      currentId: 's2',
    });
    expect(brief.title).toBe('Explain it');
    expect(brief.story).toBe('Labs told to file logs');
    expect(brief.storyUrl).toBe('https://news.example/labs');
    expect(brief.done).toBe(1);
    expect(brief.total).toBe(5);
    expect(brief.remainingMin).toBe(155);
    expect(brief.digest).toContain('Explain it');
    expect(brief.digest).toContain('1 of 5');
    expect(brief.steps).toHaveLength(5);
    const current = brief.steps.find((s) => s.current);
    expect(current.id).toBe('s2');
    expect(current.goal).toBe('Turn the facts into a spoken script.');
    expect(current.lineCount).toBe(2);
    expect(current.tools).toEqual(['CapCut']);
    expect(brief.steps[1].example.kind).toBe('doc');
    expect(brief.steps[1].example.name).toBe('script.md');
    expect(brief.steps[1].example.lines.map((l) => l.text)).toContain('open on the date');
    expect(current.lines).toEqual(['Hook: open on the date', 'Point 1: who pays']);
    expect(brief.steps[0].goal).toBe('Facts');
    expect(brief.steps[0].lineCount).toBe(0);
  });

  it('draws an example of each step output', () => {
    const facts = outputExample(
      { output: 'facts.md (3 lines, each with source link)', title: 'Pick 3 facts' },
      null,
      ['Confirm or copy these facts: Labs must file by 1 November; A missed date can pause testing.'],
    );
    expect(facts.kind).toBe('doc');
    expect(facts.name).toBe('facts.md');
    expect(facts.lines.map((l) => l.text)).toEqual([
      'Labs must file by 1 November',
      'A missed date can pause testing',
    ]);

    const voice = outputExample({ output: 'voiceover.wav (≈45 s)', title: 'Record voice-over' }, null, [
      '[0:00-0:03] Hook — say exactly: The date is already published.',
    ]);
    expect(voice.kind).toBe('audio');
    expect(voice.duration).toBe('45s');
    expect(voice.lines[0].text).toContain('already published');

    const cards = outputExample(
      { output: 'cards/ (4 images or editor clips)' },
      { sampleLines: ['The date is published', 'Who pays', 'What to file'] },
      [],
    );
    expect(cards.kind).toBe('cards');
    expect(cards.cards).toEqual(['The date is published', 'Who pays', 'What to file']);

    const video = outputExample(
      { output: 'short_final.mp4' },
      { sampleTitle: 'File the logs', sampleLines: ['The date is published'] },
      [],
    );
    expect(video.kind).toBe('video');
    expect(video.title).toBe('File the logs');
    expect(video.caption).toBe('The date is published');

    const posted = outputExample({ output: 'live link + reminder', title: 'Publish' }, null, []);
    expect(posted.kind).toBe('links');
    expect(posted.extras).toContain('reminder');

    const cut = outputExample({ output: 'export.mp4, captions.md' }, null, []);
    expect(cut.kind).toBe('video');
    expect(cut.extras).toContain('doc');
  });

  it('finds neighbours', () => {
    const n = neighbours(steps, 's2');
    expect(n.prev.id).toBe('s1');
    expect(n.next.id).toBe('s3');
  });
});
