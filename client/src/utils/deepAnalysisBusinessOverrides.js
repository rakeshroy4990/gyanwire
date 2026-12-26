/**
 * Manual business-type overrides. A key replaces sector and industry for that symbol.
 * CAMS is filed under information technology, and THERMAX under conglomerates.
 */
export const BUSINESS_TYPE_OVERRIDES = {
  CAMS: 'market_services',
  THERMAX: 'order_driven',
};
