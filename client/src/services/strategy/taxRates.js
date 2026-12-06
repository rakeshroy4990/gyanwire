/**
 * Delivery equity on a recognised exchange, copied from the Income Tax Department.
 * STCG 20% and LTCG 12.5% above ₹1,25,000 for transfers on or after 23 July 2024.
 * Cess is the 4% health and education cess. Surcharge depends on total income and is not estimated.
 * Source checked 5 Dec 2026: https://www.incometaxindia.gov.in/w/capital-gain
 */
export const EQUITY_DELIVERY = {
  asOf: '2024-07-23',
  checkedOn: '2026-12-05',
  source: 'https://www.incometaxindia.gov.in/w/capital-gain',
  stcgRate: 0.20,
  ltcgRate: 0.125,
  ltcgExemptionInr: 125000,
  holdingMonthsLong: 12,
  cessRate: 0.04,
};
