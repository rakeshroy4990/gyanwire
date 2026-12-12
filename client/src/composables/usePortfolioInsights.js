import { computed, ref, unref, watch } from 'vue';
import { useAuth } from './useAuth.js';
import { portfolioInsights } from '../services/portfolio/insights.js';
import { presentStats, visibleMargins } from '../services/portfolio/present.js';
import { loadPortfolioReference } from '../services/portfolio/reference.js';
import { isReviewSnoozed } from '../services/portfolio/cards.js';
import { loadReviews, markReviewed, rememberVisit } from '../services/portfolio/snapshot.js';

export function shareInsightRows(rows) {
  return (rows || []).map((row) => ({
    symbol: row.symbol,
    name: row.name || '',
    quantity: row.quantity,
    lastPrice: row.price,
    averagePrice: row.average,
    value: row.value,
    pnl: row.pnl,
    dayChange: row.dayChange,
    dayChangePercentage: row.dayChangePct,
  }));
}

export function fundInsightRows(rows) {
  return (rows || []).filter((fund) => fund?.name).map((fund) => ({
    symbol: fund.name,
    assetClass: 'mf',
    quantity: 1,
    lastPrice: fund.current,
    averagePrice: fund.invested,
    pnl: fund.pnl,
  }));
}

export function kiteSessionExpired(notice, error) {
  return /connect again|needs you to connect|sign-in was closed|did not connect|could not finish connecting/i
    .test(`${notice || ''} ${error || ''}`);
}

/** Refresh reopens OAuth only when the broker session itself is dead — not on a temporary block. */
export function shouldReconnectAfterRefresh(data, errorCode = '') {
  if (data?.needsReconnect === true) return true;
  return errorCode === 'KITE_UNAUTHORIZED'
    || errorCode === 'TICKERTAPE_UNAUTHORIZED'
    || errorCode === 'TICKERTAPE_SCOPE';
}

/**
 * Loads reference data and the last-visit snapshot, then returns the summary view model.
 * `source` is a ref, computed, or plain object: { holdings, cash, news, events, margins }.
 */
export function usePortfolioInsights(source) {
  const { userId } = useAuth();
  const reference = ref(null);
  const sinceVisit = ref(null);
  const reviews = ref({});
  let token = 0;
  let visitKey = '';

  async function reloadReviews() {
    reviews.value = await loadReviews(userId.value || 'local');
  }

  reloadReviews();

  async function reloadReference() {
    const current = ++token;
    const data = await loadPortfolioReference();
    if (current !== token) return;
    reference.value = data;
  }

  reloadReference();

  const base = computed(() => {
    const input = unref(source) || {};
    const cached = reference.value || {};
    const marginUsed = (input.margins || []).reduce((total, row) => {
      const used = Number(row?.used);
      return total + (Number.isFinite(used) && used > 0 ? used : 0);
    }, 0);
    const snoozed = Object.entries(reviews.value || {})
      .filter(([, at]) => isReviewSnoozed(at))
      .map(([id]) => id);
    return portfolioInsights({
      holdings: input.holdings || [],
      cash: input.cash ?? null,
      news: input.news || [],
      events: input.events?.length ? input.events : (cached.events || []),
      reference: cached,
      marginUsed,
      snoozed,
    });
  });

  watch(
    () => [base.value?.stats?.totalValue, userId.value],
    async ([total, id]) => {
      if (total == null) {
        sinceVisit.value = null;
        visitKey = '';
        return;
      }
      const key = `${id || 'local'}:${total}:${base.value?.score?.scoreVersion || ''}`;
      if (visitKey === key) return;
      visitKey = key;
      sinceVisit.value = await rememberVisit(id || 'local', {
        totalValue: total,
        score: base.value?.score?.total ?? null,
        scoreVersion: base.value?.score?.scoreVersion ?? null,
        pillars: base.value?.score?.pillars || [],
        symbols: (base.value?.rows || []).map((row) => row.symbol),
        completedStepIds: Object.keys(reviews.value || {}),
      });
    },
    { immediate: true },
  );

  const view = computed(() => {
    const input = unref(source) || {};
    return {
      ...base.value,
      statLines: presentStats(base.value.stats),
      marginLines: visibleMargins(input.margins),
      extras: {
        ...base.value.extras,
        sinceVisit: sinceVisit.value,
      },
    };
  });

  async function review(stepId) {
    reviews.value = await markReviewed(userId.value || 'local', stepId);
  }

  return { view, reloadReference, review };
}
