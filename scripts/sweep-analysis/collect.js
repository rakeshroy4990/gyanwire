const API = 'http://localhost:8080';
const DUMP = 'http://127.0.0.1:5199/dump';

async function send(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || `${path} failed`);
    error.status = res.status;
    throw error;
  }
  return payload.data !== undefined ? payload.data : payload;
}

async function dump(name, data) {
  await fetch(DUMP, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, data }),
  });
}

function normalize(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\.(NS|BO)$/i, '')
    .replace(/-(EQ|BE|BZ|SM)$/i, '')
    .replace(/[^A-Z0-9.&^-]/g, '');
}

(async () => {
  const log = { startedAt: new Date().toISOString(), holdings: [], errors: [] };
  try {
    const kite = await send('/api/integrations/kite/data');
    await dump('kite-live', kite);
    const results = kite?.results || [];
    const holdingItem = results.find((item) => item.name === 'get_holdings');
    const rows = Array.isArray(holdingItem?.data) ? holdingItem.data : [];
    const symbols = [...new Set(rows.map((row) => normalize(row.tradingsymbol || row.symbol)).filter(Boolean))];
    log.holdingCount = symbols.length;

    const [scoreboard, taxLots, daily] = await Promise.all([
      send('/api/analytics/signals/scoreboard').catch((err) => ({ error: err.message, status: err.status })),
      send('/api/analytics/tax-lots').catch((err) => ({ error: err.message, status: err.status })),
      send('/api/analytics/reports/daily').catch((err) => ({ error: err.message, status: err.status })),
    ]);
    await dump('scoreboard', scoreboard);
    await dump('tax-lots', taxLots);
    await dump('daily-report', daily);

    const briefs = [];
    for (const symbol of symbols) {
      const row = { symbol, stock: null, brief: null };
      try {
        const stock = await send(`/api/analytics/stocks/${encodeURIComponent(symbol)}/10y?years=10`);
        await dump(`10y-${symbol}`, stock);
        row.stock = stock?.found === false ? 'not_found' : 'ok';
      } catch (err) {
        row.stock = err.message;
        log.errors.push({ symbol, kind: '10y', message: err.message, status: err.status || null });
      }
      try {
        const brief = await send('/api/integrations/tickertape/brief', {
          method: 'POST',
          body: JSON.stringify({ symbols: [symbol] }),
        });
        await dump(`brief-${symbol}`, brief);
        const match = (brief?.holdings || []).find((item) => String(item?.symbol || '').toUpperCase() === symbol);
        briefs.push(match || { symbol, missing: true });
        row.brief = match ? 'ok' : 'missing';
      } catch (err) {
        row.brief = err.message;
        log.errors.push({ symbol, kind: 'brief', message: err.message, status: err.status || null });
      }
      log.holdings.push(row);
    }
    await dump('briefs', { holdings: briefs });
    log.finishedAt = new Date().toISOString();
    await dump('collect-log', log);
    console.log('sweep collect done', log.holdingCount, log.errors.length);
  } catch (err) {
    log.errors.push({ kind: 'bootstrap', message: err.message, status: err.status || null });
    await dump('collect-log', log);
    console.error('sweep collect failed', err);
  }
})();
