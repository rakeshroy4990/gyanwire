import { describe, expect, it } from 'vitest';
import {
  actionCue,
  buildMicroStepKit,
  chapterDuty,
  displayNote,
  factDuty,
  distinctClaims,
  foldRepeatedNews,
  novelBrief,
  sameClaim,
  summaryReveal,
  factParts,
  parseMicroStep,
  pointDuty,
  shortenUrls,
  storyDuty,
} from '../microStepKit.js';

const sampleSteps = [
  'Story summary: Omaxe The Resort unveiled its sample flat during Navratri.',
  'Why it matters: Cultural celebration meets real estate marketing.',
  'Key facts: 500 guests; Sector 7 Lucknow; Garba from Gujarat.',
  'Chapter outline (save outline.md): 1) Hook 2) What happened 3) Why / stakes 4) Live demo 5) Tips + CTA. Put Omaxe in the hook title. Cite https://example.com/a.',
  'Thumbnail 1280×720 — do not invent a new angle: 1280×720, high contrast: face on the left; bold question on the right.',
  'Thumbnail on-image text (exact): "Wait — Omaxe The Resort Unveils Sample?"',
  'Export thumb.png; check readability on a phone.',
  'Title (≤100 characters including hashtag — paste as-is): Why Omaxe just changed #Omaxe',
  'Description WHAT (paste): Omaxe unveiled a sample flat.',
  'Description WHY (paste): Festive marketing pulls buyers in.',
  'Hashtags (append): #Omaxe #NewsExplained',
  'Full description block ≤5000 chars (paste into YouTube): WHAT: ... WHY: ... #Omaxe',
  'Save description.md next to outline.md and thumb.png.',
];

describe('parseMicroStep', () => {
  it('classifies story, paste, thumb, outline, and do', () => {
    expect(parseMicroStep(sampleSteps[0]).kind).toBe('story');
    expect(parseMicroStep(sampleSteps[5]).kind).toBe('thumbText');
    expect(parseMicroStep(sampleSteps[5]).copyText).toBe('Wait — Omaxe The Resort Unveils Sample?');
    expect(parseMicroStep(sampleSteps[7]).kind).toBe('paste');
    expect(parseMicroStep(sampleSteps[7]).label).toBe('Title');
    expect(parseMicroStep(sampleSteps[3]).kind).toBe('outline');
    expect(parseMicroStep(sampleSteps[3]).chapters).toHaveLength(5);
    expect(parseMicroStep(sampleSteps[3]).note).toMatch(/Put Omaxe in the hook title/i);
    expect(parseMicroStep(sampleSteps[3]).note).toMatch(/Cite https:\/\/example\.com\/a/i);
    expect(parseMicroStep(sampleSteps[6]).kind).toBe('do');
  });

  it('keeps youtube_long s1 chapter instructions as outline.note', () => {
    const raw =
      'Chapter outline (save outline.md): 1) Hook 2) What happened 3) Why / stakes 4) Live demo 5) Tips + CTA. Put Omaxe in the hook title. Cite https://news.example.com/rss/articles/long?oc=5.';
    const item = parseMicroStep(raw);
    expect(item.chapters.map((c) => c.title)).toEqual([
      'Hook',
      'What happened',
      'Why / stakes',
      'Live demo',
      'Tips + CTA',
    ]);
    expect(item.note).toContain('Put Omaxe in the hook title');
    expect(item.note).toContain('https://news.example.com/rss/articles/long?oc=5');
  });

  it('parses timed speak blocks', () => {
    const item = parseMicroStep('[0:00–1:00] Intro + raise curiosity — say exactly: Hello Omaxe buyers');
    expect(item.kind).toBe('speak');
    expect(item.range).toBe('0:00–1:00');
    expect(item.copyText).toBe('Hello Omaxe buyers');
  });

  it('classifies platform captions and paste-title wrappers as paste', () => {
    expect(parseMicroStep('YouTube caption: Watch Omaxe unveil the sample #Shorts').kind).toBe('paste');
    expect(parseMicroStep('YouTube caption: Watch Omaxe unveil the sample #Shorts').label).toBe('YT caption');
    expect(parseMicroStep('Instagram caption: Sample flat drop in Lucknow').label).toBe('IG caption');
    expect(parseMicroStep('LinkedIn caption: Why festive launches convert.').label).toBe('LI caption');
    expect(parseMicroStep('Paste title exactly: Why Omaxe just changed #Omaxe').kind).toBe('paste');
    expect(parseMicroStep('Paste title exactly: Why Omaxe just changed #Omaxe').label).toBe('Title');
    expect(parseMicroStep('Paste description exactly from description.md: WHAT: ... WHY: ...').kind).toBe('paste');
    expect(parseMicroStep('Paste description exactly from description.md: WHAT: ... WHY: ...').label).toBe('Full description');
    expect(parseMicroStep('Paste full description as-is: Full block text here').kind).toBe('paste');
    expect(parseMicroStep('Use this title unless the AI shortens under 100 chars: Why Omaxe #Omaxe').kind).toBe('paste');
    expect(parseMicroStep('Use this title unless the AI shortens under 100 chars: Why Omaxe #Omaxe').label).toBe('Title');
    const paidCaption = parseMicroStep('Keep YouTube as Watch Omaxe unveil the sample #Shorts unless the edit is clearer.');
    expect(paidCaption.kind).toBe('paste');
    expect(paidCaption.label).toBe('YT caption');
    expect(paidCaption.copyText).toBe('Watch Omaxe unveil the sample #Shorts');
  });

  it('labels Description WHAT NOT as AVOID not WHAT', () => {
    const item = parseMicroStep('Description WHAT NOT TO DO (paste): Do not invent guest counts.');
    expect(item.kind).toBe('paste');
    expect(item.label).toBe('AVOID');
  });

  it('does not split aspect ratios or mm:ss as labels', () => {
    expect(parseMicroStep('New 9:16 project, 1080×1920, 30 fps.').kind).toBe('do');
    expect(parseMicroStep('New 9:16 project, 1080×1920, 30 fps.').label).toBe('Do');
    expect(parseMicroStep('Add [mm:ss] chapter markers; cut fluff; verify product claims.').kind).toBe('do');
    expect(parseMicroStep('Add [mm:ss] chapter markers; cut fluff; verify product claims.').label).toBe('Do');
  });

  it('extracts on-image text from paid-style thumbnail lines', () => {
    const item = parseMicroStep(
      'Thumbnail: Face left, high contrast Text on image: "Wait — Omaxe?" — export thumb.png in Canva.',
    );
    expect(item.kind).toBe('thumbText');
    expect(item.copyText).toBe('Wait — Omaxe?');
    expect(item.brief).toMatch(/Face left/i);
  });

  it('keeps publish studio lines as do, not paste', () => {
    expect(parseMicroStep('YouTube Studio: vertical ≤60 s, title Why Omaxe + #Shorts, not made for kids, schedule.').kind).toBe('do');
    expect(parseMicroStep('Instagram Reel: cover = hook card; paste the IG caption.').kind).toBe('do');
  });

  it('promotes fact lines to paste for quick copy', () => {
    const a = parseMicroStep('Confirm or copy these facts: 500 guests; Sector 7; Garba.');
    expect(a.kind).toBe('paste');
    expect(a.label).toBe('Facts');
    const b = parseMicroStep('Prefer these grounded lines: 500 guests; Sector 7.');
    expect(b.kind).toBe('paste');
    expect(b.label).toBe('Facts');
  });

  it('strips CTA word-count notes from copy text', () => {
    const item = parseMicroStep('CTA: Follow for the full walkthrough. Count words (90–130).');
    expect(item.kind).toBe('paste');
    expect(item.copyText).toBe('Follow for the full walkthrough');
    expect(item.body).toBe('Follow for the full walkthrough');
  });
});

describe('buildMicroStepKit', () => {
  it('groups a youtube step-1 wall into a kit', () => {
    const kit = buildMicroStepKit(sampleSteps);
    expect(kit.hasKit).toBe(true);
    expect(kit.story).toHaveLength(3);
    expect(kit.paste.some((p) => p.label === 'Title')).toBe(true);
    expect(kit.thumbText.copyText).toContain('Omaxe');
    expect(kit.outline.chapters.map((c) => c.title)).toEqual([
      'Hook',
      'What happened',
      'Why / stakes',
      'Live demo',
      'Tips + CTA',
    ]);
    expect(kit.dos.length).toBeGreaterThanOrEqual(2);
    expect(kit.compactSummary).toMatch(/paste/);
    expect(kit.compactSummary).toMatch(/chapters/);
    expect(kit.compactSummary).toMatch(/story/);
  });

  it('sorts paste board title-first for fast shipping', () => {
    const kit = buildMicroStepKit([
      'Hashtags (append): #Omaxe',
      'Full description block ≤5000 chars (paste into YouTube): long text here that fills the description',
      'Title (≤100 characters including hashtag — paste as-is): Why Omaxe #Omaxe',
      'YouTube caption: Short caption for Shorts',
    ]);
    expect(kit.paste.map((p) => p.label)).toEqual([
      'Title',
      'YT caption',
      'Full description',
      'Hashtags',
    ]);
  });

  it('keeps story out of paste count so list cards stay honest', () => {
    const kit = buildMicroStepKit([
      'Story summary: Something happened.',
      'Why it matters: Stakes.',
      'Title: Ship this title',
      'Full description: The long publish block',
    ]);
    expect(kit.pasteCount).toBe(2);
    expect(kit.story).toHaveLength(2);
    expect(kit.compactSummary).toBe('2 paste · 2 story');
  });

  it('handles empty and plain lists', () => {
    expect(buildMicroStepKit([]).hasKit).toBe(false);
    const plain = buildMicroStepKit(['Open OBS', 'Hit record']);
    expect(plain.hasKit).toBe(false);
    expect(plain.dos).toHaveLength(2);
    expect(plain.compactSummary).toBe('2 actions');
  });

  it('keeps short WHAT/WHY tiles narrow; only long or full description go wide', () => {
    const kit = buildMicroStepKit([
      'Description WHAT (paste): Short what line.',
      'Description WHY (paste): Short why line.',
      'Full description block ≤5000 chars (paste into YouTube): WHAT: long block',
      'YouTube caption: ' + 'x'.repeat(200),
    ]);
    const what = kit.paste.find((p) => p.label === 'WHAT');
    const why = kit.paste.find((p) => p.label === 'WHY');
    const full = kit.paste.find((p) => p.label === 'Full description');
    const caption = kit.paste.find((p) => p.label === 'YT caption');
    expect(what.wide).toBe(false);
    expect(why.wide).toBe(false);
    expect(full.wide).toBe(true);
    expect(caption.wide).toBe(true);
  });
});

describe('factParts', () => {
  it('splits semicolon fact blobs into chips', () => {
    expect(factParts('One fact; Two fact; Three fact.')).toEqual([
      'One fact',
      'Two fact',
      'Three fact',
    ]);
  });

  it('attaches parts on Facts paste tiles', () => {
    const kit = buildMicroStepKit([
      'Confirm or copy these facts: Alpha line; Beta line; Gamma line.',
    ]);
    expect(kit.paste[0].label).toBe('Facts');
    expect(kit.paste[0].parts).toEqual(['Alpha line', 'Beta line', 'Gamma line']);
    expect(kit.paste[0].wide).toBe(true);
    expect(kit.paste[0].duty).toMatch(/most surprising/i);
    expect(factDuty(0, 3)).toMatch(/card 1 of 3/);
    expect(factDuty(1, 3)).toMatch(/Otherwise a point/);
    expect(factDuty(0, 1)).toMatch(/This fact is the hook/);
  });
});

describe('demo duties', () => {
  it('says what a story line, a script beat, and a chapter add to the demo', () => {
    const kit = buildMicroStepKit([
      'Story summary: Omaxe unveiled a sample flat.',
      'Why it matters: Buyers show up when the launch is a festival.',
      'Hook (≤3 s): The sample flat opened at midnight.',
      'Point 1 (≤15 words): Five hundred guests came.',
      'CTA: Follow for the walkthrough. Count words (90–130).',
      'Chapter outline (save outline.md): 1) Hook 2) What happened 3) Why / stakes 4) Live demo 5) Tips + CTA. Put the name in the hook.',
      '[0:00–0:03] Hook — say exactly: The sample flat opened at midnight.',
    ]);
    expect(kit.story.map((row) => row.duty)).toEqual([
      storyDuty('What happened'),
      storyDuty('Why it matters'),
    ]);
    expect(kit.story[0].duty).toMatch(/event the short is about/i);
    expect(kit.paste.find((row) => row.label === 'Hook').duty).toBe(pointDuty('Hook'));
    expect(kit.paste.find((row) => row.label === 'Point 1').duty).toMatch(/point 1/i);
    expect(kit.paste.find((row) => row.label === 'CTA').duty).toMatch(/the ask/i);
    expect(kit.outline.chapters.map((ch) => ch.duty)).toEqual([
      chapterDuty('Hook'),
      chapterDuty('What happened'),
      chapterDuty('Why / stakes'),
      chapterDuty('Live demo'),
      chapterDuty('Tips + CTA'),
    ]);
    expect(kit.speaks[0].duty).toMatch(/0:00–0:03/);
    expect(kit.speaks[0].body).toBe('The sample flat opened at midnight.');
  });
});

describe('actionCue', () => {
  it('keeps the verb and the link, not the instruction sentence', () => {
    expect(actionCue('Open the publisher article, not the aggregator link: https://github.com/microsoft/generative-ai-for-beginners.')).toEqual({
      verb: 'Open',
      url: 'https://github.com/microsoft/generative-ai-for-beginners',
    });
    expect(actionCue('Mark the single most surprising one as the hook fact.').verb).toBe('Mark');
  });
});

describe('display notes', () => {
  it('shortens long URLs so cite notes do not dump full links', () => {
    const raw =
      'Put Omaxe in the hook title. Cite https://example.com/articles/very/long/path/to/source?utm=1.';
    expect(shortenUrls(raw)).not.toContain('utm=1');
    expect(shortenUrls(raw)).toMatch(/example\.com/);
    expect(displayNote(raw)).not.toMatch(/https?:\/\//);
    expect(displayNote(raw).length).toBeLessThan(raw.length);
  });

  it('keeps short host paths readable', () => {
    expect(shortenUrls('Cite https://example.com/a.')).toBe('Cite example.com/a.');
  });
});

describe('summaryReveal', () => {
  const opening = 'Early screenings of David Fincher’s latest film are raising questions about whether the director used generative AI.';
  const rest = 'People have claimed that the movie is chock-full of uncanny, inconsistent visuals that make it feel more like slop than the sort of cinema Fincher usually makes.';

  it('keeps a finished sentence and marks the rest for the three dots', () => {
    const full = `${opening} ${rest}`;
    const reveal = summaryReveal(full);
    expect(reveal.full).toBe(full);
    expect(reveal.restricted).toBe(true);
    expect(reveal.preview).toBe(opening);
    expect(reveal.preview.endsWith('.')).toBe(true);
    expect(reveal.preview).not.toMatch(/sort of$/);
  });

  it('shows a short summary with no restriction', () => {
    const full = 'Anthropic asked lawmakers for AI rules.';
    expect(summaryReveal(full)).toEqual({ preview: full, full, restricted: false });
  });
});

describe('foldRepeatedNews', () => {
  const happened = 'Gov. Kathy Hochul this week signed a bill banning the manufacture, distribution, and sale of such toys in New York for the next five years.';
  const matters = 'About a quarter of American parents with kids under eight either own an AI toy or are considering one this holiday season.';
  const facts = `${happened.replace(/\.$/, '')}; ${matters.replace(/\.$/, '')}.`;

  it('keeps one fact list when the article is printed three times', () => {
    const rows = [
      parseMicroStep(`Story summary: ${happened}`, 0),
      parseMicroStep(`Why it matters: ${matters}`, 1),
      parseMicroStep(`Confirm or copy these facts: ${facts}`, 2),
      parseMicroStep('Paste into facts.md, one line each with the article URL.', 3),
    ];
    const folded = foldRepeatedNews(rows);
    expect(folded.filter((row) => row.kind === 'claims')).toHaveLength(1);
    expect(folded[0].claims).toHaveLength(2);
    expect(folded.some((row) => row.kind === 'story')).toBe(false);
    expect(folded.some((row) => /facts/i.test(row.label || ''))).toBe(false);
    expect(folded.some((row) => row.kind === 'do')).toBe(true);
  });

  it('cuts a dangling tail so a fact ends on a clause', () => {
    expect(distinctClaims([
      'Apparently, about a quarter of parents are considering an AI toy this holiday season, according to a new',
    ])).toEqual([
      'Apparently, about a quarter of parents are considering an AI toy this holiday season',
    ]);
  });

  it('leaves a single fact line alone', () => {
    const rows = [parseMicroStep(`Confirm or copy these facts: ${happened}`, 0)];
    expect(foldRepeatedNews(rows)).toEqual(rows);
  });
});

describe('novelBrief', () => {
  const known = 'Gov. Kathy Hochul this week signed a bill banning the manufacture of AI toys in New York.';

  it('drops a web sentence that repeats a step fact', () => {
    expect(sameClaim(known, 'Kathy Hochul signed a bill banning the manufacture of AI toys in New York this week.')).toBe(true);
    const view = novelBrief(
      [{ field: 'whatHappened', sentence: known, url: 'https://example.com/a' }],
      [`Story summary: ${known}`],
    );
    expect(view.fresh).toEqual([]);
    expect(view.repeated).toBe(true);
    expect(view.sources).toEqual(['https://example.com/a']);
  });

  it('keeps a web sentence the step does not already say', () => {
    const view = novelBrief(
      [{ field: 'whoPays', sentence: 'Toy makers would lose the New York holiday shelf for five years.', url: 'https://example.com/b' }],
      [known],
    );
    expect(view.fresh).toHaveLength(1);
    expect(view.repeated).toBe(false);
  });

  it('hides a byline and a headline echo, and keeps a new fact', () => {
    const view = novelBrief(
      [
        { field: 'whatHappened', sentence: 'Image Credits:Getty Images Want to buy your kid an AI toy this Christmas?', url: 'https://techcrunch.com/toy' },
        { field: 'numbers', sentence: 'Not in New York Rebecca Bellan 10:11 AM PST · November 25, 2026 Santa will not be delivering toys.', url: 'https://techcrunch.com/toy' },
        { field: 'constraint', sentence: 'The bill makes New York the second state after California to institute a ban on AI toys.', url: 'https://techcrunch.com/toy' },
      ],
      [known],
      'Want to buy your kid an AI toy this Christmas? Not in New York',
    );
    expect(view.fresh.map((line) => line.field)).toEqual(['constraint']);
  });

  it('hides a site promo that is not about the story', () => {
    const view = novelBrief(
      [
        { field: 'numbers', sentence: 'View Bio 2027 San Francisco Get an Early Peek at the Next TechCrunch Disrupt.', url: 'https://techcrunch.com/toy' },
        { field: 'constraint', sentence: 'The bill makes New York the second state after California to institute a ban on AI toys.', url: 'https://techcrunch.com/toy' },
      ],
      [known],
      'Want to buy your kid an AI toy this Christmas? Not in New York',
    );
    expect(view.fresh.map((line) => line.field)).toEqual(['constraint']);
  });
});
