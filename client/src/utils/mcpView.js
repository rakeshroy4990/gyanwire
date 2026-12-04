/** Readable rows for one Tickertape tool result. Nested objects stay out of the line list. */
export function presentResult(result) {
  const data = result?.data;
  const lines = [];
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [key, value] of Object.entries(data)) {
      if (value == null || typeof value === 'object') continue;
      lines.push({ label: labelize(key), value: String(value) });
    }
  } else if (Array.isArray(data)) {
    data.slice(0, 20).forEach((item, index) => {
      if (item && typeof item === 'object') {
        const name = item.symbol || item.name || item.ticker || item.title || `Item ${index + 1}`;
        const extra = item.value ?? item.price ?? item.quantity ?? '';
        lines.push({ label: String(name), value: extra === '' ? '' : String(extra) });
      } else {
        lines.push({ label: String(index + 1), value: String(item) });
      }
    });
  }
  return {
    title: result?.name || 'Result',
    ok: result?.ok !== false,
    text: typeof result?.text === 'string' ? result.text : '',
    lines,
  };
}

function labelize(key) {
  const words = String(key).replace(/[_-]+/g, ' ').trim();
  return words.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const SYMBOL_KEYS = ['symbol', 'ticker', 'sid', 'tradingsymbol', 'tradingSymbol', 'nseSymbol', 'nse_symbol'];
const NAME_KEYS = ['name', 'companyName', 'company', 'displayName', 'securityName', 'stockName', 'instrumentName', 'scripName'];
const QTY_KEYS = ['quantity', 'qty', 'shares', 'units', 'quantityHeld', 'netQty', 'totalQty', 'qtyHeld'];
const POSITION_VALUE_KEYS = ['currentValue', 'investedValue', 'mktValue'];
const GENERIC_VALUE_KEYS = ['value', 'marketValue', 'amount'];
const PRICE_KEYS = ['price', 'ltp', 'lastPrice', 'avgPrice', 'averagePrice', 'close'];
const CHANGE_KEYS = ['changePercent', 'change_percent', 'dayChangePercent', 'pnlPercent', 'pChange', 'change'];

/** Holdings and stories found inside Tickertape tool payloads. Raw JSON is not returned. */
export function readTickertape(results) {
  const holdings = [];
  const news = [];
  for (const result of results || []) {
    for (const payload of payloads(result)) {
      walk(payload, (node) => {
        const holding = asHolding(node);
        if (holding) holdings.push(holding);
        const story = asNews(node);
        if (story) news.push(story);
      });
    }
  }
  return {
    holdings: dedupeHoldings(holdings),
    news: dedupeNews(news),
  };
}

/** Count of symbols. Value fields are not added together — a market figure is not an account balance. */
export function holdingsHeadline(holdings) {
  const count = (holdings || []).length;
  if (!count) return 'No named shares yet';
  return count === 1 ? '1 symbol' : `${count} symbols`;
}

/** High-level counts for the Tickertape overview. Does not list each symbol. */
export function accountSummary(holdings, news) {
  const rows = holdings || [];
  const stories = Array.isArray(news) ? news.length : 0;
  const priced = rows.filter((row) => present(row.price)).length;
  const held = rows.filter((row) => present(row.quantity)).length;
  const preview = rows.map((row) => row.name || row.symbol).filter(Boolean).slice(0, 3);
  return {
    symbols: rows.length,
    priced,
    held,
    stories,
    sentence: summarySentence(rows.length, preview, held, stories),
  };
}

function summarySentence(count, preview, held, stories) {
  if (!count) return 'Tickertape is connected. No symbol has come back yet.';
  const lead = count === 1 ? 'Tickertape sent 1 symbol' : `Tickertape sent ${count} symbols`;
  const sample = preview.length ? `, including ${joinNames(preview)}` : '';
  const positions = held === 0
    ? ''
    : held === 1
      ? ' 1 includes a quantity.'
      : ` ${held} include a quantity.`;
  const storyLine = stories === 0
    ? ''
    : stories === 1
      ? ' 1 story came back with the account.'
      : ` ${stories} stories came back with the account.`;
  return `${lead}${sample}.${positions}${storyLine}`;
}

function joinNames(names) {
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

/** Position amount: the value Tickertape sent, or quantity times price. */
export function holdingAmount(holding) {
  const value = numberOf(holding?.value);
  if (value != null) return value;
  const qty = numberOf(holding?.quantity);
  const price = numberOf(holding?.price);
  if (qty != null && price != null) return qty * price;
  return null;
}

/** Largest amount first. Rows without an amount stay at the end, by symbol. */
export function holdingsByAmount(rows) {
  return [...(rows || [])].sort((a, b) => {
    const left = holdingAmount(a);
    const right = holdingAmount(b);
    if (left == null && right == null) return String(a.symbol).localeCompare(String(b.symbol));
    if (left == null) return 1;
    if (right == null) return -1;
    if (left !== right) return right - left;
    return String(a.symbol).localeCompare(String(b.symbol));
  });
}

export function holdingsTotal(rows) {
  let sum = 0;
  let any = false;
  for (const row of rows || []) {
    const amount = holdingAmount(row);
    if (amount == null) continue;
    sum += amount;
    any = true;
  }
  return any ? sum : null;
}

const TARGET_KEYS = ['targetPrice', 'analystTarget', 'consensusTarget', 'meanTarget', 'averageTarget', 'priceTarget', 'avgTarget', 'targetMean'];
const TARGET_HIGH_KEYS = ['targetHigh', 'highTarget', 'targetPriceHigh'];
const TARGET_LOW_KEYS = ['targetLow', 'lowTarget', 'targetPriceLow'];
const RECO_KEYS = ['recommendation', 'analystRating', 'consensusRating', 'rating', 'recoText'];
const ANALYST_COUNT_KEYS = ['analystCount', 'numAnalysts', 'totalAnalysts', 'numberOfAnalysts'];
const UPSIDE_KEYS = ['upside', 'upsidePercent', 'potentialUpside', 'percentUpside'];
const BUY_KEYS = ['buyPercent', 'pctBuy', 'buyReco', 'buyRecommendations'];
const HOLD_KEYS = ['holdPercent', 'pctHold', 'holdReco', 'holdRecommendations'];
const SELL_KEYS = ['sellPercent', 'pctSell', 'sellReco', 'sellRecommendations'];
const INFO_FIELDS = [
  ['sector', 'Sector'],
  ['industryName', 'Industry'],
  ['industry', 'Industry'],
  ['pe', 'P/E'],
  ['peRatio', 'P/E'],
  ['pb', 'P/B'],
  ['pbRatio', 'P/B'],
  ['eps', 'EPS'],
  ['marketCap', 'Market cap'],
  ['dividendYield', 'Dividend yield'],
  ['week52High', '52-week high'],
  ['fiftyTwoWeekHigh', '52-week high'],
  ['high52w', '52-week high'],
  ['week52Low', '52-week low'],
  ['fiftyTwoWeekLow', '52-week low'],
  ['low52w', '52-week low'],
  ['roe', 'ROE'],
  ['debtToEquity', 'Debt to equity'],
];

/** Analyst target and a short set of facts for one symbol. Other symbols are ignored. */
export function readAnalyst(results, symbol) {
  const wanted = cleanSymbol(symbol);
  const brief = {
    target: '',
    high: '',
    low: '',
    recommendation: '',
    analysts: '',
    upside: '',
    buy: '',
    hold: '',
    sell: '',
  };
  const facts = new Map();
  for (const result of results || []) {
    for (const payload of payloads(result)) {
      walk(payload, (node) => {
        const nodeSymbol = cleanSymbol(symbolOf(node));
        if (wanted && nodeSymbol && nodeSymbol !== wanted) return;
        fillBlank(brief, 'target', scalar(first(node, TARGET_KEYS)));
        fillBlank(brief, 'high', scalar(first(node, TARGET_HIGH_KEYS)));
        fillBlank(brief, 'low', scalar(first(node, TARGET_LOW_KEYS)));
        fillBlank(brief, 'recommendation', scalar(first(node, RECO_KEYS)));
        fillBlank(brief, 'analysts', scalar(first(node, ANALYST_COUNT_KEYS)));
        fillBlank(brief, 'upside', scalar(first(node, UPSIDE_KEYS)));
        fillBlank(brief, 'buy', scalar(first(node, BUY_KEYS)));
        fillBlank(brief, 'hold', scalar(first(node, HOLD_KEYS)));
        fillBlank(brief, 'sell', scalar(first(node, SELL_KEYS)));
        for (const [key, label] of INFO_FIELDS) {
          if (facts.has(label)) continue;
          const value = scalar(node[key]);
          if (present(value)) facts.set(label, value);
        }
      });
    }
  }
  return {
    ...brief,
    facts: [...facts.entries()].slice(0, 8).map(([label, value]) => ({ label, value })),
  };
}

function fillBlank(target, key, value) {
  if (!present(target[key]) && present(value)) target[key] = value;
}

export const HOLDINGS_PAGE_SIZE = 20;

/** One page of holding rows. Page numbers outside the list clamp to the ends. */
export function holdingsPage(rows, page, size = HOLDINGS_PAGE_SIZE) {
  const list = rows || [];
  const pages = Math.max(1, Math.ceil(list.length / size) || 1);
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  const start = (current - 1) * size;
  return {
    page: current,
    pages,
    total: list.length,
    from: list.length ? start + 1 : 0,
    to: Math.min(start + size, list.length),
    rows: list.slice(start, start + size),
  };
}

export function formatAmount(value) {
  const amount = numberOf(value);
  if (amount == null) return value == null || value === '' ? '' : String(value);
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(amount);
}

/** One next step per symbol. Every holding is included so the list can be paged. */
export function learnSteps(holdings) {
  const rows = holdings || [];
  if (!rows.length) {
    return [{
      symbol: '',
      title: 'Open your holdings',
      detail: 'Tickertape has not sent a share we can name yet. Check the connection, then come back.',
      to: { name: 'tickertape-holdings' },
    }];
  }
  return rows.map((holding) => ({
    symbol: holding.symbol,
    title: `Read what was published about ${holding.name || holding.symbol}`,
    to: { name: 'tickertape-news', query: { symbol: holding.symbol } },
  }));
}

/** Share Market stories that mention a Tickertape holding. */
export function storiesForHoldings(items, holdings, symbol) {
  const wanted = (holdings || []).filter((holding) => {
    if (!symbol) return true;
    return String(holding.symbol || '').toUpperCase() === String(symbol).toUpperCase();
  });
  return (items || []).filter((item) => wanted.some((holding) => mentions(item, holding)));
}

function payloads(result) {
  const found = [];
  if (result?.data != null) found.push(result.data);
  if (typeof result?.text === 'string') {
    const trimmed = result.text.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        found.push(JSON.parse(trimmed));
      } catch {
        // A non-JSON sentence stays out of the structured pages.
      }
    }
  }
  return found;
}

function walk(node, visit, depth = 0) {
  if (node == null || depth > 8) return;
  if (Array.isArray(node)) {
    node.forEach((item) => walk(item, visit, depth + 1));
    return;
  }
  if (typeof node !== 'object') return;
  visit(node);
  Object.values(node).forEach((value) => {
    if (value && typeof value === 'object') walk(value, visit, depth + 1);
  });
}

function asHolding(node) {
  const symbol = cleanSymbol(symbolOf(node));
  if (!symbol) return null;
  const quantity = scalar(first(node, QTY_KEYS));
  const price = scalar(first(node, PRICE_KEYS));
  const positionValue = scalar(first(node, POSITION_VALUE_KEYS));
  const genericValue = scalar(first(node, GENERIC_VALUE_KEYS));
  const value = present(quantity)
    ? (present(positionValue) ? positionValue : genericValue)
    : '';
  if (!present(quantity) && !present(value) && !present(price)) return null;
  return {
    symbol,
    name: textOf(first(node, NAME_KEYS)) || nameOf(node),
    quantity,
    value,
    price,
    change: scalar(first(node, CHANGE_KEYS)),
  };
}

function asNews(node) {
  if (asHolding(node)) return null;
  const title = textOf(node.title || node.headline || node.story);
  if (title.length < 12) return null;
  const url = textOf(node.url || node.link || node.href);
  const summary = textOf(node.summary || node.description || node.snippet);
  if (!url && !summary) return null;
  return {
    title,
    url,
    source: textOf(node.source || node.publisher) || 'Tickertape',
    summary,
  };
}

function symbolOf(node) {
  const direct = first(node, SYMBOL_KEYS);
  if (direct != null && typeof direct !== 'object') return direct;
  const nested = node.instrument || node.security || node.stock || node.scrip;
  if (nested && typeof nested === 'object') return first(nested, SYMBOL_KEYS);
  return '';
}

function nameOf(node) {
  const nested = node.instrument || node.security || node.stock || node.scrip;
  if (nested && typeof nested === 'object') return textOf(first(nested, NAME_KEYS));
  return '';
}

function cleanSymbol(value) {
  const symbol = textOf(value).toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z][A-Z0-9.&-]{0,14}$/.test(symbol)) return '';
  return symbol;
}

function first(obj, keys) {
  for (const key of keys) {
    if (obj[key] != null && obj[key] !== '') return obj[key];
  }
  return undefined;
}

function scalar(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) return value.trim();
  return '';
}

function textOf(value) {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function present(value) {
  return value != null && value !== '';
}

function numberOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const amount = Number(value.replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(amount) && value.trim() !== '' ? amount : null;
}

export function formatChange(value) {
  const text = textOf(value);
  if (text.includes('%')) return text;
  const amount = numberOf(value);
  if (amount == null) return text;
  const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(amount);
  return `${formatted}%`;
}

function dedupeHoldings(rows) {
  const map = new Map();
  for (const row of rows) {
    const prev = map.get(row.symbol) || { symbol: row.symbol, name: '', quantity: '', value: '', price: '', change: '' };
    const rowIsPosition = present(row.quantity);
    map.set(row.symbol, {
      symbol: row.symbol,
      name: row.name || prev.name,
      quantity: rowIsPosition ? row.quantity : prev.quantity,
      value: rowIsPosition && present(row.value) ? row.value : prev.value,
      price: present(row.price) ? row.price : prev.price,
      change: present(row.change) ? row.change : prev.change,
    });
  }
  return [...map.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

function dedupeNews(rows) {
  const seen = new Set();
  const kept = [];
  for (const row of rows) {
    const key = `${row.title}|${row.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(row);
  }
  return kept;
}

function mentions(item, holding) {
  const hay = `${item?.title || ''} ${item?.why || ''} ${item?.description || ''} ${item?.summary || ''}`;
  const symbol = String(holding.symbol || '').toUpperCase();
  if (symbol.length >= 2 && new RegExp(`\\b${symbol}\\b`, 'i').test(hay)) return true;
  const name = String(holding.name || '').trim();
  return name.length >= 4 && hay.toLowerCase().includes(name.toLowerCase());
}

/** CloudFront's block page is not a message to show. */
export function tickertapeNotice(message) {
  const text = String(message || '');
  if (/cloudfront|request blocked|403 error/i.test(text)) {
    return 'Tickertape blocked this refresh. The last saved copy is unchanged.';
  }
  return text;
}

export function safeTickertapeAuthorizeUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'auth.api.tickertape.in') return '';
    return url.toString();
  } catch {
    return '';
  }
}
