import JSZip from 'jszip';
import { createEvents } from 'ics';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildLandingHtml(landingSpec = {}, summary = {}) {
  const headline = escapeHtml(landingSpec.headline || summary.title || 'Founding Pilot Offer');
  const subheadline = escapeHtml(landingSpec.subheadline || summary.whyNow || '');
  const problems = Array.isArray(landingSpec.problemBullets) ? landingSpec.problemBullets : [];
  const offers = Array.isArray(landingSpec.offerBullets) ? landingSpec.offerBullets : [];
  const currency = landingSpec.currency === 'USD' ? '$' : '₹';
  const amount = Number(landingSpec.priceAmount) || 1999;
  const priceText = `${currency}${amount.toLocaleString(currency === '$' ? 'en-US' : 'en-IN')}`;
  const priceLabel = escapeHtml(landingSpec.priceLabel || 'Founding Pilot');
  const ctaText = escapeHtml(landingSpec.ctaText || `Claim Founding Pilot (${priceText})`);
  const guarantee = escapeHtml(landingSpec.guarantee || '100% refund if you see no value in Week 1.');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${headline}</title>
  <style>
    :root { --bg: #0f172a; --card: #1e293b; --ink: #f8fafc; --muted: #94a3b8; --accent: #38bdf8; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.55; padding: 2.5rem 1.25rem; }
    .wrap { max-width: 780px; margin: 0 auto; display: grid; gap: 2rem; }
    .hero { text-align: center; display: grid; gap: 1rem; padding: 2rem 1rem; }
    .badge { display: inline-block; margin: 0 auto; padding: 0.3rem 0.75rem; border-radius: 999px; background: rgba(56,189,248,0.15); color: var(--accent); font-size: 0.85rem; font-weight: 600; }
    h1 { font-size: clamp(1.85rem, 4vw, 2.75rem); line-height: 1.15; letter-spacing: -0.02em; }
    .sub { font-size: 1.1rem; color: var(--muted); max-width: 60ch; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; }
    .card { background: var(--card); border: 1px solid rgba(148,163,184,0.2); border-radius: 14px; padding: 1.35rem; }
    .card h2 { font-size: 1rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--accent); margin-bottom: 0.75rem; }
    ul { padding-left: 1.2rem; display: grid; gap: 0.55rem; color: #e2e8f0; }
    .cta-box { background: linear-gradient(135deg, #1e293b, #0f172a); border: 1px solid rgba(56,189,248,0.45); border-radius: 16px; padding: 1.75rem; text-align: center; display: grid; gap: 0.75rem; }
    .price { font-size: 2.2rem; font-weight: 800; }
    .btn { display: inline-block; margin: 0.25rem auto 0; padding: 0.85rem 1.75rem; border-radius: 10px; background: var(--accent); color: #0f172a; font-weight: 700; text-decoration: none; }
    .guarantee { font-size: 0.9rem; color: var(--muted); }
  </style>
</head>
<body>
  <main class="wrap">
    <header class="hero">
      <span class="badge">${priceLabel}</span>
      <h1>${headline}</h1>
      <p class="sub">${subheadline}</p>
    </header>
    <section class="grid">
      <article class="card">
        <h2>Why teams need this now</h2>
        <ul>${problems.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
      </article>
      <article class="card">
        <h2>What you get in Week 1</h2>
        <ul>${offers.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>
      </article>
    </section>
    <section class="cta-box">
      <div class="price">${priceText}</div>
      <a class="btn" href="#pilot-signup">${ctaText}</a>
      <p class="guarantee">${guarantee}</p>
    </section>
  </main>
</body>
</html>`;
}

export function buildBlueprintMarkdown(plan = {}) {
  const summary = plan.summary || {};
  const title = summary.title || plan.label || 'Week-1 Business Launch Plan';
  const canvas = plan.leanCanvas || {};
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  const lines = [
    `# ${title}`,
    '',
    `- **Track:** ${plan.trackLabel || plan.planTrack || plan.format || 'Business Launch'}`,
    `- **Target Buyer:** ${summary.buyer || plan.angle?.forWhom || 'Early adopters'}`,
    `- **Price Anchor:** ${summary.pricePoint || plan.money?.honestLine || 'Pilot offer'}`,
    `- **Week-1 Gate:** ${summary.week1Gate || plan.angle?.test || 'First 3 paying pilots'}`,
    `- **Why Now:** ${summary.whyNow || plan.angle?.whyNow || ''}`,
    '',
  ];

  if (Object.keys(canvas).length) {
    lines.push('## 9-Block Lean Canvas', '');
    lines.push('| Block | Detail |', '| --- | --- |');
    for (const [k, v] of Object.entries(canvas)) {
      if (v) lines.push(`| ${k} | ${String(v).replace(/\|/g, '/')} |`);
    }
    lines.push('');
  }

  lines.push('## 7-Day Execution Roadmap', '');
  steps.forEach((s, idx) => {
    lines.push(`### ${s.day || `Step ${idx + 1}`}: ${s.title || ''}`);
    if (s.goal) lines.push(`- **Goal:** ${s.goal}`);
    if (s.doneWhen) lines.push(`- **Done when:** ${s.doneWhen}`);
    if (s.output) lines.push(`- **Deliverable:** ${s.output}`);
    if (Array.isArray(s.microSteps) && s.microSteps.length) {
      lines.push('- **Checklist:**');
      s.microSteps.forEach((m) => lines.push(`  - [ ] ${m}`));
    }
    if (Array.isArray(s.templates) && s.templates.length) {
      lines.push('- **Templates:**');
      s.templates.forEach((t) => {
        lines.push(`  - **${t.label || 'Script'} (${t.channel || 'Direct'}):** ${t.text || ''}`);
      });
    }
    lines.push('');
  });

  return lines.join('\n');
}

function buildOutreachMarkdown(plan = {}) {
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  const sections = ['# Copy-Ready Validation & Outreach Scripts', ''];
  steps.forEach((s) => {
    if (Array.isArray(s.templates) && s.templates.length) {
      sections.push(`## ${s.day || ''} — ${s.title || ''}`, '');
      s.templates.forEach((t) => {
        sections.push(`### ${t.label || 'Template'} (${t.channel || 'Direct'})`, '', t.text || '', '');
      });
    }
  });
  return sections.join('\n');
}

function buildPricingCsv(plan = {}) {
  const spec = plan.pricingSpec || {};
  const unitPrice = Number(spec.unitPrice) || 1999;
  const target = Number(spec.week1TargetCustomers) || 3;
  const cost = Number(spec.estimatedWeek1Cost) || 0;
  const currency = spec.currency || 'INR';
  return [
    'metric,value,currency',
    `unit_price,${unitPrice},${currency}`,
    `week1_target_customers,${target},count`,
    `week1_gross_revenue,${unitPrice * target},${currency}`,
    `estimated_week1_cost,${cost},${currency}`,
    `week1_net_profit,${unitPrice * target - cost},${currency}`,
  ].join('\n');
}

function downloadBlob(blob, filename) {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(text) {
  return String(text || 'launch-kit')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'launch-kit';
}

export function buildExcalidrawScene(plan = {}) {
  const summary = plan.summary || {};
  const title = summary.title || plan.label || 'Week-1 Business Launch Plan';
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  const phaseBg = {
    validate: '#dbeafe',
    build: '#e0e7ff',
    launch: '#dcfce7',
    monetize: '#fef3c7',
  };
  const elements = [];
  let seed = 1001;
  const nextSeed = () => { seed += 17; return seed; };

  const addText = (id, x, y, w, h, text, fontSize = 16, containerId = null) => {
    elements.push({
      id,
      type: 'text',
      x,
      y,
      width: w,
      height: h,
      angle: 0,
      strokeColor: '#0f172a',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      groupIds: [],
      roundness: null,
      seed: nextSeed(),
      version: 1,
      versionNonce: nextSeed(),
      isDeleted: false,
      boundElements: null,
      updated: Date.now(),
      link: null,
      locked: false,
      text: String(text || ''),
      fontSize,
      fontFamily: 1,
      textAlign: containerId ? 'center' : 'left',
      verticalAlign: containerId ? 'middle' : 'top',
      baseline: Math.round(fontSize * 0.9),
      containerId,
      originalText: String(text || ''),
    });
  };

  const addBox = (id, x, y, w, h, bg, label) => {
    const textId = `${id}-txt`;
    elements.push({
      id,
      type: 'rectangle',
      x,
      y,
      width: w,
      height: h,
      angle: 0,
      strokeColor: '#1e293b',
      backgroundColor: bg,
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      groupIds: [],
      roundness: { type: 3 },
      seed: nextSeed(),
      version: 1,
      versionNonce: nextSeed(),
      isDeleted: false,
      boundElements: [{ id: textId, type: 'text' }],
      updated: Date.now(),
      link: null,
      locked: false,
    });
    addText(textId, x + 12, y + 12, w - 24, h - 24, label, 15, id);
  };

  addText('gw-title', 40, 24, 960, 36, `${title} — Visual Launch Whiteboard`, 24);
  if (summary.buyer || summary.pricePoint) {
    addText(
      'gw-sub',
      40,
      68,
      960,
      24,
      `Buyer: ${summary.buyer || 'Early adopters'}  |  Price: ${summary.pricePoint || 'Pilot'}  |  Gate: ${summary.week1Gate || 'First 3 paying pilots'}`,
      14,
    );
  }

  const cardW = 240;
  const cardH = 112;
  const gapX = 56;
  const gapY = 64;
  const cols = 3;

  steps.forEach((step, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = 40 + col * (cardW + gapX);
    const y = 124 + row * (cardH + gapY);
    const phase = String(step.phase || '').toLowerCase();
    const bg = phaseBg[phase] || '#f1f5f9';
    const label = `${step.day || `Step ${idx + 1}`}\n${step.title || ''}`;
    addBox(`gw-step-${idx}`, x, y, cardW, cardH, bg, label);

    if (idx > 0) {
      const prevCol = (idx - 1) % cols;
      const prevRow = Math.floor((idx - 1) / cols);
      const fromX = 40 + prevCol * (cardW + gapX) + (prevRow === row ? cardW : cardW / 2);
      const fromY = 124 + prevRow * (cardH + gapY) + (prevRow === row ? cardH / 2 : cardH);
      const toX = x + (prevRow === row ? 0 : cardW / 2);
      const toY = y + (prevRow === row ? cardH / 2 : 0);
      elements.push({
        id: `gw-arrow-${idx}`,
        type: 'arrow',
        x: fromX,
        y: fromY,
        width: Math.abs(toX - fromX) || 2,
        height: Math.abs(toY - fromY) || 2,
        angle: 0,
        strokeColor: '#334155',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        groupIds: [],
        roundness: { type: 2 },
        seed: nextSeed(),
        version: 1,
        versionNonce: nextSeed(),
        isDeleted: false,
        boundElements: null,
        updated: Date.now(),
        link: null,
        locked: false,
        points: [[0, 0], [toX - fromX, toY - fromY]],
        startArrowhead: null,
        endArrowhead: 'arrow',
      });
    }
  });

  return {
    type: 'excalidraw',
    version: 2,
    source: 'https://gyanwire.com',
    elements,
    appState: {
      gridSize: null,
      viewBackgroundColor: '#ffffff',
    },
    files: {},
  };
}

export function exportExcalidrawFile(plan = {}) {
  const scene = buildExcalidrawScene(plan);
  const json = JSON.stringify(scene, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, `${slug(plan.label || plan.summary?.title)}-whiteboard.excalidraw`);
  return scene;
}

export async function exportPitchDeckPptx(plan = {}, { download = true } = {}) {
  const mod = await import('pptxgenjs');
  const PptxGenJS = mod.default || mod;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Gyanwire';
  const summary = plan.summary || {};
  const title = summary.title || plan.label || 'Week-1 Business Launch Plan';
  pptx.title = title;

  const dark = '0F172A';
  const slate = '1E293B';
  const ink = 'F8FAFC';
  const muted = '94A3B8';
  const accent = '38BDF8';
  const emerald = '34D399';
  const landing = plan.landingSpec || {};
  const pricing = plan.pricingSpec || {};
  const canvas = plan.leanCanvas || {};
  const steps = Array.isArray(plan.steps) ? plan.steps : [];

  // Slide 1: Cover
  const s1 = pptx.addSlide();
  s1.background = { color: dark };
  s1.addText(String(plan.trackLabel || '7-DAY BUSINESS LAUNCH BLUEPRINT').toUpperCase(), {
    x: 0.7, y: 0.8, w: 11.8, h: 0.4, fontSize: 12, bold: true, color: accent,
  });
  s1.addText(title, {
    x: 0.7, y: 1.4, w: 11.8, h: 1.5, fontSize: 34, bold: true, color: ink,
  });
  s1.addText(summary.whyNow || plan.angle?.whyNow || 'Commercial opportunity grounded in live news.', {
    x: 0.7, y: 3.1, w: 11.5, h: 1.1, fontSize: 16, color: muted,
  });
  s1.addText(
    `Target Buyer: ${summary.buyer || 'Early Adopters'}   |   Price Anchor: ${summary.pricePoint || 'Founding Pilot'}   |   Week-1 Gate: ${summary.week1Gate || '3 Paying Pilots'}`,
    { x: 0.7, y: 6.2, w: 11.8, h: 0.5, fontSize: 12, color: emerald, bold: true },
  );

  // Slide 2: News Trigger & Market Problem
  const s2 = pptx.addSlide();
  s2.background = { color: 'FFFFFF' };
  s2.addText('1. Market Timing & Buyer Pain', { x: 0.7, y: 0.5, w: 11.8, h: 0.6, fontSize: 26, bold: true, color: dark });
  const problems = Array.isArray(landing.problemBullets) && landing.problemBullets.length
    ? landing.problemBullets
    : [canvas.problem || summary.whyNow || 'Clear operational pain triggered by the news event.'];
  s2.addText(problems.map((p) => ({ text: String(p), options: { bullet: true, breakLine: true } })), {
    x: 0.8, y: 1.4, w: 11.4, h: 3.5, fontSize: 17, color: slate, paraSpaceAfter: 14,
  });
  if (summary.whyNow) {
    s2.addShape(pptx.ShapeType.rect, { x: 0.7, y: 5.2, w: 11.8, h: 1.3, fill: { color: 'F1F5F9' }, line: { color: 'CBD5E1' } });
    s2.addText(`Why Now: ${summary.whyNow}`, { x: 0.95, y: 5.4, w: 11.3, h: 0.9, fontSize: 14, color: dark, bold: true });
  }

  // Slide 3: Founding Pilot Offer
  const s3 = pptx.addSlide();
  s3.background = { color: 'FFFFFF' };
  s3.addText('2. Target Buyer & Week-1 Pilot Offer', { x: 0.7, y: 0.5, w: 11.8, h: 0.6, fontSize: 26, bold: true, color: dark });
  s3.addText(`Target Buyer: ${summary.buyer || plan.angle?.forWhom || 'Early adopters'}`, {
    x: 0.7, y: 1.25, w: 11.8, h: 0.45, fontSize: 15, bold: true, color: '0284C7',
  });
  const offers = Array.isArray(landing.offerBullets) && landing.offerBullets.length
    ? landing.offerBullets
    : [canvas.solution || 'Done-with-you pilot deliverable shipped inside 7 days.'];
  s3.addText(offers.map((o) => ({ text: String(o), options: { bullet: true, breakLine: true } })), {
    x: 0.8, y: 1.9, w: 11.4, h: 3.4, fontSize: 17, color: slate, paraSpaceAfter: 12,
  });
  if (landing.guarantee) {
    s3.addText(`Risk Reversal: ${landing.guarantee}`, { x: 0.7, y: 5.8, w: 11.8, h: 0.6, fontSize: 14, italic: true, color: '0F766E' });
  }

  // Slide 4: 9-Block Lean Canvas
  const s4 = pptx.addSlide();
  s4.background = { color: 'FFFFFF' };
  s4.addText('3. 9-Block Lean Canvas', { x: 0.7, y: 0.45, w: 11.8, h: 0.55, fontSize: 24, bold: true, color: dark });
  const canvasOrder = [
    ['Problem', canvas.problem],
    ['Customer Segment', canvas.customerSegment || summary.buyer],
    ['Unique Value Prop', canvas.uniqueValueProp],
    ['Solution', canvas.solution],
    ['Channels', canvas.channels],
    ['Revenue Model', canvas.revenueStreams || summary.pricePoint],
    ['Cost Structure', canvas.costStructure],
    ['Key Metrics', canvas.keyMetrics || summary.week1Gate],
    ['Unfair Advantage', canvas.unfairAdvantage],
  ];
  canvasOrder.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 0.7 + col * 4.0;
    const y = 1.2 + row * 1.95;
    s4.addShape(pptx.ShapeType.rect, { x, y, w: 3.8, h: 1.75, fill: { color: 'F8FAFC' }, line: { color: 'CBD5E1' } });
    s4.addText(label.toUpperCase(), { x: x + 0.14, y: y + 0.1, w: 3.5, h: 0.3, fontSize: 10, bold: true, color: '0284C7' });
    s4.addText(String(val || '—').slice(0, 170), { x: x + 0.14, y: y + 0.42, w: 3.5, h: 1.22, fontSize: 11, color: slate });
  });

  // Slide 5: Pricing & Unit Economics
  const s5 = pptx.addSlide();
  s5.background = { color: 'FFFFFF' };
  s5.addText('4. Pricing & Week-1 Unit Economics', { x: 0.7, y: 0.5, w: 11.8, h: 0.6, fontSize: 26, bold: true, color: dark });
  const unitPrice = Number(pricing.unitPrice) || Number(landing.priceAmount) || 1999;
  const target = Number(pricing.week1TargetCustomers) || 3;
  const cost = Number(pricing.estimatedWeek1Cost) || 0;
  const cur = (pricing.currency || landing.currency) === 'USD' ? '$' : '₹';
  const kpis = [
    ['Pilot Price', `${cur}${unitPrice.toLocaleString()}`],
    ['Week-1 Target', `${target} pilots`],
    ['Gross Revenue', `${cur}${(unitPrice * target).toLocaleString()}`],
    ['Net Profit', `${cur}${(unitPrice * target - cost).toLocaleString()}`],
  ];
  kpis.forEach(([k, v], idx) => {
    const x = 0.7 + idx * 3.0;
    s5.addShape(pptx.ShapeType.rect, { x, y: 1.6, w: 2.75, h: 1.9, fill: { color: dark }, line: { color: accent } });
    s5.addText(k.toUpperCase(), { x: x + 0.18, y: 1.85, w: 2.4, h: 0.35, fontSize: 11, bold: true, color: muted });
    s5.addText(v, { x: x + 0.18, y: 2.35, w: 2.4, h: 0.8, fontSize: 24, bold: true, color: emerald });
  });
  if (summary.pricePoint) {
    s5.addText(`Price Rationale: ${summary.pricePoint}`, { x: 0.7, y: 4.1, w: 11.8, h: 0.8, fontSize: 15, color: slate });
  }

  // Slide 6: 7-Day Launch Roadmap
  const s6 = pptx.addSlide();
  s6.background = { color: 'FFFFFF' };
  s6.addText('5. 7-Day Execution Roadmap', { x: 0.7, y: 0.45, w: 11.8, h: 0.55, fontSize: 24, bold: true, color: dark });
  const rows = [
    [
      { text: 'Day', options: { bold: true, fill: dark, color: ink } },
      { text: 'Step', options: { bold: true, fill: dark, color: ink } },
      { text: 'Deliverable / Done When', options: { bold: true, fill: dark, color: ink } },
    ],
    ...steps.slice(0, 7).map((st, i) => [
      String(st.day || `Step ${i + 1}`),
      String(st.title || '').slice(0, 56),
      String(st.doneWhen || st.output || st.goal || '').slice(0, 88),
    ]),
  ];
  s6.addTable(rows, {
    x: 0.7, y: 1.2, w: 11.8, colW: [1.5, 4.1, 6.2], fontSize: 12, border: { color: 'CBD5E1', pt: 0.5 }, color: slate,
  });

  // Slide 7: Week-1 Gate & Go/Kill Decision
  const s7 = pptx.addSlide();
  s7.background = { color: dark };
  s7.addText('6. Week-1 Validation Gate & Next Decision', { x: 0.7, y: 0.8, w: 11.8, h: 0.7, fontSize: 28, bold: true, color: ink });
  s7.addText(`Success Gate: ${summary.week1Gate || plan.angle?.test || '3 paying founding pilots in 7 days'}`, {
    x: 0.7, y: 2.0, w: 11.8, h: 1.0, fontSize: 20, bold: true, color: emerald,
  });
  s7.addText([
    { text: 'GO: Hit pilot target → standardize onboarding and double price for Cohort 2.', options: { bullet: true, breakLine: true } },
    { text: 'PIVOT: High replies but no payment → tighten deliverable scope or buyer persona.', options: { bullet: true, breakLine: true } },
    { text: 'KILL: Zero buyer urgency after 15 outreach conversations → archive and pick next signal.', options: { bullet: true } },
  ], { x: 0.8, y: 3.3, w: 11.4, h: 2.6, fontSize: 16, color: ink, paraSpaceAfter: 16 });
  s7.addText('Generated by Gyanwire Commercial Blueprint Studio (MIT pptxgenjs)', {
    x: 0.7, y: 6.5, w: 11.8, h: 0.4, fontSize: 10, color: muted,
  });

  const filename = `${slug(plan.label || summary.title)}-pitch-deck.pptx`;
  if (download && typeof document !== 'undefined') {
    await pptx.writeFile({ fileName: filename });
  }
  return pptx;
}

export async function exportStarterKitZip(plan = {}) {
  const zip = new JSZip();
  zip.file('plan.md', buildBlueprintMarkdown(plan));
  zip.file('landing.html', buildLandingHtml(plan.landingSpec || {}, plan.summary || {}));
  zip.file('outreach-templates.md', buildOutreachMarkdown(plan));
  zip.file('pricing-model.csv', buildPricingCsv(plan));
  zip.file('blueprint-board.excalidraw', JSON.stringify(buildExcalidrawScene(plan), null, 2));
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `${slug(plan.label || plan.summary?.title)}-starter-kit.zip`);
  return blob;
}

export function downloadLandingHtml(plan = {}) {
  const html = buildLandingHtml(plan.landingSpec || {}, plan.summary || {});
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, `${slug(plan.label || plan.summary?.title)}-landing.html`);
  return html;
}

export function downloadBlueprintMarkdown(plan = {}) {
  const md = buildBlueprintMarkdown(plan);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  downloadBlob(blob, `${slug(plan.label || plan.summary?.title)}-blueprint.md`);
  return md;
}

export function buildCalendarIcs(plan = {}, startDate = new Date()) {
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  const base = new Date(startDate);
  base.setHours(9, 0, 0, 0);
  const events = steps.map((step, index) => {
    const dt = new Date(base.getTime() + index * 24 * 60 * 60 * 1000);
    const durMin = Math.max(30, Number(step.durationMin) || 60);
    return {
      title: `[Week-1] ${step.day || `Day ${index + 1}`}: ${step.title || 'Execute step'}`,
      description: [step.goal, step.doneWhen ? `Done when: ${step.doneWhen}` : ''].filter(Boolean).join('\n'),
      start: [dt.getFullYear(), dt.getMonth() + 1, dt.getDate(), 9, 0],
      duration: { hours: Math.floor(durMin / 60), minutes: durMin % 60 },
      status: 'CONFIRMED',
    };
  });
  const { error, value } = createEvents(events);
  if (error || !value) throw error || new Error('Could not build calendar file.');
  return value;
}

export function exportCalendarIcs(plan = {}) {
  const icsText = buildCalendarIcs(plan);
  const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
  downloadBlob(blob, `${slug(plan.label || plan.summary?.title)}-week1.ics`);
  return icsText;
}
