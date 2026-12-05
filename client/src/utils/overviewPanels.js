/** Sections under Overview. Shares is the default book. Summary omits the query. */
const SHARE_PANELS = [
  { id: 'summary', label: 'Summary' },
  { id: 'holdings', label: 'Largest holdings' },
  { id: 'concentration', label: 'Concentration' },
  { id: 'sectors', label: 'Sectors' },
  { id: 'add', label: 'Sectors you can add' },
];

const FUND_PANELS = [
  { id: 'summary', label: 'Summary' },
  { id: 'holdings', label: 'Largest funds' },
  { id: 'categories', label: 'Categories' },
];

export function overviewPanels(book) {
  return book === 'funds' ? FUND_PANELS : SHARE_PANELS;
}

export function overviewPanel(query, book) {
  const raw = query?.panel;
  const id = Array.isArray(raw) ? String(raw[0] || '') : String(raw || '');
  return overviewPanels(book).some((panel) => panel.id === id) ? id : 'summary';
}
