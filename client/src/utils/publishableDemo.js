import { customerLine, moneyShort, offerLine, testLine } from '../services/ideaCards.js';

export const DEMO_FORMATS = [
  { id: 'short_vertical', label: 'Short vertical' },
  { id: 'linkedin_post', label: 'LinkedIn' },
  { id: 'youtube_long', label: 'YouTube long' },
  { id: 'carousel', label: 'Carousel' },
];

export const DEMO_BUDGETS = [
  { value: 240, label: '4 h' },
  { value: 480, label: '1 day' },
  { value: 960, label: '2 days' },
];

/** Names, links, and free limits copied from actionplan/tools.yml. */
const RESOLVE_FREE_LIMIT = 'Free on Mac or Windows cuts a 45 s short, imports an SRT, and exports 1080x1920 H.264 with no watermark. Auto captions are Studio. Linux Free cannot encode H.264.';

export const RESOLVE_NOTE = 'Edit on a computer. Record the voice on your phone, then open DaVinci Resolve Free on Mac or Windows. Linux Free cannot encode H.264.';

export const RESOLVE_FLOW = [
  { label: 'Timeline', detail: '1080×1920' },
  { label: 'Import', detail: 'Cards + voice' },
  { label: 'Captions', detail: 'SRT' },
  { label: 'Export', detail: 'H.264' },
];

export const RESOLVE_CLICKS = [
  'New timeline at 1080×1920, 30 fps.',
  'Import the title PNGs and your voice file.',
  'Lay each card over the matching spoken line.',
  'Import captions.srt onto a subtitle track.',
  'Deliver page: H.264, 1080×1920.',
  'Skip Studio effects and Create Subtitles from Audio. Those watermark or need Studio.',
];

const TOOLS = {
  davinci: {
    id: 'davinci_resolve',
    name: 'DaVinci Resolve',
    url: 'https://www.blackmagicdesign.com/products/davinciresolve',
    freeLimit: RESOLVE_FREE_LIMIT,
    tier: 'freemium',
  },
  canva: {
    id: 'canva_free',
    name: 'Canva Free',
    url: 'https://www.canva.com',
    freeLimit: 'Free templates cover four on-screen text cards',
    tier: 'freemium',
  },
  notes: {
    id: 'notes_app',
    name: 'Notes app',
    url: 'https://www.apple.com/notes/',
    freeLimit: 'Built-in notes are enough for three fact lines',
    tier: 'free',
  },
  linkedin: {
    id: 'linkedin_app',
    name: 'LinkedIn app',
    url: 'https://www.linkedin.com',
    freeLimit: 'Free video post upload',
    tier: 'free',
  },
  youtube: {
    id: 'youtube_app',
    name: 'YouTube app',
    url: 'https://www.youtube.com',
    freeLimit: 'Free upload for Shorts',
    tier: 'free',
  },
};

const NOTES_ANGLES = new Set([
  'data_or_tool',
  'b2b_service',
  'buying_guide_or_alert',
  'import_or_reseller',
  'accessories_or_addons',
  'community_or_newsletter',
]);

export function formatLabel(format) {
  return DEMO_FORMATS.find((row) => row.id === format)?.label || 'Short vertical';
}

export function storyNumber(idea, facts = []) {
  const blob = [
    idea?.whyNow,
    idea?.oneLiner,
    idea?.offer,
    idea?.title,
    ...(Array.isArray(facts) ? facts : []),
  ].join(' ');
  const match = blob.match(/\d[\d,]*(?:\.\d+)?/);
  return match ? match[0] : '';
}

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function linesFor(idea, facts) {
  const who = customerLine(idea);
  const offer = offerLine(idea) || clean(idea?.title);
  const why = clean(idea?.whyNow);
  const test = testLine(idea);
  const angle = String(idea?.angleType || '');
  if (angle === 'b2b_service') {
    return [
      who ? `For ${who}.` : '',
      offer,
      why,
      test,
      moneyShort(idea),
    ].map(clean).filter(Boolean).slice(0, 5);
  }
  if (angle === 'buying_guide_or_alert') {
    return [clean(idea?.title), who, why || test].map(clean).filter(Boolean).slice(0, 3);
  }
  if (angle === 'data_or_tool') {
    const figure = storyNumber(idea, facts);
    return [
      clean(idea?.title),
      figure ? `Sample figure from the story: ${figure}` : offer,
      who || why,
    ].map(clean).filter(Boolean).slice(0, 3);
  }
  return [offer, why, who, test].map(clean).filter(Boolean).slice(0, 4);
}

export function beatRoles(count) {
  const n = Number(count) || 0;
  if (n <= 1) return ['On screen'];
  if (n === 2) return ['Hook', 'Ask'];
  if (n === 3) return ['Hook', 'Point', 'Ask'];
  return ['Hook', 'Why', 'Who', 'Ask'].slice(0, n);
}

export function frameRoles(kind, count) {
  const n = Number(count) || 0;
  if (n < 1) return [];
  if (kind === 'slides') return Array.from({ length: n }, (_, index) => `Slide ${index + 1}`);
  if (kind === 'chapters') return Array.from({ length: n }, (_, index) => String(index + 1));
  if (kind === 'vertical') return beatRoles(n);
  return Array.from({ length: n }, (_, index) => String(index + 1));
}

/** Saved demos may still name CapCut. The vertical cut now uses Resolve. */
export function withCurrentTool(demo) {
  if (!demo || demo.tool?.id !== 'capcut') return demo;
  if (demo.kind !== 'vertical' && demo.format !== 'short_vertical') return demo;
  return { ...demo, tool: TOOLS.davinci };
}

function toolFor(idea, format) {
  if (NOTES_ANGLES.has(String(idea?.angleType || ''))) return TOOLS.notes;
  if (format === 'carousel') return TOOLS.canva;
  if (format === 'linkedin_post') return TOOLS.linkedin;
  if (format === 'youtube_long') return TOOLS.youtube;
  return TOOLS.davinci;
}

const SAMPLE_MS = 45000;

/** A vertical snapshot from plan slots, when this browser has no saved demo. */
export function demoFromPlan(plan) {
  if (!plan || (plan.format && plan.format !== 'short_vertical')) return null;
  const slots = plan.slots || {};
  return verticalSnapshot({
    title: slots.headline || slots.entity || plan.title,
    lines: [slots.hook, slots.point_1, slots.point_2, slots.point_3],
  });
}

/** Title and lines for the Resolve sample. Empty lines are dropped. */
export function verticalSnapshot({ title, lines } = {}) {
  const cards = (Array.isArray(lines) ? lines : []).map(clean).filter(Boolean).slice(0, 4);
  if (!cards.length) return null;
  return {
    format: 'short_vertical',
    formatLabel: formatLabel('short_vertical'),
    tool: TOOLS.davinci,
    kind: 'vertical',
    title: clean(title) || 'Idea',
    lines: cards,
    script: cards.join(' '),
  };
}

/** SRT plus title-card text the user imports into Resolve Free. No model call. */
export function buildSampleKit(demo) {
  const lines = (Array.isArray(demo?.lines) ? demo.lines : [])
    .map(clean)
    .filter(Boolean)
    .slice(0, 4);
  const cards = (lines.length ? lines : ['Title']).map((text, index) => ({
    name: `card-${index + 1}.png`,
    text,
    width: 1080,
    height: 1920,
  }));
  return {
    srtName: 'captions.srt',
    srt: toSrt(cards.map((card) => card.text), SAMPLE_MS),
    cards,
    note: RESOLVE_NOTE,
    clicks: RESOLVE_CLICKS,
  };
}

function toSrt(lines, totalMs) {
  const count = lines.length || 1;
  const slice = Math.floor(totalMs / count);
  return lines.map((line, index) => {
    const start = index * slice;
    const end = index === count - 1 ? totalMs : (index + 1) * slice;
    return `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${line}\n`;
  }).join('\n');
}

function formatSrtTime(ms) {
  const clamped = Math.max(0, ms);
  const hours = Math.floor(clamped / 3600000);
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(millis, 3)}`;
}

function kindFor(idea, format) {
  if (format === 'linkedin_post') return 'post';
  if (format === 'youtube_long') return 'chapters';
  if (format === 'carousel') return 'slides';
  const angle = String(idea?.angleType || '');
  if (angle === 'b2b_service') return 'offer';
  if (angle === 'buying_guide_or_alert') return 'alert';
  if (angle === 'data_or_tool') return 'row';
  return 'vertical';
}

/** A filled sample from idea fields. No model call. */
export function buildDemo(idea, format = 'short_vertical', facts = []) {
  const safeFormat = DEMO_FORMATS.some((row) => row.id === format) ? format : 'short_vertical';
  const lines = linesFor(idea || {}, facts);
  const kind = kindFor(idea || {}, safeFormat);
  return {
    format: safeFormat,
    formatLabel: formatLabel(safeFormat),
    tool: toolFor(idea || {}, safeFormat),
    kind,
    title: clean(idea?.title) || 'Idea',
    lines,
    script: kind === 'vertical' ? lines.join(' ') : '',
  };
}
