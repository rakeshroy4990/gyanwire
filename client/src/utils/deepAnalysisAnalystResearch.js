import { formatPricePlain } from './deepAnalysisPlan.js';

const DAY = 86400000;
const clean = value => typeof value === 'string' ? value.trim() : '';
const houseKey = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const companyKey = name => clean(name).toLowerCase()
  .replace(/\b(limited|ltd|private|pvt)\b/g, '').replace(/[^a-z0-9]/g, '');

function dateOf(raw) {
  const value = clean(raw).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

function targetOf(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  const value = clean(raw);
  if (!/^₹?\s*(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:,\d{2})*,\d{3})(?:\.\d+)?$/.test(value)) return null;
  const num = Number(value.replace(/[₹,\s]/g, ''));
  return Number.isFinite(num) && num > 0 ? num : null;
}

function safeLink(value) {
  try {
    const url = new URL(clean(value));
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

const rows = value => Array.isArray(value) ? value.filter(row => row && typeof row === 'object') : [];

/** Independent research history; never enters the consensus/forecast calculation. */
export function analystResearchView({symbol, companyName, brief, asOf = new Date().toISOString()} = {}) {
  const empty = { reports: [], links: [] };
  if (!symbol || clean(brief?.symbol).toUpperCase() !== clean(symbol).toUpperCase()) return empty;
  const selectedName = companyKey(companyName);
  const briefName = companyKey(brief?.name);
  if (!briefName || (selectedName && selectedName !== briefName)) return empty;
  const today = dateOf(asOf);
  if (today == null) return empty;
  const ageOf = raw => {
    const date = dateOf(raw);
    return date == null ? null : (today - date) / DAY;
  };
  const byHouse = new Map();
  // Notes have document links; prefer them over an otherwise identical call.
  for (const row of brief.researchIdentityVerified === true ? [...rows(brief.notes), ...rows(brief.calls)] : []) {
    const broker = clean(row.name);
    const date = clean(row.date).slice(0, 10);
    const age = ageOf(date);
    const target = targetOf(row.target);
    if (!broker || target == null || age == null || age < 0 || age > 365) continue;
    const key = houseKey(broker);
    if (!key) continue;
    const report = { broker, date, target: formatPricePlain(target), stance: clean(row.stance),
      url: safeLink(row.url), stale: age > 90 };
    const previous = byHouse.get(key);
    if (!previous || date > previous.date || (date === previous.date && !previous.url && report.url)) {
      byHouse.set(key, report);
    }
  }
  const reports = [...byHouse.values()].sort((a,b) => b.date.localeCompare(a.date) || a.broker.localeCompare(b.broker));
  const links = new Map();
  for (const row of rows(brief.researchLinks)) {
    const url = safeLink(row.url);
    const title = clean(row.title);
    const date = clean(row.publishedAt).slice(0,10);
    const age = ageOf(date);
    if (!url || !title || age == null || age < 0 || age > 365) continue;
    if (!links.has(url)) links.set(url, { title, url, date, source: clean(row.source) });
  }
  return { reports: reports.slice(0, 8), links: [...links.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0, 5) };
}
