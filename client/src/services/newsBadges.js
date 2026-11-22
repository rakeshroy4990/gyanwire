const BADGE_LABELS = {
  trending: 'Trending',
  must_know: 'Must know',
  business_ready: 'Business-ready',
};

export function badgeLabel(badge) {
  return BADGE_LABELS[badge] || '';
}

/** "N sources" when more than one outlet ran the story. */
export function coverageLabel(item) {
  const count = Number(item?.coverageCount);
  if (!Number.isFinite(count) || count < 2) return '';
  return `${count} sources`;
}
