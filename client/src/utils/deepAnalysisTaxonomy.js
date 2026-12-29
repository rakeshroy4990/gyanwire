// Compare complete taxonomy pairs from one source. Exchange directory placeholders
// must never override the provider pair used to discover comparable issuers.
export const normalizeTaxonomy = value => String(value || '').trim().toLowerCase();
export const knownTaxonomy = value => Boolean(normalizeTaxonomy(value))
  && !['unknown','nse/bse','n/a','na','indian stocks','unclassified','other','-'].includes(normalizeTaxonomy(value));

export function comparableTaxonomy(stock) {
  const classification=stock?.peerClassification;
  const f=stock?.fundamentals || {};
  const curated=stock?.isin && classification?.sourceUrl
    ? [classification.group,classification.industry] : [];
  return [curated,[f.providerSector,f.providerIndustry],[stock?.masterSector,stock?.masterIndustry],
    [f.sector,f.industry],[stock?.sector,stock?.industry]]
    .find(pair=>pair.length===2 && pair.every(knownTaxonomy))?.map(normalizeTaxonomy) || null;
}
