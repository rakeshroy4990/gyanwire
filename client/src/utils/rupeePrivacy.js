import { formatAmount } from './mcpView.js';

export const RUPEE_MASK = '••••';

/** Amounts stay hidden until a stored choice is explicitly "show" (`0`). */
export function preferHiddenRupees(stored) {
  return stored !== '0';
}

export function displayRupee(value, hidden) {
  if (value == null || value === '') return '—';
  if (hidden) return RUPEE_MASK;
  const formatted = formatAmount(value);
  return formatted === '' ? '—' : formatted;
}

export function maskRupeeText(text, hidden) {
  if (text == null || text === '') return '';
  const value = String(text);
  if (!hidden) return value;
  return value.replace(/₹\s?-?\d{1,3}(?:,\d{2,3})*(?:\.\d+)?/g, `₹${RUPEE_MASK}`);
}
