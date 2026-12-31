import { computed, ref, watch } from 'vue';
import { useShareMarket } from './useShareMarket.js';
import { useTickertapeBook } from './useTickertapeBook.js';
import { instrumentName } from '../services/referenceData.service.js';
import {
  loadPlaybookLog,
  loadStrategySettings,
  loadThesis,
  savePlaybookLog,
  saveStrategySettings,
  saveThesis,
  settingsFromPreset,
} from '../services/strategyStore.js';
import { fetchHoldingBrief } from '../services/tickertape.service.js';
import { currentBrief } from '../utils/holdingStep.js';
import { buildPlaybook } from '../services/strategy/playbook.js';
import { toBook } from '../services/strategy/position.js';
import { sequenceActions } from '../services/strategy/sequence.js';
import { BALANCED } from '../services/strategy/thresholds.js';

export function useHoldingsStrategy() {
  const { profile, connected, model, savedAt } = useShareMarket();
  const { book: bookName } = useTickertapeBook();
  const brief = ref({});
  const briefState = ref('idle');
  const briefError = ref('');
  const settings = ref({ preset: 'balanced', thresholds: { ...BALANCED }, heavyweights: [] });
  const drawerOpen = ref(false);
  const active = ref('');
  const theses = ref({});
  const logs = ref({});
  const instruments = ref({});
  let request = 0;

  const shareRows = computed(() => (
    bookName.value === 'shares' ? (model.value.holdings || []) : []
  ));

  const ranked = computed(() => {
    const built = toBook({
      brokerId: profile.value.id,
      asOf: savedAt.value || new Date().toISOString(),
      holdings: shareRows.value,
      briefs: brief.value,
      instruments: instruments.value,
    });
    const top = [...built.positions]
      .filter((row) => row.value != null)
      .sort((a, b) => profile.value.id === 'kite' ? (b.quantity * b.averagePrice) - (a.quantity * a.averagePrice) : b.value - a.value)
      .slice(0, 5);
    const playbooks = top.map((position) => {
      const original = brief.value[position.symbol];
      const row = position.exchange === "BSE" && original?.exchange !== "BSE" ? null : currentBrief(original);
      const previous = logs.value[position.symbol];
      return buildPlaybook(position, built, {
        thresholds: settings.value.thresholds,
        headlines: row ? (row.stories || []) : undefined,
        heavyweight: settings.value.heavyweights.includes(position.symbol),
        previous: previous ? { call: previous.call, score: previous.score } : null,
        published: row || null,
      });
    });
    return {
      book: built,
      top,
      playbooks,
      sequence: sequenceActions(playbooks),
    };
  });

  watch(shareRows, (rows) => {
    const symbols = connected.value ? [...new Set(rows.map((row) => row.symbol).filter(Boolean))].slice(0, 5) : [];
    const biggest = [...rows].filter((row) => row.value != null || row.quantity != null)
      .sort((a, b) => profile.value.id === 'kite' ? (Number(b.quantity) * Number(b.averagePrice ?? b.average) || 0) - (Number(a.quantity) * Number(a.averagePrice ?? a.average) || 0) : (Number(b.value) || 0) - (Number(a.value) || 0))
      .slice(0, 5)
      .map((row) => row.symbol);
    loadBrief(biggest.length ? biggest : symbols);
    loadNames(biggest.length ? biggest : symbols);
  }, { immediate: true });

  watch(
    () => ranked.value.playbooks.map((row) => `${row.symbol}:${row.call}:${row.score}`).join('|'),
    () => {
      for (const playbook of ranked.value.playbooks) savePlaybookLog(playbook).catch(() => {});
    },
  );

  watch(
    () => ranked.value.top.map((row) => row.symbol),
    (symbols) => {
      if (!symbols.length) {
        active.value = '';
        return;
      }
      if (!symbols.includes(active.value)) {
        active.value = symbols[0];
      }
    },
    { immediate: true },
  );

  loadStrategySettings().then((saved) => {
    settings.value = saved;
  }).catch(() => {});

  function loadBrief(symbols) {
    const token = ++request;
    if (!symbols.length) {
      brief.value = {};
      briefError.value = '';
      briefState.value = 'idle';
      return;
    }
    briefState.value = 'loading';
    briefError.value = '';
    fetchHoldingBrief(symbols).then((data) => {
      if (token !== request) return;
      const next = {};
      for (const row of data?.holdings || []) next[row.symbol] = row;
      brief.value = next;
      briefState.value = 'ready';
      remember(symbols);
    }).catch((err) => {
      if (token !== request) return;
      const covered = symbols.every((symbol) => brief.value[symbol]);
      if (symbols.length && covered) {
        briefError.value = '';
        briefState.value = 'ready';
        return;
      }
      briefError.value = err.message || 'Could not load published targets.';
      briefState.value = 'error';
    });
  }

  function loadNames(symbols) {
    Promise.all(symbols.map(async (symbol) => [symbol, await instrumentName(symbol).catch(() => '')]))
      .then((pairs) => {
        const next = { ...instruments.value };
        for (const [symbol, name] of pairs) if (name) next[symbol] = name;
        instruments.value = next;
      })
      .catch(() => {});
  }

  function remember(symbols) {
    const brokerId = profile.value.id;
    Promise.all(symbols.map(async (symbol) => {
      const [text, log] = await Promise.all([
        loadThesis(brokerId, symbol).catch(() => ''),
        loadPlaybookLog(brokerId, symbol).catch(() => null),
      ]);
      return { symbol, text, log };
    })).then((rows) => {
      const nextTheses = { ...theses.value };
      const nextLogs = { ...logs.value };
      for (const row of rows) {
        if (row.text) nextTheses[row.symbol] = row.text;
        if (row.log) nextLogs[row.symbol] = row.log;
      }
      theses.value = nextTheses;
      logs.value = nextLogs;
    }).catch(() => {});
  }

  function choosePreset(name) {
    const next = { ...settingsFromPreset(name), heavyweights: settings.value.heavyweights };
    settings.value = next;
    saveStrategySettings(next).catch(() => {});
  }

  function updateThreshold(key, value) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return;
    const next = {
      preset: 'custom',
      thresholds: { ...settings.value.thresholds, [key]: amount },
      heavyweights: settings.value.heavyweights,
    };
    settings.value = next;
    saveStrategySettings(next).catch(() => {});
  }

  function setThesis(symbol, text) {
    theses.value = { ...theses.value, [symbol]: text };
    saveThesis(profile.value.id, symbol, text).catch(() => {});
  }

  function select(symbol) {
    const first = ranked.value.top[0]?.symbol || '';
    if (!symbol || !ranked.value.top.some((row) => row.symbol === symbol)) {
      active.value = first;
      return;
    }
    active.value = symbol;
  }

  return {
    brief,
    briefState,
    briefError,
    settings,
    drawerOpen,
    active,
    theses,
    ranked,
    choosePreset,
    updateThreshold,
    setThesis,
    select,
  };
}
