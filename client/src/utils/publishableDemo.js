export const DEMO_FORMATS = [
  { id: 'short_vertical', label: 'Short vertical' },
  { id: 'linkedin_post', label: 'LinkedIn' },
  { id: 'youtube_long', label: 'YouTube long' },
  { id: 'carousel', label: 'Carousel' },
];

export const DEMO_BUDGETS = [
  { value: 240, label: '4 h' },
  { value: 480, label: '1 day' },
  { value: 960, label: '2 days' },
];

export function formatLabel(format) {
  return DEMO_FORMATS.find((row) => row.id === format)?.label || 'Short vertical';
}
