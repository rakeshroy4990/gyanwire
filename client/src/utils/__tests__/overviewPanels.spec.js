import { describe, expect, it } from 'vitest';
import { overviewPanel, overviewPanels } from '../overviewPanels.js';

describe('overview panels', () => {
  it('lists share sections and falls back to summary', () => {
    expect(overviewPanels('shares').map((panel) => panel.label)).toEqual([
      'Summary',
      'Largest holdings',
      'Concentration',
      'Sectors',
      'Sectors you can add',
    ]);
    expect(overviewPanel({}, 'shares')).toBe('summary');
    expect(overviewPanel({ panel: 'add' }, 'shares')).toBe('add');
    expect(overviewPanel({ panel: 'categories' }, 'shares')).toBe('summary');
    expect(overviewPanel({ panel: ['concentration', 'add'] }, 'shares')).toBe('concentration');
  });

  it('uses fund sections and drops a share-only panel', () => {
    expect(overviewPanels('funds').map((panel) => panel.id)).toEqual(['summary', 'holdings', 'categories']);
    expect(overviewPanel({ panel: 'holdings' }, 'funds')).toBe('holdings');
    expect(overviewPanel({ panel: 'add' }, 'funds')).toBe('summary');
  });
});
