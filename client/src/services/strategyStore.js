import { idbGet, idbPut, STORE_PORTFOLIO } from './indexedDb.js';
import { BALANCED, presetThresholds } from './strategy/thresholds.js';

const SETTINGS_KEY = 'strategy-settings';

export async function loadStrategySettings() {
  const saved = await idbGet(STORE_PORTFOLIO, SETTINGS_KEY);
  if (!saved?.preset && !saved?.thresholds) {
    return { preset: 'balanced', thresholds: BALANCED, heavyweights: [] };
  }
  return {
    preset: saved.preset || 'custom',
    thresholds: { ...BALANCED, ...(saved.thresholds || {}) },
    heavyweights: Array.isArray(saved.heavyweights) ? saved.heavyweights : [],
  };
}

export async function saveStrategySettings(settings) {
  await idbPut(STORE_PORTFOLIO, { key: SETTINGS_KEY, ...settings });
}

export function settingsFromPreset(name) {
  return {
    preset: name,
    thresholds: presetThresholds(name),
    heavyweights: [],
  };
}

export async function loadThesis(brokerId, symbol) {
  const row = await idbGet(STORE_PORTFOLIO, thesisKey(brokerId, symbol));
  return row?.text || '';
}

export async function saveThesis(brokerId, symbol, text) {
  await idbPut(STORE_PORTFOLIO, { key: thesisKey(brokerId, symbol), text });
}

export async function loadPlaybookLog(brokerId, symbol) {
  return idbGet(STORE_PORTFOLIO, logKey(brokerId, symbol));
}

export async function savePlaybookLog(playbook) {
  if (!playbook?.symbol) return;
  await idbPut(STORE_PORTFOLIO, {
    key: logKey(playbook.brokerId, playbook.symbol),
    call: playbook.call,
    score: playbook.score,
    generatedAt: new Date().toISOString(),
    thresholds: playbook.thresholds,
    notAssessed: playbook.notAssessed,
  });
}

function thesisKey(brokerId, symbol) {
  return `strategy-thesis:${brokerId}:${symbol}`;
}

function logKey(brokerId, symbol) {
  return `strategy-log:${brokerId}:${symbol}`;
}
