import { COSTS, DRIFT_BAND, MIN_TRADE_RUPEES, MIN_TRADE_WEIGHT, TAX, TILT_BAND, TURNOVER_CAP } from './thresholds.js';

export function planRebalance({ rows, sectors, portfolioValue, settings, now }) {
  const band = settings.driftBand ?? DRIFT_BAND;
  const cap = settings.turnoverCap ?? TURNOVER_CAP;
  const minValue = Math.max(MIN_TRADE_RUPEES, (settings.minTradeWeight ?? MIN_TRADE_WEIGHT) * portfolioValue);
  const targets = sectors
    .filter((sector) => sector.id !== 'Unclassified')
    .map((sector) => ({
      sector: sector.id,
      current: sector.weight,
      target: targetWeight(sector, settings),
    }));
  const desired = [];
  for (const target of targets) {
    const drift = target.current - target.target;
    if (Math.abs(drift) <= band + 1e-9) continue;
    const value = Math.abs(drift) * portfolioValue;
    if (value < minValue) continue;
    desired.push({ target, side: drift > 0 ? 'sell' : 'buy', value });
  }
  const desiredSells = desired.filter((item) => item.side === 'sell').reduce((sum, item) => sum + item.value, 0);
  const scale = portfolioValue > 0 && desiredSells / portfolioValue > cap
    ? (cap * portfolioValue) / desiredSells
    : 1;
  const trades = [];
  for (const item of desired) {
    const value = item.value * scale;
    if (value < minValue) continue;
    if (item.side === 'sell') trades.push(...sellTrades(item.target, value, rows, now, portfolioValue));
    else trades.push(buyTrade(item.target, value, portfolioValue));
  }
  const sold = trades.filter((trade) => trade.side === 'sell').reduce((sum, trade) => sum + trade.value, 0);
  const bought = trades.filter((trade) => trade.side === 'buy').reduce((sum, trade) => sum + trade.value, 0);
  const tax = taxEstimate(trades);
  return {
    targets,
    trades,
    costEstimate: costEstimate(sold, bought),
    taxEstimate: tax.amount,
    taxNote: tax.note,
    turnoverPct: portfolioValue > 0 ? sold / portfolioValue : 0,
    scaled: scale < 1 - 1e-9,
  };
}

function targetWeight(sector, settings) {
  if (settings.targets && Number.isFinite(settings.targets[sector.id])) return Math.max(0, settings.targets[sector.id]);
  const tiltBand = TILT_BAND[settings.riskProfile] ?? TILT_BAND.balanced;
  const raw = settings.tilts?.[sector.id] ?? 0;
  const tilt = settings.intent?.[sector.id] ? raw : clamp(raw, -tiltBand, tiltBand);
  return Math.max(0, sector.bench + tilt);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function sellTrades(target, rupees, rows, now, portfolioValue) {
  const members = rows.filter((row) => row.sector === target.sector && row.value > 0)
    .sort((a, b) => b.value - a.value);
  if (!members.length) return [];
  const lotted = members.flatMap((row) => (row.lots || []).map((lot) => ({ row, lot })));
  if (!lotted.length) {
    return members.reduce((trades, row) => {
      if (trades.reduce((sum, trade) => sum + trade.value, 0) >= rupees - 1e-6) return trades;
      const remaining = rupees - trades.reduce((sum, trade) => sum + trade.value, 0);
      const value = Math.min(row.value, remaining);
      trades.push(trade({
        side: 'sell',
        sector: target.sector,
        symbol: row.symbol,
        value,
        weight: portfolioValue > 0 ? value / portfolioValue : 0,
        reason: 'Above the target, and no tax lots are on file. The largest name is reviewed first.',
      }));
      return trades;
    }, []);
  }
  const ordered = lotted.sort((a, b) => lotRank(a, now) - lotRank(b, now) || a.lot.cost - b.lot.cost);
  let remaining = rupees;
  const trades = [];
  for (const item of ordered) {
    if (remaining <= 1e-6) break;
    const price = item.row.price;
    if (!Number.isFinite(price) || price <= 0) continue;
    const lotValue = item.lot.quantity * price;
    const value = Math.min(lotValue, remaining);
    const shares = value / price;
    const long = isLong(item.lot.boughtOn, now);
    trades.push(trade({
      side: 'sell',
      sector: target.sector,
      symbol: item.row.symbol,
      lotId: item.lot.id,
      shares,
      value,
      weight: portfolioValue > 0 ? value / portfolioValue : 0,
      gain: shares * (price - item.lot.cost),
      long,
      reason: long
        ? 'Long-term lot. Losses are reviewed before gains.'
        : 'Short-term lot, reviewed after long-term lots.',
    }));
    remaining -= value;
  }
  return trades;
}

function lotRank(item, now) {
  const price = item.row.price;
  const gain = price - item.lot.cost;
  if (gain < 0) return 0;
  return isLong(item.lot.boughtOn, now) ? 1 : 2;
}

function isLong(boughtOn, now) {
  const bought = new Date(boughtOn);
  if (Number.isNaN(bought.getTime())) return false;
  const cutoff = new Date(bought);
  cutoff.setMonth(cutoff.getMonth() + TAX.longMonths);
  return now >= cutoff;
}

function buyTrade(target, rupees, portfolioValue) {
  return trade({
    side: 'buy',
    sector: target.sector,
    symbol: '',
    value: rupees,
    weight: portfolioValue > 0 ? rupees / portfolioValue : 0,
    reason: 'Below the target by more than the drift band. A sector index fund keeps this to one bet.',
  });
}

function trade(fields) {
  return {
    lotId: null,
    shares: null,
    gain: null,
    long: null,
    weight: null,
    ...fields,
  };
}

function taxEstimate(trades) {
  const sells = trades.filter((tradeRow) => tradeRow.side === 'sell');
  if (!sells.length) return { amount: 0, note: 'No sells.' };
  if (sells.some((tradeRow) => tradeRow.gain == null)) {
    return { amount: null, note: 'Tax is not assessed because one or more sells have no lot cost.' };
  }
  let ltcg = 0;
  let stcg = 0;
  for (const tradeRow of sells) {
    if (tradeRow.long) ltcg += tradeRow.gain;
    else stcg += tradeRow.gain;
  }
  const amount = Math.max(0, ltcg - TAX.ltcgExemption) * TAX.ltcgRate + Math.max(0, stcg) * TAX.stcgRate;
  return { amount, note: TAX.note };
}

function costEstimate(sold, bought) {
  const traded = sold + bought;
  return sold * COSTS.sttSell + traded * (COSTS.slippage + COSTS.other + COSTS.brokerage);
}
