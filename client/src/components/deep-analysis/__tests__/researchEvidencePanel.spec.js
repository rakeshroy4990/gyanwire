import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {describe,it,expect} from 'vitest';
import ResearchEvidencePanel from '../ResearchEvidencePanel.vue';
const metric=(id,title,value,extra={})=>({id,title,headlineValue:value,status:'ok',hasData:true,
 source:'YAHOO_LIVE_FUNDAMENTALS',period:'2026-09-30',asOf:'2026-12-28',plainMeaning:'Long provider detail that must stay collapsed.',...extra});
async function render(row){return renderToString(createSSRApp({render:()=>h(ResearchEvidencePanel,{row})}));}
describe('compact financial and valuation evidence',()=>{
 it('presents peer multiples on bars with one selected stock, median, and one concise disclosure',async()=>{
   const row={id:'value',method:'Full method',checks:[
     metric('research_peer_valuation','Same-industry P/B','1.56x vs 0.88x median',{comparison:{type:'peer',metric:'pb',label:'P/B',symbol:'NMDC',current:1.56,median:.88,
       peers:[{symbol:'MSPL',value:1.49},{symbol:'OTHER',value:.73},{symbol:'VASWANI',value:.88}]} }),
     metric('research_pb','P/B','1.56x'),metric('research_pe','Provider P/E','7.71x'),metric('research_ev_ebitda','EV/EBITDA','5.22x')
   ]};
   const html=await render(row);
   expect(html).toContain('Peer valuation comparison');expect(html).toContain('NMDC');expect(html).toContain('VASWANI');
   expect(html).toContain('Relative, not fair value');expect(html).toContain('P/E (basis unconfirmed)');
   const visible=html.split('<details')[0];
   expect(visible).not.toContain('Long provider detail');expect(visible).not.toContain('2026-09-30');
   expect(visible).not.toContain('class="metric-label">P/B');
   expect((visible.match(/class="metric"/g)||[]).length).toBe(2);
   expect(html).toContain('Evidence &amp; sources');expect(html).not.toMatch(/<details[^>]+\bopen\b/);
 });
 it('prioritizes scored metrics and limits the initial grid to four without losing additional data',async()=>{
   const row={id:'finance',evidenceIds:['research_scored_roe_pct','research_scored_debt_to_equity'],checks:[
     metric('research_scored_roe_pct','ROE','20%',{score:86}),metric('research_roe_pct','Return on equity','20%'),
     metric('research_scored_debt_to_equity','Debt/equity','.2x',{score:90}),metric('research_roa_pct','Return on assets','10%'),
     metric('research_opm_pct','Operating margin','25%'),metric('research_current_ratio','Current ratio','2x'),
     metric('research_quick_ratio','Quick ratio','1.1x')
   ]};
   const html=await render(row),visible=html.split('<details')[0];
   expect((visible.match(/class="metric"/g)||[]).length).toBe(4);
   expect(visible).toContain('86/100');expect(visible).toContain('90/100');
   expect(visible).not.toContain('Quick ratio');expect(html).toContain('Quick ratio');expect(html).toContain('Calculation notes');
   expect(visible).not.toContain('Long provider detail');
 });
 it('keeps historical reference separate and never invents a chart for unscored evidence',async()=>{
   const html=await render({id:'value',checks:[metric('research_pe','Provider P/E','25x')]});
   expect(html).not.toContain('Peer valuation comparison');expect(html).not.toContain('Historical valuation comparison');
   expect(html).toContain('25x');
 });
});
