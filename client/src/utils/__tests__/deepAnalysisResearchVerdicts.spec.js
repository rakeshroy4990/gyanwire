import { describe,it,expect } from 'vitest';
import { buildResearchVerdicts,researchBusinessType } from '../deepAnalysisResearchVerdicts.js';
import { businessTypeFromStock, sameTypePeerMedians } from '../deepAnalysisBusinessType.js';
import { buildAnalysisSummary } from '../deepAnalysisSummary.js';
import { analysisAvailability } from '../deepAnalysisAvailability.js';
import { rankStanding } from '../deepAnalysisStanding.js';
import { buildFinancialGrowth } from '../deepAnalysisGrowth.js';

const cutoff='2026-12-29T10:00:00Z';
const evidence={source:'YAHOO_LIVE_FUNDAMENTALS',period:'2026-09-30',retrievedAt:'2026-12-28T10:00:00Z'};
function stock(symbol,facts,opts={}) {
  const {sector='Basic Materials',industry='Specialty Chemicals',overrides={},...rest}=opts;
  return {found:true,symbol,marketSession:{asOf:cutoff},...rest,fundamentals:{source:evidence.source,sector,industry,...facts,
    metricEvidence:Object.fromEntries(Object.keys(facts).map(k=>[k,overrides[k]||evidence]))}};
}
const comparable=(key='trailing_pe')=>[stock('A',{[key]:10}),stock('B',{[key]:20}),stock('C',{[key]:30})];
describe('independent financial research verdicts',()=>{
  it('recovers the provider classification when exchange metadata is a placeholder',()=>{
    expect(businessTypeFromStock(stock('A',{}, {masterSector:'NSE/BSE',masterIndustry:'unknown'}))).toBe('general');
    expect(businessTypeFromStock(stock('A',{}, {sector:'Financial Services',industry:'Banks - Regional',masterSector:'NSE/BSE',masterIndustry:'N/A'}))).toBe('bank');
  });
  it('classifies explicit steel and textile industries for research only, not unknown finance',()=>{
    expect(researchBusinessType(stock('A',{}, {industry:'Steel'}),'unknown')).toBe('general');
    expect(researchBusinessType(stock('A',{}, {sector:'Financial Services',industry:'Steel'}),'unknown')).toBe('unknown');
    expect(researchBusinessType(stock('A',{}, {industry:'Unknown'}),'unknown')).toBe('unknown');
  });
  it('requires two independent dimensions and gives a strong research score when both support it',()=>{
    const s=stock('SELF',{roe_pct:24,debt_to_equity:.1});
    const r=buildResearchVerdicts(s,'general',[]).finance;
    expect(r).toMatchObject({label:'Strong · 88/100',provisional:true,state:'ready'});
    expect(r.checks.map(c=>c.title)).toEqual(['ROE','Debt/equity']);
    expect(buildResearchVerdicts(stock('SELF',{roe_pct:24,opm_pct:30,roce_pct:20}),'general',[]).finance).toBeNull();
  });
  it('uses liquidity only as a capped fallback, never as full solvency evidence',()=>{
    const s=stock('SELF',{roe_pct:24,current_ratio:2});
    const r=buildResearchVerdicts(s,'general',[]).finance;
    expect(r.label).toBe('Mixed · 67/100');
    expect(r.method).toContain('leverage and debt servicing remain unverified');
    expect(buildResearchVerdicts(stock('SELF',{roe_pct:24,current_ratio:.4}),'general',[]).finance.label).toBe('Weak · 44/100');
    expect(buildResearchVerdicts(s,'bank',[]).finance).toBeNull();
  });
  it('caps weak risk even when profitability looks strong',()=>{
    const r=buildResearchVerdicts(stock('SELF',{roe_pct:24,debt_to_equity:.1,interest_coverage:.6}),'general',[]).finance;
    expect(r.label).toBe('Weak · 44/100');
    expect(r.reason).toContain('Interest cover 0.6x');
  });
  it('does not apply manufacturer leverage to lenders or insurers',()=>{
    const s=stock('SELF',{roe_pct:24,roa_pct:2,debt_to_equity:.1},{sector:'Financial Services',industry:'Banks - Regional'});
    expect(buildResearchVerdicts(s,'bank',[]).finance).toBeNull();
    expect(buildResearchVerdicts(s,'insurer',[]).finance).toBeNull();
    s.fundamentals.gnpa_pct=2;s.fundamentals.metricEvidence.gnpa_pct=evidence;
    expect(buildResearchVerdicts(s,'bank',[]).finance.label).toContain('Strong');
  });
  it('does not apply industrial thresholds to an ambiguous capital markets finance issuer',()=>{
    const s=stock('SELF',{roe_pct:-2,debt_to_equity:0},{sector:'Financial Services',industry:'Capital Markets',companyName:'Example Finance Ltd'});
    expect(researchBusinessType(s,'market_services')).toBe('unknown');
    expect(buildResearchVerdicts(s,'market_services',[]).finance).toBeNull();
    expect(researchBusinessType(stock('REG',{}, {sector:'Financial Services',industry:'Capital Markets',companyName:'Example Registrar Ltd'}),'market_services')).toBe('market_services');
  });
  it('rejects negative equity ROE, negative debt and stale or mismatched periods',()=>{
    expect(buildResearchVerdicts(stock('SELF',{roe_pct:24,bookValue:-2,debt_to_equity:.1}),'general',[]).finance).toBeNull();
    expect(buildResearchVerdicts(stock('SELF',{roe_pct:24,debt_to_equity:-1}),'general',[]).finance).toBeNull();
    const s=stock('SELF',{annual_roe_pct:24,debt_to_equity:.1},{overrides:{annual_roe_pct:{...evidence,basis:'annual_statement',period:'2026-03-31'}}});
    expect(buildResearchVerdicts(s,'general',[]).finance).toBeNull();
  });
  it('recovers a same-period annual health pair when current risk evidence is missing',()=>{
    const annual={...evidence,basis:'annual_statement',period:'2026-03-31'};
    const s=stock('SELF',{roe_pct:18,annual_roe_pct:24,annual_debt_to_equity:.1},
      {overrides:{annual_roe_pct:annual,annual_debt_to_equity:annual}});
    const r=buildResearchVerdicts(s,'general',[]).finance;
    expect(r.reason).toContain('Annual ROE 24%');
    expect(r.reason).toContain('Annual debt/equity 0.1x');
    expect(r.asOf).toBe('2026-03-31');
    expect(buildResearchVerdicts(s,'bank',[]).finance).toBeNull();
    s.fundamentals.metricEvidence.annual_debt_to_equity={...annual,period:'2025-03-31'};
    expect(buildResearchVerdicts(s,'general',[]).finance).toBeNull();
  });
  it('does not score unknown business or fund models using industrial metrics',()=>{
    const s=stock('SELF',{roe_pct:24,debt_to_equity:.1},{sector:'Unknown',industry:'Unknown'});
    expect(buildResearchVerdicts(s,'unknown',[]).finance).toBeNull();
    expect(buildResearchVerdicts(s,'fund_or_trust',[]).finance).toBeNull();
  });
  it('scores an explicit same-basis trailing multiple against three distinct peers',()=>{
    const r=buildResearchVerdicts(stock('SELF',{trailing_pe:15}),'general',comparable()).value;
    expect(r).toMatchObject({label:'Peer discount · 86/100',provisional:true,reason:'15x vs 20x median · 3 peers'});
    expect(r.checks[0].plainMeaning).toContain('Not fair value');
  });
  it('compares the coherent provider taxonomy instead of mixing directory and provider categories',()=>{
    const s=stock('SELF',{trailing_pe:15},{sector:'Chemicals',industry:'Specialty Chemicals'});
    s.fundamentals.providerSector='Basic Materials';s.fundamentals.providerIndustry='Specialty Chemicals';
    expect(buildResearchVerdicts(s,'general',comparable()).value.label).toContain('Peer discount');
  });
  it('uses exact cached BSE-only peers for display comparison, never legacy ratings or growth ranks',()=>{
    const selected=stock('SELF',{trailing_pe:15,roe_pct:24,debt_to_equity:.1});
    const valuationPeers=comparable().map((p,i)=>({...p,exchange:'BSE',isin:'INE000A0101'+i,issuerSymbol:p.symbol+'.BO',valuationOnly:true}));
    expect(buildResearchVerdicts(selected,'general',valuationPeers).value.label).toBe('Peer discount · 86/100');
    expect(rankStanding({stock:selected,peers:valuationPeers})).toEqual(rankStanding({stock:selected,peers:[]}));
    expect(buildFinancialGrowth({stock:selected,peers:valuationPeers})).toEqual(buildFinancialGrowth({stock:selected,peers:[]}));
    expect(sameTypePeerMedians({stock:selected,businessType:'general',peers:valuationPeers})).toEqual(sameTypePeerMedians({stock:selected,businessType:'general',peers:[]}));
  });
  it('reports the actual eligible peer count without weakening the score gate',()=>{
    const selected=stock('SELF',{trailing_pe:15});
    const peers=comparable();
    peers[2].fundamentals.metricEvidence.trailing_pe={...evidence,retrievedAt:'2026-12-27T10:00:00Z'};
    const result=buildResearchVerdicts(selected,'general',peers);
    expect(result.value).toBeNull();
    expect(result.valuationGap).toMatchObject({reason:'peers',metric:'Trailing P/E',count:2,required:3});
    const plan={businessType:'general',actionAdviceBlocked:true,action:{},ratingSections:[]};
    const row=peerState=>buildAnalysisSummary({stock:selected,availability:analysisAvailability(selected),plan,peerStocks:peers,peerState}).rows.find(r=>r.id==='value');
    expect(row('ready')).toMatchObject({label:'Peer comparison · 68/100',provisional:true,actionLabel:'Compare direct peers'});
    expect(row('loading').actionLabel).not.toContain('2/3');
    expect(row('failed').actionLabel).not.toContain('2/3');
    expect(row('idle').actionLabel).not.toContain('2/3');
  });
  it('shows one matched direct valuation without scoring related infrastructure or software issuers',()=>{
    const make=(symbol,isin,industry,v)=>stock(symbol,{pb:v},{sector:'Technology',industry:'Information Technology Services',
      isin,peerClassification:{group:'Financial infrastructure',industry,model:'market_services',sourceUrl:'https://example.com/issuer'}});
    const selected=make('REG','INE111A01012','Registrar & transfer agency',12);
    const direct=make('REG2','INE222A01012','Registrar & transfer agency',10);
    const related=make('DEP','INE333A01012','Securities depository',5);
    const wrong=stock('SOFTWARE',{pb:3},{sector:'Technology',industry:'Information Technology Services'});
    const peers=[direct,related,wrong];
    expect(businessTypeFromStock(selected)).toBe('market_services');
    const r=buildResearchVerdicts(selected,'market_services',peers);
    expect(r.value).toBeNull();
    expect(r.valuationGap).toMatchObject({count:1,required:3,partialCheck:{score:null,comparison:{partial:true,median:10,peers:[{symbol:'REG2',value:10}]}}});
    const plan={businessType:'market_services',actionAdviceBlocked:true,action:{},ratingSections:[]};
    const row=()=>buildAnalysisSummary({stock:selected,availability:analysisAvailability(selected),plan,peerStocks:peers,peerState:'ready'}).rows.find(x=>x.id==='value');
    expect(row()).toMatchObject({label:'Peer comparison · 46/100',provisional:true,actionLabel:'Compare direct peers'});
    direct.fundamentals.metricEvidence.pb={...evidence,retrievedAt:'2026-12-27T10:00:00Z'};
    expect(row()).toMatchObject({label:'Limited peers',actionLabel:'1 direct · Review'});
    expect(sameTypePeerMedians({stock:selected,businessType:'market_services',peers}).peerPbMedian).toBeNull();
  });
  it('rejects generic P/E, even with three matching generic P/E peers',()=>{
    expect(buildResearchVerdicts(stock('SELF',{pe:15}),'general',comparable('pe')).value).toBeNull();
  });
  it('uses book multiples for banks, and never mixes them with P/E',()=>{
    const bank=(symbol,facts)=>stock(symbol,facts,{sector:'Financial Services',industry:'Banks - Regional'});
    const peers=[bank('A',{pb:2}),bank('B',{pb:3}),bank('C',{pb:4})];
    expect(buildResearchVerdicts(bank('SELF',{pb:4.5,trailing_pe:4}),'bank',peers).value.label).toBe('Peer premium · 28/100');
  });
  it('rejects duplicate issuer, the selected issuer, unrelated industry and reference-only records',()=>{
    const s=stock('SELF',{trailing_pe:15},{issuerSymbol:'SELFX.NS',isin:'INE123'});
    const a=stock('A',{trailing_pe:10},{isin:'INE456'});
    const b=stock('B',{trailing_pe:20},{isin:'INE456'});
    const c=stock('C',{trailing_pe:30},{industry:'Steel'});
    const d=stock('SELFX',{trailing_pe:30});
    const e=stock('E',{trailing_pe:30},{referenceOnly:true});
    expect(buildResearchVerdicts(s,'general',[a,b,c,d,e]).value).toBeNull();
  });
  it.each([{period:'2026-06-30'},{retrievedAt:'2026-12-27T10:00:00Z'},{source:'TICKERTAPE'},{publishedAt:'2026-12-01'}])('rejects unmatched valuation observation %j',change=>{
    const peers=comparable();
    peers[2].fundamentals.metricEvidence.trailing_pe={...evidence,...change};
    expect(buildResearchVerdicts(stock('SELF',{trailing_pe:15}),'general',peers).value).toBeNull();
  });
  it('rejects nonpositive EPS or book value, including peer loss',()=>{
    const s=stock('SELF',{trailing_pe:15,eps_ttm:-2});
    expect(buildResearchVerdicts(s,'general',comparable()).value).toBeNull();
    const peers=comparable();
    peers[2].fundamentals.eps_ttm=-2;peers[2].fundamentals.metricEvidence.eps_ttm=evidence;
    expect(buildResearchVerdicts(stock('SELF',{trailing_pe:15}),'general',peers).value).toBeNull();
  });
  it('keeps plan and hero untouched and preserves a complete section rating',()=>{
    const s=stock('SELF',{roe_pct:24,debt_to_equity:.1,trailing_pe:15});
    const plan={businessType:'general',actionAdviceBlocked:true,action:{},ratingSections:[]};
    const result=buildAnalysisSummary({stock:s,availability:analysisAvailability(s),plan,peerStocks:comparable()});
    expect(result.rows.find(r=>r.id==='finance').label).toBe('Strong · 88/100');
    expect(result.rows.find(r=>r.id==='value').label).toBe('Peer discount · 86/100');
    expect(result.hero).toMatchObject({blocked:true,label:'Evidence needed'});
    expect(plan.ratingSections).toEqual([]);
    plan.ratingSections=[{id:'finance',score:52,checks:[]}];
    expect(buildAnalysisSummary({stock:s,availability:analysisAvailability(s),plan}).rows.find(r=>r.id==='finance').label).toBe('Mixed · 52/100');
    plan.isSampleData=true;
    expect(buildAnalysisSummary({stock:s,availability:analysisAvailability(s),plan,peerStocks:comparable()}).rows.find(r=>r.id==='value').state).toBe('missing');
  });
});
