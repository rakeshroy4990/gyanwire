/**
 * Signed-in flow without a real account or LLM spend: auth, usage, profile, ideas and plans
 * are answered here; everything else (news feed, catalog) goes to the dev backend.
 */
export const USER = { userId: 'e2e-user', email: 'e2e@gyanwire.test', firstName: 'Asha', lastName: 'Rao', hasPassword: true };

export const STORY = {
  id: 'e2e-news-1',
  url: 'https://example.com/news/calibration-rule',
  title: 'New lab rule makes monthly calibration logs mandatory from March',
  industry: 'Medical',
  signalType: 'regulation',
  whyIdea: 'Compliance leads could pay for a one-page brief on what this rule changes.',
  description: 'Labs must keep signed calibration logs for every instrument. Inspectors will check logs from March 1. Small labs say the paperwork is the hard part.',
};

export const IDEAS = [
  {
    id: 'idea-1',
    angleType: 'b2b_service',
    title: 'Calibration log service for small labs',
    oneLiner: 'Done-for-you monthly calibration logs, signed and audit-ready.',
    customer: { who: 'Small diagnostic lab owners', where: 'Tier-2 cities' },
    whyTheyPay: 'A failed inspection can close the lab for a week.',
    whyNow: 'Inspectors start checking logs on March 1, so labs need a system this month.',
    revenueModel: { type: 'subscription', price: '₹2,500/month', rationale: 'cheaper than one lost inspection day' },
    firstWeek: ['List 30 labs within 20 km', 'Draft a one-page log template', 'Call 10 labs and offer a free first month'],
    validationTest: { action: 'Message 20 lab owners on WhatsApp', successMetric: '3 ask for a sample log' },
    risks: ['Larger labs already use software', 'Owners may wait until the first inspection'],
    buildEffort: 'days',
    timeWindow: { urgency: 'days' },
    score: 82,
    scores: { dimensions: [
      { key: 'demandEvidence', score: 4, reason: 'Rule applies to every lab' },
      { key: 'urgency', score: 5, reason: 'Deadline in weeks' },
      { key: 'competition', score: 3, reason: 'Few local vendors' },
    ] },
  },
  {
    id: 'idea-2',
    angleType: 'comparison_content',
    title: 'Explainer reel: what the new calibration rule means',
    oneLiner: 'A 60-second reel that walks lab owners through the rule and links a checklist.',
    customer: { who: 'Lab owners and technicians', where: 'Instagram and YouTube' },
    whyNow: 'People search for the rule this week.',
    revenueModel: { type: 'affiliate', price: '₹199 checklist', rationale: 'low-cost download' },
    firstWeek: ['Write a 60-second script', 'Record on phone'],
    validationTest: { action: 'Post one reel', successMetric: '50 checklist downloads' },
    buildEffort: 'hours',
    timeWindow: { urgency: 'hours' },
    score: 74,
    scores: { dimensions: [
      { key: 'demandEvidence', score: 3, reason: 'Search interest rising' },
      { key: 'urgency', score: 4, reason: 'News is fresh' },
      { key: 'competition', score: 2, reason: 'Other creators will cover it' },
    ] },
  },
  {
    id: 'idea-3',
    angleType: 'education_or_training',
    title: 'Half-day workshop for lab technicians',
    oneLiner: 'Paid online session on keeping calibration logs that pass inspection.',
    customer: { who: 'Lab technicians', where: 'Professional groups' },
    whyNow: 'Staff need training before March.',
    revenueModel: { type: 'one_time', price: '₹999 per seat', rationale: 'employer pays' },
    buildEffort: 'weeks',
    timeWindow: { urgency: 'weeks' },
    score: 61,
    scores: { dimensions: [
      { key: 'demandEvidence', score: 3, reason: 'Technicians ask in forums' },
      { key: 'urgency', score: 3, reason: 'Before March' },
      { key: 'competition', score: 4, reason: 'No local trainer yet' },
    ] },
  },
];

const FILES = ['facts.md', 'script.md', 'voiceover.wav', 'short_draft.mp4', 'short_final.mp4'];

const step = (order, title, startMin, durationMin, extra = {}) => ({
  id: `s${order}`,
  order,
  title,
  startMin,
  durationMin,
  paidDurationMin: Math.round(durationMin * 0.6),
  action: `Do ${title.toLowerCase()}. Save the result next to ${FILES[order - 1]}.`,
  input: order > 1 ? `${FILES[order - 2]} (from s${order - 1})` : 'NewsBrief facts',
  output: FILES[order - 1],
  doneWhen: `${FILES[order - 1]} is saved and checked`,
  ifStuck: 'Use the template link and keep it short.',
  tool: { id: 'gdocs', name: 'Google Docs', url: 'https://docs.google.com', tier: 'free', freeLimit: 'Free forever' },
  paidTool: { id: 'notion', name: 'Notion AI', url: 'https://notion.so', tier: 'paid', priceInrMonth: 850 },
  gain: { pct: 40, basis: 'estimate', label: 'estimate' },
  microSteps: [
    'Open https://example.com/template and make a copy',
    'Hook: "March 1 changes every lab in India."',
    '[0:00-0:03] Hook — say exactly: March 1 changes every lab in India.',
    'Chapter outline: 1) Hook 2) What changed 3) Why it matters 4) CTA. Cite the source.',
  ],
  paidMicroSteps: ['Ask Notion AI for a first draft', 'Hook: "March 1 changes every lab in India."'],
  done: false,
  ...extra,
});

export const PLAN = {
  planId: 'plan-e2e-1',
  title: 'Explainer reel: what the new calibration rule means',
  buildStatus: 'ready',
  format: 'short_vertical',
  budgetMinutes: 240,
  angle: {
    oneLine: 'Explain the March calibration rule in 60 seconds and sell a ₹199 checklist.',
    forWhom: 'Lab owners and technicians',
    whyNow: 'Inspectors start checking logs on March 1.',
    test: '50 checklist downloads in 3 days',
  },
  pathTotals: { openSourceMinutes: 225, paidMinutes: 140, gainPct: 38 },
  money: { claim: 'A ₹199 checklist at 2% of 5,000 views is about ₹20,000.' },
  steps: [
    step(1, 'Read the rule and pick three facts', 0, 30, { done: true }),
    step(2, 'Write the 60-second script', 30, 45),
    step(3, 'Record on your phone', 75, 40),
    step(4, 'Edit with captions', 115, 60),
    step(5, 'Post and pin the checklist link', 175, 50),
  ],
};

function ok(data, message = 'OK') {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message, data }) };
}

export async function mockSignedIn(page, { plan = PLAN, ideas = IDEAS, profile = true, user = USER } = {}) {
  await page.addInitScript((signedIn) => {
    sessionStorage.setItem('gyanwire_auth_session_profile', JSON.stringify({
      ...signedIn,
      authMethod: signedIn.hasPassword === false ? 'google' : 'password',
    }));
    localStorage.setItem(`gw-onboarded:${signedIn.userId}`, '1');
  }, user);

  let current = JSON.parse(JSON.stringify(plan));

  await page.route('**/api/auth/me', (route) => route.fulfill(ok(user)));
  await page.route('**/api/auth/refresh', (route) => route.fulfill(ok(user)));
  await page.route('**/api/me/usage', (route) => route.fulfill(ok({
    plan: { name: 'Free', dailySearchLimit: 5, dailyIdeaLimit: 3 },
    searchesToday: 1, searchLimit: 5, searchesRemaining: 4,
    ideasToday: 1, ideaLimit: 3, ideasRemaining: 2,
  })));
  await page.route('**/api/me/profile', (route) => route.fulfill(ok(profile
    ? { consentAt: '2026-11-01T00:00:00Z', goal90d: 'side_income', hoursPerWeek: 10, industries: ['Medical'] }
    : { consentAt: null })));
  await page.route('**/api/ideas/from-news', (route) => route.fulfill(ok({
    pipeline: 'idea-pipeline.v1',
    gate: { proceed: true },
    ideas,
  })));
  await page.route('**/api/ideas/*/save', (route) => route.fulfill(ok({ saved: true })));
  await page.route('**/api/ideas', (route) => route.fulfill(ok(ideas.map((idea, i) => ({
    id: idea.id, title: idea.title, why: idea.whyNow, score: idea.score, body: idea,
    feedback: i === 0 ? 1 : 0, tried: false,
    newsTitle: STORY.title, newsUrl: STORY.url, createdAt: '2026-11-27T09:00:00Z',
  })))));
  await page.route('**/api/action-plans/mine', (route) => route.fulfill(ok([{
    planId: current.planId, title: current.title, buildStatus: 'ready', createdAt: '2026-11-27T10:00:00Z',
    stepsTotal: current.steps.length, stepsDone: current.steps.filter((s) => s.done).length,
    nextStep: current.steps.find((s) => !s.done)?.title || '',
  }])));
  await page.route(/\/api\/action-plans(\?.*)?$/, (route) => {
    if (route.request().method() === 'POST') {
      const contentType = 'application/x-ndjson';
      const body = [
        JSON.stringify({ type: 'status', stage: 'brief' }),
        JSON.stringify({ type: 'plan', plan: current }),
        JSON.stringify({ type: 'done', plan: current }),
      ].join('\n');
      return route.fulfill({ status: 200, contentType, body });
    }
    return route.fallback();
  });
  await page.route(/\/api\/action-plans\/[^/]+\/steps\/[^/?]+\/timing/, (route) => route.fulfill(ok({ saved: true })));
  await page.route(/\/api\/action-plans\/[^/]+\/steps(\?.*)?$/, (route) => {
    const path = new URL(route.request().url()).searchParams.get('path') || 'open_source';
    return route.fulfill(ok({ planId: current.planId, path, steps: current.steps.map((s) => stepDetail(s, path)) }));
  });
  await page.route(/\/api\/action-plans\/[^/]+\/steps\/[^/?]+(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    const key = decodeURIComponent(url.pathname.split('/').pop());
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON() || {};
      current = { ...current, steps: current.steps.map((s) => (s.id === key ? { ...s, done: !!body.done } : s)) };
      return route.fulfill(ok(current));
    }
    const s = current.steps.find((row) => row.id === key) || current.steps[0];
    return route.fulfill(ok(stepDetail(s)));
  });
  await page.route(/\/api\/action-plans\/[^/?]+(\?.*)?$/, (route) => {
    if (route.request().method() !== 'GET' || /\/mine(\?|$)/.test(route.request().url())) return route.fallback();
    return route.fulfill(ok(current));
  });
}

/** Same shape as StepDetailService.build on the server. */
export function stepDetail(s, path = 'open_source') {
  const tools = {
    open_source: [{ id: 'gdocs', name: 'Google Docs', url: 'https://docs.google.com', tier: 'free', freeLimit: 'Free forever', openSource: false }],
    paid: [{ id: 'notion', name: 'Notion AI', url: 'https://notion.so', tier: 'paid', priceInrMonth: 850, freeLimit: '20 AI replies free', openSource: false }],
  };
  const paidMin = s.paidDurationMin ?? s.durationMin;
  return {
    stepKey: s.id,
    title: s.title,
    order: s.order,
    goal: `${s.title} so the reel is ready to post today.`,
    input: s.input,
    output: s.output,
    doneWhen: s.doneWhen,
    ifStuck: s.ifStuck,
    commonMistakes: 'Writing more than 60 seconds.',
    path,
    openSourceMinutes: s.durationMin,
    paidMinutes: paidMin,
    gain: { pct: 40, basis: 'estimate', label: 'estimate' },
    openSource: { microSteps: s.microSteps, minutes: s.durationMin, tools: tools.open_source, basis: 'estimate' },
    paid: { microSteps: s.paidMicroSteps, minutes: paidMin, tools: tools.paid, basis: 'estimate', giveUp: '', whatChanges: '' },
    free: { microSteps: [], minutes: s.durationMin, tools: [], basis: 'estimate' },
    freeNotOpenSource: [],
    tools: path === 'paid' ? tools.paid : tools.open_source,
    activeMicroSteps: path === 'paid' ? s.paidMicroSteps : s.microSteps,
  };
}
