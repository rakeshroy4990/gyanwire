#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kiteAccount } from '../../client/src/utils/kiteView.js';
import { summarizePortfolioHoldings } from '../../client/src/utils/deepAnalysisHoldings.js';
import { runHoldingSweep } from './checks.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const baseline = path.join(dir, 'baseline');
const rawDir = path.join(baseline, 'raw');
const apiDir = path.join(rawDir, 'api');

function readJson(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function csvEscape(value) {
  const text = String(value ?? '');
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function writeCsv(file, rows) {
  const header = ['symbol', 'check', 'detail', 'status'];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(header.map((key) => csvEscape(row[key])).join(','));
  }
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
}

function briefFor(symbol, briefsPayload) {
  const rows = Array.isArray(briefsPayload)
    ? briefsPayload
    : briefsPayload?.holdings || [];
  if (!Array.isArray(rows)) return null;
  return rows.find((row) => String(row?.symbol || '').toUpperCase() === symbol) || null;
}

function kitePayload() {
  const live = readJson(path.join(apiDir, 'kite-live.json'));
  if (live?.results) return { savedAt: live.savedAt || null, results: live.results, source: 'kite-live' };
  const saved = readJson(path.join(rawDir, 'kite-saved.json'));
  if (saved?.payload?.results) {
    return { savedAt: saved.savedAt || null, results: saved.payload.results, source: 'kite-saved' };
  }
  return null;
}

function scoreRowFor(symbol, scoreboard) {
  const rows = scoreboard?.scores || [];
  return rows.find((row) => String(row?.symbol || '').toUpperCase() === symbol) || null;
}

function taxLotFor(symbol, taxLots) {
  const rows = taxLots?.lots || [];
  return rows.find((row) => String(row?.symbol || '').toUpperCase() === symbol) || null;
}

const kiteSaved = kitePayload();
if (!kiteSaved?.results) {
  console.error('Missing Kite holdings. Dump kite-live.json or run export_kite_snapshot.py first.');
  process.exit(1);
}

const account = kiteAccount(kiteSaved.results);
const summary = summarizePortfolioHoldings(account.holdings);
const cash = (account.margins || []).find((row) => row.book === 'equity')?.available ?? null;
const scoreboard = readJson(path.join(apiDir, 'scoreboard.json'));
const taxLots = readJson(path.join(apiDir, 'tax-lots.json'));
const daily = readJson(path.join(apiDir, 'daily-report.json'));
const briefs = readJson(path.join(apiDir, 'briefs.json'), { holdings: [] });
const regime = scoreboard?.regime || null;
const dailyBreadth = daily?.macro ? { vix: daily.macro.INDIA_VIX } : null;

fs.mkdirSync(path.join(rawDir, 'stocks'), { recursive: true });

const reportRows = [];
const loadLog = [];

for (const holding of Object.values(summary.bySymbol)) {
  const symbol = holding.symbol;
  const stock = readJson(path.join(apiDir, `10y-${symbol}.json`));
  const brief = briefFor(symbol, briefs) || briefFor(symbol, readJson(path.join(apiDir, `brief-${symbol}.json`)));
  const entry = { symbol, quantity: holding.quantity, price: holding.price };

  if (!stock) {
    const reason = '10-year analytics payload was not loaded';
    loadLog.push({ ...entry, status: 'failed', reason });
    reportRows.push({ symbol, check: 'load', detail: reason, status: 'failed' });
    continue;
  }
  if (stock.found === false) {
    const reason = stock.message || 'price history not found';
    loadLog.push({ ...entry, status: 'failed', reason });
    reportRows.push({ symbol, check: 'load', detail: reason, status: 'failed' });
    fs.writeFileSync(path.join(rawDir, 'stocks', `${symbol}.json`), JSON.stringify({ holding, stock, brief }, null, 2));
    continue;
  }

  try {
    const result = runHoldingSweep({
      holding,
      holdings: account.holdings,
      portfolioTotal: summary.totalValue,
      cashAvailable: cash,
      stock,
      brief,
      scoreRow: scoreRowFor(symbol, scoreboard),
      regime,
      taxLot: taxLotFor(symbol, taxLots),
      kiteResults: kiteSaved.results,
      dailyBreadth,
      riskStyle: 'balanced',
    });
    fs.writeFileSync(
      path.join(rawDir, 'stocks', `${symbol}.json`),
      JSON.stringify({
        holding,
        stock,
        brief,
        plan: result.plan,
        analystView: result.analystView,
        forecastView: result.forecastView,
        failures: result.failures,
      }, null, 2),
    );
    if (!result.plan) {
      const reason = 'buildDeepAnalysisPlan returned null';
      loadLog.push({ ...entry, status: 'failed', reason });
      reportRows.push({ symbol, check: 'load', detail: reason, status: 'failed' });
      continue;
    }
    loadLog.push({ ...entry, status: 'ok', failures: result.failures.length });
    if (!result.failures.length) {
      reportRows.push({ symbol, check: 'none', detail: 'no failed checks', status: 'ok' });
    } else {
      for (const failure of result.failures) {
        reportRows.push({
          symbol,
          check: String(failure.check),
          detail: failure.detail,
          status: 'fail',
        });
      }
    }
  } catch (err) {
    const reason = err?.message || String(err);
    loadLog.push({ ...entry, status: 'failed', reason });
    reportRows.push({ symbol, check: 'load', detail: reason, status: 'failed' });
  }
}

fs.mkdirSync(baseline, { recursive: true });
writeCsv(path.join(baseline, 'sweep-report.csv'), reportRows);
fs.writeFileSync(path.join(baseline, 'load-log.json'), JSON.stringify({
  savedAt: kiteSaved.savedAt,
  kiteSource: kiteSaved.source,
  holdingCount: Object.keys(summary.bySymbol).length,
  portfolioTotal: summary.totalValue,
  cashAvailable: cash,
  holdings: loadLog,
}, null, 2));

const failedLoads = loadLog.filter((row) => row.status !== 'ok');
const failRows = reportRows.filter((row) => row.status === 'fail');
console.log(`Holdings: ${loadLog.length}`);
console.log(`Loaded: ${loadLog.length - failedLoads.length}`);
console.log(`Failed to load: ${failedLoads.length}`);
console.log(`Failed check rows: ${failRows.length}`);
if (failedLoads.length) {
  for (const row of failedLoads) console.log(`  ${row.symbol}: ${row.reason}`);
}
