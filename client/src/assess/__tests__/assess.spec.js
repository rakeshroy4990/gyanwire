import { describe, expect, it } from 'vitest';
import { assessQuality } from '../assessQuality.js';
import { assessTrend } from '../assessTrend.js';
import { assessValuation } from '../assessValuation.js';
import { getAssessments } from '../assessmentService.js';
import { keepReadyAssessment, noteSavedCopy } from '../shape.js';
import { sliceBars } from '../providers/yahooProvider.js';
import { createMockProvider } from '../providers/mockProvider.js';
import { trimLadder } from '../../services/strategy/ladders.js';
import { ASSESS_THRESHOLDS as T } from '../thresholds.js';

function syntheticBars(count, { start = 100, step = 0.3, noise = 0 } = {}) {
  const out = [];
  let price = start;
  const day = new Date(Date.UTC(2024, 0, 1));
  for (let i = 0; i < count; i += 1) {
    price += step + (noise ? ((i % 7) - 3) * noise : 0);
    const close = Math.max(1, Math.round(price * 100) / 100);
    out.push({
      date: day.toISOString().slice(0, 10),
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1_000_000,
    });
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

describe('assess SYNTHETIC', () => {
  it('1. valuation non-financial cheap range', () => {
    const a = assessValuation({
      asOf: '2026-12-01',
      source: 'SYNTHETIC',
      sector: 'IT',
      isFinancial: false,
      price: 700,
      eps_ttm: 50,
      bookValue: null,
      pe: 14,
      pe_median_5y: 20,
      pe_median_10y: 20,
      sector_pe_median: 20,
      profit_cagr_5y: null,
    });
    expect(a.state).toBe('ready');
    expect(a.detail.mid).toBe(1000);
    expect(a.detail.low).toBe(850);
    expect(a.detail.high).toBe(1150);
    expect(a.verdict).toBe('cheap');
    expect(a.detail.marginOfSafety).toBe(30);
  });

  it('2. valuation financial justified P/B', () => {
    const a = assessValuation({
      asOf: '2026-12-01',
      source: 'SYNTHETIC',
      sector: 'Private banks',
      isFinancial: true,
      price: 900,
      eps_ttm: null,
      bookValue: 600,
      roe: 16,
      pb_median_5y: null,
      pe_median_5y: null,
      pe_median_10y: null,
      sector_pe_median: null,
    });
    expect(a.state).toBe('ready');
    const justPB = (0.16 - T.valuation.growth) / (T.valuation.cost_of_equity - T.valuation.growth);
    expect(justPB).toBeCloseTo(1.6667, 3);
    expect(a.detail.methods[0].fv).toBeCloseTo(1000, 0);
  });

  it('3. valuation errors without earnings or book', () => {
    const a = assessValuation({
      asOf: '2026-12-01',
      source: 'SYNTHETIC',
      sector: 'IT',
      isFinancial: false,
      price: 700,
      eps_ttm: null,
      bookValue: null,
    });
    expect(a.state).toBe('error');
  });

  it('4. quality pass and pledge hard fail', () => {
    const base = {
      asOf: '2026-12-01',
      source: 'SYNTHETIC',
      sector: 'IT',
      isFinancial: false,
      price: 100,
      roe: 20,
      roce: 20,
      sales_cagr_5y: 12,
      profit_cagr_5y: 12,
      debt_to_equity: 0.2,
      interest_coverage: 8,
      cfo_to_pat_3y: 1,
      loss_years_5y: 0,
      promoter_holding: 40,
      promoter_holding_change_1y: 0,
      promoter_pledge: 0,
    };
    const pass = assessQuality(base);
    expect(pass.detail.score).toBe(100);
    expect(pass.verdict).toBe('pass');

    const fail = assessQuality({ ...base, promoter_pledge: 30 });
    expect(fail.verdict).toBe('fail');
    expect(fail.detail.score).toBeGreaterThanOrEqual(70);
  });

  it('5. quality rescales when inputs are null', () => {
    const a = assessQuality({
      asOf: '2026-12-01',
      source: 'SYNTHETIC',
      sector: 'IT',
      isFinancial: false,
      price: 100,
      roe: 20,
      roce: null,
      sales_cagr_5y: null,
      profit_cagr_5y: 12,
      debt_to_equity: 0.2,
      interest_coverage: null,
      cfo_to_pat_3y: 1,
      loss_years_5y: 0,
      promoter_holding: 40,
      promoter_holding_change_1y: 0,
      promoter_pledge: 0,
    });
    expect(a.state).toBe('ready');
    expect(a.confidence).not.toBe('high');
    expect(a.detail.checklist.some((row) => row.skipped)).toBe(true);
  });

  it('6. trend rising/falling/flat', () => {
    const up = assessTrend(syntheticBars(250, { start: 100, step: 0.5 }), syntheticBars(250, { start: 100, step: 0.1 }));
    expect(up.verdict).toBe('uptrend');
    const down = assessTrend(syntheticBars(250, { start: 200, step: -0.5 }), syntheticBars(250, { start: 100, step: 0 }));
    expect(down.verdict).toBe('downtrend');
    const flat = assessTrend(syntheticBars(250, { start: 100, step: 0, noise: 0.05 }), syntheticBars(250, { start: 100, step: 0 }));
    expect(flat.verdict).toBe('sideways');
  });

  it('7. trend errors with too few bars', () => {
    expect(assessTrend(syntheticBars(100)).state).toBe('error');
  });

  it('8. intoStrength flags', () => {
    const hot = assessTrend(syntheticBars(250, { start: 100, step: 0.4 }), syntheticBars(250), { rsiOverride: 70 });
    expect(hot.detail.intoStrength).toBe(true);
    const cold = assessTrend(syntheticBars(250, { start: 100, step: 0.1 }), syntheticBars(250), {
      rsiOverride: 50,
      distHighOverride: 10,
    });
    expect(cold.detail.intoStrength).toBe(false);
  });

  it('marks a saved fundamentals copy without dropping a later live read', async () => {
    const facts = {
      asOf: '2026-12-01',
      source: 'tickertape',
      fromCache: true,
      sector: 'IT',
      isFinancial: false,
      price: 700,
      eps_ttm: 50,
      pe: 14,
      pe_median_5y: 20,
      pe_median_10y: 20,
      sector_pe_median: 20,
    };
    const bars = syntheticBars(260);
    bars.fromCache = true;
    const provider = {
      getFundamentals: async () => facts,
      getPrices: async () => bars,
      getIndexPrices: async () => syntheticBars(260),
    };
    const saved = await getAssessments('CAMS', '2026-12-06', { provider });
    expect(saved.valuation.saved).toBe(true);
    expect(saved.valuation.state).toBe('ready');
    expect(saved.trend.saved).toBe(true);

    const kept = keepReadyAssessment(saved.valuation, { state: 'error' });
    expect(kept.state).toBe('ready');
    expect(keepReadyAssessment(saved.valuation, { state: 'ready', saved: false }).saved).toBe(false);
    expect(noteSavedCopy({ state: 'error' }, true).saved).toBeUndefined();
    const priced = syntheticBars(3);
    priced.fromCache = true;
    const sliced = sliceBars(priced, 2);
    expect(sliced).toHaveLength(2);
    expect(sliced.fromCache).toBe(true);
  });

  it('9. service isolates fundamentals failure from trend', async () => {
    const provider = createMockProvider({ failFundamentals: true });
    const result = await getAssessments('SYNTH', '2026-12-06', { provider });
    expect(result.valuation.state).toBe('error');
    expect(result.quality.state).toBe('error');
    expect(result.trend.state).toBe('ready');
  });

  it('10. playbook early triggers', () => {
    const base = {
      shares: 100,
      price: 100,
      closes: null,
      fairValue: null,
      asOf: '2026-12-06',
      tranches: [0.4, 0.3, 0.3],
    };
    const late = trimLadder({
      ...base,
      assessments: {
        trend: { state: 'ready', detail: { intoStrength: false }, verdict: 'sideways' },
        valuation: { state: 'ready', detail: { mid: 120 } },
        quality: { verdict: 'pass' },
      },
    });
    expect(late.every((step) => step.trigger.type === 'price>=')).toBe(true);
    expect(late[0].trigger.value).toBeGreaterThan(100);
    expect(late[1].trigger.value).toBeGreaterThan(late[0].trigger.value);
    expect(late[2].trigger.value).toBeGreaterThan(late[1].trigger.value);
    expect(late[1].earlyNote == null).toBe(true);
    expect(late[2].earlyNote == null).toBe(true);

    const early = trimLadder({
      ...base,
      assessments: {
        trend: { state: 'ready', detail: { intoStrength: true }, verdict: 'uptrend' },
        valuation: { state: 'ready', detail: { mid: 90 } },
        quality: { verdict: 'pass' },
      },
    });
    expect(early.every((step) => step.trigger.type === 'price>=')).toBe(true);
    expect(early[0].trigger.value).toBeGreaterThan(100);
    expect(early[1].trigger.value).toBeGreaterThan(early[0].trigger.value);
    expect(early[1].earlyNote).toMatch(/strong/i);
    expect(early[1].why).not.toMatch(/today/i);
    expect(early[2].earlyNote).toMatch(/fair value/i);
    expect(early[2].trigger.value).toBeGreaterThan(early[1].trigger.value);
  });
});
