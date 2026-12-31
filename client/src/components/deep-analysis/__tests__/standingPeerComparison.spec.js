import * as Vue from 'vue';
import { renderToString } from 'vue/server-renderer';
import { expect, test } from 'vitest';
import { rankStanding } from '../../../utils/deepAnalysisStanding.js';
import Component from '../StandingPeerComparison.vue';

const renderComparison = async (stock, peers = []) => {
  const rank = rankStanding({ stock, peers, asOfToday: '2026-12-26' });
  return renderToString(Vue.createSSRApp(Component, { check: { ...rank, comparisonSector: rank.sector } }));
};

test('renders four named companies and explicitly marks missing scores', async () => {
  const html = await renderComparison({ symbol: 'HDFCBANK', sector:'Banks' }, ['ICICIBANK','KOTAKBANK','AXISBANK'].map(symbol => ({ symbol, sector:'Banks', referenceOnly:true })));
  for (const symbol of ['HDFCBANK', 'ICICIBANK', 'KOTAKBANK', 'AXISBANK']) expect(html).toContain(symbol);
  expect(html.match(/<tr(?:\s|>)/g)).toHaveLength(5);
  expect(html).toContain('Current stock');
  expect(html).toContain('Not available');
  expect(html).toContain('Reference peer');
});

test('renders current stock and a useful message when no peer can be identified', async () => {
  const html = await renderComparison({ symbol: 'UNKNOWNSTOCK' });
  expect(html).toContain('UNKNOWNSTOCK');
  expect(html).toContain('No common peer scoring panel yet');
  expect(html).not.toContain('<table');
  expect(html).not.toContain('peer-driven rotation');
});

test('renders the action, gap, scenario and masks personal values when hidden', async () => {
  const check = {
    comparisonRows: [{ symbol: 'SELF', current: true, currentScore: 65 }, { symbol: 'PEER', peerScore: 82, currentScore: 65, gap: 17 }],
    switchDecision: { action: 'Consider a partial switch', switchPct: 20, bestSymbol: 'PEER', candidateSymbol: 'PEER', gap: 17, reason: 'Material improvement', policy: { estimatedChargesPct: 0.5 } },
    switchScenario: { shares: 39, gross: 98765, charges: 494, tax: 1234, net: 97037, hurdlePct: 1.78 },
  };
  const html = await renderToString(Vue.createSSRApp(Component, { check, valuesHidden: true }));
  expect(html).toContain('Consider a partial switch');
  expect(html).toContain('+17 pts');
  expect(html).toContain('₹••••');
  expect(html).not.toContain('98,765');
  expect(html).not.toContain('97,037');
});

test('shows industry membership independently from a one-company scoring sample', async()=>{
  const {buildPeerUniverse}=await import('../../../utils/deepAnalysisPeerUniverse.js');
  const classification={industryCode:'IN010102002',group:'Fertilizers & Agrochemicals',industry:'Pesticides & Agrochemicals',sourceUrl:'https://example.com'};
  const stock={symbol:'SHARDACROP',isin:'SELF',found:true,peerClassification:classification};
  const peers=['UPL','PIIND','SUMICHEM','NACLIND','IPL','HERANBA'].map(symbol=>({symbol,isin:symbol,found:true,referenceOnly:true,peerClassification:classification}));
  const universe=buildPeerUniverse(stock,peers,'2026-12-30');
  const html=await renderToString(Vue.createSSRApp(Component,{check:{peerUniverse:universe,comparisonRows:[{symbol:'SHARDACROP',current:true}]}}));
  for(const symbol of peers.map(p=>p.symbol))expect(html).toContain(symbol);
  expect(html).toContain('6 direct peers identified');
  expect(html).toContain('No current metrics');
});
