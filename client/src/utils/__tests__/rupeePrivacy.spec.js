import { describe, expect, it } from 'vitest';
import { displayRupee, maskRupeeText, preferHiddenRupees } from '../rupeePrivacy.js';

describe('displayRupee', () => {
  it('shows a formatted amount until values are hidden', () => {
    expect(displayRupee(1600, false)).toBe('1,600');
    expect(displayRupee(1014, false)).toBe('1,014');
    expect(displayRupee(969.7, false)).toBe('969.7');
    expect(displayRupee(2511.8, false)).toBe('2,511.8');
    expect(displayRupee(2511.79999999999, false)).toBe('2,511.8');
    expect(displayRupee(null, false)).toBe('—');
  });

  it('masks the amount without keeping the digits', () => {
    expect(displayRupee(1600, true)).toBe('••••');
    expect(displayRupee(1600, true)).not.toContain('1600');
    expect(displayRupee('', true)).toBe('—');
  });
});

describe('preferHiddenRupees', () => {
  it('hides amounts until someone chooses to show them', () => {
    expect(preferHiddenRupees(null)).toBe(true);
    expect(preferHiddenRupees('1')).toBe(true);
    expect(preferHiddenRupees('0')).toBe(false);
  });
});

describe('maskRupeeText', () => {
  it('hides rupee figures and leaves the share count', () => {
    const text = 'Buy 4 shares at ₹830, 4 shares at ₹1,100';
    expect(maskRupeeText(text, true)).toBe('Buy 4 shares at ₹••••, 4 shares at ₹••••');
    expect(maskRupeeText('₹950–₹966', true)).toBe('₹••••–₹••••');
    expect(maskRupeeText(text, false)).toBe(text);
  });
});
