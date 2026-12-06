import { EQUITY_DELIVERY } from './taxRates.js';

export function estimateSaleTax(lots, sellQuantity, sellPrice, sellOn, rates = EQUITY_DELIVERY) {
  if (!Array.isArray(lots) || !lots.length) {
    return { note: 'Tax impact not estimated.', tax: null, longTermInDays: null };
  }
  const ordered = [...lots]
    .filter((lot) => lot.quantity > 0 && lot.acquiredOn)
    .sort((a, b) => new Date(a.acquiredOn) - new Date(b.acquiredOn));
  if (!ordered.length || !(sellQuantity > 0) || !(sellPrice > 0)) {
    return { note: 'Tax impact not estimated.', tax: null, longTermInDays: null };
  }
  let left = sellQuantity;
  let stcg = 0;
  let ltcg = 0;
  for (const lot of ordered) {
    if (left <= 0) break;
    const qty = Math.min(left, lot.quantity);
    const gain = (sellPrice - lot.price) * qty;
    const long = monthsBetween(lot.acquiredOn, sellOn) >= rates.holdingMonthsLong;
    if (long) ltcg += gain;
    else stcg += gain;
    left -= qty;
  }
  if (left > 0) return { note: 'Tax impact not estimated.', tax: null, longTermInDays: null };
  const taxableLtcg = Math.max(0, ltcg - rates.ltcgExemptionInr);
  const taxableStcg = Math.max(0, stcg);
  const beforeCess = taxableStcg * rates.stcgRate + taxableLtcg * rates.ltcgRate;
  const tax = Math.round(beforeCess * (1 + rates.cessRate));
  return {
    note: taxNote(stcg, ltcg, tax, rates),
    tax,
    stcg,
    ltcg,
    longTermInDays: nextLongTerm(ordered, sellOn, rates.holdingMonthsLong),
    harvest: ordered
      .filter((lot) => sellPrice < lot.price && monthsBetween(lot.acquiredOn, sellOn) < rates.holdingMonthsLong)
      .map((lot) => lot.acquiredOn),
  };
}

function taxNote(stcg, ltcg, tax, rates) {
  const parts = [`Estimated tax ₹${tax.toLocaleString('en-IN')} including ${(rates.cessRate * 100).toFixed(0)}% cess.`];
  if (ltcg > 0) {
    parts.push(`Long-term gain uses the ₹${rates.ltcgExemptionInr.toLocaleString('en-IN')} annual exemption on this sale. Other long-term gains this year are not known.`);
  }
  if (stcg < 0) parts.push('The short-term lots are at a loss in this estimate.');
  parts.push('Surcharge is not estimated. A tax professional should be asked about wash-sale practice.');
  return parts.join(' ');
}

function nextLongTerm(lots, sellOn, months) {
  const upcoming = lots
    .map((lot) => {
      const due = addMonths(lot.acquiredOn, months);
      const days = Math.round((due.getTime() - new Date(sellOn).getTime()) / 86400000);
      return days;
    })
    .filter((days) => days > 0 && days <= 90)
    .sort((a, b) => a - b);
  return upcoming[0] ?? null;
}

function monthsBetween(from, to) {
  const start = new Date(from);
  const end = new Date(to);
  return (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth());
}

function addMonths(iso, months) {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date;
}
