import { describe, expect, it } from 'vitest';
import { compareRows, hasDetails, ideaChips, ideaDetails, studioBars, urgencyBadge } from '../ideaView.js';

const IDEA = {
  angleType: 'b2b_service',
  title: 'Calibration log service',
  oneLiner: 'Weekly calibration logs for small labs',
  customer: { who: 'Small lab owners', where: 'Pune' },
  revenueModel: { type: 'subscription', price: '₹2,000/month', rationale: 'audits need proof' },
  buildEffort: 'days',
  timeWindow: { urgency: 'days' },
  firstWeek: ['Call 5 labs', ' ', 'Draft a log template'],
  validationTest: { action: 'Message 20 labs', successMetric: '3 replies' },
  risks: ['Labs already use Excel'],
  whyTheyPay: 'Audits fail without logs',
  scores: {
    dimensions: [
      { key: 'demandEvidence', score: 4, reason: 'New audit rule' },
      { key: 'urgency', score: 4.6, reason: 'Deadline in March' },
      { key: 'competition', score: 2, reason: 'Few vendors', assumed: true },
      { key: 'founderFit', score: 3 },
    ],
  },
};

describe('ideaChips', () => {
  it('returns Buyer, Price, Effort and Week-1 Gate', () => {
    expect(ideaChips(IDEA)).toEqual([
      { key: 'for', label: 'Buyer', text: 'Small lab owners' },
      { key: 'price', label: 'Price', text: 'Subscription · ₹2,000/month' },
      { key: 'effort', label: 'Effort', text: 'A few days' },
      { key: 'gate', label: 'Week-1 Gate', text: '3 replies' },
    ]);
  });

  it('drops empty chips', () => {
    expect(ideaChips({ title: 'x' })).toEqual([]);
  });
});

describe('urgencyBadge', () => {
  it('maps the time window to plain words', () => {
    expect(urgencyBadge(IDEA)).toEqual({ text: 'Act this week', tone: 'warm' });
    expect(urgencyBadge({ timeWindow: { urgency: 'hours' } }).text).toBe('Act today');
    expect(urgencyBadge({})).toBeNull();
  });
});

describe('studioBars', () => {
  it('shows demand, urgency, competition and founderFit in that order', () => {
    const bars = studioBars(IDEA);
    expect(bars.map((b) => b.key)).toEqual(['demandEvidence', 'urgency', 'competition', 'founderFit']);
    expect(bars[1].score).toBe(5);
    expect(bars[2].tip).toBe('Few vendors (Estimated)');
  });

  it('falls back to classic bars when no pipeline scores exist', () => {
    expect(studioBars({ score: 80 })).toEqual([]);
  });
});

describe('ideaDetails', () => {
  it('cleans lists and keeps the test', () => {
    const d = ideaDetails(IDEA);
    expect(d.firstWeek).toEqual(['Call 5 labs', 'Draft a log template']);
    expect(d.test).toEqual({ action: 'Message 20 labs', metric: '3 replies' });
    expect(d.money).toContain('because audits need proof');
    expect(hasDetails(IDEA)).toBe(true);
    expect(hasDetails({ title: 'x' })).toBe(false);
  });
});

describe('compareRows', () => {
  it('builds one value per idea and drops empty rows', () => {
    const rows = compareRows([IDEA, { title: 'Bare' }]);
    const price = rows.find((r) => r.key === 'price');
    expect(price.values).toEqual(['Subscription · ₹2,000/month', '']);
    expect(rows.find((r) => r.key === 'demand').values).toEqual([4, 0]);
    expect(rows.some((r) => r.key === 'offer')).toBe(true);
  });
});
