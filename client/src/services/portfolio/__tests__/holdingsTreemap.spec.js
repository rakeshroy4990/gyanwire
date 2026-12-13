import { describe, expect, it } from 'vitest';
import { layoutTreemap, measureTileText, tileInk } from '../holdingsTreemap.js';

const PAD = 8;

describe('layoutTreemap', () => {
  it('gives the larger holding a larger tile', () => {
    const tiles = layoutTreemap([
      { id: 'A', value: 300 },
      { id: 'B', value: 100 },
    ], 400, 200);
    const large = tiles.find((tile) => tile.id === 'A');
    const small = tiles.find((tile) => tile.id === 'B');
    expect(large.width * large.height).toBeGreaterThan(small.width * small.height);
    expect(large.x).toBeGreaterThanOrEqual(0);
    expect(large.y).toBeGreaterThanOrEqual(0);
    expect(large.x + large.width).toBeLessThanOrEqual(400.01);
    expect(large.y + large.height).toBeLessThanOrEqual(200.01);
  });

  it('returns no tiles when nothing has a value', () => {
    expect(layoutTreemap([], 400, 200)).toEqual([]);
    expect(layoutTreemap([{ id: 'A', value: 0 }], 400, 200)).toEqual([]);
  });
});

describe('tileInk', () => {
  it('keeps a name and a percent that fit inside a large block', () => {
    const ink = tileInk({ width: 161, height: 150, label: 'HDFCBANK', share: '11.3%' });
    expect(ink.label).toBe('HDFCBANK');
    expect(ink.labelSize).toBe(13);
    expect(ink.share).toBe('11.3%');
    expect(ink.title).toBe('HDFCBANK · 11.3%');
  });

  it('keeps the name readable when the map is drawn on a narrow screen', () => {
    const ink = tileInk({
      width: 200,
      height: 120,
      label: 'HDFCBANK',
      share: '11.3%',
      scale: 0.5,
    });
    expect(ink.label).toBe('HDFCBANK');
    expect(ink.labelSize).toBeGreaterThanOrEqual(22);
    expect(ink.labelSize * 0.5).toBeGreaterThanOrEqual(11);
    expect(measureTileText(ink.label, ink.labelSize)).toBeLessThanOrEqual(200 - PAD * 2 + 0.05);
  });

  it('shortens a ticker that is wider than its block', () => {
    const width = 103;
    const ink = tileInk({ width, height: 65, label: 'ECOSOMOBILITY', share: '3.2%' });
    const inner = width - PAD * 2;
    expect(ink.label).toBe('ECOSOMOBILI…');
    expect(ink.labelSize).toBe(11);
    expect(measureTileText(ink.label, ink.labelSize)).toBeLessThanOrEqual(inner + 0.05);
  });

  it('shows the distinguishing letters of an 8-character ticker in a 64-wide block', () => {
    const ink = tileInk({ width: 64, height: 40, label: 'KPITTECH', share: '1.6%' });
    expect(ink.label).toBe('KPITTE…');
    expect(ink.labelSize).toBe(11);
    expect(measureTileText(ink.label, ink.labelSize)).toBeLessThanOrEqual(64 - PAD * 2 + 0.05);
    expect(ink.share).toBe('1.6%');
    expect(ink.title).toContain('KPITTECH');
  });

  it('keeps two holdings distinct when a smaller size fits the extra letter', () => {
    const bank = tileInk({ width: 64, height: 40, label: 'HDFCBANK', share: '4.1%' });
    const life = tileInk({ width: 64, height: 40, label: 'HDFCLIFE', share: '3.4%' });
    expect(bank.label).toBe('HDFCB…');
    expect(life.label).toBe('HDFCL…');
    expect(bank.label).not.toBe(life.label);
    const inner = 64 - PAD * 2;
    expect(measureTileText(bank.label, bank.labelSize)).toBeLessThanOrEqual(inner + 0.05);
    expect(measureTileText(life.label, life.labelSize)).toBeLessThanOrEqual(inner + 0.05);
  });

  it('keeps the larger size when a smaller size shows no more of the ticker', () => {
    const ink = tileInk({ width: 48, height: 104, label: 'KFINTECH', share: '2.2%' });
    expect(ink.label).toBe('KFI…');
    expect(ink.labelSize).toBe(13);
    expect(measureTileText(ink.label, ink.labelSize)).toBeLessThanOrEqual(48 - PAD * 2 + 0.05);
  });

  it('uses a large block to show more of a long name', () => {
    const width = 127;
    const ink = tileInk({
      width,
      height: 111,
      label: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
      share: '6%',
    });
    expect(ink.label).toBe('Parag Parikh Flexi C…');
    expect(ink.labelSize).toBe(11);
    expect(measureTileText(ink.label, ink.labelSize)).toBeLessThanOrEqual(width - PAD * 2 + 0.05);
    expect(ink.share).toBe('6%');
  });

  it('leaves the percent off a block that only has room for the name', () => {
    const ink = tileInk({ width: 140, height: 34, label: 'HDFCBANK', share: '11.3%' });
    expect(ink.label).toBe('HDFCBANK');
    expect(ink.share).toBe('');
  });

  it('shows the full percent under the name when the block is tall enough', () => {
    const ink = tileInk({ width: 140, height: 56, label: 'TANLA', share: '3.8%' });
    expect(ink.label).toBe('TANLA');
    expect(ink.share).toBe('3.8%');
    expect(ink.shareDy).toBeGreaterThan(ink.labelDy);
    expect(ink.shareDy).toBeLessThan(56);
  });

  it('hides both lines when the block is too small to read', () => {
    const ink = tileInk({ width: 28, height: 22, label: 'CRISIL', share: '1.4%' });
    expect(ink.label).toBe('');
    expect(ink.share).toBe('');
    expect(ink.title).toBe('CRISIL · 1.4%');
  });

  it('keeps every drawn label inside its block on a crowded book', () => {
    const rows = [
      ['HDFCBANK', 11.3], ['CAMS', 9.9], ['THERMAX', 5.2], ['LICI', 5],
      ['SHARDACROP', 4.5], ['NSDL', 4.4], ['HAL', 4.3], ['IDFCFIRSTB', 4.2],
      ['OLECTRA', 4.1], ['SILVERBEES', 3.9], ['TANLA', 3.8], ['AWFIS', 3.3],
      ['YESBANK', 3.2], ['ECOSOMOBILITY', 3.2], ['KFINTECH', 2.2],
      ['NATCOPHARM', 2.1], ['CDSL', 2.1], ['KPITTECH', 1.8], ['CRISIL', 1.5],
      ['Parag Parikh Flexi Cap Fund - Direct Plan - Growth', 6],
    ].map(([id, value]) => ({ id, value }));
    for (let i = 0; i < 12; i += 1) rows.push({ id: `SMALL${i}NAME`, value: 0.55 });

    const tiles = layoutTreemap(rows, 800, 280);
    for (const tile of tiles) {
      const ink = tileInk({
        width: tile.width,
        height: tile.height,
        label: tile.id,
        share: '3.2%',
      });
      const inner = tile.width - PAD * 2;
      if (ink.label) {
        expect(measureTileText(ink.label, ink.labelSize), tile.id).toBeLessThanOrEqual(inner + 0.05);
      }
      if (measureTileText(tile.id, 11) > inner && ink.label) {
        expect(ink.label, tile.id).not.toBe(tile.id);
        expect(ink.label.endsWith('…'), tile.id).toBe(true);
      }
      if (ink.share) expect(ink.share).toBe('3.2%');
    }
  });
});
