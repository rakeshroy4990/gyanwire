import { describe, expect, it } from 'vitest';
import { DIVIDEND_LIFESTYLE_BANDS, dividendLifestyleCover } from '../dividendLifestyle.js';
import { maskRupeeText } from '../../../utils/rupeePrivacy.js';

function coveredSum(cover) {
  return cover.covered.reduce((sum, row) => sum + row.amount, 0);
}

describe('dividendLifestyleCover', () => {
  it('returns null when monthly cash is missing or not positive', () => {
    expect(dividendLifestyleCover(null)).toBeNull();
    expect(dividendLifestyleCover(0)).toBeNull();
    expect(dividendLifestyleCover(-10)).toBeNull();
    expect(dividendLifestyleCover(0.4)).toBeNull();
  });

  it('spends every rupee of a mid-size month across a household story', () => {
    const cover = dividendLifestyleCover(5500);
    expect(cover.monthly).toBe(5500);
    expect(cover.leftover).toBe(0);
    expect(coveredSum(cover)).toBe(5500);
    expect(cover.covered.length).toBeGreaterThanOrEqual(3);
    expect(cover.headline).toMatch(/₹5,500/i);
    expect(cover.covered.every((row) => row.amount > 0)).toBe(true);
  });

  it('turns a tiny month into one full seed stash, not a leftover scrap', () => {
    const cover = dividendLifestyleCover(200);
    expect(cover.leftover).toBe(0);
    expect(coveredSum(cover)).toBe(200);
    expect(cover.covered).toHaveLength(1);
    expect(cover.tagline).toMatch(/seed/i);
  });

  it('names kitchen territory once the month is big enough for a full home story', () => {
    const cover = dividendLifestyleCover(12000);
    expect(cover.leftover).toBe(0);
    expect(coveredSum(cover)).toBe(12000);
    expect(cover.tagline).toMatch(/kitchen|lights|home/i);
    expect(cover.covered.some((row) => /grocer/i.test(row.label))).toBe(true);
  });

  it('uses the whole amount from pocket change to two lakh a month', () => {
    expect(DIVIDEND_LIFESTYLE_BANDS.length).toBeGreaterThanOrEqual(3);
    for (const monthly of [1, 199, 500, 1938, 5500, 12000, 50000, 100000, 200000]) {
      const cover = dividendLifestyleCover(monthly);
      expect(cover).not.toBeNull();
      expect(cover.leftover).toBe(0);
      expect(coveredSum(cover)).toBe(cover.monthly);
      expect(cover.covered.every((row) => Number.isInteger(row.amount) && row.amount > 0)).toBe(true);
    }
  });

  it('gets bolder as the month grows into serious freedom cash', () => {
    const big = dividendLifestyleCover(200000);
    expect(big.tagline).toMatch(/freedom|serious|bold|power/i);
    expect(big.covered.some((row) => /emi|nest|travel|rent/i.test(row.label))).toBe(true);
    expect(coveredSum(big)).toBe(200000);
  });

  it('keeps bill labels free of embedded rupees so privacy mode can mask amounts alone', () => {
    for (const band of DIVIDEND_LIFESTYLE_BANDS) {
      for (const part of band.parts) {
        expect(part.label).not.toMatch(/₹/);
      }
    }
    const cover = dividendLifestyleCover(50000);
    expect(cover.line).not.toMatch(/₹/);
    expect(maskRupeeText(cover.headline, true)).toMatch(/₹••••/);
    expect(maskRupeeText(cover.headline, true)).not.toMatch(/\d/);
  });
});
