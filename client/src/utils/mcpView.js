import { safeHttpUrl } from './safeUrl.js';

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

/** Holdings, mutual funds, and stories found inside Tickertape tool payloads. Raw JSON is not returned. */
export function readTickertape(results) {
  const holdings = [];
  const funds = [];
  const news = [];
  for (const result of results || []) {
    for (const payload of payloads(result)) {
      walk(payload, (node) => {
        const holding = asHolding(node);
        if (holding) holdings.push(holding);
        const fund = asMutualFund(node);
        if (fund) funds.push(fund);
        const story = asNews(node);
        if (story) news.push(story);
      });
    }
  }
  return {
    holdings: dedupeHoldings(holdings),
    funds: dedupeFunds(funds),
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
export function accountSummary(holdings, news, source = 'Tickertape') {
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
    sentence: summarySentence(rows.length, preview, held, stories, source),
  };
}

function summarySentence(count, preview, held, stories, source) {
  if (!count) return `${source} is connected. No symbol has come back yet.`;
  const lead = count === 1 ? `${source} sent 1 symbol` : `${source} sent ${count} symbols`;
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

/** Position amount: the value sent, or quantity times price. */
export function holdingAmount(holding) {
  const value = numberOf(holding?.value);
  if (value != null) return value;
  const qty = numberOf(holding?.quantity);
  const price = numberOf(holding?.price);
  if (qty != null && price != null) return qty * price;
  return null;
}

export const HOLDING_SORTS = ['symbol', 'name', 'quantity', 'price', 'amount', 'change'];

/**
 * Sort holding rows by one column.
 * Text defaults to A–Z; numbers default to largest first when the caller asks for `desc`.
 * Missing values stay at the end in either direction. Equal values break ties by symbol.
 */
export function sortHoldings(rows, key = 'amount', direction = 'desc') {
  const column = HOLDING_SORTS.includes(key) ? key : 'amount';
  const numeric = column !== 'symbol' && column !== 'name';
  const sign = direction === 'asc' ? 1 : -1;
  return [...(rows || [])].sort((a, b) => {
    const left = holdingSortValue(a, column);
    const right = holdingSortValue(b, column);
    if (left == null && right == null) return symbolOrder(a, b);
    if (left == null) return 1;
    if (right == null) return -1;
    const compared = numeric
      ? left - right
      : String(left).localeCompare(String(right), 'en', { sensitivity: 'base', numeric: true });
    if (compared !== 0) return compared * sign;
    return symbolOrder(a, b);
  });
}

function holdingSortValue(row, column) {
  if (column === 'amount') return holdingAmount(row);
  if (column === 'symbol' || column === 'name') {
    const text = textOf(row?.[column]);
    return text || null;
  }
  return numberOf(row?.[column]);
}

function symbolOrder(a, b) {
  return String(a?.symbol || '').localeCompare(String(b?.symbol || ''), 'en', { sensitivity: 'base' });
}

/** Largest amount first. Rows without an amount stay at the end, by symbol. */
export function holdingsByAmount(rows) {
  return sortHoldings(rows, 'amount', 'desc');
}

/** Largest holdings, at most `limit`. Rows without an amount stay after the ones with an amount. */
export function topHoldings(rows, limit = 5) {
  return holdingsByAmount(rows).slice(0, Math.max(0, limit));
}

export function formatShare(amount, total) {
  if (amount == null || total == null || !(total > 0)) return '';
  return `${Math.round((amount / total) * 100)}%`;
}

const STANCE_ORDER = ['Buy', 'Outperform', 'Hold', 'Underperform', 'Sell'];
const STANCE_ALWAYS = ['Buy', 'Hold', 'Sell'];

/** Buy, Hold, and Sell are always present. Other published buckets are included when sent. */
export function consensusCounts(ratings) {
  const found = new Map();
  for (const rating of ratings || []) {
    const name = String(rating?.name || '').trim();
    const count = numberOf(rating?.value);
    if (!name || count == null || count < 0) continue;
    found.set(name, (found.get(name) || 0) + count);
  }
  if (!found.size) return [];
  const names = STANCE_ORDER.filter((name) => STANCE_ALWAYS.includes(name) || found.has(name));
  for (const name of found.keys()) {
    if (!names.includes(name)) names.push(name);
  }
  return names.map((name) => ({ name, count: found.get(name) || 0 }));
}

/**
 * Buy, hold, and sell ranges from the published analyst targets.
 * The high target is not a boundary. The median takes that place.
 * Buying runs up to the lower of the mean and the median.
 * Hold is the band between those two. Selling starts above the higher one.
 * The buying value is the room up to the median, or up to the mean when no median was published.
 */
export function analystRanges({ target, low, median } = {}) {
  const mean = numberOf(target);
  const floor = numberOf(low);
  const middle = numberOf(median);
  if (mean == null && floor == null && middle == null) return null;
  const money = (amount) => `₹${formatAmount(amount)}`;
  const lower = mean != null && middle != null ? Math.min(mean, middle) : (middle ?? mean);
  const upper = mean != null && middle != null && middle !== mean ? Math.max(mean, middle) : null;
  let buying = '';
  if (lower != null && floor != null && floor < lower) buying = `${money(floor)}–${money(lower)}`;
  else if (lower != null) buying = `At or under ${money(lower)}`;
  else if (floor != null) buying = `At or under ${money(floor)}`;
  const holding = upper != null ? `${money(lower)}–${money(upper)}` : '';
  const sellAt = upper ?? lower;
  const selling = sellAt == null ? '' : (upper != null ? `${money(sellAt)} and above` : `Above ${money(sellAt)}`);
  const aim = middle ?? mean;
  const aimName = middle != null ? 'median target' : 'mean target';
  const buyingValue = aim == null ? '' : roomToAim(money, floor, mean, aim, aimName);
  if (!buying && !holding && !selling) return null;
  return { buying, buyingValue, holding, selling };
}

function roomToAim(money, floor, mean, aim, name) {
  const fromMean = mean == null ? null : room(mean, aim);
  const fromFloor = floor == null ? null : room(floor, aim);
  const destination = `the ${name} of ${money(aim)}`;
  if (fromMean && fromFloor && fromFloor.pct > fromMean.pct) {
    return `At least ${money(fromMean.gap)} (${fromMean.pct}%) to ${destination}, and ${money(fromFloor.gap)} (${fromFloor.pct}%) from ${money(floor)}`;
  }
  if (fromMean) return `At least ${money(fromMean.gap)} (${fromMean.pct}%) to ${destination}`;
  if (fromFloor) return `${money(fromFloor.gap)} (${fromFloor.pct}%) from ${money(floor)} to ${destination}`;
  return '';
}

function room(from, to) {
  if (!(from > 0) || !(to > from)) return null;
  return { gap: to - from, pct: Math.round(((to - from) / from) * 100) };
}

/**
 * Staggered buy and sell orders from the published counts and the share quantity.
 * Every order names how many shares. A buy or a sell is not named without that count.
 * The sell line is the higher of the mean and the median. The high target is not used.
 * Outperform counts with Buy. Underperform counts with Sell.
 */
export function tradeStrategies({ ratings, price, quantity, target, low, median } = {}) {
  const counts = Object.fromEntries(consensusCounts(ratings).map((row) => [row.name, row.count]));
  if (!Object.keys(counts).length) return null;
  const buy = (counts.Buy || 0) + (counts.Outperform || 0);
  const hold = counts.Hold || 0;
  const sell = (counts.Sell || 0) + (counts.Underperform || 0);
  const last = numberOf(price);
  const held = wholeShares(quantity);
  const mean = numberOf(target);
  const floor = numberOf(low);
  const middle = numberOf(median);
  const lower = mean != null && middle != null ? Math.min(mean, middle) : (middle ?? mean);
  const upper = mean != null && middle != null && middle !== mean ? Math.max(mean, middle) : null;
  const sellAt = upper ?? lower;
  return {
    buying: buyingStrategy({ buy, hold, sell, last, held, floor, ceiling: lower }),
    selling: sellingStrategy({ buy, sell, last, held, sellAt }),
  };
}

function wholeShares(quantity) {
  const qty = numberOf(quantity);
  if (qty == null || qty < 1) return null;
  return Math.round(qty);
}

/** Lots that sum to `quantity`. Fewer orders than shares, so no order is for 0 shares. */
function shareLots(quantity, steps) {
  const qty = Math.round(quantity);
  if (qty < 1) return [];
  const n = Math.min(Math.max(1, steps), qty);
  const base = Math.floor(qty / n);
  let extra = qty % n;
  return Array.from({ length: n }, () => {
    const lot = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
    return lot;
  });
}

function distinctPrices(values) {
  const kept = [];
  const seen = new Set();
  for (const value of values) {
    if (value == null) continue;
    const label = formatAmount(value);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    kept.push(value);
  }
  return kept;
}

function buyPrices(floor, ceiling) {
  if (ceiling == null) return [];
  const mid = floor != null && floor < ceiling ? floor + (ceiling - floor) / 2 : null;
  return distinctPrices([
    floor != null && floor < ceiling ? floor : null,
    mid != null && mid > floor && mid < ceiling ? mid : null,
    ceiling,
  ]);
}

function shares(count) {
  const amount = Math.round(count);
  return amount === 1 ? '1 share' : `${formatAmount(amount)} shares`;
}

function money(amount) {
  return `₹${formatAmount(amount)}`;
}

function addSize(held, { buy, hold, sell }) {
  if (held == null) return null;
  if (sell > buy && sell >= hold) return 0;
  if (hold > 0 && hold >= buy && hold >= sell) {
    const third = Math.round(held / 3);
    return third >= 1 ? third : 0;
  }
  return held;
}

function buyingStrategy({ buy, hold, sell, last, held, floor, ceiling }) {
  const analysts = `${countAnalysts(buy)} are on Buy or Outperform and ${countAnalysts(sell)} are on Sell or Underperform.`;
  if (held == null) {
    return ['Tickertape did not send a share count, so no buy order is named.', analysts];
  }
  const add = addSize(held, { buy, hold, sell });
  if (ceiling == null) {
    return [`No mean or median target was published, so no buy order is named for the ${shares(held)} held.`, analysts];
  }
  if (add < 1) return ['Buy 0 shares.', analysts];
  const prices = buyPrices(floor, ceiling);
  const steps = prices.length >= 2 ? prices.length : Math.min(3, add);
  const lots = shareLots(add, steps);
  const above = last != null && last > ceiling;
  return [
    ...lots.map((lot, index) => `Buy ${shares(lot)} at ${money(prices[Math.min(index, prices.length - 1)])}.`),
    above
      ? `These orders wait until the price is back at or under ${money(ceiling)}.`
      : `Place these orders only at or under ${money(ceiling)}.`,
    analysts,
  ];
}

function sellingStrategy({ buy, sell, last, held, sellAt }) {
  const analysts = `${countAnalysts(sell)} are on Sell or Underperform and ${countAnalysts(buy)} are on Buy or Outperform.`;
  if (held == null) {
    return ['Tickertape did not send a share count, so no sell order is named.', analysts];
  }
  if (sellAt == null) {
    return [`No mean or median target was published, so no sell order is named for the ${shares(held)} held.`, analysts];
  }
  const lots = shareLots(held, Math.min(3, held));
  if (lots.length === 1) {
    return [`Sell ${shares(held)} at ${money(sellAt)}.`, 'This quantity cannot be split, so it is 1 order.', analysts];
  }
  return [
    ...lots.map((lot, index) => (
      index === 0
        ? `Sell ${shares(lot)} at ${money(sellAt)}.`
        : `Order ${index + 1}: sell ${shares(lot)} at or above ${money(sellAt)}.`
    )),
    `Do not sell the ${shares(held)} in one order.`,
    last != null && last > sellAt
      ? `The last price is already above ${money(sellAt)}, so the first order can be placed.`
      : `Place the first order only once the price is at or above ${money(sellAt)}.`,
    analysts,
  ];
}

function countAnalysts(count) {
  const n = Math.round(count);
  return n === 1 ? '1 analyst' : `${n} analysts`;
}

/** Large, liquid NSE names for sectors a book can add. Order is match order. */
const SECTOR_OPTIONS = [
  {
    name: 'Information technology',
    why: 'Largest IT services companies.',
    test: /it service|software|information technology|\btechnology\b/i,
    adds: [
      ['TCS', 'Tata Consultancy Services'],
      ['INFY', 'Infosys'],
      ['HCLTECH', 'HCL Technologies'],
    ],
  },
  {
    name: 'Insurance',
    why: 'Largest listed insurers.',
    test: /insurance/i,
    adds: [
      ['HDFCLIFE', 'HDFC Life'],
      ['SBILIFE', 'SBI Life'],
      ['ICICIGI', 'ICICI Lombard'],
    ],
  },
  {
    name: 'NBFCs',
    why: 'Largest non-bank lenders.',
    test: /nbfc|non-banking|housing finance|consumer finance|financial service/i,
    adds: [
      ['BAJFINANCE', 'Bajaj Finance'],
      ['BAJAJFINSV', 'Bajaj Finserv'],
      ['CHOLAFIN', 'Cholamandalam Investment'],
    ],
  },
  {
    name: 'PSU banks',
    why: 'Largest government-owned banks.',
    test: /public bank|psu bank|public sector bank/i,
    adds: [
      ['SBIN', 'State Bank of India'],
      ['BANKBARODA', 'Bank of Baroda'],
      ['PNB', 'Punjab National Bank'],
    ],
  },
  {
    name: 'Private banks',
    why: 'Largest private-sector banks.',
    test: /private bank|\bbanks?\b|\bbanking\b/i,
    adds: [
      ['HDFCBANK', 'HDFC Bank'],
      ['ICICIBANK', 'ICICI Bank'],
      ['KOTAKBANK', 'Kotak Mahindra Bank'],
    ],
  },
  {
    name: 'Power',
    why: 'Largest power utilities.',
    test: /power|utilit|electricity/i,
    adds: [
      ['NTPC', 'NTPC'],
      ['POWERGRID', 'Power Grid'],
      ['TATAPOWER', 'Tata Power'],
    ],
  },
  {
    name: 'Oil and gas',
    why: 'Largest oil and gas companies.',
    test: /oil|gas|refin|petroleum/i,
    adds: [
      ['RELIANCE', 'Reliance Industries'],
      ['ONGC', 'ONGC'],
      ['BPCL', 'Bharat Petroleum'],
    ],
  },
  {
    name: 'Pharmaceuticals',
    why: 'Largest drug makers.',
    test: /pharma/i,
    adds: [
      ['SUNPHARMA', 'Sun Pharmaceutical'],
      ['DRREDDY', "Dr. Reddy's Laboratories"],
      ['CIPLA', 'Cipla'],
    ],
  },
  {
    name: 'Hospitals',
    why: 'Largest hospital chains.',
    test: /hospital|diagnostic|health/i,
    adds: [
      ['APOLLOHOSP', 'Apollo Hospitals'],
      ['MAXHEALTH', 'Max Healthcare'],
      ['FORTIS', 'Fortis Healthcare'],
    ],
  },
  {
    name: 'Paints',
    why: 'Largest paint companies.',
    test: /paint/i,
    adds: [
      ['ASIANPAINT', 'Asian Paints'],
      ['BERGERPAINT', 'Berger Paints'],
      ['KANSAINER', 'Kansai Nerolac'],
    ],
  },
  {
    name: 'Automobiles',
    why: 'Largest vehicle makers.',
    test: /automobile|auto component|\bauto\b/i,
    adds: [
      ['MARUTI', 'Maruti Suzuki'],
      ['M&M', 'Mahindra & Mahindra'],
      ['TATAMOTORS', 'Tata Motors'],
    ],
  },
  {
    name: 'Retail',
    why: 'Largest listed retailers.',
    test: /retail|discretionary|jewell|durable/i,
    adds: [
      ['DMART', 'Avenue Supermarts'],
      ['TRENT', 'Trent'],
      ['TITAN', 'Titan'],
    ],
  },
  {
    name: 'Consumer staples',
    why: 'Largest household-goods companies.',
    test: /fmcg|staple|packaged food|personal care|consumer/i,
    adds: [
      ['HINDUNILVR', 'Hindustan Unilever'],
      ['ITC', 'ITC'],
      ['NESTLEIND', 'Nestlé India'],
    ],
  },
  {
    name: 'Metals',
    why: 'Largest steel and aluminium makers.',
    test: /metal|steel|mining|aluminium|aluminum/i,
    adds: [
      ['TATASTEEL', 'Tata Steel'],
      ['HINDALCO', 'Hindalco'],
      ['JSWSTEEL', 'JSW Steel'],
    ],
  },
  {
    name: 'Cement',
    why: 'Largest cement makers.',
    test: /cement/i,
    adds: [
      ['ULTRACEMCO', 'UltraTech Cement'],
      ['SHREECEM', 'Shree Cement'],
      ['AMBUJACEM', 'Ambuja Cements'],
    ],
  },
  {
    name: 'Chemicals',
    why: 'Largest specialty-chemical companies.',
    test: /chemical|fertili[sz]er/i,
    adds: [
      ['PIDILITIND', 'Pidilite Industries'],
      ['SRF', 'SRF'],
      ['DEEPAKNTR', 'Deepak Nitrite'],
    ],
  },
  {
    name: 'Telecom',
    why: 'Largest telecom operator, the tower company, and enterprise connectivity.',
    test: /telecom/i,
    adds: [
      ['BHARTIARTL', 'Bharti Airtel'],
      ['INDUSTOWER', 'Indus Towers'],
      ['TATACOMM', 'Tata Communications'],
    ],
  },
  {
    name: 'Defence',
    why: 'Largest listed defence companies.',
    test: /defence|defense|aerospace|shipyard/i,
    adds: [
      ['HAL', 'Hindustan Aeronautics'],
      ['BEL', 'Bharat Electronics'],
      ['MAZDOCK', 'Mazagon Dock'],
    ],
  },
  {
    name: 'Real estate',
    why: 'Largest listed developers.',
    test: /realty|real estate|real-estate/i,
    adds: [
      ['DLF', 'DLF'],
      ['GODREJPROP', 'Godrej Properties'],
      ['OBEROIRLTY', 'Oberoi Realty'],
    ],
  },
  {
    name: 'Capital goods',
    why: 'Largest engineering and capital-goods companies.',
    test: /capital good|engineering|industrial equipment|electrical equipment/i,
    adds: [
      ['LT', 'Larsen & Toubro'],
      ['SIEMENS', 'Siemens'],
      ['ABB', 'ABB India'],
    ],
  },
  {
    name: 'Infrastructure',
    why: 'Largest listed port, logistics, and airport companies.',
    test: /infrastructure|\bport\b|construction/i,
    adds: [
      ['ADANIPORTS', 'Adani Ports'],
      ['CONCOR', 'Container Corporation'],
      ['GMRAIRPORT', 'GMR Airports'],
    ],
  },
].map((sector) => ({
  ...sector,
  adds: sector.adds.map(([symbol, name]) => ({ symbol, name })),
}));

const SYMBOL_SECTOR = {
  WIPRO: 'Information technology',
  TECHM: 'Information technology',
  LTIM: 'Information technology',
  PERSISTENT: 'Information technology',
  AXISBANK: 'Private banks',
  INDUSINDBK: 'Private banks',
  FEDERALBNK: 'Private banks',
  IDFCFIRSTB: 'Private banks',
  BANDHANBNK: 'Private banks',
  UNIONBANK: 'PSU banks',
  CANBK: 'PSU banks',
  INDIANB: 'PSU banks',
  SHRIRAMFIN: 'NBFCs',
  MUTHOOTFIN: 'NBFCs',
  PFC: 'NBFCs',
  RECLTD: 'NBFCs',
  LICI: 'Insurance',
  IOC: 'Oil and gas',
  HINDPETRO: 'Oil and gas',
  GAIL: 'Oil and gas',
  OIL: 'Oil and gas',
  NHPC: 'Power',
  SJVN: 'Power',
  TORNTPOWER: 'Power',
  BRITANNIA: 'Consumer staples',
  DABUR: 'Consumer staples',
  MARICO: 'Consumer staples',
  COLPAL: 'Consumer staples',
  TATACONSUM: 'Consumer staples',
  GODREJCP: 'Consumer staples',
  VBL: 'Consumer staples',
  EICHERMOT: 'Automobiles',
  'BAJAJ-AUTO': 'Automobiles',
  HEROMOTOCO: 'Automobiles',
  TVSMOTOR: 'Automobiles',
  DIVISLAB: 'Pharmaceuticals',
  LUPIN: 'Pharmaceuticals',
  AUROPHARMA: 'Pharmaceuticals',
  TORNTPHARM: 'Pharmaceuticals',
  LALPATHLAB: 'Hospitals',
  COALINDIA: 'Metals',
  VEDL: 'Metals',
  NATIONALUM: 'Metals',
  SAIL: 'Metals',
  NMDC: 'Metals',
  ACC: 'Cement',
  RAMCOCEM: 'Cement',
  DALBHARAT: 'Cement',
  IDEA: 'Telecom',
  HAVELLS: 'Capital goods',
  BHEL: 'Capital goods',
  CUMMINSIND: 'Capital goods',
  POLYCAB: 'Capital goods',
  PRESTIGE: 'Real estate',
  PHOENIXLTD: 'Real estate',
  BRIGADE: 'Real estate',
  PIIND: 'Chemicals',
  UPL: 'Chemicals',
  AARTIIND: 'Chemicals',
  BDL: 'Defence',
  COCHINSHIP: 'Defence',
  NYKAA: 'Retail',
  AKZOINDIA: 'Paints',
};

for (const sector of SECTOR_OPTIONS) {
  for (const add of sector.adds) SYMBOL_SECTOR[add.symbol] = sector.name;
}

const SECTOR_GROUPS = {
  'Private banks': 'Financials',
  'PSU banks': 'Financials',
  NBFCs: 'Financials',
  Insurance: 'Financials',
  'Consumer staples': 'Consumption',
  Retail: 'Consumption',
  Automobiles: 'Consumption',
  Paints: 'Consumption',
  Pharmaceuticals: 'Healthcare',
  Hospitals: 'Healthcare',
  'Capital goods': 'Industrials',
  Infrastructure: 'Industrials',
  Cement: 'Industrials',
  'Real estate': 'Industrials',
  Defence: 'Industrials',
  'Oil and gas': 'Resources',
  Power: 'Resources',
  Metals: 'Resources',
  Chemicals: 'Resources',
  'Information technology': 'Technology',
  Telecom: 'Technology',
};

const GROUP_ORDER = ['Financials', 'Consumption', 'Healthcare', 'Industrials', 'Resources', 'Technology'];

const DISPLAY_ORDER = [
  'Private banks',
  'PSU banks',
  'NBFCs',
  'Insurance',
  'Consumer staples',
  'Retail',
  'Automobiles',
  'Paints',
  'Pharmaceuticals',
  'Hospitals',
  'Capital goods',
  'Infrastructure',
  'Cement',
  'Real estate',
  'Defence',
  'Oil and gas',
  'Power',
  'Metals',
  'Chemicals',
  'Information technology',
  'Telecom',
];

const displayRank = new Map(DISPLAY_ORDER.map((name, index) => [name, index]));

function matchSectorName(text) {
  const value = String(text || '');
  if (!value) return '';
  if (/non[-\s]?banking|\bnbfc\b|housing finance|consumer finance/i.test(value)) return 'NBFCs';
  if (/public sector bank|public bank|psu bank/i.test(value)) return 'PSU banks';
  if (/renewable|solar|wind/i.test(value)) return 'Power';
  if (/private bank|\bbanks?\b|\bbanking\b/i.test(value)) return 'Private banks';
  for (const sector of SECTOR_OPTIONS) {
    if (sector.name === 'NBFCs' || sector.name === 'PSU banks' || sector.name === 'Private banks') continue;
    if (sector.test.test(value)) return sector.name;
  }
  return '';
}

/** NSE sector for a symbol we already classify. Empty when the symbol is not on file. */
export function knownSector(symbol) {
  return SYMBOL_SECTOR[String(symbol || '').toUpperCase()] || '';
}

/** Sector menu used when a book has a gap. Names only — not a rating. */
export function listedSectorNames() {
  return SECTOR_OPTIONS.map((sector) => sector.name);
}

function sectorForHolding(row, sectorsBySymbol) {
  const symbol = String(row?.symbol || '').toUpperCase();
  const published = sectorsBySymbol?.[row?.symbol] || sectorsBySymbol?.[symbol] || '';
  if (published) {
    const matched = matchSectorName(published);
    if (matched) return { name: matched, listed: true };
    return { name: String(published), listed: false };
  }
  const known = SYMBOL_SECTOR[symbol];
  if (known) return { name: known, listed: true };
  return null;
}

/**
 * Weights for the largest names, then every sector on the menu.
 * A published sector wins. A known symbol fills in when the page has no sector yet.
 * Open sectors name large liquid shares that are not already in the book.
 */
export function concentrationNotes(holdings, sectorsBySymbol = {}, source = 'Tickertape') {
  const rows = holdings || [];
  const top = topHoldings(rows, 5);
  const lines = [];
  const emptyBoard = { held: [], open: [] };
  if (!rows.length) {
    return {
      lead: `${source} is connected. No symbol has come back yet.`,
      lines,
      ...emptyBoard,
      openGroups: [],
      weights: null,
    };
  }
  const total = holdingsTotal(rows);
  const topSum = holdingsTotal(top);
  const missingAmount = rows.filter((row) => holdingAmount(row) == null).length;
  const ranked = holdingsByAmount(rows).filter((row) => holdingAmount(row) != null);
  let lead;
  let weights = null;
  if (total != null && topSum != null) {
    const pct = Math.round((topSum / total) * 100);
    const wholeBook = top.length === rows.length && pct === 100;
    if (top.length === 1) {
      const name = top[0].name || top[0].symbol;
      lead = wholeBook
        ? `${name} is the whole amount ${source} sent.`
        : `${name} is ${pct}% of the amount ${source} sent.`;
    } else if (wholeBook) {
      lead = `These ${top.length} names are the whole amount ${source} sent.`;
    } else {
      lead = `The ${top.length} largest names are ${pct}% of the amount ${source} sent.`;
    }
    const largest = ranked[0];
    let halfCount = 0;
    if (largest) {
      let running = 0;
      for (const row of ranked) {
        running += holdingAmount(row);
        halfCount += 1;
        if (running * 2 >= total) break;
      }
    }
    const pricedTop = top.filter((row) => holdingAmount(row) != null).length;
    const outsideCount = Math.max(0, ranked.length - pricedTop);
    const outsideSum = total - topSum;
    weights = {
      largest: largest ? `${largest.symbol} ${Math.round((holdingAmount(largest) / total) * 100)}%` : '',
      topCount: top.length,
      topShare: `${pct}%`,
      half: halfCount === 1 ? (ranked[0].symbol) : (halfCount ? `${halfCount} names` : ''),
      outside: outsideCount > 0 ? `${Math.round((outsideSum / total) * 100)}%` : '',
    };
    if (largest && ranked.length > 1) {
      const share = holdingAmount(largest) / total;
      const name = largest.name || largest.symbol;
      const largestPct = Math.round(share * 100);
      lines.push(share >= 0.3
        ? `${name} alone is ${largestPct}% of that amount.`
        : `${name} is the largest name, at ${largestPct}%.`);
      lines.push(halfLine(ranked, halfCount));
    }
    if (outsideCount > 0) {
      const outsidePct = Math.round((outsideSum / total) * 100);
      lines.push(outsideCount === 1
        ? `1 other symbol holds the remaining ${outsidePct}%.`
        : `${outsideCount} other symbols share the remaining ${outsidePct}%.`);
    }
    if (missingAmount > 0) {
      lines.push(missingAmount === 1
        ? '1 symbol does not include an amount, so it sits outside this percentage.'
        : `${missingAmount} symbols do not include an amount, so they sit outside this percentage.`);
    }
  } else {
    lead = rows.length === 1
      ? `${source} sent 1 symbol, without an amount to rank.`
      : `${source} sent ${rows.length} symbols. Amounts are missing, so the list is not ranked by size.`;
  }

  const board = sectorBoard(rows, sectorsBySymbol, total);
  if (board.held.length === 1 && board.held[0].share === '100%') {
    lines.push(`Every classified name is in ${board.held[0].name.toLowerCase()}.`);
  } else if (total > 0 && board.held[0] && board.held[0].amount / total >= 0.5) {
    lines.push(`${board.held[0].share} of the amount is in ${board.held[0].name.toLowerCase()}.`);
  }
  if (total > 0 && board.classifiedAmount > 0 && board.classifiedAmount < total) {
    const left = Math.round(((total - board.classifiedAmount) / total) * 100);
    const unknown = rows.length - board.classifiedCount;
    if (left > 0 && unknown > 0) {
      lines.push(unknown === 1
        ? `1 symbol is not on this sector list, so ${left}% of the amount stays out of the split.`
        : `${unknown} symbols are not on this sector list, so ${left}% of the amount stays out of the split.`);
    }
  }
  return { lead, lines, held: board.held, open: board.open, openGroups: board.openGroups, weights };
}

function halfLine(ranked, halfCount) {
  const names = ranked.slice(0, halfCount).map((row) => row.name || row.symbol);
  if (halfCount <= 3) return `Half of that amount sits in ${joinNames(names)}.`;
  return `Half of that amount sits in the first ${halfCount} names.`;
}

function sectorBoard(rows, sectorsBySymbol, total) {
  const groups = new Map();
  const heldSymbols = new Set(rows.map((row) => String(row.symbol || '').toUpperCase()));
  let classifiedAmount = 0;
  let classifiedCount = 0;
  for (const row of rows) {
    const found = sectorForHolding(row, sectorsBySymbol);
    if (!found) continue;
    classifiedCount += 1;
    const group = groups.get(found.name) || { name: found.name, listed: found.listed, amount: 0, names: [] };
    const amount = holdingAmount(row);
    if (amount != null) {
      group.amount += amount;
      classifiedAmount += amount;
    }
    group.names.push(row.name || row.symbol);
    groups.set(found.name, group);
  }
  const optionByName = new Map(SECTOR_OPTIONS.map((sector) => [sector.name, sector]));
  const held = [...groups.values()]
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
    .map((group) => {
      const option = optionByName.get(group.name);
      const heavy = total > 0 && group.amount / total >= 0.4 && group.names.length <= 2;
      const peers = heavy && option
        ? option.adds.filter((add) => !heldSymbols.has(add.symbol))
        : [];
      return {
        name: group.name,
        share: total > 0 && group.amount > 0 ? `${Math.round((group.amount / total) * 100)}%` : '',
        amount: group.amount,
        names: joinNames(group.names),
        peers,
      };
    });
  const open = classifiedCount === 0
    ? []
    : SECTOR_OPTIONS.filter((sector) => !groups.has(sector.name))
      .map((sector) => ({
        name: sector.name,
        group: SECTOR_GROUPS[sector.name] || 'Other',
        why: sector.why,
        suggestions: sector.adds.filter((add) => !heldSymbols.has(add.symbol)),
      }))
      .filter((sector) => sector.suggestions.length > 0);
  const openGroups = GROUP_ORDER
    .map((name) => ({
      name,
      sectors: open
        .filter((sector) => sector.group === name)
        .sort((a, b) => (displayRank.get(a.name) ?? 99) - (displayRank.get(b.name) ?? 99)),
    }))
    .filter((group) => group.sectors.length > 0);
  return { held, open, openGroups, classifiedAmount, classifiedCount };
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
export function learnSteps(holdings, links = {}) {
  const holdingsRoute = links.holdings || 'tickertape-holdings';
  const newsRoute = links.news || 'tickertape-news';
  const source = links.source || 'Tickertape';
  const rows = holdings || [];
  if (!rows.length) {
    return [{
      symbol: '',
      title: 'Open your holdings',
      detail: `${source} has not sent a share we can name yet. Check the connection, then come back.`,
      to: { name: holdingsRoute },
    }];
  }
  return rows.map((holding) => ({
    symbol: holding.symbol,
    title: `Read what was published about ${holding.name || holding.symbol}`,
    to: { name: newsRoute, query: { symbol: holding.symbol } },
  }));
}

/** Recent headlines, newest published date first. A headline with no date stays after the dated ones. */
export function storiesLatestFirst(stories) {
  return [...(stories || [])].sort((a, b) => {
    const left = publishedTime(a?.publishedAt);
    const right = publishedTime(b?.publishedAt);
    if (left == null && right == null) return 0;
    if (left == null) return 1;
    if (right == null) return -1;
    return right - left;
  });
}

function publishedTime(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

/**
 * Symbols that have a story the News page can open.
 * Account stories match the symbol in the title. Feed stories use the same mention rules as News.
 */
export function symbolsWithArticles(holdings, { accountNews = [], feed = [] } = {}) {
  const symbols = new Set();
  for (const holding of holdings || []) {
    const symbol = String(holding?.symbol || '').toUpperCase();
    if (!symbol) continue;
    const fromAccount = (accountNews || []).some((story) =>
      String(story?.title || '').toUpperCase().includes(symbol),
    );
    if (fromAccount || storiesForHoldings(feed, [holding], holding.symbol).length) {
      symbols.add(holding.symbol);
    }
  }
  return symbols;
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

function asMutualFund(node) {
  const id = textOf(node.mfId).toUpperCase();
  if (!/^M_[A-Z0-9]{2,12}$/.test(id)) return null;
  const name = textOf(node.name);
  if (!name) return null;
  const invested = amountOrBlank(node.investedValue);
  const pnl = amountOrBlank(node.pnl);
  const returnPct = amountOrBlank(node.returnPct);
  if (!present(invested) && !present(pnl) && !present(returnPct)) return null;
  const xirr = node.xirr && typeof node.xirr === 'object' ? node.xirr.current : node.xirr;
  return {
    id,
    name,
    category: textOf(node.sector),
    subcategory: textOf(node.subSector || node.subsector),
    invested,
    current: amountOrBlank(node.currentValue),
    pnl,
    returnPct,
    xirr: amountOrBlank(xirr),
    url: fundUrl(node.slug),
  };
}

function amountOrBlank(value) {
  const amount = numberOf(value);
  return amount == null ? '' : amount;
}

function fundUrl(value) {
  const href = safeHttpUrl(value);
  if (!href) return '';
  try {
    const host = new URL(href).hostname;
    if (host !== 'tickertape.in' && !host.endsWith('.tickertape.in')) return '';
    return href;
  } catch {
    return '';
  }
}

function dedupeFunds(rows) {
  const map = new Map();
  for (const row of rows) {
    const prev = map.get(row.id);
    if (!prev) {
      map.set(row.id, row);
      continue;
    }
    map.set(row.id, {
      id: row.id,
      name: row.name || prev.name,
      category: row.category || prev.category,
      subcategory: row.subcategory || prev.subcategory,
      invested: present(row.invested) ? row.invested : prev.invested,
      current: present(row.current) ? row.current : prev.current,
      pnl: present(row.pnl) ? row.pnl : prev.pnl,
      returnPct: present(row.returnPct) ? row.returnPct : prev.returnPct,
      xirr: present(row.xirr) ? row.xirr : prev.xirr,
      url: row.url || prev.url,
    });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export const FUND_SORTS = ['name', 'category', 'invested', 'current', 'return', 'xirr'];

/** Sort mutual-fund rows. Text defaults to A–Z. Numbers default to largest first. Blanks stay last. */
export function sortFunds(rows, key = 'current', direction = 'desc') {
  const column = FUND_SORTS.includes(key) ? key : 'current';
  const numeric = column !== 'name' && column !== 'category';
  const sign = direction === 'asc' ? 1 : -1;
  return [...(rows || [])].sort((a, b) => {
    const left = fundSortValue(a, column);
    const right = fundSortValue(b, column);
    if (left == null && right == null) return fundNameOrder(a, b);
    if (left == null) return 1;
    if (right == null) return -1;
    const compared = numeric
      ? left - right
      : String(left).localeCompare(String(right), 'en', { sensitivity: 'base', numeric: true });
    if (compared !== 0) return compared * sign;
    return fundNameOrder(a, b);
  });
}

function fundSortValue(row, column) {
  if (column === 'name') return textOf(row?.name) || null;
  if (column === 'category') {
    const text = [row?.category, row?.subcategory].filter(Boolean).join(' ');
    return text || null;
  }
  if (column === 'return') return numberOf(row?.returnPct);
  return numberOf(row?.[column]);
}

function fundNameOrder(a, b) {
  return String(a?.name || '').localeCompare(String(b?.name || ''), 'en', { sensitivity: 'base' });
}

/** Sum one numeric fund field. Returns null when every row is blank. */
export function fundsTotal(rows, key = 'current') {
  let sum = 0;
  let any = false;
  for (const row of rows || []) {
    const amount = numberOf(row?.[key]);
    if (amount == null) continue;
    sum += amount;
    any = true;
  }
  return any ? sum : null;
}

export function fundCategory(fund) {
  return [fund?.category, fund?.subcategory].filter(Boolean).join(' · ');
}

/** Counts and a short lead for the mutual-fund overview. */
export function fundOverview(funds, source = 'Tickertape') {
  const rows = funds || [];
  const current = fundsTotal(rows, 'current');
  const invested = fundsTotal(rows, 'invested');
  const gain = current != null && invested != null && invested !== 0
    ? ((current - invested) / Math.abs(invested)) * 100
    : null;
  const preview = rows.map((row) => row.name).filter(Boolean).slice(0, 3);
  let lead = `${source} is connected. No mutual fund has come back yet.`;
  if (rows.length === 1) {
    lead = preview.length ? `${source} sent 1 mutual fund, ${preview[0]}.` : `${source} sent 1 mutual fund.`;
  } else if (rows.length > 1) {
    lead = preview.length
      ? `${source} sent ${rows.length} mutual funds, including ${joinNames(preview)}.`
      : `${source} sent ${rows.length} mutual funds.`;
  }
  return { count: rows.length, current, invested, gain, lead, mix: fundMix(rows) };
}

function fundMix(rows) {
  const total = fundsTotal(rows, 'current');
  const groups = new Map();
  for (const fund of rows) {
    const name = fund.category || 'Other';
    const row = groups.get(name) || { name, current: 0, valued: false, names: [] };
    const amount = numberOf(fund.current);
    if (amount != null) {
      row.current += amount;
      row.valued = true;
    }
    if (fund.name) row.names.push(fund.name);
    groups.set(name, row);
  }
  return [...groups.values()]
    .sort((a, b) => b.current - a.current || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
    .map((row) => ({
      name: row.name,
      share: row.valued && total ? formatShare(row.current, total) : '',
      names: row.names.join(', '),
    }));
}

/** Name used to match a fund in a headline, without a plan or dividend suffix. */
export function fundMentionName(name) {
  const text = String(name || '').trim();
  const shortened = text
    .replace(/\s+[-–—]\s+(direct|regular)\b.*$/i, '')
    .replace(/\s+(direct|regular)(\s+plan)?(\s+(growth|idcw|dividend(\s+payout)?))?$/i, '')
    .trim();
  return shortened.length >= 4 ? shortened : text;
}

/** One next step per mutual fund. An empty book points back at holdings. */
export function learnFundSteps(funds, links = {}) {
  const holdingsRoute = links.holdings || 'tickertape-holdings';
  const newsRoute = links.news || 'tickertape-news';
  const source = links.source || 'Tickertape';
  const rows = funds || [];
  if (!rows.length) {
    return [{
      id: '',
      name: '',
      title: 'Open your mutual funds',
      detail: `${source} has not sent a mutual fund we can name yet. Check the connection, then come back.`,
      to: { name: holdingsRoute, query: { book: 'funds' } },
    }];
  }
  return rows.map((fund) => ({
    id: fund.id,
    name: fund.name,
    title: `Read what was published about ${fund.name}`,
    to: { name: newsRoute, query: { book: 'funds', fund: fund.id } },
  }));
}

/** Fund ids that have a story the News page can open. */
export function fundsWithArticles(funds, { accountNews = [], feed = [] } = {}) {
  const ids = new Set();
  for (const fund of funds || []) {
    if (!fund?.id) continue;
    const fromAccount = storiesForFunds(accountNews, [fund]).length > 0;
    if (fromAccount || storiesForFunds(feed, [fund]).length) ids.add(fund.id);
  }
  return ids;
}

/** Stories that mention a mutual fund by name. Pass a fund id to keep one fund. */
export function storiesForFunds(items, funds, fundId) {
  const wanted = (funds || []).filter((fund) => {
    if (!fundId) return true;
    return fund.id === fundId;
  });
  return (items || []).filter((item) => wanted.some((fund) => mentionsFund(item, fund)));
}

function mentionsFund(item, fund) {
  const hay = `${item?.title || ''} ${item?.why || ''} ${item?.description || ''} ${item?.summary || ''}`.toLowerCase();
  const name = fundMentionName(fund?.name).toLowerCase();
  return name.length >= 4 && hay.includes(name);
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
