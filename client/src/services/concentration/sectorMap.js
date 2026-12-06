import { OVERRIDES } from './overrides.js';
import { isSectorId, matchPublishedSector, UNIVERSE } from './universe.js';

export function classifySymbol(symbol, {
  overrides = OVERRIDES,
  published = '',
  explicit = '',
} = {}) {
  const key = String(symbol || '').toUpperCase();
  const manual = overrides[key] || overrides[symbol];
  if (manual?.sector) {
    return {
      sector: manual.sector,
      industry: manual.industry || '',
      group: manual.group || '',
      cap: manual.cap || '',
      themes: manual.themes || [],
      source: 'override',
    };
  }
  if (explicit && isSectorId(explicit)) {
    return { sector: explicit, industry: '', group: '', cap: '', themes: [], source: 'explicit' };
  }
  const known = UNIVERSE[key];
  if (known) return { ...known, source: 'lookup' };
  const matched = matchPublishedSector(published);
  if (matched) {
    return { sector: matched, industry: String(published), group: '', cap: '', themes: [], source: 'published' };
  }
  return { sector: 'Unclassified', industry: '', group: '', cap: '', themes: [], source: 'none', raw: String(published || '') };
}

export function amountOf(row) {
  const value = Number(row?.value);
  if (Number.isFinite(value)) return value;
  const quantity = Number(row?.quantity);
  const price = Number(row?.price);
  if (Number.isFinite(quantity) && Number.isFinite(price)) return quantity * price;
  return null;
}
