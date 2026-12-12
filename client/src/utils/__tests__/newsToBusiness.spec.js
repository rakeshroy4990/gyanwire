import { describe, expect, it } from 'vitest';
import { normalizeSignal, opportunityScore, whyLine } from '../newsCard.js';
import { ideaChips, studioBars } from '../ideaView.js';
import {
  buildBlueprintMarkdown,
  buildCalendarIcs,
  buildExcalidrawScene,
  buildLandingHtml,
  exportPitchDeckPptx,
} from '../starterKitExport.js';
import { inferTrackFromAngle } from '../businessTracks.js';

describe('Stage 1 newsCard helpers', () => {
  it('normalizes YAML pack signal aliases to canonical keys', () => {
    expect(normalizeSignal('money')).toBe('funding');
    expect(normalizeSignal('rule')).toBe('regulation');
    expect(normalizeSignal('pain')).toBe('shortage');
    expect(normalizeSignal('price')).toBe('pricing');
    expect(normalizeSignal('offer')).toBe('launch');
  });

  it('derives opportunity score and preserves buyerShift over generic boilerplate', () => {
    expect(opportunityScore({ opportunityScore: 88 })).toBe(88);
    expect(whyLine({ buyerShift: 'SME finance teams face 90-day audit deadlines.' }))
      .toBe('SME finance teams face 90-day audit deadlines.');
  });
});

describe('Stage 2 ideaView scorecard helpers', () => {
  it('builds 4-tile unit economics and 4-bar score strip with provenance', () => {
    const idea = {
      customer: { who: 'Indian SME finance leads' },
      revenueModel: { type: 'subscription', price: '₹2,999/mo' },
      buildEffort: 'days',
      validationTest: { successMetric: '3 paid pilots' },
      scores: {
        dimensions: [
          { key: 'demandEvidence', score: 4, assumed: false, reason: 'Live HN & Reddit threads' },
          { key: 'urgency', score: 5, reason: '90-day rule window' },
          { key: 'competition', score: 4, reason: 'No SME tool yet' },
          { key: 'founderFit', score: 4, reason: 'Matches skills' },
        ],
      },
    };
    const chips = ideaChips(idea);
    expect(chips.map((c) => c.label)).toEqual(['Buyer', 'Price', 'Effort', 'Week-1 Gate']);
    const bars = studioBars(idea);
    expect(bars.map((b) => b.key)).toEqual(['demandEvidence', 'urgency', 'competition', 'founderFit']);
    expect(bars[0].assumed).toBe(false);
    expect(bars[0].score).toBe(4);
  });
});

describe('Stage 3 & 4 launch tracks and exports', () => {
  it('infers business launch track from idea angleType', () => {
    expect(inferTrackFromAngle('data_or_tool')).toBe('mvp_tool');
    expect(inferTrackFromAngle('b2b_service')).toBe('b2b_service');
    expect(inferTrackFromAngle('accessories_or_addons')).toBe('commerce_offer');
    expect(inferTrackFromAngle('buying_guide_or_alert')).toBe('digital_product');
  });

  it('generates XSS-safe landing.html, markdown blueprint, and valid .ics calendar', () => {
    const plan = {
      label: 'UPI Monitor <script>alert(1)</script>',
      summary: {
        title: 'UPI Monitor',
        buyer: 'SME finance teams',
        pricePoint: '₹2,999/mo',
        week1Gate: '3 paid pilots',
      },
      leanCanvas: { problem: 'Audit fines', pricing: '₹2,999/mo' },
      landingSpec: {
        headline: 'UPI Monitor <script>bad()</script>',
        subheadline: 'Ship compliance fast',
        problemBullets: ['Risk 1'],
        offerBullets: ['Fix 1'],
        priceAmount: 2999,
        currency: 'INR',
      },
      steps: [
        { id: 'd1', day: 'Day 1', title: 'Interview 5 buyers', goal: 'Validate pain', durationMin: 90, microSteps: ['DM 15 leads'] },
        { id: 'd2', day: 'Day 2', title: 'Fork OSS core', goal: 'Run prototype', durationMin: 120 },
      ],
    };

    const html = buildLandingHtml(plan.landingSpec, plan.summary);
    expect(html).toContain('<!doctype html>');
    expect(html).not.toContain('<script>bad()</script>');
    expect(html).toContain('&lt;script&gt;bad()&lt;/script&gt;');

    const md = buildBlueprintMarkdown(plan);
    expect(md).toContain('## 9-Block Lean Canvas');
    expect(md).toContain('### Day 1: Interview 5 buyers');

    const ics = buildCalendarIcs(plan, new Date('2026-12-14T09:00:00Z'));
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('Interview 5 buyers');
  });

  it('builds valid Excalidraw v2 whiteboard scene and 7-slide MIT pptxgenjs pitch deck', async () => {
    const plan = {
      label: 'DPDP Compliance Copilot',
      trackLabel: 'MVP Software / SaaS',
      summary: {
        title: 'DPDP Compliance Copilot',
        buyer: 'Indian SaaS founders',
        pricePoint: '₹4,999/mo',
        week1Gate: '3 paid pilots',
        whyNow: 'DPDP enforcement window opens this quarter.',
      },
      leanCanvas: {
        problem: 'Manual consent logs risk fines.',
        solution: 'Drop-in consent SDK + audit export.',
      },
      pricingSpec: { unitPrice: 4999, week1TargetCustomers: 3, estimatedWeek1Cost: 500, currency: 'INR' },
      steps: [
        { id: 's1', day: 'Day 1', phase: 'validate', title: 'Interview 5 CTOs', doneWhen: '5 transcripts' },
        { id: 's2', day: 'Day 2', phase: 'build', title: 'Ship consent widget', doneWhen: 'Live demo URL' },
        { id: 's3', day: 'Day 5', phase: 'monetize', title: 'Close 3 pilots', doneWhen: '3 invoices paid' },
      ],
    };

    const scene = buildExcalidrawScene(plan);
    expect(scene.type).toBe('excalidraw');
    expect(scene.version).toBe(2);
    expect(scene.elements.filter((e) => e.type === 'rectangle')).toHaveLength(3);
    expect(scene.elements.filter((e) => e.type === 'arrow')).toHaveLength(2);

    const pptx = await exportPitchDeckPptx(plan, { download: false });
    expect(pptx.slides).toHaveLength(7);
    expect(pptx.title).toBe('DPDP Compliance Copilot');
  });
});
