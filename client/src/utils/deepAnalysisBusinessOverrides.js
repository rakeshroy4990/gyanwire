/**
 * Manual business-type overrides. A key replaces sector and industry for that symbol.
 * CAMS is filed under information technology, and THERMAX under conglomerates.
 * Cached HDFCBANK quotes can arrive with an exchange label and no industry.
 */
export const BUSINESS_TYPE_OVERRIDES = {
  CAMS: 'market_services',
  HDFCBANK: 'bank',
  THERMAX: 'order_driven',
};
