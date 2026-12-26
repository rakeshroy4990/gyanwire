/**
 * One Deep Analysis decision for size, trim, keep, and profit booking.
 * Missing caps or prices stay null. Profit booking below the cap is off
 * unless the caller turns it on.
 */

function num(value) {
  if (value == null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatPricePlain(value) {
  const n = num(value);
  if (n == null) return '—';
  const hasPaise = Math.abs(n - Math.round(n)) > 0.001;
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(n)}`;
}

export function resolveSizeCap({ ratingCap = null, userCap = null } = {}) {
  const user = num(userCap);
  const rating = num(ratingCap);
  if (user == null && rating == null) return null;
  if (user == null) return rating;
  if (rating == null) return user;
  return Math.min(rating, user);
}

export function roundUpToLot(shares, lotSize) {
  const count = num(shares);
  if (count == null || count <= 0) return 0;
  const lot = num(lotSize);
  if (lot == null || lot <= 0) return Math.ceil(count);
  return Math.ceil(count / lot) * lot;
}

function profitTranchesFrom({ enabled, sellableLeft, prices }) {
  if (!enabled) return [];
  const rising = (prices || [])
    .map((price) => num(price))
    .filter((price) => price != null && price > 0);
  for (let i = 1; i < rising.length; i += 1) {
    if (!(rising[i] > rising[i - 1])) return [];
  }
  if (!rising.length || !(sellableLeft > 0)) return [];
  const base = Math.floor(sellableLeft / rising.length);
  let left = sellableLeft;
  return rising.map((price, index) => {
    const shares = index === rising.length - 1 ? left : base;
    left -= shares;
    return { price, shares };
  }).filter((row) => row.shares > 0);
}

export function decidePosition({
  qty = null,
  sellableQty = null,
  price = null,
  portfolioValue = null,
  ratingCap = null,
  userCap = null,
  lotSize = null,
  blocked = false,
  profitBookingEnabled = false,
  profitPrices = [],
  advInr = null,
} = {}) {
  const held = num(qty);
  const sellable = num(sellableQty);
  const livePrice = num(price);
  const portfolio = num(portfolioValue);
  const cap = resolveSizeCap({ ratingCap, userCap });

  if (blocked || held == null || livePrice == null || livePrice <= 0) {
    return {
      state: 'BLOCKED',
      cap,
      excessInr: null,
      trimShares: 0,
      profitShares: 0,
      profitTranches: [],
      keepShares: held,
      trimPrice: null,
      remainingShares: null,
      remainingNote: null,
      advRatio: null,
      advNote: null,
    };
  }

  if (cap == null || portfolio == null || portfolio <= 0) {
    return {
      state: 'BLOCKED',
      cap,
      excessInr: null,
      trimShares: 0,
      profitShares: 0,
      profitTranches: [],
      keepShares: held,
      trimPrice: null,
      remainingShares: null,
      remainingNote: null,
      advRatio: null,
      advNote: null,
    };
  }

  const positionValue = held * livePrice;
  const capValue = cap * portfolio;
  const excessInr = Math.max(0, positionValue - capValue);
  const neededShares = excessInr > 0 ? excessInr / livePrice : 0;
  const roundedNeed = excessInr > 0 ? roundUpToLot(neededShares, lotSize) : 0;
  const available = sellable == null ? held : Math.max(0, sellable);
  const trimShares = Math.min(available, roundedNeed);
  const remainingShares = Math.max(0, roundedNeed - trimShares);
  const sellableLeft = Math.max(0, available - trimShares);
  const profitTranches = profitTranchesFrom({
    enabled: Boolean(profitBookingEnabled) && excessInr <= 0,
    sellableLeft,
    prices: profitPrices,
  });
  const profitShares = profitTranches.reduce((sum, row) => sum + row.shares, 0);
  const keepShares = held - trimShares - profitShares;
  const orderInr = trimShares * livePrice;
  const adv = num(advInr);
  const advRatio = adv != null && adv > 0 && orderInr > 0 ? orderInr / adv : null;
  const state = excessInr > 0 ? 'OVER_CAP' : 'AT_OR_BELOW_CAP';

  return {
    state,
    cap,
    excessInr,
    trimShares,
    profitShares,
    profitTranches,
    keepShares,
    trimPrice: trimShares > 0 ? livePrice : null,
    remainingShares: remainingShares > 0 ? remainingShares : 0,
    remainingNote: remainingShares > 0
      ? `${remainingShares} shares stay above the cap because they are unsettled, pledged, or outside a sellable lot.`
      : null,
    advRatio,
    advNote: advRatio == null
      ? null
      : (advRatio > 1
        ? `This sell is ${advRatio.toFixed(2)} times average daily volume.`
        : `This sell is ${advRatio < 0.01 ? advRatio.toPrecision(2) : advRatio.toFixed(2)} of average daily volume.`),
  };
}

export function applyDecisionToPlan(plan, decision) {
  if (!plan || !decision) return plan;
  const next = { ...plan, decision };
  if (decision.state === 'BLOCKED') return next;

  if (decision.state === 'OVER_CAP') {
    const shares = decision.trimShares;
    const price = decision.trimPrice;
    const value = shares * price;
    next.action = {
      code: 'trim',
      badge: 'Trim Some (Reduce Size)',
      title: `Keep ${plan.symbol}, but trim the shares above the size cap`,
      subtitle: [
        `Sell ${shares} shares at today’s price to bring this holding back to the size cap.`,
        decision.remainingNote,
        decision.advNote,
      ].filter(Boolean).join(' '),
      tone: 'mixed',
    };
    next.amountRange = {
      kind: 'sell',
      label: 'Sell this slice now',
      minInr: value,
      maxInr: value,
      minShares: shares,
      maxShares: shares,
      sharePrice: price,
      note: decision.remainingNote || 'Size trim is counted at today’s price. Sale money stays in the portfolio total.',
    };
    next.nextSteps = [
      {
        stepNumber: 1,
        actionLabel: 'Trim the shares above the cap',
        timing: 'At today’s price',
        triggerPrice: price,
        triggerText: `At today’s price ${formatPricePlain(price)}`,
        amountMinInr: value,
        amountMaxInr: value,
        minShares: shares,
        maxShares: shares,
        reason: 'A size trim is offered at the market price, not at a later target.',
        cancelIf: 'Skip this step if the holding is already back inside the size cap.',
      },
      {
        stepNumber: 2,
        actionLabel: 'Keep the remaining shares',
        timing: 'After the trim',
        triggerPrice: null,
        triggerText: 'No further sale',
        amountMinInr: 0,
        amountMaxInr: 0,
        minShares: 0,
        maxShares: 0,
        reason: `Keep ${decision.keepShares} shares. Profit booking below the cap is off.`,
        cancelIf: decision.remainingNote || 'Re-check the holding if unsettled or pledged shares become sellable.',
      },
    ];
    const ladder = plan.staggeredStrategy || {};
    next.staggeredStrategy = {
      ...ladder,
      profitLadder: {
        ...(ladder.profitLadder || {}),
        title: 'Reduce',
        tabLabel: 'Reduce',
        summary: `Sell ${shares} shares at today’s price and keep ${decision.keepShares}.`,
        maxBookPct: plan.position?.shares ? Math.round((shares / plan.position.shares) * 100) : 0,
        coreHoldPct: plan.position?.shares ? Math.round((decision.keepShares / plan.position.shares) * 100) : 100,
        coreShares: decision.keepShares,
        coreEstInr: decision.keepShares * (plan.position?.currentPrice || price || 0),
        showCore: true,
        coreWhy: 'Keeps the shares that fit inside the size cap.',
        taxNudge: '',
        tranches: shares > 0 ? [{
          id: 'trim-1',
          label: 'Trim 1 · Size cap',
          pct: plan.position?.shares ? Math.round((shares / plan.position.shares) * 100) : 0,
          shares,
          triggerPrice: price,
          triggerText: `At today’s price ${formatPricePlain(price)}`,
          estInr: value,
          purpose: 'Sells only the shares above the size cap, at today’s price.',
          pauseIf: 'Skip if the holding is already inside the size cap.',
        }] : [],
      },
      buyLadder: {
        ...(ladder.buyLadder || {}),
        summary: 'This holding is over the size cap, so no purchase is planned.',
        tranches: [],
      },
    };
    next.waitForAverageAvailable = false;
    return next;
  }

  const convertedFromSale = plan.action?.code === 'trim' || plan.action?.code === 'sell';
  const ownedHold = plan.position?.owned && (convertedFromSale || plan.action?.code === 'hold');
  if (convertedFromSale) {
    next.action = {
      code: 'hold',
      badge: 'Hold & Let It Work',
      title: `No size trim is needed for ${plan.symbol} today`,
      subtitle: 'This holding is inside the size cap. Profit booking below the cap is off.',
      tone: 'good',
    };
    next.amountRange = {
      kind: 'hold',
      label: 'Keep holding',
      minInr: 0,
      maxInr: 0,
      minShares: 0,
      maxShares: 0,
      sharePrice: plan.position?.currentPrice ?? null,
      note: 'Profit booking below the cap is off.',
    };
  } else if (ownedHold) {
    next.action = {
      ...plan.action,
      title: `No size trim is needed for ${plan.symbol} today`,
    };
  }

  const profitBookingOff = !(decision.profitShares > 0);
  const ladder = plan.staggeredStrategy || {};
  const keptSteps = convertedFromSale
    ? [{
      stepNumber: 1,
      actionLabel: 'Keep holding',
      timing: 'Right now',
      triggerPrice: null,
      triggerText: `Keep ${decision.keepShares} shares`,
      amountMinInr: 0,
      amountMaxInr: 0,
      minShares: 0,
      maxShares: 0,
      reason: 'This holding is inside the size cap. Profit booking below the cap is off.',
      cancelIf: 'Re-check if the holding grows above the size cap.',
    }]
    : (next.nextSteps || []).filter((step) => !(profitBookingOff && /sell|trim|reduce|book|profit booking|core stake/i.test(step.actionLabel || '')));
  next.nextSteps = keptSteps.map((step, index) => ({
    ...step,
    stepNumber: index + 1,
    timing: String(step.timing || '').replace(
      /Next 2–4 weeks|Over the next 1–2 months|Over next 1–2 months|Today or this week|Today \/ this week|This week, on a green day/g,
      'When the trigger price is reached',
    ),
  }));
  if (profitBookingOff && plan.guardrails?.downgradeTriggers) {
    next.guardrails = {
      ...plan.guardrails,
      downgradeTriggers: plan.guardrails.downgradeTriggers.map((line) => (
        String(line).replace(/trim some profit/gi, 'trim the extra shares')
      )),
    };
  }
  next.waitForAverageAvailable = false;
  next.staggeredStrategy = {
    ...ladder,
    profitLadder: {
      ...(ladder.profitLadder || {}),
      title: profitBookingOff ? 'Hold' : (ladder.profitLadder?.title || 'Hold'),
      tabLabel: profitBookingOff ? 'Hold' : (ladder.profitLadder?.tabLabel || 'Hold'),
      summary: profitBookingOff
        ? 'Keep holding. Profit booking below the cap is off.'
        : (ladder.profitLadder?.summary || ''),
      taxNudge: profitBookingOff ? '' : (ladder.profitLadder?.taxNudge || ''),
      coreWhy: profitBookingOff
        ? 'Keeps the shares that fit inside the size cap.'
        : (ladder.profitLadder?.coreWhy || ''),
      tranches: profitBookingOff ? [] : (decision.profitTranches || []).map((row, index) => ({
        id: `profit-${index + 1}`,
        label: `Book ${index + 1}`,
        shares: row.shares,
        triggerPrice: row.price,
        triggerText: `At ${formatPricePlain(row.price)}`,
        estInr: row.shares * row.price,
      })),
      coreShares: decision.keepShares,
      maxBookPct: profitBookingOff ? 0 : (ladder.profitLadder?.maxBookPct || 0),
      coreHoldPct: profitBookingOff ? 100 : (ladder.profitLadder?.coreHoldPct || 100),
      showCore: true,
    },
  };
  return next;
}
