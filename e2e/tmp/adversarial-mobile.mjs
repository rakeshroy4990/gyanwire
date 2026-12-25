import { chromium } from '@playwright/test';
import { mockSignedIn } from '../fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const LONG_SHARE = 'VERYLONGTRADINGSYMBOLNAME';
const LONG_FUND = 'Parag Parikh Flexi Cap Fund Direct Plan Growth Extra Long Label';

const HOLDINGS = [
  {
    tradingsymbol: 'OLECTRA',
    quantity: 12,
    t1_quantity: 0,
    average_price: 123456.78,
    last_price: 134567.89,
    close_price: 130000,
    pnl: 123456,
  },
  {
    tradingsymbol: LONG_SHARE,
    quantity: 8,
    t1_quantity: 0,
    average_price: 1500.5,
    last_price: 1600.25,
    close_price: 1590,
    pnl: 800,
  },
  {
    tradingsymbol: 'HDFCBANK',
    quantity: 25,
    t1_quantity: 0,
    average_price: 1650,
    last_price: 1720,
    close_price: 1710,
    pnl: 1750,
  },
];

const FUNDS = [
  {
    fund: LONG_FUND,
    tradingsymbol: 'PPFAS',
    quantity: 120.456,
    average_price: 72.5,
    last_price: 81.2,
    pnl: 1048,
  },
  {
    fund: 'HDFC Mid-Cap Opportunities Fund - Direct Plan - Growth',
    tradingsymbol: 'HDFCMID',
    quantity: 40,
    average_price: 140,
    last_price: 155,
    pnl: 600,
  },
];

const POSITIONS = {
  day: [{ tradingsymbol: LONG_SHARE, quantity: 3, product: 'MIS', pnl: -1250.5 }],
  net: [{ tradingsymbol: 'OLECTRA', quantity: 12, product: 'CNC', pnl: 123456 }],
};

async function mockKite(page, { holdings = HOLDINGS, funds = FUNDS, empty = false } = {}) {
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/stocks/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/integrations/kite/status', (route) =>
    route.fulfill(ok({ connected: true, server: 'https://mcp.kite.trade/mcp' })),
  );
  await page.route('**/api/integrations/kite/data', (route) =>
    route.fulfill(ok({
      saved: true,
      savedAt: new Date().toISOString(),
      results: empty
        ? [
            { name: 'get_holdings', ok: true, data: [] },
            { name: 'get_mf_holdings', ok: true, data: [] },
          ]
        : [
            { name: 'get_holdings', ok: true, data: holdings },
            { name: 'get_positions', ok: true, data: POSITIONS },
            { name: 'get_mf_holdings', ok: true, data: funds },
          ],
    })),
  );
  await page.route('**/api/integrations/kite/history**', (route) =>
    route.fulfill(ok({
      events: empty ? [] : [
        {
          symbol: LONG_SHARE,
          side: 'buy',
          sideLabel: 'Bought',
          quantity: 12,
          price: 123456.78,
          pnl: null,
          recordedAt: new Date().toISOString(),
        },
      ],
    })),
  );
}

async function mockTickertape(page) {
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/stocks/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/integrations/tickertape/status', (route) =>
    route.fulfill(ok({ connected: true, server: 'https://mcp.tickertape.in/mcp' })),
  );
  await page.route('**/api/integrations/tickertape/data', (route) =>
    route.fulfill(ok({
      saved: true,
      savedAt: new Date().toISOString(),
      results: [{
        name: 'get_holdings',
        ok: true,
        data: [
          { symbol: 'OLECTRA', quantity: 12, averagePrice: 123456.78, lastPrice: 134567.89, value: 1614814.68, pnl: 123456 },
          { symbol: LONG_SHARE, companyName: 'Very Long Company Name Holdings Limited', quantity: 8, averagePrice: 1500, lastPrice: 1600, value: 12800, pnl: 800 },
        ],
      }],
    })),
  );
  await page.route('**/api/integrations/tickertape/history**', (route) =>
    route.fulfill(ok({ events: [] })),
  );
}

function auditPage() {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const issues = [];

  function box(el) {
    const r = el.getBoundingClientRect();
    return {
      left: Math.round(r.left * 10) / 10,
      right: Math.round(r.right * 10) / 10,
      top: Math.round(r.top * 10) / 10,
      bottom: Math.round(r.bottom * 10) / 10,
      width: Math.round(r.width * 10) / 10,
      height: Math.round(r.height * 10) / 10,
    };
  }

  function textOf(el) {
    return (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  }

  function visible(el) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function clippedByAncestor(el) {
    let node = el.parentElement;
    const r = el.getBoundingClientRect();
    while (node && node !== document.body) {
      const s = getComputedStyle(node);
      const overflowX = s.overflowX;
      if (overflowX === 'hidden' || overflowX === 'clip') {
        const pr = node.getBoundingClientRect();
        if (r.right > pr.right + 2 || r.left < pr.left - 2) {
          return { ancestor: node.className || node.tagName, overflowX };
        }
      }
      node = node.parentElement;
    }
    return null;
  }

  const menuSelectors = [
    '.site-header__nav-link',
    '.site-header .btn',
    '.theme-switch',
    '.kn button',
    '.kn .category',
    '.ks button',
    '.deep-tab',
    '.kh__btn',
    '.kh__back',
    '[role="tab"]',
  ];
  const seen = new Set();
  for (const sel of menuSelectors) {
    document.querySelectorAll(sel).forEach((el) => {
      if (seen.has(el) || !visible(el)) return;
      seen.add(el);
      const r = box(el);
      const label = textOf(el) || el.getAttribute('aria-label') || sel;
      if (r.left < -1 || r.right > vw + 1) {
        issues.push({ kind: 'menu-offscreen', label, ...r, vw });
      }
      const clip = clippedByAncestor(el);
      if (clip) issues.push({ kind: 'menu-clipped', label, clip, ...r });
      if (el.scrollWidth > el.clientWidth + 2) {
        issues.push({ kind: 'menu-text-overflow', label, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
      }
    });
  }

  const factSelectors = [
    '.today-strip__facts strong',
    '.today-strip__value',
    '.health-summary',
    '.mcp-holding-card dt',
    '.mcp-holding-card dd',
    '.mcp-holding-card strong',
    '.mcp-holding-card a',
    '.mcp-table td',
    '.mcp-table th',
    '.conc-table [data-label]',
    '.kh__chip',
    '.kh__title',
    'h1',
    'h2',
  ];
  for (const sel of factSelectors) {
    document.querySelectorAll(sel).forEach((el) => {
      if (!visible(el)) return;
      const r = box(el);
      const label = textOf(el) || sel;
      if (r.right > vw + 2 && r.left < vw) {
        const clip = clippedByAncestor(el);
        issues.push({ kind: 'fact-overflow', sel, label, clip, ...r, vw });
      }
      if (el.scrollWidth > el.clientWidth + 3 && getComputedStyle(el).overflowX !== 'visible') {
        issues.push({
          kind: 'fact-text-clipped',
          sel,
          label,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
        });
      }
    });
  }

  const kn = document.querySelector('.kn');
  const knStyle = kn ? getComputedStyle(kn) : null;
  const table = document.querySelector('.mcp-holdings__scroll .mcp-table, .mcp-table');
  const cards = document.querySelectorAll('.mcp-holding-card').length;
  const scrollers = [...document.querySelectorAll('.mcp-holdings__scroll, .conc-table-wrap, .deep-table-wrap, .kn, .ks, .site-header__nav')].map((el) => ({
    cls: el.className,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    overflowX: getComputedStyle(el).overflowX,
    canScroll: el.scrollWidth > el.clientWidth + 2,
  }));

  return {
    vw,
    vh,
    url: location.pathname + location.search,
    h1: document.querySelector('h1')?.textContent?.trim() || '',
    headerLinks: [...document.querySelectorAll('.site-header__nav-link')].map((el) => textOf(el)),
    kiteNavDir: knStyle?.flexDirection || null,
    kiteNavOverflow: knStyle?.overflowX || null,
    holdingsCards: cards,
    holdingsTable: Boolean(table && visible(table)),
    scrollers,
    issues,
    scrollW: document.documentElement.scrollWidth,
  };
}

async function waitReady(page) {
  await page.waitForTimeout(400);
  await page.waitForFunction(() => !document.querySelector('.page-skeleton'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
}

const VIEWPORTS = [
  { name: '320', width: 320, height: 720, isMobile: true },
  { name: '360', width: 360, height: 800, isMobile: true },
  { name: '390', width: 390, height: 844, isMobile: true },
  { name: '430', width: 430, height: 932, isMobile: true },
  { name: 'land-667', width: 667, height: 375, isMobile: true },
  { name: 'land-844', width: 844, height: 390, isMobile: true },
  { name: 'land-932', width: 932, height: 430, isMobile: true },
  { name: 'desk-1280', width: 1280, height: 800, isMobile: false },
];

const SIGNED_IN_PATHS = [
  '/share-market/kite',
  '/share-market/kite?panel=holdings',
  '/share-market/kite?panel=concentration',
  '/share-market/kite?panel=sectors',
  '/share-market/kite?panel=add',
  '/share-market/kite/holdings',
  '/share-market/kite/deep-analysis',
  '/share-market/kite/learn',
  '/share-market/kite/news',
  '/share-market/kite/history',
  '/share-market/kite?book=funds',
  '/share-market/kite/holdings?book=funds',
  '/share-market/kite/learn?book=funds',
  '/share-market/kite/news?book=funds',
  '/share-market/kite/history?book=funds',
  '/share-market/kite/deep-analysis?book=funds',
  '/share-market/mcp',
  '/share-market/mcp/holdings',
  '/share-market/mcp/deep-analysis',
  '/share-market/mcp/learn',
  '/share-market/mcp/news',
  '/share-market/mcp/history',
  '/',
  '/pricing',
  '/mcp',
];

const SIGNED_OUT_PATHS = [
  '/',
  '/pricing',
  '/mcp',
  '/share-market/kite',
  '/share-market/kite/holdings',
  '/share-market/mcp',
];

const browser = await chromium.launch({ headless: true });
const failures = [];
const notes = [];

async function runCase({ signedIn, hideValues, empty, viewport, paths, broker }) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.isMobile,
    hasTouch: viewport.isMobile,
  });
  const page = await context.newPage();
  if (hideValues) {
    await page.addInitScript(() => localStorage.setItem('gyanwire.hideRupees', '1'));
  } else {
    await page.addInitScript(() => localStorage.setItem('gyanwire.hideRupees', '0'));
  }
  if (signedIn) await mockSignedIn(page);
  if (broker === 'kite') await mockKite(page, { empty });
  if (broker === 'tickertape') await mockTickertape(page);
  if (broker === 'none') {
    await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false })));
    await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  }

  for (const path of paths) {
    try {
      await page.goto(`http://localhost:5180${path}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await waitReady(page);
      const out = await page.evaluate(auditPage);
      const tag = `${viewport.name}|${signedIn ? 'in' : 'out'}|${hideValues ? 'hidden₹' : 'shown₹'}|${empty ? 'empty' : 'full'}|${path}`;
      if (out.issues.length) failures.push({ tag, issues: out.issues, meta: { kiteNavDir: out.kiteNavDir, holdingsCards: out.holdingsCards, holdingsTable: out.holdingsTable, scrollers: out.scrollers.filter((s) => s.canScroll) } });
      if (viewport.name === 'desk-1280' && path === '/share-market/kite/holdings') {
        notes.push({ tag, kiteNavDir: out.kiteNavDir, holdingsCards: out.holdingsCards, holdingsTable: out.holdingsTable, headerLinks: out.headerLinks });
      }
      if (path.includes('/holdings') && viewport.name.startsWith('land')) {
        notes.push({ tag, kiteNavDir: out.kiteNavDir, holdingsCards: out.holdingsCards, holdingsTable: out.holdingsTable, scrollers: out.scrollers });
      }
    } catch (err) {
      failures.push({ tag: `${viewport.name}|${path}`, error: String(err) });
    }
  }
  await context.close();
}

for (const viewport of VIEWPORTS) {
  await runCase({ signedIn: true, hideValues: false, empty: false, viewport, paths: SIGNED_IN_PATHS, broker: 'kite' });
}

for (const viewport of VIEWPORTS.filter((v) => ['320', '390', 'land-844', 'desk-1280'].includes(v.name))) {
  await runCase({ signedIn: false, hideValues: false, empty: false, viewport, paths: SIGNED_OUT_PATHS, broker: 'none' });
  await runCase({ signedIn: true, hideValues: true, empty: false, viewport, paths: ['/share-market/kite', '/share-market/kite/holdings', '/share-market/kite/history'], broker: 'kite' });
  await runCase({ signedIn: true, hideValues: false, empty: true, viewport, paths: ['/share-market/kite', '/share-market/kite/holdings', '/share-market/kite?book=funds'], broker: 'kite' });
  await runCase({ signedIn: true, hideValues: false, empty: false, viewport, paths: ['/share-market/mcp', '/share-market/mcp/holdings', '/share-market/mcp/deep-analysis'], broker: 'tickertape' });
}

console.log(JSON.stringify({ failureCount: failures.length, failures, notes }, null, 2));
await browser.close();
