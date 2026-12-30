import { shallowReactive, watch, onScopeDispose, toRaw } from 'vue';
import { fetchDividendQuote } from '../services/stockQuote.service.js';
import { dividendProviderSymbol } from '../utils/deepAnalysisPortfolioImpact.js';

// Optional evidence loads independently: failed dividends never block ranking.
export function useComparisonDividends(readyRows, load=fetchDividendQuote) {
  const quotes=shallowReactive(new Map());
  const requests=new Map();
  function remove(stock) {
    requests.get(stock)?.abort();
    requests.delete(stock);
    quotes.delete(stock);
  }
  watch(()=>readyRows().map(r=>r.data), data=>{
    const eligible=data.filter(d=>d?.available?.issuer && !d.available.inactive && dividendProviderSymbol(d.stock));
    const wanted=new Set(eligible.map(d=>toRaw(d.stock)));
    for(const stock of quotes.keys()) if(!wanted.has(stock)) remove(stock);
    for(const entry of eligible){
      const stock=toRaw(entry.stock);
      if(quotes.has(stock)) continue;
      const provider=dividendProviderSymbol(stock);
      const request=new AbortController();
      requests.set(stock,request);
      quotes.set(stock,{status:'loading'});
      Promise.resolve().then(()=>load(provider,{signal:request.signal,exactTrailing:true})).then(data=>{
        if(request.signal.aborted) return;
        quotes.set(stock,data?.providerSymbol===provider && data.dividendBasis==='TRAILING_365_DAY_EVENTS'
          ? {status:'ready',data} : {status:'error'});
      }).catch(()=>{
        if(!request.signal.aborted) quotes.set(stock,{status:'error'});
      }).finally(()=>{
        if(requests.get(stock)===request) requests.delete(stock);
      });
    }
  },{immediate:true});
  onScopeDispose(()=>{for(const stock of quotes.keys()) remove(stock);});
  return quotes;
}
