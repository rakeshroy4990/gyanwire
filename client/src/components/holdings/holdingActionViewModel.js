/**
 * Pure view-model mapper for the action-first holdings card.
 * No I/O. Pass `today` (YYYY-MM-DD) as the second argument.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function asNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Accept either a percent (11.6) or a ratio (0.116). */
function asPercent(value) {
  const n = asNumber(value);
  if (n == null) return null;
  return n <= 1 ? Math.round(n * 1000) / 10 : Math.round(n * 10) / 10;
}

function formatInr(amount) {
  const n = asNumber(amount);
  if (n == null) return null;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

function parseIso(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatWhen(raw, today) {
  if (raw == null || raw === '' || raw === 'now' || raw === 'today') return 'today';
  if (typeof raw === 'object' && raw.type === 'now') return 'today';
  if (typeof raw === 'object' && raw.type === 'date' && raw.value) {
    return formatDayMonth(raw.value);
  }
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return formatDayMonth(raw);
  }
  if (typeof raw === 'string') return raw;
  return today ? 'today' : null;
}

function formatDayMonth(iso) {
  const ms = parseIso(iso);
  if (ms == null) return iso;
  const date = new Date(ms);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

function stepDateIso(step, today) {
  if (step?.when === 'now' || step?.when === 'today') return today;
  if (typeof step?.when === 'string' && /^\d{4}-\d{2}-\d{2}/.test(step.when)) return step.when.slice(0, 10);
  const trigger = step?.trigger;
  if (!trigger || trigger.type === 'now') return today;
  if (trigger.type === 'date' && trigger.value) return String(trigger.value).slice(0, 10);
  return today;
}

function weeksBetween(today, lastIso) {
  const start = parseIso(today);
  const end = parseIso(lastIso);
  if (start == null || end == null) return null;
  const days = Math.max(0, Math.ceil((end - start) / 86400000));
  return Math.max(1, Math.ceil(days / 7));
}

function readShares(step) {
  return asNumber(step?.shares ?? step?.qty);
}

function readAmount(step) {
  return asNumber(step?.amount ?? step?.approxValue);
}

function normalizeSteps(rawSteps) {
  if (!Array.isArray(rawSteps)) return [];
  return rawSteps
    .filter((step) => {
      if (!step) return false;
      if (step.action && step.action !== 'SELL') return false;
      return readShares(step) != null;
    })
    .map((step, index) => ({
      raw: step,
      n: asNumber(step.n) ?? index + 1,
      shares: readShares(step),
      amount: readAmount(step),
      whenRaw: step.when ?? step.trigger ?? step.window,
      note: step.note ?? step.why ?? null,
      done: step.done === true || step.state === 'done',
      cancelIf: step.cancelIf || null,
    }));
}

function analystsFrom(holding) {
  const ratings = holding?.ratings
    || holding?.published?.ratings
    || holding?.playbook?.published?.ratings
    || null;
  if (!Array.isArray(ratings) || ratings.length === 0) return null;
  let positive = 0;
  let total = 0;
  let any = false;
  for (const row of ratings) {
    const name = String(row?.name || '').trim();
    const count = asNumber(row?.value ?? row?.count);
    if (!name || count == null) continue;
    any = true;
    total += count;
    if (/^buy$/i.test(name) || /^outperform$/i.test(name)) positive += count;
  }
  if (!any) return null;
  return { positive, total };
}

function checkState(ready) {
  return ready ? 'ready' : 'missing';
}

function readChecks(holding) {
  const detail = holding?.detail || holding?.playbook?.detail || {};
  const explicit = holding?.checks;
  if (explicit) {
    return {
      tax: explicit.tax === 'ready' ? 'ready' : 'missing',
      fair: explicit.fair === 'ready' ? 'ready' : 'missing',
      quality: explicit.quality === 'ready' ? 'ready' : 'missing',
      trend: explicit.trend === 'ready' ? 'ready' : 'missing',
    };
  }
  const taxNote = detail.tax?.note || holding?.tax?.note || null;
  const taxReady = detail.tax != null
    && taxNote
    && taxNote !== 'Tax impact not estimated.';
  const fairReady = detail.valuation != null || holding?.fair != null || holding?.valuation != null;
  const qualityReady = detail.quality?.assessed === true || holding?.quality?.assessed === true;
  const trendReady = detail.trend != null || (holding?.trend != null && holding.trend !== '');
  const notAssessed = holding?.notAssessed || holding?.playbook?.notAssessed || [];
  return {
    tax: checkState(taxReady),
    fair: checkState(fairReady && !notAssessed.includes('fair value')),
    quality: checkState(qualityReady && !notAssessed.includes('quality gate')),
    trend: checkState(trendReady && !notAssessed.includes('trend')),
  };
}

function statusFrom(holding, weightNow, weightCap, sellSteps) {
  const call = String(holding?.call || holding?.playbook?.call || '').toUpperCase();
  if (call === 'REVIEW') return 'review';
  if (weightNow != null && weightCap != null && weightNow > weightCap && sellSteps.length) return 'trim';
  if (call === 'TRIM' && sellSteps.length) return 'trim';
  if (weightNow != null && weightCap != null && weightNow > weightCap) return 'trim';
  return 'ok';
}

function footnoteFrom(holding, sellSteps, weightNow) {
  if (holding?.footnote) return holding.footnote;
  const cancel = sellSteps.find((step) => step.cancelIf)?.cancelIf;
  if (cancel && /cap/i.test(cancel) && weightNow != null) {
    return `Plan cancels itself if you raise the cap to ${weightNow}% or higher.`;
  }
  if (cancel) {
    const prefix = ['Cancel', ' if:'].join('');
    const remaining = ['Cancel the remaining sells', ' if'].join('');
    return cancel
      .replace(new RegExp(`^${prefix}\\s*`, 'i'), '')
      .replace(new RegExp(`^${remaining}\\s*`, 'i'), 'Plan cancels itself if ');
  }
  return null;
}

/**
 * @param {object} holding existing holding / playbook row
 * @param {string} today YYYY-MM-DD
 * @param {{ valuation?: object, quality?: object, trend?: object }|null} [assessments]
 */
export function toActionViewModel(holding, today, assessments = null) {
  if (!holding || !today) {
    return {
      ticker: '',
      status: 'ok',
      headline: null,
      subline: null,
      weightNow: null,
      weightCap: null,
      weightAfter: null,
      steps: [],
      position: { shares: null, avg: null, price: null },
      analysts: null,
      tax: 'missing',
      assessments: assessments || { valuation: null, quality: null, trend: null },
      footnote: null,
      reviewOn: null,
    };
  }

  const ticker = holding.ticker || holding.symbol || holding.playbook?.symbol || '';
  const weightNow = asPercent(holding.weight ?? holding.playbook?.weight);
  const weightCap = asPercent(holding.cap ?? holding.weightCap ?? holding.playbook?.thresholds?.W_CAP);
  const rawSteps = holding.steps || holding.playbook?.steps || [];
  const sellSteps = normalizeSteps(rawSteps);

  const status = statusFrom(holding, weightNow, weightCap, sellSteps);
  const stepsForUi = status === 'ok' ? [] : sellSteps;

  let sawNext = false;
  const steps = stepsForUi.map((step) => {
    let state;
    if (step.done) state = 'done';
    else if (!sawNext) {
      state = 'next';
      sawNext = true;
    } else state = 'later';
    return {
      n: step.n,
      shares: step.shares,
      amount: step.amount,
      when: formatWhen(step.whenRaw, today),
      note: step.note,
      state,
      dateIso: stepDateIso(step.raw || step, today),
    };
  });

  const totalShares = steps.reduce((sum, step) => sum + (step.shares || 0), 0);
  const totalAmount = steps.reduce((sum, step) => sum + (step.amount || 0), 0);
  const lastDate = steps.length ? steps[steps.length - 1].dateIso : null;
  const weeks = steps.length ? weeksBetween(today, lastDate) : null;

  let headline = null;
  let subline = null;
  if (status === 'trim' && totalShares > 0) {
    headline = weeks != null
      ? `Sell ${totalShares} shares over ${weeks} weeks`
      : `Sell ${totalShares} shares`;
    const amountText = formatInr(totalAmount);
    const from = weightNow != null ? `${weightNow}%` : null;
    const to = weightCap != null ? `${weightCap}%` : null;
    if (from && to && amountText) {
      subline = `Brings ${ticker} from ${from} back to your ${to} cap. Raises about ${amountText}.`;
    } else if (from && to) {
      subline = `Brings ${ticker} from ${from} back to your ${to} cap.`;
    }
  } else if (status === 'review') {
    headline = holding.headline || (ticker ? `Review ${ticker}` : 'Review this holding');
    if (weightNow != null && weightCap != null) {
      subline = `${ticker} is ${weightNow}% of the book against your ${weightCap}% cap.`;
    } else {
      subline = holding.subline || null;
    }
  } else if (status === 'ok') {
    headline = ticker ? `${ticker} is inside your cap` : 'Inside your cap';
    if (weightNow != null && weightCap != null) {
      subline = `${ticker} is ${weightNow}% of the book, under your ${weightCap}% cap.`;
    }
  }

  const shares = asNumber(holding.shares ?? holding.quantity ?? holding.position?.quantity);
  const avg = asNumber(holding.avg ?? holding.averagePrice ?? holding.position?.averagePrice);
  const price = asNumber(holding.price ?? holding.position?.price);

  const weightAfter = status === 'trim' && weightCap != null ? weightCap : weightNow;
  const checks = readChecks(holding);
  const live = assessments || holding.assessments || null;

  const mappedSteps = steps.map((step, index) => {
    const { dateIso, ...rest } = step;
    let note = rest.note;
    let when = rest.when;
    if (live?.trend?.state === 'ready' && live.trend.detail?.intoStrength && index === 1) {
      note = 'Triggered early: price in strength';
      when = 'today';
    }
    if (live?.valuation?.state === 'ready'
      && live.valuation.detail?.mid != null
      && price != null
      && price >= live.valuation.detail.mid
      && index === 2) {
      note = 'Triggered early: price at fair value';
      when = 'today';
    }
    if (index === 0 && (live?.quality?.verdict === 'fail' || live?.trend?.verdict === 'downtrend')) {
      note = 'Weak signals — consider selling steps 1 and 2 sooner';
    }
    void dateIso;
    return { ...rest, note, when };
  });

  let footnote = status === 'trim' ? footnoteFrom(holding, sellSteps, weightNow) : null;
  if (live?.trend?.state === 'error' && status === 'trim') {
    footnote = footnote
      ? `${footnote} Trend data unavailable — using dates.`
      : 'Trend data unavailable — using dates.';
  }

  return {
    ticker,
    status,
    headline,
    subline,
    weightNow,
    weightCap,
    weightAfter,
    steps: mappedSteps,
    position: { shares, avg, price },
    analysts: analystsFrom(holding),
    tax: checks.tax,
    assessments: {
      valuation: live?.valuation || null,
      quality: live?.quality || null,
      trend: live?.trend || null,
    },
    footnote,
    reviewOn: holding.reviewOn || holding.playbook?.reviewOn || null,
  };
}
