import { describe, expect, it } from 'vitest';
import {
  accountSummary,
  concentrationNotes,
  consensusCounts,
  formatShare,
  analystRanges,
  tradeStrategies,
  fundCategory,
  fundMentionName,
  fundOverview,
  fundsTotal,
  fundsWithArticles,
  learnFundSteps,
  storiesForFunds,
  holdingAmount,
  holdingsByAmount,
  topHoldings,
  sortFunds,
  sortHoldings,
  holdingsHeadline,
  holdingsPage,
  holdingsTotal,
  learnSteps,
  presentResult,
  readAnalyst,
  readTickertape,
  storiesForHoldings,
  storiesLatestFirst,
  symbolsWithArticles,
  tickertapeNotice,
} from '../mcpView.js';

describe('presentResult', () => {
  it('turns a portfolio object into labeled lines and keeps the server text', () => {
    const view = presentResult({
      name: 'get_portfolio',
      ok: true,
      text: 'INFY 10 shares',
      data: { symbol: 'INFY', quantity: 10 },
    });
    expect(view.title).toBe('get_portfolio');
    expect(view.ok).toBe(true);
    expect(view.text).toBe('INFY 10 shares');
    expect(view.lines).toEqual([
      { label: 'Symbol', value: 'INFY' },
      { label: 'Quantity', value: '10' },
    ]);
  });

  it('summarizes a list of holdings', () => {
    const view = presentResult({
      name: 'holdings',
      ok: true,
      data: [{ symbol: 'TCS', value: 1200 }, { name: 'Gold' }],
    });
    expect(view.lines).toEqual([
      { label: 'TCS', value: '1200' },
      { label: 'Gold', value: '' },
    ]);
  });
});

describe('readTickertape', () => {
  it('pulls holdings and stories out of a JSON blob', () => {
    const blob = JSON.stringify({
      portfolio: {
        holdings: [
          { tradingsymbol: 'INFY', companyName: 'Infosys', quantity: 10, currentValue: 15000, changePercent: 1.4 },
          { tradingsymbol: 'TCS', companyName: 'Tata Consultancy Services', netQty: 2, ltp: 4100 },
        ],
      },
      articles: [
        { title: 'Infosys raises its full-year guidance', url: 'https://example.com/infy', source: 'Mint' },
      ],
    });
    const shaped = readTickertape([{ name: 'get_portfolio', ok: true, text: blob }]);
    expect(shaped.holdings.map((row) => row.symbol)).toEqual(['INFY', 'TCS']);
    expect(shaped.holdings[0]).toMatchObject({ name: 'Infosys', quantity: 10, value: 15000, change: 1.4 });
    expect(shaped.holdings[1]).toMatchObject({ name: 'Tata Consultancy Services', quantity: 2, price: 4100 });
    expect(holdingsHeadline(shaped.holdings)).toBe('2 symbols');
    expect(shaped.news).toEqual([
      {
        title: 'Infosys raises its full-year guidance',
        url: 'https://example.com/infy',
        source: 'Mint',
        summary: '',
      },
    ]);
    expect(shaped.funds).toEqual([]);
  });

  it('keeps average buy price and pnl on Tickertape holdings for Deep Analysis', () => {
    const shaped = readTickertape([{
      name: 'get_holdings',
      ok: true,
      data: [{
        symbol: 'LICI',
        quantity: 760,
        averagePrice: 402,
        lastPrice: 401.5,
        value: 305140,
        pnl: -380,
      }],
    }]);
    expect(shaped.holdings[0]).toMatchObject({
      symbol: 'LICI',
      quantity: 760,
      price: 401.5,
      averagePrice: 402,
      pnl: -380,
    });
  });

  it('does not use average buy price as the live holding price', () => {
    const shaped = readTickertape([{
      name: 'get_holdings',
      ok: true,
      data: [{
        symbol: 'LICI',
        quantity: 760,
        averagePrice: 402,
        value: 305140,
      }],
    }]);
    expect(shaped.holdings[0].averagePrice).toBe(402);
    expect(shaped.holdings[0].price).toBe('');
  });

  it('reads imported mutual funds and leaves sector peers out', () => {
    const performance = {
      funds: [
        {
          mfId: 'M_PARN',
          name: 'Parag Parikh Flexi Cap Fund',
          sector: 'Equity',
          subSector: 'Flexi Cap Fund',
          investedValue: 1000,
          currentValue: 1500,
          pnl: 500,
          returnPct: 50,
          xirr: { current: 12.5, category: 10 },
          slug: 'https://www.tickertape.in/mutualfunds/parag-parikh-flexi-cap-fund-M_PARN',
        },
        {
          mfId: 'M_DEBT',
          name: 'A Banking Debt Fund',
          sector: 'Debt',
          subSector: 'Banking & PSU Fund',
          investedValue: 400,
          currentValue: 390,
          pnl: -10,
          returnPct: -2.5,
          xirr: { current: -1.2, category: 4 },
          slug: 'https://evil.example/fund',
        },
      ],
    };
    const peers = {
      sectorComposition: [{
        topFunds: [{ mfId: 'M_PEER', name: 'A Community Fund', value: 10, ret1Y: 8 }],
      }],
    };
    const quality = {
      funds: [{
        mfId: 'M_PARN',
        name: 'Parag Parikh Flexi Cap Fund',
        currentValue: 1500,
        ratios: { navClose: 97.2, expRatio: 0.63 },
      }],
    };
    const shaped = readTickertape([
      { name: 'pf_mf_performance_detail_read', ok: true, text: JSON.stringify(performance) },
      { name: 'pf_mf_diversification_read', ok: true, text: JSON.stringify(peers) },
      { name: 'pf_mf_quality_summary_read', ok: true, text: JSON.stringify(quality) },
    ]);
    expect(shaped.funds.map((row) => row.id)).toEqual(['M_DEBT', 'M_PARN']);
    expect(shaped.funds.find((row) => row.id === 'M_PARN')).toEqual({
      id: 'M_PARN',
      name: 'Parag Parikh Flexi Cap Fund',
      category: 'Equity',
      subcategory: 'Flexi Cap Fund',
      invested: 1000,
      current: 1500,
      pnl: 500,
      returnPct: 50,
      xirr: 12.5,
      url: 'https://www.tickertape.in/mutualfunds/parag-parikh-flexi-cap-fund-M_PARN',
    });
    expect(shaped.funds.find((row) => row.id === 'M_DEBT').url).toBe('');
    expect(shaped.holdings).toEqual([]);
    expect(fundCategory(shaped.funds[1])).toBe('Equity · Flexi Cap Fund');
    expect(fundsTotal(shaped.funds)).toBe(1890);
    expect(sortFunds(shaped.funds, 'current', 'desc').map((row) => row.id)).toEqual(['M_PARN', 'M_DEBT']);
  });
});

describe('holdings headline and pages', () => {
  it('does not add market figures into an account total', () => {
    const blob = JSON.stringify({
      portfolio: {
        holdings: [
          { tradingsymbol: 'INFY', companyName: 'Infosys', quantity: 10, currentValue: 15000 },
        ],
      },
      quotes: [
        { symbol: 'INFY', ltp: 1500, value: 56080016766.6 },
        { ticker: 'TCS', price: 4100, value: 100000 },
      ],
    });
    const shaped = readTickertape([{ name: 'get_portfolio', ok: true, text: blob }]);
    expect(shaped.holdings.find((row) => row.symbol === 'INFY').value).toBe(15000);
    expect(shaped.holdings.find((row) => row.symbol === 'TCS').value).toBe('');
    expect(holdingsHeadline(shaped.holdings)).toBe('2 symbols');
  });

  it('shows twenty holdings per page and clamps the page number', () => {
    const rows = Array.from({ length: 81 }, (_, index) => ({ symbol: `S${index}` }));
    const first = holdingsPage(rows, 1);
    expect(first.rows).toHaveLength(20);
    expect(first.pages).toBe(5);
    expect(first.from).toBe(1);
    expect(first.to).toBe(20);
    const last = holdingsPage(rows, 9);
    expect(last.page).toBe(5);
    expect(last.rows).toHaveLength(1);
    expect(last.from).toBe(81);
    expect(last.to).toBe(81);
  });
});

describe('holdings by amount', () => {
  it('sorts largest amount first and sums the same figures', () => {
    const rows = [
      { symbol: 'TCS', quantity: 2, price: 4100 },
      { symbol: 'INFY', quantity: 10, value: 15000 },
      { symbol: 'SBIN' },
    ];
    expect(holdingAmount(rows[0])).toBe(8200);
    expect(holdingsByAmount(rows).map((row) => row.symbol)).toEqual(['INFY', 'TCS', 'SBIN']);
    expect(holdingsTotal(rows)).toBe(23200);
  });
});

describe('sort holdings', () => {
  const rows = [
    { symbol: 'TCS', name: 'Tata', quantity: 2, price: 4100, change: -1.2 },
    { symbol: 'INFY', name: 'Infosys', quantity: '10', value: 15000, change: '1.4%' },
    { symbol: 'SBIN', name: '', quantity: '', price: 800, change: '' },
    { symbol: 'HDFC', name: 'HDFC Bank', quantity: '1,200', price: 1500, change: 0.2 },
  ];

  it('sorts every numeric column and keeps blanks last', () => {
    expect(sortHoldings(rows, 'quantity', 'desc').map((row) => row.symbol)).toEqual(['HDFC', 'INFY', 'TCS', 'SBIN']);
    expect(sortHoldings(rows, 'quantity', 'asc').map((row) => row.symbol)).toEqual(['TCS', 'INFY', 'HDFC', 'SBIN']);
    expect(sortHoldings(rows, 'price', 'desc').map((row) => row.symbol)).toEqual(['TCS', 'HDFC', 'SBIN', 'INFY']);
    expect(sortHoldings(rows, 'change', 'asc').map((row) => row.symbol)).toEqual(['TCS', 'HDFC', 'INFY', 'SBIN']);
    expect(sortHoldings(rows, 'amount', 'asc').map((row) => row.symbol)).toEqual(['TCS', 'INFY', 'HDFC', 'SBIN']);
  });

  it('sorts symbol and name, with a blank name last', () => {
    expect(sortHoldings(rows, 'symbol', 'asc').map((row) => row.symbol)).toEqual(['HDFC', 'INFY', 'SBIN', 'TCS']);
    expect(sortHoldings(rows, 'symbol', 'desc').map((row) => row.symbol)).toEqual(['TCS', 'SBIN', 'INFY', 'HDFC']);
    expect(sortHoldings(rows, 'name', 'asc').map((row) => row.symbol)).toEqual(['HDFC', 'INFY', 'TCS', 'SBIN']);
    expect(sortHoldings(rows, 'name', 'desc').map((row) => row.symbol)).toEqual(['TCS', 'INFY', 'HDFC', 'SBIN']);
  });

  it('breaks equal amounts by symbol and ignores an unknown column', () => {
    const tied = [
      { symbol: 'INFY', value: 15000 },
      { symbol: 'HDFC', value: 15000 },
      { symbol: 'TCS' },
    ];
    expect(sortHoldings(tied, 'amount', 'desc').map((row) => row.symbol)).toEqual(['HDFC', 'INFY', 'TCS']);
    expect(sortHoldings(tied, 'analysts', 'asc').map((row) => row.symbol)).toEqual(['HDFC', 'INFY', 'TCS']);
  });
});

describe('analyst stance and strategies', () => {
  const published = [
    { name: 'Buy', value: '22' },
    { name: 'Outperform', value: '24' },
    { name: 'Hold', value: '41' },
    { name: 'Underperform', value: '10' },
    { name: 'Sell', value: '2' },
  ];

  it('always shows Buy, Hold, and Sell counts', () => {
    expect(consensusCounts(published).map((row) => [row.name, row.count])).toEqual([
      ['Buy', 22],
      ['Outperform', 24],
      ['Hold', 41],
      ['Underperform', 10],
      ['Sell', 2],
    ]);
    expect(consensusCounts([{ name: 'Buy', value: '5' }]).map((row) => [row.name, row.count])).toEqual([
      ['Buy', 5],
      ['Hold', 0],
      ['Sell', 0],
    ]);
  });

  it('turns the published low, mean, and high into buy, hold, and sell ranges', () => {
    expect(analystRanges({ target: 966, low: 830, high: 1270, median: 950 })).toEqual({
      buying: '₹830–₹950',
      buyingValue: '₹120 (14%) from ₹830 to the median target of ₹950',
      holding: '₹950–₹966',
      selling: '₹966 and above',
    });
    expect(analystRanges({ target: 964, low: 830, high: 1270, median: 1100 })).toEqual({
      buying: '₹830–₹964',
      buyingValue: 'At least ₹136 (14%) to the median target of ₹1,100, and ₹270 (33%) from ₹830',
      holding: '₹964–₹1,100',
      selling: '₹1,100 and above',
    });
    expect(analystRanges({ target: 1039, low: 812, high: 1200 })).toEqual({
      buying: '₹812–₹1,039',
      buyingValue: '₹227 (28%) from ₹812 to the mean target of ₹1,039',
      holding: '',
      selling: 'Above ₹1,039',
    });
    expect(analystRanges({ target: 1039 })).toEqual({
      buying: 'At or under ₹1,039',
      buyingValue: '',
      holding: '',
      selling: 'Above ₹1,039',
    });
    expect(analystRanges({})).toBeNull();
  });

  it('staggers the buy and the sale and names the share count in every order', () => {
    const held = tradeStrategies({
      ratings: published,
      price: 900,
      quantity: 12,
      target: 966,
      low: 830,
      median: 950,
    });
    expect(held.buying).toEqual([
      'Buy 4 shares at ₹830.',
      'Buy 4 shares at ₹890.',
      'Buy 4 shares at ₹950.',
      'Place these orders only at or under ₹950.',
      '46 analysts are on Buy or Outperform and 12 analysts are on Sell or Underperform.',
    ]);
    expect(held.selling).toEqual([
      'Sell 4 shares at ₹966.',
      'Order 2: sell 4 shares at or above ₹966.',
      'Order 3: sell 4 shares at or above ₹966.',
      'Do not sell the 12 shares in one order.',
      'Place the first order only once the price is at or above ₹966.',
      '12 analysts are on Sell or Underperform and 46 analysts are on Buy or Outperform.',
    ]);
    expect(held.selling.join(' ')).not.toMatch(/high target/);

    const exit = tradeStrategies({
      ratings: [
        { name: 'Buy', value: '3' },
        { name: 'Sell', value: '12' },
        { name: 'Hold', value: '4' },
      ],
      price: 1500,
      quantity: 9,
      target: 1100,
      low: 830,
      high: 1800,
      median: 1400,
    });
    expect(exit.buying[0]).toBe('Buy 0 shares.');
    expect(exit.selling).toContain('Sell 3 shares at ₹1,400.');
    expect(exit.selling).toContain('Order 2: sell 3 shares at or above ₹1,400.');
    expect(exit.selling.join(' ')).not.toMatch(/high target/);
    expect(exit.selling.at(-1)).toMatch(/12 analysts are on Sell/);

    const oneShare = tradeStrategies({
      ratings: published,
      price: 900,
      quantity: 1,
      target: 966,
      low: 830,
      median: 950,
    });
    expect(oneShare.selling[0]).toBe('Sell 1 share at ₹966.');
    expect(oneShare.selling[1]).toMatch(/cannot be split/);

    const missing = tradeStrategies({
      ratings: published,
      price: 900,
      target: 966,
      median: 950,
    });
    expect(missing.buying[0]).toMatch(/no buy order is named/);
    expect(missing.selling[0]).toMatch(/no sell order is named/);
    expect(missing.buying.join(' ')).not.toMatch(/\bbuy \d/i);
    expect(missing.selling.join(' ')).not.toMatch(/\bsell \d/i);
  });
});

describe('concentration notes', () => {
  const itNames = ['INFY', 'TCS', 'HCLTECH', 'WIPRO', 'TECHM'].map((symbol, index) => ({
    symbol,
    name: symbol,
    value: (5 - index) * 1000,
  }));

  it('ranks five names and names categories the top does not cover', () => {
    expect(topHoldings(itNames).map((row) => row.symbol)).toEqual(['INFY', 'TCS', 'HCLTECH', 'WIPRO', 'TECHM']);
    expect(formatShare(5000, 15000)).toBe('33%');
    const notes = concentrationNotes(itNames, {
      INFY: 'IT Services & Consulting',
      TCS: 'IT Services & Consulting',
      HCLTECH: 'Software',
      WIPRO: 'IT Services',
      TECHM: 'Information technology',
    });
    expect(notes.lead).toBe('These 5 names are the whole amount Tickertape sent.');
    expect(notes.lines).toContain('INFY alone is 33% of that amount.');
    expect(notes.lines).toContain('Half of that amount sits in INFY and TCS.');
    expect(notes.lines).toContain('Every classified name is in information technology.');
    expect(notes.weights).toMatchObject({ largest: 'INFY 33%', topShare: '100%', half: '2 names', outside: '' });
    expect(notes.held[0]).toMatchObject({ name: 'Information technology', share: '100%', peers: [] });
    const banks = notes.open.find((sector) => sector.name === 'Private banks');
    expect(banks.suggestions.map((share) => share.symbol)).toEqual(['FEDERALBNK', 'ICICIBANK', 'AXISBANK']);
    expect(notes.openGroups.find((group) => group.name === 'Financials').sectors.map((sector) => sector.name))
      .toEqual(['Private banks', 'PSU banks', 'NBFCs', 'Insurance']);
    expect(notes.open.map((sector) => sector.name)).toEqual(expect.arrayContaining([
      'PSU banks',
      'NBFCs',
      'Insurance',
      'Oil and gas',
      'Power',
      'Consumer staples',
      'Automobiles',
      'Pharmaceuticals',
      'Hospitals',
      'Metals',
      'Telecom',
      'Capital goods',
      'Real estate',
      'Chemicals',
      'Defence',
      'Retail',
      'Infrastructure',
      'Electronics and chips',
      'Data centres and AI compute',
      'Renewables and storage',
      'Critical minerals',
      'Biopharma',
      'Grid and cables',
      'Railways',
      'Capital markets',
      'Hotels and aviation',
      'Auto components',
    ]));
    expect(notes.openGroups[0].name).toBe('Where India is building');
    expect(notes.openGroups[0].sectors.map((sector) => sector.name)).toEqual([
      'Electronics and chips',
      'Data centres and AI compute',
      'Renewables and storage',
      'Critical minerals',
      'Biopharma',
      'Grid and cables',
      'Railways',
      'Capital markets',
      'Hotels and aviation',
      'Auto components',
    ]);
    expect(notes.open.find((sector) => sector.name === 'Electronics and chips').why)
      .toMatch(/Semiconductor Mission 2\.0|₹40,000 crore/);
    expect(notes.open.find((sector) => sector.name === 'Data centres and AI compute').why)
      .toMatch(/2047/);
    expect(notes.open.find((sector) => sector.name === 'Electronics and chips').suggestions.map((share) => share.symbol))
      .toEqual(['PGEL', 'DIXON', 'SYRMA']);
    expect(notes.open.find((sector) => sector.name === 'Biopharma').suggestions.map((share) => share.symbol))
      .toEqual(['NEULANDLAB', 'LAURUSLABS', 'DIVISLAB']);
    expect(notes.open.find((sector) => sector.name === 'Consumer staples').suggestions.map((share) => share.symbol))
      .toEqual(['LTFOODS', 'VBL', 'RADICO']);
    expect(notes.open.find((sector) => sector.name === 'Consumer staples').why)
      .toMatch(/premium food|beverages|premium spirits/i);
    expect(notes.open.map((sector) => sector.name)).not.toContain('Paints');
    expect(notes.open.map((sector) => sector.name)).not.toContain('Cement');
    const suggested = notes.open.flatMap((sector) => sector.suggestions).map((share) => share.symbol);
    expect(suggested.some((symbol) => ['INFY', 'TCS', 'HCLTECH', 'WIPRO', 'TECHM', 'HINDUNILVR', 'ITC', 'NESTLEIND', 'ASIANPAINT', 'DMART'].includes(symbol))).toBe(false);
    expect(JSON.stringify(notes)).not.toMatch(/you should buy|recommend buying|consider buying/i);
  });

  it('names the tail and each sector share when the book is wider than five names', () => {
    const wider = [
      ...itNames.slice(0, 3),
      { symbol: 'HDFCBANK', name: 'HDFC Bank', value: 2000 },
      { symbol: 'RELIANCE', name: 'Reliance', value: 1000 },
      { symbol: 'ITC', name: 'ITC', value: 500 },
    ];
    const notes = concentrationNotes(wider, {
      INFY: 'IT Services & Consulting',
      TCS: 'Software',
      HCLTECH: 'Information technology',
      HDFCBANK: 'Private Bank',
      RELIANCE: 'Oil & Gas',
    });
    expect(notes.lead).toBe('The 5 largest names are 97% of the amount Tickertape sent.');
    expect(notes.lines).toContain('Half of that amount sits in INFY and TCS.');
    expect(notes.lines).toContain('1 other symbol holds the remaining 3%.');
    expect(notes.lines).toContain('77% of the amount is in information technology.');
    expect(notes.weights.outside).toBe('3%');
    expect(notes.held.map((sector) => `${sector.name} ${sector.share}`)).toEqual([
      'Information technology 77%',
      'Private banks 13%',
      'Oil and gas 6%',
      'Consumer staples 3%',
    ]);
    expect(notes.open.map((sector) => sector.name)).not.toContain('Consumer staples');
    expect(notes.open.find((sector) => sector.name === 'Pharmaceuticals').suggestions.map((share) => share.symbol))
      .toEqual(['GLENMARK', 'TORNTPHARM', 'SUNPHARMA']);
  });

  it('classifies known symbols before a published sector arrives', () => {
    const notes = concentrationNotes(itNames, null);
    expect(notes.held[0].name).toBe('Information technology');
    expect(notes.open.find((sector) => sector.name === 'Private banks')).toBeTruthy();
    expect(notes.weights.largest).toBe('INFY 33%');
    expect(notes.weights.half).toBe('2 names');
  });

  it('keeps an unknown published sector and still offers the menu', () => {
    const notes = concentrationNotes(
      [{ symbol: 'ACME', name: 'Acme', value: 1000 }],
      { ACME: 'Specialty widgets' },
    );
    expect(notes.held.map((sector) => sector.name)).toEqual(['Specialty widgets']);
    expect(notes.open.map((sector) => sector.name)).toContain('Private banks');
  });

  it('does not invent sectors for symbols it cannot place', () => {
    const notes = concentrationNotes(
      [{ symbol: 'XYZ', value: 10 }, { symbol: 'ABC', value: 5 }],
      {},
    );
    expect(notes.held).toEqual([]);
    expect(notes.open).toEqual([]);
  });

  it('names other large shares when one name is the sector', () => {
    const notes = concentrationNotes([{ symbol: 'INFY', name: 'Infosys', value: 1000 }], {});
    expect(notes.held[0].peers.map((share) => share.symbol)).toEqual(['OFSS', 'PERSISTENT', 'COFORGE']);
    expect(notes.open.find((sector) => sector.name === 'Information technology')).toBeUndefined();
  });

  it('keeps lenders, power, and retailers in their own sectors', () => {
    const notes = concentrationNotes(
      [
        { symbol: 'BAJFINANCE', name: 'Bajaj Finance', value: 300 },
        { symbol: 'ADANIGREEN', name: 'Adani Green', value: 200 },
        { symbol: 'TITAN', name: 'Titan', value: 100 },
      ],
      {
        BAJFINANCE: 'Non Banking Financial Company',
        ADANIGREEN: 'Renewable Energy',
        TITAN: 'Consumer Discretionary',
      },
    );
    expect(notes.held.map((sector) => sector.name)).toEqual(['NBFCs', 'Renewables and storage', 'Retail']);
    expect(notes.open.find((sector) => sector.name === 'Private banks')).toBeTruthy();
    expect(notes.open.find((sector) => sector.name === 'Oil and gas')).toBeTruthy();
    expect(notes.open.find((sector) => sector.name === 'Consumer staples')).toBeTruthy();
    expect(notes.open.find((sector) => sector.name === 'Power')).toBeTruthy();
    expect(notes.open.find((sector) => sector.name === 'Renewables and storage')).toBeUndefined();
  });

  it('keeps a known growth name in its own sector when the published label is broad', () => {
    const notes = concentrationNotes(
      [
        { symbol: 'DIXON', name: 'Dixon Technologies', value: 400 },
        { symbol: 'NETWEB', name: 'Netweb Technologies', value: 300 },
        { symbol: 'BSE', name: 'BSE', value: 200 },
      ],
      {
        DIXON: 'Consumer Durables',
        NETWEB: 'Information Technology',
        BSE: 'Financial Services',
      },
    );
    expect(notes.held.map((sector) => sector.name)).toEqual([
      'Electronics and chips',
      'Data centres and AI compute',
      'Capital markets',
    ]);
    expect(notes.open.find((sector) => sector.name === 'Electronics and chips')).toBeUndefined();
    expect(notes.open.find((sector) => sector.name === 'Retail')).toBeTruthy();
    expect(notes.open.find((sector) => sector.name === 'Information technology')).toBeTruthy();
    expect(notes.open.find((sector) => sector.name === 'NBFCs')).toBeTruthy();
  });

  it('sends a public-sector bank to PSU banks', () => {
    const notes = concentrationNotes(
      [{ symbol: 'SBIN', name: 'State Bank of India', value: 1000 }],
      { SBIN: 'Public Sector Bank' },
    );
    expect(notes.held.map((sector) => sector.name)).toEqual(['PSU banks']);
    expect(notes.open.find((sector) => sector.name === 'Private banks').suggestions.map((share) => share.symbol))
      .toEqual(['FEDERALBNK', 'ICICIBANK', 'AXISBANK']);
  });

  it('does not invent a ranking when amounts are missing', () => {
    const notes = concentrationNotes([{ symbol: 'INFY' }, { symbol: 'TCS' }], {});
    expect(notes.lead).toBe('Tickertape sent 2 symbols. Amounts are missing, so the list is not ranked by size.');
    expect(notes.held[0]).toMatchObject({ name: 'Information technology', share: '' });
    expect(notes.open.find((sector) => sector.name === 'Oil and gas')).toBeTruthy();
  });
});

describe('readAnalyst', () => {
  it('keeps the analyst target for the requested symbol', () => {
    const blob = JSON.stringify({
      quotes: [
        { symbol: 'TCS', targetPrice: 4500, pe: 28 },
        {
          symbol: 'INFY',
          targetPrice: 1900,
          targetHigh: 2100,
          targetLow: 1600,
          recommendation: 'Buy',
          analystCount: 32,
          upsidePercent: 12.4,
          peRatio: 24,
          sector: 'Technology',
        },
      ],
    });
    const brief = readAnalyst([{ name: 'research', text: blob }], 'infy');
    expect(brief.target).toBe(1900);
    expect(brief.high).toBe(2100);
    expect(brief.low).toBe(1600);
    expect(brief.recommendation).toBe('Buy');
    expect(brief.analysts).toBe(32);
    expect(brief.upside).toBe(12.4);
    expect(brief.facts).toEqual([
      { label: 'Sector', value: 'Technology' },
      { label: 'P/E', value: 24 },
    ]);
  });
});

describe('tickertapeNotice', () => {
  it('replaces a CloudFront block page with a short sentence', () => {
    const page = '403 ERROR The request could not be satisfied. Request blocked. Generated by cloudfront (CloudFront) Request ID: abc';
    expect(tickertapeNotice(page)).toBe('Tickertape blocked this refresh. The last saved copy is unchanged.');
    expect(tickertapeNotice('Connect Tickertape again.')).toBe('Connect Tickertape again.');
  });
});

describe('accountSummary', () => {
  it('summarizes symbols without listing every row', () => {
    const summary = accountSummary(
      [
        { symbol: 'INFY', name: 'Infosys', quantity: 10, price: 1500 },
        { symbol: 'TCS', name: 'Tata Consultancy Services', price: 4100 },
        { symbol: 'HDFC', price: 1600 },
        { symbol: 'SBIN' },
      ],
      [{ title: 'Infosys raises guidance' }],
    );
    expect(summary.symbols).toBe(4);
    expect(summary.held).toBe(1);
    expect(summary.priced).toBe(3);
    expect(summary.stories).toBe(1);
    expect(summary.sentence).toBe(
      'Tickertape sent 4 symbols, including Infosys, Tata Consultancy Services, and HDFC. 1 includes a quantity. 1 story came back with the account.',
    );
  });
});

describe('learnSteps', () => {
  it('gives every holding its own news step', () => {
    const steps = learnSteps([
      { symbol: 'INFY', name: 'Infosys' },
      { symbol: 'TCS', name: 'Tata Consultancy Services' },
      { symbol: 'HDFC' },
      { symbol: 'SBIN' },
      { symbol: 'RELIANCE', name: 'Reliance' },
    ]);
    expect(steps).toHaveLength(5);
    expect(steps[0]).toMatchObject({
      symbol: 'INFY',
      title: 'Read what was published about Infosys',
      to: { name: 'tickertape-news', query: { symbol: 'INFY' } },
    });
    expect(steps[2].title).toBe('Read what was published about HDFC');
    expect(steps.every((step) => step.to.name === 'tickertape-news')).toBe(true);
  });

  it('points at holdings when no symbol came back', () => {
    expect(learnSteps([])).toEqual([{
      symbol: '',
      title: 'Open your holdings',
      detail: 'Tickertape has not sent a share we can name yet. Check the connection, then come back.',
      to: { name: 'tickertape-holdings' },
    }]);
  });
});

describe('symbolsWithArticles', () => {
  const holdings = [
    { symbol: 'INFY', name: 'Infosys' },
    { symbol: 'TCS', name: 'Tata Consultancy Services' },
    { symbol: 'HDFC' },
  ];

  it('includes a share when an account story names the symbol', () => {
    const symbols = symbolsWithArticles(holdings, {
      accountNews: [{ title: 'INFY raises guidance' }],
    });
    expect([...symbols]).toEqual(['INFY']);
  });

  it('includes a share when the feed has a story about it', () => {
    const symbols = symbolsWithArticles(holdings, {
      feed: [{ title: 'TCS opens a new campus', url: 'https://example.com/c' }],
    });
    expect(symbols.has('TCS')).toBe(true);
    expect(symbols.has('INFY')).toBe(false);
    expect(symbols.has('HDFC')).toBe(false);
  });

  it('stays empty when no story names the share', () => {
    const symbols = symbolsWithArticles(holdings, {
      accountNews: [{ title: 'Markets closed higher' }],
      feed: [{ title: 'Oil prices steady', url: 'https://example.com/b' }],
    });
    expect(symbols.size).toBe(0);
  });
});

describe('storiesLatestFirst', () => {
  it('puts the newest headline first and leaves an undated one last', () => {
    const sorted = storiesLatestFirst([
      { title: 'Older broker note', publishedAt: '2026-01-02T10:00:00Z' },
      { title: 'No date' },
      { title: 'Latest plant news', publishedAt: '2026-06-01T08:00:00Z' },
      { title: 'Middle stake', publishedAt: '2026-03-15T12:00:00Z' },
    ]);
    expect(sorted.map((story) => story.title)).toEqual([
      'Latest plant news',
      'Middle stake',
      'Older broker note',
      'No date',
    ]);
  });
});

describe('storiesForHoldings', () => {
  it('keeps stories that mention a holding and can narrow to one symbol', () => {
    const holdings = [
      { symbol: 'INFY', name: 'Infosys' },
      { symbol: 'TCS', name: 'Tata Consultancy Services' },
    ];
    const items = [
      { title: 'Infosys wins a large deal', url: 'https://example.com/a' },
      { title: 'Oil prices steady', url: 'https://example.com/b' },
      { title: 'TCS opens a new campus', url: 'https://example.com/c' },
      { title: 'Quarterly update', description: 'Infosys raised its margin outlook', url: 'https://example.com/d' },
    ];
    expect(storiesForHoldings(items, holdings).map((item) => item.title)).toEqual([
      'Infosys wins a large deal',
      'TCS opens a new campus',
      'Quarterly update',
    ]);
    expect(storiesForHoldings(items, holdings, 'TCS').map((item) => item.title)).toEqual([
      'TCS opens a new campus',
    ]);
  });
});

describe('mutual fund book', () => {
  const funds = [
    {
      id: 'M_PARN',
      name: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
      category: 'Equity',
      current: 1500,
      invested: 1000,
    },
    {
      id: 'M_DEBT',
      name: 'A Banking Debt Fund',
      category: 'Debt',
      current: 390,
      invested: 400,
    },
  ];

  it('summarises the mutual-fund book and groups categories', () => {
    const overview = fundOverview(funds, 'Kite');
    expect(overview.count).toBe(2);
    expect(overview.current).toBe(1890);
    expect(overview.invested).toBe(1400);
    expect(overview.lead).toBe('Kite sent 2 mutual funds, including Parag Parikh Flexi Cap Fund - Direct Plan - Growth and A Banking Debt Fund.');
    expect(overview.mix.map((row) => row.name)).toEqual(['Equity', 'Debt']);
    expect(overview.mix[0].share).toBe('79%');
  });

  it('matches a headline to the fund name without the plan suffix', () => {
    expect(fundMentionName(funds[0].name)).toBe('Parag Parikh Flexi Cap Fund');
    const items = [
      { title: 'Parag Parikh Flexi Cap Fund adds a new stock', url: 'https://example.com/a' },
      { title: 'Markets closed higher', url: 'https://example.com/b' },
    ];
    expect(storiesForFunds(items, funds).map((item) => item.title)).toEqual([
      'Parag Parikh Flexi Cap Fund adds a new stock',
    ]);
    expect(storiesForFunds(items, funds, 'M_DEBT')).toEqual([]);
    expect([...fundsWithArticles(funds, { feed: items })]).toEqual(['M_PARN']);
  });

  it('gives every mutual fund its own news step', () => {
    const steps = learnFundSteps(funds, {
      holdings: 'kite-holdings',
      news: 'kite-news',
      source: 'Kite',
    });
    expect(steps[0]).toMatchObject({
      id: 'M_PARN',
      name: funds[0].name,
      to: { name: 'kite-news', query: { book: 'funds', fund: 'M_PARN' } },
    });
    expect(learnFundSteps([], { source: 'Kite', holdings: 'kite-holdings' })).toEqual([{
      id: '',
      name: '',
      title: 'Open your mutual funds',
      detail: 'Kite has not sent a mutual fund we can name yet. Check the connection, then come back.',
      to: { name: 'kite-holdings', query: { book: 'funds' } },
    }]);
  });
});
