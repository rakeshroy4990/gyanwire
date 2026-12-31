import {describe,it,expect} from 'vitest';
import {buildPortfolioImpact,holdingForAnalysis,dividendProviderSymbol} from '../deepAnalysisPortfolioImpact.js';
import {buildAnalysisSummary} from '../deepAnalysisSummary.js';

// Varied, deterministic fixtures; quantities and prices are synthetic, not live holdings.
function input(symbol='CAMS', quantity=840, price=700, averagePrice=600, dividendPerShare=12, exchange='NSE') {
  const stock={symbol,exchange,isin:'INE_TEST_'+symbol,bseCode:exchange==='BSE'?'500123':undefined,found:true,maxDrawdownPct:-30,
    marketSession:{asOf:'2026-12-29T10:00:00Z'},fundamentals:{eps_ttm:20,financial_currency:'INR',source:'YAHOO_LIVE_FUNDAMENTALS',as_of_date:'2026-12-01',fetchedAt:'2026-12-28T12:00:00Z'}};
  const holding={symbol,exchange,isin:stock.isin,quantity,averagePrice,weightPct:8.2};
  return {stock,holding,availability:{identified:true,issuer:true,quote:{price},restricted:false},
    portfolio:{bySymbol:{[symbol]:holding}},growth:{rows:[{id:'eps',primary:{value:10,basis:'annual_statement',period:'2026-03-31',source:'test'}}]},
    forecast:{symbol,status:'ready',risePct:20,dateBasis:'consensus'},
    dividend:{status:'ready',data:{providerSymbol:dividendProviderSymbol(stock),dividendBasis:'TRAILING_365_DAY_EVENTS',dividendPerShare,windowStart:'2025-12-29',windowEnd:'2026-12-29'}}};
}
const money = n=> new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
describe('portfolio-linked summary, varying holdings',()=>{
  it.each([['CAMS',840,700,600,12,'NSE'],['HDFCBANK',812,850,712,22,'NSE'],['OLECTRA',271,970,969.7,0,'NSE'],['TCS',17,3500,3800,65,'NSE'],['BSEONLY',49,275,300,2.5,'BSE'],['SMALLCAP',3,12,15,0.2,'NSE']])('maps every section for %s',(...args)=>{
    const x=input(...args), {quantity:q,averagePrice:a}=x.holding, price=x.availability.quote.price, d=x.dividend.data.dividendPerShare;
    const impact=buildPortfolioImpact(x);
    expect(holdingForAnalysis(x.stock,x.portfolio)).toEqual(x.holding);
    expect(impact.headline).toContain(money(q*a));
    expect(impact.headline).toContain(`P&L ${money(q*price-q*a)}`);
    expect(impact.rows.growth.headline).toContain(money(q*2));
    expect(impact.rows.finance.headline).toContain(money(q*20));
    expect(impact.rows.value.headline).toContain(money(q*price-q*a));
    expect(impact.rows.price.headline).toContain(money(-q*price*.3));
    expect(impact.rows.standing.headline).toContain('8.20%');
    expect(impact.rows.outlook.headline).toContain(money(q*price*1.2));
    expect(impact.rows.dividend.headline).toContain(money(q*d));
    expect(impact.rows.dividend.headline).toContain(`Market yield ${(d/price*100).toFixed(2)}%`);
    expect(impact.rows.dividend.headline).toContain(`Yield on cost ${(d/a*100).toFixed(2)}%`);
  });
  it('rejects wrong listing, wrong ISIN, ambiguous and no holding',()=>{
    const x=input();
    expect(holdingForAnalysis({...x.stock,exchange:'BSE'},x.portfolio)).toBeNull();
    expect(holdingForAnalysis({...x.stock,isin:'OTHER'},x.portfolio)).toBeNull();
    expect(holdingForAnalysis(x.stock,{...x.portfolio,identityConflicts:['CAMS']})).toBeNull();
    expect(buildPortfolioImpact({...x,holding:null})).toBeNull();
    expect(buildPortfolioImpact({...x,plan:{isSampleData:true}})).toBeNull();
  });
  it('keeps unavailable data distinct from zero and uses provider estimate only if dated',()=>{
    const x=input();
    x.dividend.data.providerSymbol='WRONG.NS';
    expect(buildPortfolioImpact(x).rows.dividend.headline).toContain('unavailable');
    x.stock.fundamentals.dividend_yield_pct=2;
    expect(buildPortfolioImpact(x).rows.dividend.headline).toContain('Indicative annual income');
    expect(buildPortfolioImpact(x).rows.dividend.detail).toContain('Not verified trailing');
    x.availability.quote=null;
    expect(buildPortfolioImpact(x).rows.dividend.headline).toContain('unavailable');
  });
  it('masks position amounts, share count and personal ratios',()=>{
    const x=input();const result=JSON.stringify(buildPortfolioImpact({...x,hidden:true}));
    expect(result).not.toContain('840');expect(result).not.toContain('5,04,000');expect(result).not.toContain('8.20%');expect(result).not.toContain('10,080');expect(result).toContain('₹••••');
  });
  it('attaches personal context to all rows without changing company ratings',()=>{
    const x=input();x.growth.rows[0].primary.key='growth_eps_3y_pct';
    const summary=buildAnalysisSummary({...x,growth:null});
    const bare=buildAnalysisSummary({...x,growth:null,holding:null});
    expect(summary.rows).toHaveLength(7);
    expect(summary.rows.every(r=>r.portfolioImpact)).toBe(true);
    expect(summary.rows.map(r=>r.label)).toEqual(bare.rows.map(r=>r.label));
  });
});
