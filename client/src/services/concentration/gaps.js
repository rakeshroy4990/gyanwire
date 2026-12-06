import { GAP_MIN } from './thresholds.js';

export function gapTable(sectors) {
  return sectors
    .filter((sector) => sector.id !== 'Unclassified')
    .map((sector) => ({
      sector: sector.name,
      bench: sector.bench,
      yours: sector.weight,
      gap: sector.bench - sector.weight,
      status: sector.status,
    }))
    .filter((row) => row.gap >= GAP_MIN - 1e-12 && (row.status === 'MISSING' || row.status === 'UNDER'))
    .sort((a, b) => b.gap - a.gap || a.sector.localeCompare(b.sector));
}
