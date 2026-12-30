import '../src/styles.css';
// Isolated synthetic acceptance surface. No account or external data is used.
import {createApp,h,ref} from 'vue';
import StockComparison from '../src/components/deep-analysis/StockComparison.vue';
import {buildCoreResearchRating} from '../src/utils/deepAnalysisPlan.js';
const researchMode=new URLSearchParams(location.search).has('research');
const matrixMode=new URLSearchParams(location.search).has('matrix');

const now=new Date().toISOString(),day=now.slice(0,10);
const holdings=['ALPHA','BETA','GAMMA'].map((symbol,i)=>({symbol,isin:'TEST'+i,exchange:'NSE',series:'EQ',value:matrixMode?[100000,80000,30000][i]:0,quantity:matrixMode?[100,100,20][i]:0}));
const calls=ref(0), dividendCalls=ref(0), hidden=ref(false),profile=ref(matrixMode?'careful':'balanced');
let first=true;
window.fetch=async url=>{
  const parsed=new URL(url,location.href);
  const pathname=parsed.pathname;
  if(pathname.endsWith('/api/stocks/quote')){
    dividendCalls.value++;
    const providerSymbol=parsed.searchParams.get('symbol');
    return Response.json({data:{providerSymbol,dividendBasis:'TRAILING_365_DAY_EVENTS',
      dividendPerShare:providerSymbol==='ALPHA.NS'?20:providerSymbol==='BETA.NS'?0:5,
      windowStart:'2025-12-30',windowEnd:day}});
  }
  calls.value++;
  const symbol=pathname.split('/').at(-2);
  const index=holdings.findIndex(h=>h.symbol===symbol);
  if(symbol==='GAMMA' && first){first=false;return Response.json({success:false,message:'Fixture outage'},{status:503});}
  if(index<0)return Response.json({data:pathname.endsWith('peers')?[]:{holdings:[],matches:holdings}});
  const price=[1000,800,1500][index];
  const recentSeries=Array.from({length:250},(_,n)=>({
    trade_date:new Date(Date.parse(day)-(249-n)*86400000).toISOString().slice(0,10),
    tr_adj_close:price+Math.sin(n*(index+1))*5,raw_close:price,split_adj_close:price
  }));
  return Response.json({data:{...holdings[index],found:true,status:'ACTIVE',sector:'Sector '+index,
    start_date:'2025-01-01',trading_days:250,end_date:day,provenance:{origin:'VERIFIED_MARKET'},marketSession:{asOf:now,latestCompletedSession:day},
    currentQuote:{exchange:'NSE',currency:'INR',price,tradedAt:now,retrievedAt:now,session:day,status:'ok'},
    recentSeries,coverage:{basis:'TOTAL_RETURN',missingArchives:0},annualizedVolPct:matrixMode?[37,27,22][index]:22,maxDrawdownPct:matrixMode?[-55,-30,-15][index]:-30,adv20_inr:1e8}});
};
function planFor(stock,listing,peers,brief,sim){
  const i=holdings.findIndex(h=>h.symbol===stock.symbol);
  const score=[86,82,78][i];
  if(researchMode){
    const scores=[[70,65,30,62,48],[55,50,45,48,51],[65,60,40,55,60]][i];
    const checks=['growth','trend','safety','reward','timing'].map((id,j)=>({
      id,title:['Long-term growth','Price trend','Safety','Risk-adjusted reward','Entry timing'][j],score:scores[j],
      headlineValue:'Synthetic evidence',
    }));
    return {verdict:{score:null},overallRating:{score:null,summary:'Business classification is unverified.'},
      verifiedCoverage:{coverageUsed:5,coverageApplicable:5},actionAdviceBlocked:true,healthChecks:checks,
      researchRating:buildCoreResearchRating({stock:{...stock,trading_days:250,sma50:100},checks,businessType:'unknown',price:100})};
  }
  return {verdict:{score},overallRating:{coverageRatio:.8,coverageUsed:8,coverageApplicable:10},
    decision:{state:i?'AT_OR_BELOW_CAP':'OVER_CAP',cap:.09},position:{currentValue:0,currentWeightPct:matrixMode?[10,8,3][i]:0,portfolioBaseInr:sim?.base??1000000,owned:sim?!!sim.holding:matrixMode,shares:sim?sim.holding?.quantity||0:matrixMode?holdings[i].quantity:0,maxSinglePct:{careful:8,balanced:12,growth:16}[profile.value]},
    businessType:'general',ratingSections:['finance','value','price','standing'].map((id,j)=>({id,score:[81,42,60,70][j]-i,checks:[{id:['roce','valuation','safety','peerRank'][j],title:id,period:day,score:[81,42,60,70][j]-i,status:'ok',hasData:true,...(matrixMode&&id==='standing'?{rankPosition:[4,1,2][i],rankEligible:true,peerCount:3,statusLabel:'#'+[4,1,2][i]+' of 4 same-type companies'}:{})}]})),
    action:{code:i?'buy':'trim',badge:i?'Buy':'Over cap'},priceZones:{buyRangeLow:700,buyRangeHigh:1600},
    amountRange:{kind:'buy',maxInr:60000},nextSteps:[{amountMaxInr:[0,40000,30000][i]}]};
}
const account=ref(0);
createApp({render:()=>h('main',[
  h('button',{onClick:()=>account.value++},'Switch synthetic account'),
  h('p','Requests '+calls.value),
  h('p','Dividend requests '+dividendCalls.value),
  h('button',{onClick:()=>hidden.value=!hidden.value},'Toggle private values'),
  h('button',{onClick:()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'},'Switch theme'),
  h(StockComparison,{key:account.value,initial:holdings[account.value%2],holdings,years:10,planFor,base:1000000,portfolio:{totalValue:1000000},cash:100000,savedAt:now,profile:profile.value,riskStyle:profile.value,'onUpdate:riskStyle':v=>profile.value=v,hiddenValues:hidden.value})
])}).mount('#fixture');
