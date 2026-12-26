import { describe, expect, it } from 'vitest';
import { kiteAccount, kiteNotice, kiteReturn, openKiteSignIn, readKite, safeKiteAuthorizeUrl } from '../kiteView.js';

const saved = [
  {
    name: 'get_holdings',
    ok: true,
    data: [{
      tradingsymbol: 'INFY',
      exchange: 'NSE',
      quantity: 2,
      average_price: 1500,
      last_price: 1600,
      pnl: 200,
    }],
  },
  {
    name: 'get_positions',
    ok: true,
    data: {
      day: [{ tradingsymbol: 'TCS', quantity: 1, product: 'MIS', pnl: -10 }],
      net: [{ tradingsymbol: 'INFY', quantity: 2, product: 'CNC', pnl: 200 }],
    },
  },
  {
    name: 'get_margins',
    ok: true,
    data: {
      equity: { net: 1000, available: { cash: 800 }, utilised: { cash: 200 } },
      commodity: { net: 0, available: { cash: 0 }, utilised: { cash: 0 } },
    },
  },
  {
    name: 'get_mf_holdings',
    ok: true,
    data: [{ fund: '', tradingsymbol: 'AXISBLUE', quantity: 10, average_price: 40, last_price: 42, pnl: 20 }],
  },
  { name: 'place_order', ok: true, data: [{ tradingsymbol: 'NOPE', quantity: 1 }] },
];

describe('readKite', () => {
  it('reads the four saved tools and skips an order tool', () => {
    const view = readKite(saved);
    expect(view.holdings.rows).toEqual([
      {
        symbol: 'INFY',
        exchange: 'NSE',
        quantity: 2,
        settledQty: 2,
        t1Qty: 0,
        pledgedQty: 0,
        mtfQty: 0,
        sellableQty: 2,
        average: 1500,
        last: 1600,
        pnl: 200,
        change: null,
        dayChange: null,
        dayChangePct: null,
      },
    ]);
    expect(view.positions.rows).toEqual([
      { book: 'day', symbol: 'TCS', quantity: 1, product: 'MIS', pnl: -10 },
      { book: 'net', symbol: 'INFY', quantity: 2, product: 'CNC', pnl: 200 },
    ]);
    expect(view.margins.rows).toEqual([
      { book: 'equity', net: 1000, available: 800, used: 200 },
      { book: 'commodity', net: 0, available: 0, used: 0 },
    ]);
    expect(view.funds.rows[0].name).toBe('AXISBLUE');
    expect(view.holdings.rows.some((row) => row.symbol === 'NOPE')).toBe(false);
  });

  it('reads paged holdings and position views', () => {
    const view = readKite([
      {
        name: 'get_holdings',
        ok: true,
        data: [{ tradingsymbol: 'INFY', exchange: 'NSE', quantity: 2, average_price: 10, last_price: 12, pnl: 4 }],
      },
      {
        name: 'get_positions',
        ok: true,
        data: { data: [{ tradingsymbol: 'INFY', view: 'net', quantity: 2, product: 'CNC', pnl: 4 }] },
      },
    ]);
    expect(view.holdings.rows[0].symbol).toBe('INFY');
    expect(view.positions.rows).toEqual([
      { book: 'net', symbol: 'INFY', quantity: 2, product: 'CNC', pnl: 4 },
    ]);
  });

  it('keeps a tool error on that section and marks a missing tool', () => {
    const view = readKite([{ name: 'get_holdings', ok: false, text: 'margins failed' }]);
    expect(view.holdings.error).toBe('margins failed');
    expect(view.holdings.rows).toEqual([]);
    expect(view.holdings.missing).toBe(false);
    expect(view.positions.missing).toBe(true);
  });

  it('keeps text when the tool sent no structured rows', () => {
    const view = readKite([{ name: 'get_holdings', ok: true, text: 'INFY 2 shares' }]);
    expect(view.holdings.text).toBe('INFY 2 shares');
    expect(view.holdings.rows).toEqual([]);
  });
});

describe('Kite web holding math', () => {
  it('counts T+1 shares in quantity, value, invested, P&L, and day P&L', () => {
    const account = kiteAccount([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'OLECTRA',
        exchange: 'NSE',
        quantity: 0,
        t1_quantity: 271,
        average_price: 969.7,
        last_price: 969.35,
        close_price: 1029.4,
        pnl: -94.85,
        day_change: -60.05,
        day_change_percentage: -5.8335,
      }],
    }]);

    expect(account.holdings).toHaveLength(1);
    expect(account.holdings[0]).toMatchObject({
      symbol: 'OLECTRA',
      quantity: 271,
      price: 969.35,
      average: 969.7,
      value: 271 * 969.35,
      pnl: (969.35 - 969.7) * 271,
      dayChange: (969.35 - 1029.4) * 271,
    });
    expect(account.holdings[0].pnl).toBeCloseTo(-94.85, 2);
    expect(account.holdings[0].dayChange).toBeCloseTo(-60.05 * 271, 2);
    expect(account.holdings[0].change).toBeCloseTo(-5.8335, 4);
  });

  it('adds MTF and pledged shares the way Kite web shows quantity', () => {
    const view = readKite([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'AARON',
        exchange: 'NSE',
        quantity: 1,
        t1_quantity: 2,
        collateral_quantity: 3,
        average_price: 161,
        last_price: 352.95,
        close_price: 352.35,
        pnl: 191.95,
        mtf: { quantity: 1000, average_price: 100 },
      }],
    }]);

    expect(view.holdings.rows[0].quantity).toBe(1006);
    expect(view.holdings.rows[0].pnl).toBeCloseTo((352.95 - 161) * 1006, 6);
    expect(view.holdings.rows[0].dayChange).toBeCloseTo((352.95 - 352.35) * 1006, 6);
  });

  it('falls back to per-share day change times quantity when close is missing', () => {
    const view = readKite([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'INFY',
        quantity: 2,
        average_price: 1500,
        last_price: 1600,
        day_change: 10,
      }],
    }]);

    expect(view.holdings.rows[0].dayChange).toBe(20);
    expect(view.holdings.rows[0].change).toBeNull();
    expect(kiteAccount([{ name: 'get_holdings', ok: true, data: [{
      tradingsymbol: 'INFY', quantity: 2, last_price: 1600, day_change: 10,
    }] }]).holdings[0].change).toBe('');
  });

  it('ignores a zero close price and uses day change instead', () => {
    const view = readKite([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'NEWIPO',
        quantity: 5,
        average_price: 100,
        last_price: 120,
        close_price: 0,
        day_change: 4,
      }],
    }]);

    expect(view.holdings.rows[0].dayChange).toBe(20);
  });

  it('counts a fully pledged holding at its collateral quantity', () => {
    const view = readKite([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'PLEDGED',
        quantity: 0,
        t1_quantity: 0,
        collateral_quantity: 50,
        average_price: 80,
        last_price: 100,
      }],
    }]);

    expect(view.holdings.rows[0].quantity).toBe(50);
    expect(view.holdings.rows[0].pnl).toBe(1000);
  });
});

describe('kiteAccount', () => {
  it('keeps MTF shares on the account holding used by Deep Analysis', () => {
    const account = kiteAccount([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'TESTCO',
        quantity: 10,
        t1_quantity: 2,
        collateral_quantity: 1,
        mtf: { quantity: 4 },
        average_price: 100,
        last_price: 110,
      }],
    }]);
    expect(account.holdings[0].quantity).toBe(17);
    expect(account.holdings[0].mtfQty).toBe(4);
    expect(account.holdings[0].sellableQty).toBe(10);
  });

  it('maps saved rows into the shared holdings and fund pages', () => {
    const account = kiteAccount(saved);
    expect(account.holdings[0]).toMatchObject({
      symbol: 'INFY',
      quantity: 2,
      price: 1600,
      value: 3200,
      average: 1500,
      pnl: 200,
      exchange: 'NSE',
    });
    expect(account.funds[0]).toMatchObject({ name: 'AXISBLUE', invested: 400, current: 420, returnPct: 5 });
    expect(account.news).toEqual([]);
    expect(account.positions).toHaveLength(2);
    expect(account.margins[0].book).toBe('equity');
  });
});

describe('openKiteSignIn', () => {
  it('stays on this page and reports a blocked window', () => {
    const opened = openKiteSignIn('https://mcp.kite.trade/authorize', () => ({ closed: false }));
    expect(opened.ok).toBe(true);
    const blocked = openKiteSignIn('https://mcp.kite.trade/authorize', () => null);
    expect(blocked.ok).toBe(false);
    expect(blocked.message).toContain('blocked the Kite window');
  });

  it('reads a return from the Kite window and ignores other messages', () => {
    expect(kiteReturn({ source: 'gyanwire-kite', error: 'denied' }, 'http://localhost:5180', 'http://localhost:5180').error)
      .toBe('Kite did not connect.');
    expect(kiteReturn({ source: 'gyanwire-kite', error: 'failed' }, 'http://localhost:5180', 'http://localhost:5180').error)
      .toBe('Kite could not finish connecting.');
    expect(kiteReturn({ source: 'gyanwire-kite', connected: '1' }, 'http://localhost:5180', 'http://localhost:5180').connected)
      .toBe(true);
    expect(kiteReturn({ source: 'other' }, 'http://localhost:5180', 'http://localhost:5180')).toBeNull();
    expect(kiteReturn({ source: 'gyanwire-kite' }, 'https://evil.example', 'http://localhost:5180')).toBeNull();
  });
});

describe('safeKiteAuthorizeUrl', () => {
  it('accepts only the Kite host over https', () => {
    expect(safeKiteAuthorizeUrl('https://mcp.kite.trade/authorize?state=1'))
      .toBe('https://mcp.kite.trade/authorize?state=1');
    expect(safeKiteAuthorizeUrl('http://mcp.kite.trade/authorize')).toBe('');
    expect(safeKiteAuthorizeUrl('https://evil.example/authorize')).toBe('');
  });
});

describe('kiteNotice', () => {
  it('replaces a block page with a short sentence', () => {
    expect(kiteNotice('403 ERROR Request blocked')).toBe(
      'Kite blocked this refresh. The last saved copy is unchanged. Connect again to download a new copy.',
    );
    expect(kiteNotice('Connect Kite again.')).toBe('Connect Kite again.');
  });
});
