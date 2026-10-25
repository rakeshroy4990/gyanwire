import { describe, expect, it } from 'vitest';
import { beatRoles, buildDemo, buildSampleKit, demoFromPlan, withCurrentTool } from '../publishableDemo.js';

const content = {
  title: 'Watchlist for the funding round',
  angleType: 'comparison_content',
  oneLiner: 'A weekly list of who is buying.',
  whyNow: 'The round closed this week.',
  customer: { who: 'Operators in India', where: 'India' },
  validationTest: { action: 'Post the list', successMetric: '20 replies in 7 days' },
};

describe('buildDemo', () => {
  it('fills a vertical sample and names DaVinci Resolve', () => {
    const demo = buildDemo(content, 'short_vertical', ['The round closed this week.']);
    expect(demo.kind).toBe('vertical');
    expect(demo.tool.name).toBe('DaVinci Resolve');
    expect(demo.tool.id).toBe('davinci_resolve');
    expect(demo.lines.length).toBeGreaterThan(0);
    expect(demo.script).toContain('weekly list');

    const kit = buildSampleKit(demo);
    expect(kit.srt).toContain('weekly list');
    expect(kit.srt).toMatch(/00:00:00,000 --> /);
    expect(kit.cards).toHaveLength(demo.lines.length);
    expect(kit.cards[0]).toMatchObject({ width: 1080, height: 1920 });
    expect(kit.clicks).toHaveLength(6);
    expect(kit.srt.toLowerCase()).not.toContain('capcut');
  });

  it('rebuilds the vertical sample from plan slots', () => {
    const demo = demoFromPlan({
      format: 'short_vertical',
      slots: { headline: 'Funding watch', hook: 'The round closed', point_1: 'Who is buying' },
    });
    expect(demo.tool.name).toBe('DaVinci Resolve');
    expect(demo.lines).toEqual(['The round closed', 'Who is buying']);
    expect(demoFromPlan({ format: 'carousel', slots: { hook: 'Skip' } })).toBeNull();
  });

  it('names four vertical beats and replaces a saved CapCut tool', () => {
    expect(beatRoles(4)).toEqual(['Hook', 'Why', 'Who', 'Ask']);
    const saved = buildDemo(content, 'short_vertical');
    saved.tool = { id: 'capcut', name: 'CapCut', freeLimit: 'Free tier is enough for a 45 s vertical short' };
    expect(withCurrentTool(saved).tool.name).toBe('DaVinci Resolve');
  });

  it('swaps the frame when the format changes', () => {
    expect(buildDemo(content, 'carousel').kind).toBe('slides');
    expect(buildDemo(content, 'carousel').tool.name).toBe('Canva Free');
    expect(buildDemo(content, 'linkedin_post').kind).toBe('post');
    expect(buildDemo(content, 'youtube_long').kind).toBe('chapters');
    expect(buildDemo(content, 'youtube_long').tool.name).toBe('YouTube app');
  });

  it('uses Notes for a service, a tool, and an alert', () => {
    const service = buildDemo({ ...content, angleType: 'b2b_service' }, 'short_vertical');
    expect(service.kind).toBe('offer');
    expect(service.tool.name).toBe('Notes app');
    expect(service.lines.length).toBeGreaterThanOrEqual(3);

    const tool = buildDemo(
      { ...content, angleType: 'data_or_tool', whyNow: 'Demand moved 66 million this week.' },
      'short_vertical',
    );
    expect(tool.kind).toBe('row');
    expect(tool.lines.join(' ')).toContain('66');
    expect(tool.tool.name).toBe('Notes app');

    const alert = buildDemo({ ...content, angleType: 'buying_guide_or_alert' }, 'linkedin_post');
    expect(alert.kind).toBe('post');
    expect(alert.tool.name).toBe('Notes app');
  });
});