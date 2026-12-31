// Section-specific display ratings, not market-wide ranks or components of
// the verified overall rating. Keep magnitude and confidence separate.
import { stockForecastHeadline } from './deepAnalysisStockForecast.js';

const valid = (n, max=100) => Number.isFinite(n) && n >= 0 && n <= max;

export function outlookRating(view) {
  const headline = stockForecastHeadline(view);
  if (!headline) return null;
  const pct = headline.pct;
  const score = Math.round(Math.max(0, Math.min(100, 50 + 2.5 * pct)));
  return {
    score, label: score+'/100 · Outlook', provisional:true, status:'forecast',
    method:'Directional projection screen: 0% = 50/100; −20% = 0; +20% = 100 (linear, capped). '+headline.basis+'. Not a probability, risk-adjusted return or company-quality score.',
  };
}

export function dividendYieldRating(yieldPct, provisional=false) {
  if (!valid(yieldPct)) return null;
  const [score,band] = yieldPct >= 4 ? [85,'High'] : yieldPct >= 2 ? [65,'Moderate'] :
    yieldPct >= 1 ? [45,'Modest'] : yieldPct > 0 ? [25,'Low'] : [0,'No yield'];
  return {
    score, label:score+'/100 · '+band, status:'info', provisional,
    method:'Yield screen: ≥4% = 85; ≥2% = 65; ≥1% = 45; positive below 1% = 25; zero = 0. Measures income yield, not payout sustainability or future dividends.',
  };
}

export function trailingDividendYield(quote, price) {
  const raw=quote?.data?.dividendPerShare;
  const amount=typeof raw==='string' && raw.trim() ? Number(raw) : raw;
  if (quote?.status!=='ready' || quote.data?.dividendBasis!=='TRAILING_365_DAY_EVENTS' ||
      quote.data?.fromCache || !Number.isFinite(amount) || amount<0 ||
      !Number.isFinite(price) || price<=0) return null;
  const value=100*amount/price;
  return valid(value)?value:null;
}

export function summarySectionRating(row) {
  if (!row || !['ready','partial'].includes(row.state)) return null;
  if (row.id==='standing') {
    const current=row.comparison?.comparisonRows?.find(r=>r.current);
    const score=valid(row.score)?row.score:row.comparison?.researchComparable?current?.currentScore:null;
    return valid(score)?{score,label:score+'/100 · '+(row.comparison?.researchComparable?'Research quality':'Peer quality'),
      status:'info',provisional:Boolean(row.provisional||row.comparison?.provisional)}:null;
  }
  const score=row.id==='growth'&&valid(row.score,10)?Math.round(row.score*10):row.id!=='growth'?row.score:null;
  return valid(score)?{score,label:score+'/100 · Rating',status:row.status,provisional:Boolean(row.provisional)}:null;
}
