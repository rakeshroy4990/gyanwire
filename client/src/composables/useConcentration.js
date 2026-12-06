import { computed, ref, unref, watch } from 'vue';
import { buildConcentration } from '../services/concentration/build.js';
import { rememberSnapshot } from '../services/concentration/snapshot.js';
import { holdingAmount } from '../utils/mcpView.js';

const SETTINGS_KEY = 'gyanwire.concentration.settings';
const HISTORY_KEY = 'gyanwire.concentration.history';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The in-memory copy still applies for this visit.
  }
}

export function useConcentration(holdings, cash, publishedSectors) {
  const settings = ref(readJson(SETTINGS_KEY, {}));
  const history = ref(readJson(HISTORY_KEY, []));
  const view = computed(() => buildConcentration({
    holdings: rowsFrom(unref(holdings)),
    cash: unref(cash) || 0,
    publishedSectors: unref(publishedSectors) || {},
    settings: settings.value,
    history: history.value,
    now: new Date(),
  }));

  watch(view, (next) => {
    if (!next?.coverage?.total) return;
    const updated = rememberSnapshot(history.value, next, new Date());
    if (updated !== history.value) {
      history.value = updated;
      writeJson(HISTORY_KEY, updated);
    }
  }, { immediate: true });

  function update(patch) {
    settings.value = { ...settings.value, ...patch };
    writeJson(SETTINGS_KEY, settings.value);
  }

  function toggleIntent(sectorId) {
    const intent = { ...(settings.value.intent || {}) };
    intent[sectorId] = !intent[sectorId];
    update({ intent });
  }

  function setTarget(sectorId, weight) {
    const targets = { ...(settings.value.targets || {}) };
    if (weight == null || Number.isNaN(weight)) delete targets[sectorId];
    else targets[sectorId] = weight;
    update({ targets });
  }

  return { view, settings, update, toggleIntent, setTarget };
}

function rowsFrom(list) {
  return (list || []).map((row) => ({
    symbol: row.symbol,
    name: row.name,
    value: holdingAmount(row),
    quantity: row.quantity,
    price: row.price,
    average: row.average,
    pnl: row.pnl,
    beta: row.beta,
    lots: row.lots,
    publishedSector: row.publishedSector || row.sector,
  }));
}
