import { formatINR } from '../summaryCopy.js';
import { ratedCandidates } from '../../../composables/useRatedCandidates.js';
import { THRESHOLDS as T } from '../thresholds.js';

/**
 * One-line explanation of how extraHoldingsCount / newMoneyInr were derived.
 * Avoids repeating the title rupee amount or the strip's "N new holdings" count (R11).
 */
export function spreadHowWeGotLine({ capPct } = {}) {
  const unitPct = Math.round((T.MOVE_NEW_POSITION_WEIGHT || 0.03) * 100);
  const cap = Number(capPct) || 7;
  return `Counted from soft-cap dilution: new money needed to bring your largest holding to ${cap}%, split into ~${unitPct}% positions.`;
}

export function shouldShowHonestyNote(coveragePct) {
  return Number(coveragePct) < 80;
}

export function honestyNoteText(coveragePct) {
  return `Sector data covers only ${coveragePct}% of your equity, so diversification fit cannot be confirmed. Map the remaining holdings before using this scenario to judge your sector mix.`;
}

export function canShowStockView(stockRouteName) {
  return Boolean(stockRouteName);
}

export function canShowWatchlist(watchlistAddFn) {
  return typeof watchlistAddFn === 'function';
}

export function footerWatchlistDisabled(selectedCount) {
  return !(Number(selectedCount) > 0);
}

/**
 * Pure drawer payload used by SpreadDrawer and unit tests.
 */
export function buildSpreadDrawerState({
  model,
  stockRouteName = '',
  watchlistAddFn = null,
  recommendations = null,
} = {}) {
  const spread = model?.spread || {};
  const extra = Number(spread.extraHoldingsCount ?? model?.extraHoldingsCount) || 0;
  const newMoneyInr = Number(spread.newMoneyInr ?? model?.newMoneyInr) || 0;
  const coveragePct = Number(spread.coveragePct ?? model?.coveragePct) || 0;
  const candidates = ratedCandidates(recommendations, spread.heldSymbols || [], extra);

  return {
    titleAmount: formatINR(newMoneyInr),
    howWeGot: spreadHowWeGotLine({ capPct: model?.capPct }),
    extraHoldingsCount: extra,
    perHoldingInr: Number(spread.perHoldingInr) || 0,
    perHoldingWasCapped: Boolean(spread.perHoldingWasCapped),
    capPct: Number(model?.capPct) || 7,
    coveragePct,
    showHonestyNote: shouldShowHonestyNote(coveragePct),
    honestyNote: honestyNoteText(coveragePct),
    candidates,
    showView: canShowStockView(stockRouteName),
    showWatchlist: canShowWatchlist(watchlistAddFn),
    stockRouteName: stockRouteName || '',
  };
}
