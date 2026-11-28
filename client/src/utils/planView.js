/**
 * Plan board view model: timeline rows, input links, KPIs and step checklists.
 * Pure functions so the board components stay presentational.
 */

import { foldRepeatedNews, parseMicroStep } from './microStepKit.js';

export function formatMinutes(min) {
  const n = Math.max(0, Math.round(Number(min) || 0));
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function normalizePath(path) {
  const p = String(path || '').toLowerCase();
  if (p === 'paid') return 'paid';
  if (p === 'free' || p === 'free_not_os' || p === 'freemium') return 'free';
  return 'open_source';
}

export function stepMinutes(step, path) {
  const os = Number(step?.durationMin) || 0;
  if (normalizePath(path) !== 'paid') return os;
  const paid = Number(step?.paidDurationMin);
  return Number.isFinite(paid) && paid > 0 ? paid : os;
}

/** "voiceover.wav + cards/ (from s4, s5)" → ["voiceover.wav", "cards/"] */
export function fileChips(text) {
  return String(text || '')
    .replace(/\(from[^)]*\)/gi, '')
    .split(/\s+\+\s+|,\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Step ids whose output feeds this step's input. */
export function inputSources(step, steps) {
  const input = String(step?.input || '');
  const list = Array.isArray(steps) ? steps : [];
  const ids = new Set(list.map((s) => s.id));
  const from = input.match(/\(from\s+([^)]+)\)/i);
  if (from) {
    return from[1].split(/[\s,]+/).map((s) => s.trim()).filter((id) => ids.has(id) && id !== step.id);
  }
  const index = list.findIndex((s) => s.id === step?.id);
  const earlier = index > 0 ? list.slice(0, index) : [];
  const out = [];
  for (const chip of fileChips(input)) {
    const name = chip.toLowerCase();
    if (!/[./]/.test(name)) continue;
    for (let i = earlier.length - 1; i >= 0; i -= 1) {
      const produced = fileChips(earlier[i].output).map((c) => c.toLowerCase());
      if (produced.includes(name)) {
        if (!out.includes(earlier[i].id)) out.push(earlier[i].id);
        break;
      }
    }
  }
  return out;
}

/**
 * Rows for the SVG timeline. Open source uses the plan's own startMin.
 * Paid has no schedule, so each step starts when its sources (or the previous step) end.
 */
export function timeline(steps, path) {
  const list = Array.isArray(steps) ? steps : [];
  const usePaid = normalizePath(path) === 'paid';
  const ends = new Map();
  const currentKey = nextOpenStep(list)?.id || '';
  const rows = list.map((step, index) => {
    const duration = stepMinutes(step, path);
    const sources = inputSources(step, list);
    let start;
    if (!usePaid && Number.isFinite(Number(step.startMin)) && step.startMin != null) {
      start = Number(step.startMin);
    } else if (sources.length) {
      start = Math.max(...sources.map((id) => ends.get(id) || 0));
    } else {
      start = index > 0 ? ends.get(list[index - 1].id) || 0 : 0;
    }
    ends.set(step.id, start + duration);
    return {
      key: step.id,
      order: step.order || index + 1,
      title: step.title || `Step ${index + 1}`,
      start,
      duration,
      end: start + duration,
      done: !!step.done,
      current: step.id === currentKey,
      sources,
    };
  });
  const total = Math.max(1, ...rows.map((r) => r.end));
  for (const row of rows) {
    row.x = (row.start / total) * 100;
    row.w = Math.max((row.duration / total) * 100, 1.5);
  }
  const links = rows.flatMap((row) => row.sources.map((from) => ({ from, to: row.key })));
  return { total, rows, links };
}

/** Hour ticks for the timeline axis, at most about 6 labels. */
export function timeTicks(total) {
  const span = Math.max(1, Number(total) || 1);
  const steps = [15, 30, 60, 120, 240, 480];
  const every = steps.find((s) => span / s <= 6) || 960;
  const ticks = [];
  for (let t = 0; t <= span; t += every) {
    ticks.push({ min: t, x: (t / span) * 100, label: formatMinutes(t) });
  }
  return ticks;
}

export function planSummary(plan) {
  const angle = plan?.angle || {};
  const totals = plan?.pathTotals || {};
  const steps = Array.isArray(plan?.steps) ? plan.steps : [];
  const osMin = Number(totals.openSourceMinutes)
    || steps.reduce((sum, s) => sum + stepMinutes(s, 'open_source'), 0);
  const paidMin = Number(totals.paidMinutes)
    || steps.reduce((sum, s) => sum + stepMinutes(s, 'paid'), 0);
  const gainPct = Number.isFinite(Number(totals.gainPct)) && totals.gainPct != null
    ? Number(totals.gainPct)
    : osMin > 0 ? Math.round(((osMin - paidMin) * 1000) / osMin) / 10 : 0;
  const done = steps.filter((s) => s.done).length;
  return {
    kicker: plan?.label || 'Content plan',
    title: angle.oneLine || plan?.ideaTitle || plan?.title || plan?.label || 'Your plan',
    forWhom: angle.forWhom || '',
    whyNow: angle.whyNow || plan?.whyNow || '',
    test: angle.test || '',
    money: plan?.money?.claim || '',
    story: plan?.newsBrief?.headline || plan?.newsTitle || '',
    storyUrl: plan?.newsBrief?.publisherUrl || plan?.newsUrl || '',
    osMin,
    paidMin,
    gainPct,
    paidShare: osMin > 0 ? Math.min(100, Math.round((paidMin / osMin) * 100)) : 100,
    done,
    total: steps.length,
    pct: steps.length ? Math.round((done / steps.length) * 100) : 0,
  };
}

function oneLine(text, max = 160) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trimEnd()}…`;
}

/**
 * One page of the whole plan: a short digest plus one line per step.
 * Checklist text stays on each step for an in-place "in depth" view.
 */
export function siteBrief({ plan, steps, details, path, currentId } = {}) {
  const list = Array.isArray(steps) ? steps : (Array.isArray(plan?.steps) ? plan.steps : []);
  const summary = planSummary(plan ? { ...plan, steps: list } : { steps: list });
  const byKey = details && typeof details === 'object' ? details : {};
  const remainingMin = remainingMinutes(list, path);
  const briefSteps = list.map((step, index) => {
    const detail = byKey[step.id] || null;
    const kit = checklistFor(detail, step, path);
    return {
      id: step.id,
      order: step.order || index + 1,
      title: step.title || `Step ${index + 1}`,
      minutes: stepMinutes(step, path),
      done: !!step.done,
      current: !!currentId && step.id === currentId,
      goal: oneLine(detail?.goal || step.doneWhen || step.title || ''),
      lineCount: kit.lines.length,
      lines: kit.lines,
      fromAction: kit.fromAction,
      tools: toolsFor(detail, step, path).map((t) => t.name).filter(Boolean),
      example: outputExample(step, detail, kit.lines),
    };
  });
  return {
    title: summary.title,
    story: summary.story,
    storyUrl: summary.storyUrl,
    forWhom: summary.forWhom,
    whyNow: summary.whyNow,
    test: summary.test,
    done: summary.done,
    total: list.length,
    remainingMin,
    digest: siteDigest(summary, remainingMin, list.length),
    steps: briefSteps,
  };
}

const OUTPUT_RANK = { video: 0, cards: 1, audio: 2, links: 3, reminder: 4, doc: 5 };

function outputKind(name) {
  const n = String(name || '').toLowerCase();
  if (/\.(mp4|mkv|mov|webm)\b/.test(n)) return 'video';
  if (/cards\/|frames\/|thumb|\.(png|jpe?g|webp)\b|screenshot/.test(n)) return 'cards';
  if (/\.wav\b|voice-?over|audio/.test(n)) return 'audio';
  if (/\blinks?\b/.test(n)) return 'links';
  if (/reminder|calendar/.test(n)) return 'reminder';
  return 'doc';
}

function splitPieces(output) {
  const raw = String(output || '').replace(/\(from[^)]*\)/gi, '');
  const parts = [];
  let buf = '';
  let depth = 0;
  for (const ch of raw) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === '+' || ch === ',')) {
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts.length ? parts : ['Output'];
}

function durationOf(text) {
  const range = String(text || '').match(/(\d+)\s*[–-]\s*(\d+)\s*s/i);
  if (range) return `${range[1]}–${range[2]}s`;
  const one = String(text || '').match(/(?:≈|~|about\s*)?(\d+)\s*s\b/i);
  return one ? `${one[1]}s` : '';
}

function exampleLines(lines) {
  const parsed = (Array.isArray(lines) ? lines : [])
    .map((line, i) => parseMicroStep(line, i))
    .filter(Boolean)
    .map((item) => ({ ...item, full: item.fullBody || item.body || '' }));
  return foldRepeatedNews(parsed)
    .flatMap((item) => {
      if (item.kind === 'claims') return item.claims.map((text) => ({ label: '', text }));
      const text = String(item.copyText || item.body || item.fullBody || '').trim();
      if (!text || item.kind === 'do') return [];
      if (/facts/i.test(item.label) && text.includes(';')) {
        return text.split(/\s*;\s*/).map((part) => part.replace(/\.$/, '').trim()).filter(Boolean)
          .map((part) => ({ label: 'Fact', text: part }));
      }
      if (item.kind === 'outline' && item.chapters?.length) {
        return item.chapters.map((ch) => ({ label: String(ch.n), text: ch.title }));
      }
      const label = item.label && item.label !== 'Do' ? item.label : '';
      return [{ label, text }];
    })
    .slice(0, 6);
}

/**
 * A picture of the step's output: a file, a clip, cards, a post, or a reminder.
 * Lines come from this step's own checklist, then from the plan's sample script.
 */
export function outputExample(step, detail, lines) {
  const output = String(detail?.output || step?.output || '');
  const pieces = splitPieces(output || step?.title || 'Output').map((piece) => {
    const name = piece.replace(/\([^)]*\)/g, '').trim() || piece.trim();
    const note = (piece.match(/\(([^)]+)\)/) || [])[1] || '';
    return { name, note, kind: outputKind(name) };
  });
  pieces.sort((a, b) => OUTPUT_RANK[a.kind] - OUTPUT_RANK[b.kind]);
  const primary = pieces[0];
  const extras = [...new Set(pieces.slice(1).map((p) => p.kind).filter((k) => k !== primary.kind))];
  const sample = (Array.isArray(detail?.sampleLines) ? detail.sampleLines : [])
    .map((t) => String(t || '').trim())
    .filter(Boolean);
  const fromKit = exampleLines(lines);
  const sampleRows = sample.map((text) => ({ label: '', text }));
  let shown = fromKit;
  if ((primary.kind === 'cards' || primary.kind === 'video') && sampleRows.length) shown = sampleRows;
  else if (!fromKit.length && sampleRows.length) shown = sampleRows;
  shown = shown.slice(0, 6);
  const cardText = (sample.length ? sample : shown.map((row) => row.text)).slice(0, 4);
  return {
    kind: primary.kind,
    name: primary.name,
    note: primary.note.trim(),
    title: detail?.sampleTitle || step?.title || primary.name,
    caption: primary.kind === 'video' ? (sample[0] || shown[0]?.text || primary.note || '') : '',
    duration: durationOf(`${primary.note} ${output}`),
    lines: primary.kind === 'cards' ? [] : shown,
    cards: primary.kind === 'cards' ? cardText : [],
    extras,
  };
}

function siteDigest(summary, remainingMin, total) {
  const parts = [];
  if (summary.title) parts.push(summary.title.endsWith('.') ? summary.title : `${summary.title}.`);
  if (summary.forWhom) parts.push(`For ${summary.forWhom}.`);
  if (summary.whyNow) parts.push(`Why now: ${summary.whyNow}.`);
  if (summary.test) parts.push(`Pass if: ${summary.test}.`);
  if (summary.story) parts.push(`From: ${summary.story}.`);
  parts.push(`${summary.done} of ${total} steps done, ${formatMinutes(remainingMin)} left.`);
  return parts.join(' ');
}

export function remainingMinutes(steps, path) {
  return (Array.isArray(steps) ? steps : [])
    .filter((s) => !s.done)
    .reduce((sum, s) => sum + stepMinutes(s, path), 0);
}

export function nextOpenStep(steps) {
  const list = Array.isArray(steps) ? steps : [];
  return list.find((s) => !s.done) || null;
}

export function neighbours(steps, key) {
  const list = Array.isArray(steps) ? steps : [];
  const i = list.findIndex((s) => s.id === key);
  return {
    index: i,
    prev: i > 0 ? list[i - 1] : null,
    next: i >= 0 && i < list.length - 1 ? list[i + 1] : null,
  };
}

/** "Open the doc. Write three lines; save it." → ["Open the doc", "Write three lines", "save it"] */
export function splitAction(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])|;\s+|\n+/)
    .map((s) => s.replace(/\.$/, '').trim())
    .filter((s) => s.length > 1);
}

/**
 * Checklist lines for a step on a path. Server detail wins, then the plan step's own
 * micro-steps, then the step action split into lines (LinkedIn and carousel steps).
 */
export function checklistFor(detail, step, path) {
  const p = normalizePath(path);
  const pick = (...lists) => lists.find((l) => Array.isArray(l) && l.length) || [];
  const fromDetail = detail
    ? p === 'paid'
      ? pick(detail.paid?.microSteps)
      : p === 'free'
        ? pick(detail.free?.microSteps, detail.openSource?.microSteps)
        : pick(detail.openSource?.microSteps)
    : [];
  if (fromDetail.length) return { lines: fromDetail, fromAction: false };
  const fromStep = p === 'paid'
    ? pick(step?.paidMicroSteps, step?.microSteps)
    : pick(step?.microSteps);
  if (fromStep.length) return { lines: fromStep, fromAction: false };
  const lines = splitAction(step?.action || detail?.goal || '');
  return { lines, fromAction: lines.length > 0 };
}

/** Tools for the active path, from detail when loaded, else the plan step. */
export function toolsFor(detail, step, path) {
  const p = normalizePath(path);
  if (detail) {
    const list = p === 'paid'
      ? detail.paid?.tools
      : p === 'free'
        ? detail.freeNotOpenSource || detail.free?.tools
        : detail.openSource?.tools;
    if (Array.isArray(list) && list.length) return list;
  }
  const tool = p === 'paid' && step?.paidTool ? step.paidTool : step?.tool;
  const extra = p === 'paid' ? [] : [step?.captionTool, step?.altTool];
  return [tool, ...extra].filter((t) => t && (t.name || t.id));
}

export function tierBadge(tool) {
  const tier = String(tool?.tier || '').toLowerCase();
  const price = Number(tool?.priceInrMonth);
  if (tool?.openSource || tier === 'open_source') return { label: 'Open source', tone: 'open' };
  if (tier === 'paid' || price > 0) {
    return { label: price > 0 ? `Paid ₹${price.toLocaleString('en-IN')}/mo` : 'Paid', tone: 'paid' };
  }
  if (tier === 'freemium') return { label: 'Free tier', tone: 'free' };
  return { label: 'Free', tone: 'free' };
}
