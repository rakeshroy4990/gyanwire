/** Pure presentation helpers for the portfolio health summary. No side effects. */

export function joinNames(names = []) {
  const list = (names || []).map((name) => String(name || '').trim()).filter(Boolean);
  if (list.length === 0) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

export function formatINR(value) {
  const amount = Number(value);
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function confidenceLabel(confidence) {
  const level = String(confidence || 'low').toLowerCase();
  if (level === 'high') return 'High confidence';
  if (level === 'medium') return 'Medium confidence';
  return 'Low confidence';
}

export function buildHeadline(model = {}) {
  const score = Number(model.score) || 0;
  const goodThreshold = Number(model.goodThreshold) || 75;
  const overCap = model.overCapHoldings || [];
  if (score >= goodThreshold) return 'Your portfolio is in good shape.';
  if (overCap.length > 0) return "Your portfolio is top-heavy, but you don't need to sell.";
  return 'Your portfolio needs a few improvements.';
}

export function buildSupport(model = {}) {
  const overCap = model.overCapHoldings || [];
  if (overCap.length > 0) {
    const names = joinNames(overCap);
    const isAre = overCap.length === 1 ? 'is' : 'are';
    const themIt = overCap.length === 1 ? 'it' : 'them';
    const capPct = Number(model.capPct) || 7;
    let text = `${names} ${isAre} above your ${capPct}% cap. Pause adding to ${themIt} and spread new money across more holdings.`;
    // Plan: append only when ALL over-cap holdings are flagged strong; wording is the literal phrase.
    if (model.overCapAllStrong) {
      text += ' Both look strong, so hold them.';
    }
    return text;
  }
  return 'Keep adding gradually and review again next month.';
}

/**
 * Build the visible next-step cards (already filtered + renumbered).
 */
export function buildNextStepCards(model = {}) {
  const overCap = model.overCapHoldings || [];
  const extra = Number(model.extraHoldingsCount) || 0;
  const coveragePct = Number(model.coveragePct) || 0;
  const newMoneyInr = Number(model.newMoneyInr) || 0;
  const candidates = [];

  if (overCap.length > 0) {
    candidates.push({
      kind: 'pause',
      tagSuffix: 'PAUSE',
      tagColor: 'var(--hs-amber-text)',
      title: `Stop adding to ${joinNames(overCap)}`,
      body: "Hold what you have. Just don't put more in.",
    });
  }
  if (extra > 0) {
    candidates.push({
      kind: 'spread',
      tagSuffix: 'SPREAD',
      tagColor: 'var(--hs-green)',
      title: `Put new money into ${extra} more holdings`,
      body: `Room for about ${formatINR(newMoneyInr)} of fresh investment.`,
    });
  }
  if (coveragePct < 80) {
    candidates.push({
      kind: 'unlock',
      tagSuffix: 'UNLOCK',
      tagColor: 'var(--hs-red-chip-tx)',
      title: 'Map your remaining holdings',
      body: `Only ${coveragePct}% of your equity has sector data. Mapping the rest raises confidence and unlocks gap analysis.`,
    });
  }

  if (candidates.length === 0) {
    return {
      heading: 'Your next step',
      cards: [{
        kind: 'clear',
        tag: 'ALL CLEAR',
        tagColor: 'var(--hs-green)',
        title: 'Nothing needs fixing right now',
        body: 'Check back after your next contribution.',
      }],
    };
  }

  const cards = candidates.map((card, index) => ({
    ...card,
    tag: `${index + 1} · ${card.tagSuffix}`,
  }));

  const n = cards.length;
  const heading = n === 1
    ? 'Your next step'
    : n === 3
      ? 'Your next 3 steps'
      : `Your next ${n} steps`;

  return { heading, cards };
}
