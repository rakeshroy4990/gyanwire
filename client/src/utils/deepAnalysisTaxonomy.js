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

// Imported membership uses the code rather than matching similar text labels.
export function samePeerIndustry(stock, peer) {
  const code=stock?.peerClassification?.industryCode;
  const otherCode=peer?.peerClassification?.industryCode;
  if(code || otherCode) return Boolean(code && code===otherCode);
  const a=comparableTaxonomy(stock), b=comparableTaxonomy(peer);
  return Boolean(a && b && a.every((v,i)=>v===b[i]));
}
