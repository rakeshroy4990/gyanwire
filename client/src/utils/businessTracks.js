export const BUSINESS_TRACKS = [
  { id: 'mvp_tool', label: 'Ship MVP & 5 Users', hint: 'Fork OSS core, ship demo, close pilots' },
  { id: 'b2b_service', label: 'B2B Offer & 3 Clients', hint: 'Fixed-scope SOP, landing page, direct outreach' },
  { id: 'digital_product', label: 'Pre-Sell Digital Offer', hint: 'Package checklist/guide/alert, validate demand' },
  { id: 'commerce_offer', label: 'Validate 10 Orders', hint: 'Source margin, mock offer, pre-order test' },
];

export const SPRINT_HOURS = [
  { value: 10, label: '10h · Weekend' },
  { value: 20, label: '20h · Focused' },
  { value: 40, label: '40h · Full Sprint' },
];

export const DISTRIBUTION_FORMATS = [
  { id: 'linkedin_post', label: 'LinkedIn post' },
  { id: 'short_vertical', label: 'Short vertical video' },
  { id: 'youtube_long', label: 'YouTube explainer' },
  { id: 'carousel', label: 'Slide carousel' },
];

export function inferTrackFromAngle(angleType) {
  switch (String(angleType || '').toLowerCase()) {
    case 'data_or_tool':
      return 'mvp_tool';
    case 'b2b_service':
      return 'b2b_service';
    case 'accessories_or_addons':
    case 'import_or_reseller':
      return 'commerce_offer';
    default:
      return 'digital_product';
  }
}

export function trackLabel(id) {
  return BUSINESS_TRACKS.find((t) => t.id === id)?.label || 'Week-1 Launch Plan';
}
