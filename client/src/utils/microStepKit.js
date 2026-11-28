/**
 * Turn raw action-plan micro-step strings into a scannable "work kit":
 * story briefs, paste tiles, thumb preview, chapter rail, speak blocks, do-list.
 *
 * Content UX: scan → copy → do. Paste fields (title, description, captions)
 * must classify as paste even when the YAML label starts with an action verb.
 */

/** Labels whose body is clipboard-ready paste for a publish field. */
const PASTE_LABELS = [
  /^title\b/i,
  /^use this title\b/i,
  /^paste\s+title\b/i,
  /^description\b/i,
  /^paste\s+description\b/i,
  /^full description\b/i,
  /^paste\s+full description\b/i,
  /^hashtags?\b/i,
  /^thumbnail on-image text\b/i,
  /^hook\b/i,
  /^point\s*\d+\b/i,
  /^cta\b/i,
  /^(youtube|instagram|linkedin)\s+caption\b/i,
  /^caption\b/i,
  /^keep youtube as\b/i,
  /^(confirm or copy these )?facts\b/i,
  /^prefer these grounded lines\b/i,
];

const STORY_LABELS = [
  /^story summary\b/i,
  /^why it matters\b/i,
  /^key facts?\b/i,
];

const THUMB_LABELS = [
  /^thumbnail\b/i,
];

const OUTLINE_LABELS = [
  /^chapter outline\b/i,
];

/** Imperative labels that are actions, not paste fields. */
const DO_LABELS = [
  /^(paste|save|export|open|confirm|mark|write|upload|set|add|import|record|capture|ask|use|keep|prefer|require|ground|target|calendar|schedule|create|run|edit|pick|install|do|cut|aim|trim|noise|place|transcribe|copy|fix|big|new|check|read|before|spot-check|scheduler|ai drafts|analytics)\b/i,
];

function stripQuotes(s) {
  const t = String(s || '').trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith('\u201c') && t.endsWith('\u201d'))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

/** Drop trailing process notes so Copy only puts field text on the clipboard. */
function cleanPasteBody(label, body) {
  let t = stripQuotes(body);
  if (/^cta\b/i.test(label)) {
    t = t.replace(/\.\s*Count words\b[\s\S]*$/i, '').trim();
  }
  return t;
}

function shortLabel(label) {
  const raw = String(label || '').trim();
  // Order matters: "what not" before "what"
  if (/^description\s+what not/i.test(raw)) return 'AVOID';
  if (/^description\s+what\b/i.test(raw)) return 'WHAT';
  if (/^description\s+why\b/i.test(raw)) return 'WHY';
  if (/^description\s+studies/i.test(raw)) return 'CONTEXT';
  if (/^description\s+myth/i.test(raw)) return 'MYTH';
  if (/^full description\b|^paste\s+full description\b/i.test(raw)) return 'Full description';
  if (/^paste\s+description\b/i.test(raw)) return 'Full description';
  if (/^paste\s+title\b|^use this title\b|^title\b/i.test(raw)) return 'Title';
  if (/^thumbnail on-image text\b/i.test(raw)) return 'Thumb text';
  if (/^story summary\b/i.test(raw)) return 'What happened';
  if (/^why it matters\b/i.test(raw)) return 'Why it matters';
  if (/^key facts?\b/i.test(raw)) return 'Key facts';
  if (/^chapter outline\b/i.test(raw)) return 'Chapters';
  if (/^hashtags?\b/i.test(raw)) return 'Hashtags';
  if (/^youtube\s+caption\b/i.test(raw)) return 'YT caption';
  if (/^instagram\s+caption\b/i.test(raw)) return 'IG caption';
  if (/^linkedin\s+caption\b/i.test(raw)) return 'LI caption';
  if (/^keep youtube as\b/i.test(raw)) return 'YT caption';
  if (/^hook\b/i.test(raw)) return 'Hook';
  if (/^cta\b/i.test(raw)) return 'CTA';
  if (/^point\s*(\d+)\b/i.test(raw)) {
    const n = raw.match(/^point\s*(\d+)/i)[1];
    return `Point ${n}`;
  }
  if (/facts\b|grounded lines\b/i.test(raw)) return 'Facts';
  const cut = raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return cut.length > 28 ? `${cut.slice(0, 26)}…` : cut || 'Step';
}

function matchesAny(label, patterns) {
  return patterns.some((re) => re.test(label));
}

/**
 * Split "Label: body" only when colon is followed by whitespace.
 * Avoids breaking on aspect ratios (9:16) and timestamps (mm:ss).
 */
function splitLabelBody(text) {
  const m = String(text || '').match(/^([^:]{1,120}):\s+([\s\S]+)$/);
  if (!m) return null;
  return { label: m[1].trim(), body: m[2].trim() };
}

/**
 * Parse "1) Hook 2) What … 5) Tips + CTA. Put Entity in the hook. Cite url."
 * Keeps trailing instructions as note (not swallowed into the last chapter title).
 */
function parseOutlineBody(body) {
  const text = String(body || '');
  const chapters = [];
  const starts = [];
  const re = /(\d+)\)\s*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    starts.push({ n: Number(m[1]), index: m.index, contentStart: m.index + m[0].length });
  }
  let note = '';
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1].index : text.length;
    let chunk = text.slice(starts[i].contentStart, end).trim();
    if (i === starts.length - 1) {
      const split = chunk.match(/^(.+?)\.\s+(.+)$/);
      if (split) {
        chunk = split[1].trim();
        note = split[2].trim();
      }
    } else {
      chunk = chunk.replace(/\.\s*$/, '').trim();
    }
    if (chunk) chapters.push({ n: starts[i].n, title: chunk });
  }
  if (!note) {
    note = text.replace(/(\d+)\)\s*[^0-9]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[.\s]+/, '');
  }
  return { chapters, note };
}

function parseSpeak(text) {
  const m = text.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (!m) return null;
  const range = m[1].trim();
  let rest = m[2].trim();
  let body = rest;
  const exact = rest.match(/^(.*?)\s*[—–-]\s*say exactly:\s*([\s\S]+)$/i);
  if (exact) {
    rest = exact[1].trim();
    body = exact[2].trim();
  }
  return {
    kind: 'speak',
    label: rest || range,
    range,
    body,
    copyText: body,
    copyable: true,
  };
}

function extractQuoted(body) {
  const m = String(body || '').match(/["\u201c]([^"\u201d]+)["\u201d]/);
  return m ? m[1].trim() : '';
}

function pasteRank(label) {
  const l = String(label || '').toLowerCase();
  if (l === 'title') return 0;
  if (/caption/.test(l)) return 1;
  if (l === 'full description') return 2;
  if (l === 'hashtags') return 3;
  if (l === 'hook' || /^point\s/.test(l) || l === 'cta') return 4;
  if (['what', 'why', 'context', 'myth', 'avoid'].includes(l)) return 5;
  if (l === 'facts') return 6;
  return 7;
}

function isWidePaste(item) {
  const l = String(item.label || '').toLowerCase();
  // Full description always spans; short WHAT/WHY/AVOID stay as tiles.
  if (l === 'full description') return true;
  if (l === 'facts' || l === 'key facts') return true;
  return String(item.body || '').length > 160;
}

function claimWords(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 3),
  );
}

/** True when two sentences are the same claim, including a shortened copy. */
export function sameClaim(a, b) {
  const left = claimWords(a);
  const right = claimWords(b);
  if (!left.size || !right.size) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / Math.min(left.size, right.size) >= 0.55;
}

/** One sentence per claim. A later copy of the same claim is dropped. */
export function distinctClaims(texts, limit = 4) {
  const kept = [];
  for (const text of texts) {
    const bits = String(text || '').split(/(?<=[.!?;])\s+/);
    for (let bit of bits) {
      bit = bit.replace(/\s+/g, ' ').trim();
      const finished = /[.!?]$/.test(bit);
      bit = bit.replace(/[;.\s]+$/, '').trim();
      if (!finished) {
        const cut = bit.lastIndexOf(',');
        if (cut >= 40) bit = bit.slice(0, cut).trim();
      }
      if (bit.length < 20) continue;
      if (kept.some((have) => sameClaim(have, bit))) continue;
      kept.push(bit.length > 180 ? `${bit.slice(0, 177).trim()}…` : bit);
      if (kept.length >= limit) return kept;
    }
  }
  return kept;
}

function isNewsRow(item) {
  return item?.kind === 'story' || (item?.kind === 'paste' && /facts/i.test(item.label || ''));
}

/**
 * When the checklist prints the article more than once, keep one fact list
 * and leave the actions in the list.
 */
export function foldRepeatedNews(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const news = list.filter(isNewsRow);
  if (news.length < 2) return list;
  const claims = distinctClaims(news.map((row) => row.fullBody || row.full || row.body || ''));
  if (!claims.length) return list;
  const card = {
    id: 'from-article',
    kind: 'claims',
    label: 'From the article',
    claims,
    body: claims.join('\n'),
    full: claims.join('\n'),
    copyText: claims.join('\n'),
    copyable: true,
  };
  return [card, ...list.filter((row) => !isNewsRow(row))];
}

/**
 * In depth adds a line only when that sentence is not already on the step.
 * If every line repeats the step, the caller shows the source links alone.
 */
const HEADLINE_STOP = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'your', 'their', 'into', 'over',
  'after', 'under', 'than', 'them', 'they', 'have', 'has', 'was', 'were', 'are', 'not',
  'but', 'you', 'its', 'who', 'what', 'when', 'how', 'any', 'all', 'new', 'about',
]);

function headlineWords(text) {
  return [...new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 3 && !HEADLINE_STOP.has(word)),
  )];
}

/** A scraped line that mostly repeats the headline the page already shows. */
export function repeatsHeadline(sentence, headline) {
  const keys = headlineWords(headline);
  if (keys.length < 3) return false;
  const words = headlineWords(sentence);
  const hit = keys.filter((key) => words.some((word) => word === key || word.startsWith(key))).length;
  return hit >= 3;
}

/** Bylines, clocks, image credits, and site promos are not a new fact. */
export function chromeSentence(text) {
  const line = String(text || '');
  return /image credits?/i.test(line)
    || /\b\d{1,2}:\d{2}\s*(am|pm)\b/i.test(line)
    || /view bio|techcrunch disrupt|startup battlefield|newsletter|subscribe/i.test(line);
}

function sharesWord(word, story) {
  if (story.has(word)) return true;
  if (word.endsWith('s') && story.has(word.slice(0, -1))) return true;
  return story.has(`${word}s`);
}

function aboutThisStory(sentence, known, headline) {
  const story = new Set(headlineWords(`${headline} ${(known || []).join(' ')}`));
  const hits = headlineWords(sentence).filter((word) => sharesWord(word, story));
  return hits.length >= 2;
}

export function novelBrief(lines, known, headline = '') {
  const list = Array.isArray(lines) ? lines : [];
  const knownTexts = (Array.isArray(known) ? known : []).map((text) => String(text || ''));
  const fresh = list.filter((line) => {
    const text = String(line?.sentence || line?.text || '');
    if (!text || chromeSentence(text) || repeatsHeadline(text, headline)) return false;
    if (!aboutThisStory(text, knownTexts, headline)) return false;
    return !knownTexts.some((have) => sameClaim(text, have));
  });
  const sources = [...new Set(list.map((line) => String(line?.url || '').trim()).filter(Boolean))];
  return { fresh, sources, repeated: list.length > 0 && fresh.length === 0 };
}

/** Split "a; b; c." fact blobs into scannable chips (display only). */
export function factParts(body) {
  return String(body || '')
    .split(/\s*;\s*/)
    .map((s) => s.replace(/\.+$/, '').trim())
    .filter((s) => s.length > 0);
}

/**
 * What one sourced fact must contribute to the demo.
 * Position does not decide the hook — the most surprising fact does.
 */
export function factDuty(index, count) {
  const n = Number(index) + 1;
  const total = Number(count) || n;
  if (total <= 1) {
    return 'Adds to the demo: the one card and the one spoken line. This fact is the hook.';
  }
  return `Adds to the demo: card ${n} of ${total}. The hook if this is the most surprising fact. Otherwise a point.`;
}

/** What a story line must contribute to the demo. */
export function storyDuty(label) {
  const l = String(label || '').toLowerCase();
  if (l === 'what happened') {
    return 'Adds to the demo: the event the short is about. Every card and spoken line must stay inside this.';
  }
  if (l === 'why it matters') {
    return 'Adds to the demo: the stake. The short must make the viewer feel why this event matters.';
  }
  if (l === 'key facts') {
    return 'Adds to the demo: the sourced lines the cards and the voiceover are built from.';
  }
  return 'Adds to the demo: context the short must not contradict.';
}

/** What a script paste field must contribute to the demo. Empty when the field is not a beat. */
export function pointDuty(label) {
  const l = String(label || '').toLowerCase();
  if (l === 'hook') return 'Adds to the demo: the opening. First card on screen and the first line said.';
  const point = l.match(/^point\s*(\d+)/);
  if (point) return `Adds to the demo: point ${point[1]}. One card and one spoken line after the hook.`;
  if (l === 'cta') return 'Adds to the demo: the close. The last line, and the ask the viewer should take.';
  if (l === 'facts' || l === 'key facts') {
    return 'Adds to the demo: the sourced lines. The most surprising one is the hook. The rest are points.';
  }
  return '';
}

/** What a chapter title must contribute to the demo. */
export function chapterDuty(title) {
  const t = String(title || '');
  if (/hook/i.test(t)) return 'Adds to the demo: the opening. First thing on screen and the first line said.';
  if (/what happened/i.test(t)) return 'Adds to the demo: the event, before the short explains it.';
  if (/why|stakes/i.test(t)) return 'Adds to the demo: the stake. This is why the viewer stays.';
  if (/live demo|\bdemo\b/i.test(t)) return 'Adds to the demo: the proof. Show the thing, do not only describe it.';
  if (/cta|ask|tips/i.test(t)) return 'Adds to the demo: the close. A takeaway and the ask.';
  return 'Adds to the demo: a beat the short must include.';
}

/** What a spoken block must contribute to the demo. */
export function speakDuty(range) {
  const when = String(range || '').trim();
  if (!when) return 'Adds to the demo: a line said out loud. It must match the card on screen.';
  return `Adds to the demo: said during ${when}. It must match the card on screen.`;
}

/**
 * Collapse long URLs in on-screen notes so cite lines do not force a wall of link text.
 * Copy paths keep the original string; this is display-only.
 */
export function shortenUrls(text) {
  return String(text || '').replace(/https?:\/\/[^\s<>"')\]]+/gi, (url) => {
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./, '');
      const path = u.pathname === '/' ? '' : u.pathname;
      if (!path) return host;
      if (path.length > 18) return `${host}/…`;
      return `${host}${path}`;
    } catch {
      return url.length > 28 ? `${url.slice(0, 26)}…` : url;
    }
  });
}

/**
 * What happened stays a finished sentence on screen.
 * A longer summary is restricted: the caller shows "..." to read the rest.
 */
export function summaryReveal(text) {
  const full = String(text || '').replace(/\s+/g, ' ').trim();
  if (!full) return { preview: '', full: '', restricted: false };
  const parts = full.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 1) return { preview: full, full, restricted: false };
  let count = 1;
  const two = `${parts[0]} ${parts[1]}`;
  if (parts[0].length < 80 && two.length <= 320) count = 2;
  const preview = parts.slice(0, count).join(' ');
  return { preview, full, restricted: preview.length < full.length };
}

/** Soft display cap for reference notes (outline cite lines, thumb briefs). */
export function displayNote(text, max = 140) {
  const shortened = shortenUrls(text).replace(/\s{2,}/g, ' ').trim();
  if (shortened.length <= max) return shortened;
  return `${shortened.slice(0, max - 1)}…`;
}

/**
 * @param {string} raw
 * @param {number} index
 * @returns {object|null}
 */
export function parseMicroStep(raw, index = 0) {
  const text = String(raw || '').trim();
  if (!text) return null;

  const inlineCaption = text.match(/^keep youtube as\s+([\s\S]+)\s+unless the edit is clearer\.?$/i);
  if (inlineCaption) {
    const body = stripQuotes(inlineCaption[1]);
    return {
      id: `ms-${index}`,
      kind: 'paste',
      label: 'YT caption',
      body,
      copyText: body,
      copyable: true,
      wide: false,
      raw: text,
    };
  }

  const speak = parseSpeak(text);
  if (speak) {
    return { ...speak, id: `ms-${index}`, raw: text };
  }

  const colon = splitLabelBody(text);
  if (colon) {
    const { label, body } = colon;

    if (matchesAny(label, OUTLINE_LABELS)) {
      const { chapters, note } = parseOutlineBody(body);
      return {
        id: `ms-${index}`,
        kind: 'outline',
        label: shortLabel(label),
        body,
        note,
        chapters,
        copyText: body,
        copyable: true,
        raw: text,
      };
    }

    if (matchesAny(label, THUMB_LABELS) && /on-image/i.test(label)) {
      const line = stripQuotes(body);
      return {
        id: `ms-${index}`,
        kind: 'thumbText',
        label: shortLabel(label),
        body: line,
        copyText: line,
        copyable: true,
        raw: text,
      };
    }

    if (matchesAny(label, THUMB_LABELS)) {
      const quoted = extractQuoted(body);
      if (quoted && /text on image|on-image/i.test(body)) {
        const brief = body
          .replace(/["\u201c][^"\u201d]+["\u201d]/, '')
          .replace(/\s*[—–-]\s*export[\s\S]*$/i, '')
          .replace(/\s*Text on image:\s*/i, ' · ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        return {
          id: `ms-${index}`,
          kind: 'thumbText',
          label: 'Thumb text',
          body: quoted,
          brief: brief || body,
          copyText: quoted,
          copyable: true,
          raw: text,
        };
      }
      return {
        id: `ms-${index}`,
        kind: 'thumbBrief',
        label: 'Thumbnail',
        body,
        copyText: body,
        copyable: false,
        raw: text,
      };
    }

    if (matchesAny(label, STORY_LABELS)) {
      return {
        id: `ms-${index}`,
        kind: 'story',
        label: shortLabel(label),
        body,
        copyText: body,
        copyable: true,
        raw: text,
      };
    }

    // Paste fields win over action-verb prefixes ("Paste title exactly: …")
    if (matchesAny(label, PASTE_LABELS)) {
      const cleaned = cleanPasteBody(label, body);
      return {
        id: `ms-${index}`,
        kind: 'paste',
        label: shortLabel(label),
        body: cleaned,
        copyText: cleaned,
        copyable: true,
        wide: false,
        raw: text,
      };
    }

    if (matchesAny(label, DO_LABELS)) {
      return {
        id: `ms-${index}`,
        kind: 'do',
        label: shortLabel(label),
        body: body.length > 180 ? `${body.slice(0, 177)}…` : body,
        fullBody: body,
        copyText: body,
        copyable: body.length > 40,
        raw: text,
      };
    }

    // Instructional body without a known field label → do
    if (/^(who is|write |read |open |set |cut |aim |keep |edit |trim |export |import |record |paste into|schedule )/i.test(body)
      || body.length < 80) {
      return {
        id: `ms-${index}`,
        kind: 'do',
        label: shortLabel(label),
        body: body.length > 180 ? `${body.slice(0, 177)}…` : body,
        fullBody: body,
        copyText: body,
        copyable: body.length > 40,
        raw: text,
      };
    }

    return {
      id: `ms-${index}`,
      kind: 'paste',
      label: shortLabel(label),
      body: stripQuotes(body),
      copyText: stripQuotes(body),
      copyable: true,
      raw: text,
    };
  }

  // Unlabeled do-action
  return {
    id: `ms-${index}`,
    kind: 'do',
    label: 'Do',
    body: text.length > 140 ? `${text.slice(0, 137)}…` : text,
    fullBody: text,
    copyText: text,
    copyable: false,
    raw: text,
  };
}

/**
 * @param {string[]} steps
 */
export function buildMicroStepKit(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const items = list.map((s, i) => parseMicroStep(s, i)).filter(Boolean);

  const paste = items
    .filter((i) => i.kind === 'paste')
    .map((p) => {
      const parts = /facts/i.test(p.label) ? factParts(p.body) : [];
      return {
        ...p,
        parts: parts.length > 1 ? parts : [],
        duty: pointDuty(p.label),
        wide: isWidePaste(p) || Boolean(pointDuty(p.label)),
      };
    })
    .sort((a, b) => pasteRank(a.label) - pasteRank(b.label));
  const thumbText = items.find((i) => i.kind === 'thumbText') || null;
  const thumbBrief = items.find((i) => i.kind === 'thumbBrief') || null;
  const outlineItem = items.find((i) => i.kind === 'outline') || null;
  const outline = outlineItem
    ? {
      ...outlineItem,
      chapters: (outlineItem.chapters || []).map((ch) => ({
        ...ch,
        duty: chapterDuty(ch.title),
      })),
    }
    : null;
  const speaks = items
    .filter((i) => i.kind === 'speak')
    .map((s) => ({
      ...s,
      duty: speakDuty(s.range),
    }));
  const dos = items.filter((i) => i.kind === 'do');
  const story = items
    .filter((i) => i.kind === 'story')
    .map((s) => {
      const parts = /facts/i.test(s.label) ? factParts(s.body) : [];
      return {
        ...s,
        long: String(s.body || '').length > 140,
        duty: storyDuty(s.label),
        parts: parts.length > 1 ? parts : [],
      };
    });

  // Story is reference, not paste — keep compact counts honest for scan → copy → do.
  const pasteCount = paste.length + (thumbText ? 1 : 0);
  const hasKit =
    story.length + paste.length + (thumbText ? 1 : 0) + (thumbBrief ? 1 : 0) + (outline ? 1 : 0) + speaks.length > 0;

  return {
    items,
    story,
    paste,
    thumbText,
    thumbBrief,
    outline,
    speaks,
    dos,
    pasteCount,
    doCount: dos.length,
    hasKit,
    compactSummary: compactSummary({
      pasteCount,
      storyCount: story.length,
      doCount: dos.length,
      outline,
      speaks,
    }),
  };
}

function compactSummary({ pasteCount, storyCount, doCount, outline, speaks }) {
  const bits = [];
  if (pasteCount) bits.push(`${pasteCount} paste`);
  if (outline?.chapters?.length) bits.push(`${outline.chapters.length} chapters`);
  if (speaks.length) bits.push(`${speaks.length} spoken blocks`);
  if (storyCount) bits.push(`${storyCount} story`);
  if (doCount) bits.push(`${doCount} actions`);
  return bits.join(' · ') || 'Open step';
}

/** First verb plus a link, for a pictorial action row. The sentence stays behind a control. */
export function actionCue(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  const urlMatch = raw.match(/https?:\/\/[^\s)>\]]+/i);
  const url = urlMatch ? urlMatch[0].replace(/[.,;]+$/, '') : '';
  const token = (raw.split(' ')[0] || 'Do').replace(/[^A-Za-z]/g, '');
  const verb = token ? token.charAt(0).toUpperCase() + token.slice(1) : 'Do';
  return { verb: verb.length > 18 ? 'Do' : verb, url };
}

export async function copyText(text) {
  const value = String(text || '');
  if (!value) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    if (typeof document === 'undefined') return false;
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
