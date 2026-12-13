/** NSE sector for liquid names. Industry is the drill-down. Refresh with the symbol map. */

export const SECTOR_IDS = [
  'Financial Services',
  'Healthcare',
  'Automobile and Auto Components',
  'Oil, Gas & Consumable Fuels',
  'Capital Goods',
  'Information Technology',
  'Fast Moving Consumer Goods',
  'Consumer Services',
  'Metals & Mining',
  'Telecommunication',
  'Power',
  'Construction',
  'Consumer Durables',
  'Services',
  'Construction Materials',
  'Chemicals',
  'Realty',
  'Textiles',
  'Media, Entertainment & Publication',
  'Diversified',
];

const SECTOR_SET = new Set(SECTOR_IDS);

function row(sector, industry, symbols) {
  return symbols.map((entry) => {
    const [symbol, extra = {}] = entry;
    return [symbol, {
      sector,
      industry,
      group: extra.group || '',
      cap: extra.cap || 'large',
      themes: extra.themes || [],
    }];
  });
}

const banks = ['rate-sensitive', 'credit-cycle'];

export const UNIVERSE = Object.fromEntries([
  ...row('Financial Services', 'Private banks', [
    ['HDFCBANK', { group: 'HDFC', themes: [...banks, 'urban-consumption'] }],
    ['ICICIBANK', { themes: [...banks, 'urban-consumption'] }],
    ['KOTAKBANK', { themes: banks }],
    ['AXISBANK', { themes: banks }],
    ['INDUSINDBK', { themes: banks }],
    ['FEDERALBNK', { cap: 'mid', themes: banks }],
    ['IDFCFIRSTB', { cap: 'mid', themes: banks }],
    ['BANDHANBNK', { cap: 'mid', themes: banks }],
  ]),
  ...row('Financial Services', 'PSU banks', [
    ['SBIN', { themes: [...banks, 'government/PSU'] }],
    ['BANKBARODA', { themes: [...banks, 'government/PSU'] }],
    ['PNB', { themes: [...banks, 'government/PSU'] }],
    ['UNIONBANK', { cap: 'mid', themes: [...banks, 'government/PSU'] }],
    ['CANBK', { cap: 'mid', themes: [...banks, 'government/PSU'] }],
    ['INDIANB', { cap: 'mid', themes: [...banks, 'government/PSU'] }],
  ]),
  ...row('Financial Services', 'NBFCs', [
    ['BAJFINANCE', { group: 'Bajaj', themes: banks }],
    ['BAJAJFINSV', { group: 'Bajaj', themes: banks }],
    ['CHOLAFIN', { themes: banks }],
    ['SHRIRAMFIN', { themes: banks }],
    ['MUTHOOTFIN', { cap: 'mid', themes: banks }],
    ['PFC', { themes: [...banks, 'government/PSU'] }],
    ['RECLTD', { themes: [...banks, 'government/PSU'] }],
  ]),
  ...row('Financial Services', 'Insurance', [
    ['HDFCLIFE', { group: 'HDFC', themes: ['rate-sensitive'] }],
    ['SBILIFE', { themes: ['rate-sensitive', 'government/PSU'] }],
    ['ICICIGI', { themes: ['rate-sensitive'] }],
    ['LICI', { themes: ['rate-sensitive', 'government/PSU'] }],
  ]),
  ...row('Information Technology', 'IT services', [
    ['TCS', { group: 'Tata', themes: ['export/USD earner', 'AI/IT spend'] }],
    ['INFY', { themes: ['export/USD earner', 'AI/IT spend'] }],
    ['HCLTECH', { themes: ['export/USD earner', 'AI/IT spend'] }],
    ['WIPRO', { themes: ['export/USD earner', 'AI/IT spend'] }],
    ['TECHM', { group: 'Mahindra', themes: ['export/USD earner', 'AI/IT spend'] }],
    ['LTIM', { group: 'L&T', themes: ['export/USD earner', 'AI/IT spend'] }],
    ['PERSISTENT', { cap: 'mid', themes: ['export/USD earner', 'AI/IT spend'] }],
  ]),
  ...row('Fast Moving Consumer Goods', 'Household products', [
    ['HINDUNILVR', { themes: ['urban-consumption', 'rural-consumption'] }],
    ['ITC', { themes: ['urban-consumption', 'rural-consumption'] }],
    ['NESTLEIND', { themes: ['urban-consumption'] }],
    ['BRITANNIA', { themes: ['urban-consumption', 'rural-consumption'] }],
    ['DABUR', { themes: ['rural-consumption'] }],
    ['MARICO', { themes: ['rural-consumption'] }],
    ['COLPAL', { themes: ['urban-consumption'] }],
    ['TATACONSUM', { group: 'Tata', themes: ['urban-consumption'] }],
    ['GODREJCP', { group: 'Godrej', themes: ['urban-consumption'] }],
    ['VBL', { themes: ['urban-consumption'] }],
  ]),
  ...row('Healthcare', 'Pharmaceuticals', [
    ['SUNPHARMA', { themes: ['export/USD earner'] }],
    ['DRREDDY', { themes: ['export/USD earner'] }],
    ['CIPLA', { themes: ['export/USD earner'] }],
    ['DIVISLAB', { themes: ['export/USD earner'] }],
    ['LUPIN', { themes: ['export/USD earner'] }],
    ['AUROPHARMA', { cap: 'mid', themes: ['export/USD earner'] }],
    ['TORNTPHARM', { themes: ['export/USD earner'] }],
  ]),
  ...row('Healthcare', 'Hospitals', [
    ['APOLLOHOSP', { themes: ['urban-consumption'] }],
    ['MAXHEALTH', { themes: ['urban-consumption'] }],
    ['FORTIS', { cap: 'mid', themes: ['urban-consumption'] }],
    ['LALPATHLAB', { cap: 'mid', themes: ['urban-consumption'] }],
  ]),
  ...row('Automobile and Auto Components', 'Vehicles', [
    ['MARUTI', { themes: ['urban-consumption', 'rural-consumption'] }],
    ['M&M', { group: 'Mahindra', themes: ['rural-consumption', 'capex cycle'] }],
    ['TATAMOTORS', { group: 'Tata', themes: ['urban-consumption'] }],
    ['EICHERMOT', { themes: ['urban-consumption'] }],
    ['BAJAJ-AUTO', { group: 'Bajaj', themes: ['export/USD earner', 'rural-consumption'] }],
    ['HEROMOTOCO', { themes: ['rural-consumption'] }],
    ['TVSMOTOR', { themes: ['urban-consumption'] }],
  ]),
  ...row('Oil, Gas & Consumable Fuels', 'Energy', [
    ['RELIANCE', { group: 'Reliance' }],
    ['ONGC', { themes: ['crude-beneficiary', 'government/PSU'] }],
    ['BPCL', { themes: ['government/PSU'] }],
    ['IOC', { themes: ['government/PSU'] }],
    ['HINDPETRO', { themes: ['government/PSU'] }],
    ['GAIL', { themes: ['government/PSU'] }],
    ['OIL', { cap: 'mid', themes: ['crude-beneficiary', 'government/PSU'] }],
  ]),
  ...row('Capital Goods', 'Electrical equipment', [
    ['SIEMENS', { themes: ['capex cycle'] }],
    ['ABB', { themes: ['capex cycle'] }],
    ['HAVELLS', { themes: ['capex cycle', 'urban-consumption'] }],
    ['CUMMINSIND', { themes: ['capex cycle'] }],
    ['POLYCAB', { themes: ['capex cycle'] }],
    ['BHEL', { themes: ['capex cycle', 'government/PSU'] }],
  ]),
  ...row('Capital Goods', 'Defence', [
    ['HAL', { themes: ['government/PSU', 'capex cycle'] }],
    ['BEL', { themes: ['government/PSU', 'capex cycle'] }],
    ['MAZDOCK', { cap: 'mid', themes: ['government/PSU'] }],
    ['BDL', { cap: 'mid', themes: ['government/PSU'] }],
    ['COCHINSHIP', { cap: 'mid', themes: ['government/PSU'] }],
  ]),
  ...row('Construction', 'Engineering', [
    ['LT', { group: 'L&T', themes: ['capex cycle'] }],
  ]),
  ...row('Services', 'Transport infrastructure', [
    ['ADANIPORTS', { group: 'Adani', themes: ['capex cycle'] }],
    ['CONCOR', { themes: ['government/PSU', 'capex cycle'] }],
    ['GMRAIRPORT', { cap: 'mid', themes: ['capex cycle'] }],
  ]),
  ...row('Telecommunication', 'Telecom', [
    ['BHARTIARTL', { themes: ['urban-consumption'] }],
    ['IDEA', { cap: 'mid' }],
    ['INDUSTOWER', { themes: ['capex cycle'] }],
    ['TATACOMM', { group: 'Tata' }],
  ]),
  ...row('Power', 'Utilities', [
    ['NTPC', { themes: ['government/PSU', 'rate-sensitive'] }],
    ['POWERGRID', { themes: ['government/PSU', 'rate-sensitive'] }],
    ['TATAPOWER', { group: 'Tata', themes: ['rate-sensitive'] }],
    ['NHPC', { themes: ['government/PSU'] }],
    ['SJVN', { cap: 'mid', themes: ['government/PSU'] }],
    ['TORNTPOWER', { cap: 'mid' }],
  ]),
  ...row('Metals & Mining', 'Metals', [
    ['TATASTEEL', { group: 'Tata', themes: ['capex cycle', 'export/USD earner'] }],
    ['HINDALCO', { group: 'Aditya Birla', themes: ['capex cycle'] }],
    ['JSWSTEEL', { group: 'JSW', themes: ['capex cycle'] }],
    ['COALINDIA', { themes: ['government/PSU'] }],
    ['VEDL', { themes: ['capex cycle'] }],
    ['NATIONALUM', { cap: 'mid', themes: ['government/PSU'] }],
    ['SAIL', { cap: 'mid', themes: ['government/PSU'] }],
    ['NMDC', { cap: 'mid', themes: ['government/PSU'] }],
  ]),
  ...row('Consumer Services', 'Retail', [
    ['DMART', { themes: ['urban-consumption'] }],
    ['TRENT', { themes: ['urban-consumption'] }],
    ['NYKAA', { cap: 'mid', themes: ['urban-consumption'] }],
  ]),
  ...row('Consumer Durables', 'Discretionary goods', [
    ['TITAN', { themes: ['urban-consumption'] }],
    ['ASIANPAINT', { themes: ['urban-consumption', 'crude-input'] }],
    ['BERGERPAINT', { themes: ['crude-input'] }],
    ['KANSAINER', { cap: 'mid', themes: ['crude-input'] }],
  ]),
  ...row('Construction Materials', 'Cement', [
    ['ULTRACEMCO', { group: 'Aditya Birla', themes: ['capex cycle'] }],
    ['SHREECEM', { themes: ['capex cycle'] }],
    ['AMBUJACEM', { group: 'Adani', themes: ['capex cycle'] }],
    ['GRASIM', { group: 'Aditya Birla', themes: ['capex cycle'] }],
    ['ACC', { group: 'Adani', themes: ['capex cycle'] }],
    ['RAMCOCEM', { cap: 'mid', themes: ['capex cycle'] }],
    ['DALBHARAT', { cap: 'mid', themes: ['capex cycle'] }],
  ]),
  ...row('Chemicals', 'Specialty chemicals', [
    ['PIDILITIND', { themes: ['crude-input'] }],
    ['SRF', { themes: ['crude-input'] }],
    ['DEEPAKNTR', { cap: 'mid', themes: ['crude-input'] }],
    ['PIIND', { themes: ['agri-inputs'] }],
    ['UPL', { themes: ['agri-inputs', 'export/USD earner'] }],
    ['AARTIIND', { cap: 'mid', themes: ['crude-input'] }],
  ]),
  ...row('Realty', 'Developers', [
    ['DLF', { themes: ['rate-sensitive', 'urban-consumption'] }],
    ['GODREJPROP', { group: 'Godrej', themes: ['rate-sensitive'] }],
    ['OBEROIRLTY', { themes: ['rate-sensitive'] }],
    ['PRESTIGE', { cap: 'mid', themes: ['rate-sensitive'] }],
    ['PHOENIXLTD', { cap: 'mid' }],
    ['BRIGADE', { cap: 'mid' }],
  ]),
  ...row('Diversified', 'Holding companies', [
    ['ADANIENT', { group: 'Adani' }],
  ]),
]);

export const LIQUID_NAMES = {
  'Financial Services': ['HDFCBANK', 'ICICIBANK', 'SBIN'],
  Healthcare: ['SUNPHARMA', 'DRREDDY', 'CIPLA'],
  'Automobile and Auto Components': ['MARUTI', 'M&M', 'TATAMOTORS'],
  'Oil, Gas & Consumable Fuels': ['RELIANCE', 'ONGC', 'BPCL'],
  'Capital Goods': ['LT', 'SIEMENS', 'HAL'],
  'Information Technology': ['TCS', 'INFY', 'HCLTECH'],
  'Fast Moving Consumer Goods': ['HINDUNILVR', 'ITC', 'NESTLEIND'],
  'Consumer Services': ['DMART', 'TRENT'],
  'Metals & Mining': ['TATASTEEL', 'HINDALCO', 'JSWSTEEL'],
  Telecommunication: ['BHARTIARTL', 'INDUSTOWER'],
  Power: ['NTPC', 'POWERGRID'],
  Construction: ['LT'],
  'Consumer Durables': ['TITAN', 'ASIANPAINT'],
  Services: ['ADANIPORTS'],
  'Construction Materials': ['ULTRACEMCO', 'SHREECEM'],
  Chemicals: ['PIDILITIND', 'SRF'],
  Realty: ['DLF', 'GODREJPROP'],
};

const PHRASES = [
  [/pharma|hospital|diagnostic/i, 'Healthcare'],
  [/information technology|\bsoftware\b/i, 'Information Technology'],
  [/fmcg|staple|personal care/i, 'Fast Moving Consumer Goods'],
  [/automobile|auto component/i, 'Automobile and Auto Components'],
  [/oil|gas|refin|petroleum/i, 'Oil, Gas & Consumable Fuels'],
  [/telecom/i, 'Telecommunication'],
  [/cement|construction material|cemco|cem$/i, 'Construction Materials'],
  [/construction|infrastructure|\binfra\b|infra$|\bepc\b/i, 'Construction'],
  [/realty|real estate/i, 'Realty'],
  [/chemical/i, 'Chemicals'],
  [/metal|steel|mining/i, 'Metals & Mining'],
  [/\bpower\b|electricity/i, 'Power'],
  [/capital good|defence|defense/i, 'Capital Goods'],
  [/bank|nbfc|insurance|financial/i, 'Financial Services'],
  [/paint|durable|jewel/i, 'Consumer Durables'],
  [/retail|consumer service/i, 'Consumer Services'],
];

export function matchPublishedSector(text) {
  const value = String(text || '');
  if (!value) return '';
  if (SECTOR_SET.has(value)) return value;
  for (const [test, sector] of PHRASES) {
    if (test.test(value)) return sector;
  }
  return '';
}

export function isSectorId(value) {
  return SECTOR_SET.has(value);
}
