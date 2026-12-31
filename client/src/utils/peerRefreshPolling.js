// A ready stock remains usable while the server enriches its identified peer universe.
export const peerRefreshPending = row => ['queued','fetching','retrying','deferred'].includes(row?.peerRefreshStatus);

export function mergePeerSnapshots(previous, incoming) {
  const key = row => row.isin ? `${row.exchange || ''}:${row.isin}` : `${row.exchange || ''}:${row.symbol}`;
  const saved = new Map((previous || []).map(row => [key(row),row]));
  return incoming.filter(row => row?.found).map(row => {
    const old = saved.get(key(row));
    // A temporary cache read may return only membership. Retain its old dated evidence,
    // never invent a new observation date or reuse a different listing's values.
    if (old?.fundamentals && !row.fundamentals && peerRefreshPending(row)) {
      return {...row,fundamentals:old.fundamentals,referenceOnly:old.referenceOnly};
    }
    return row;
  });
}

export function pollPeerSnapshots({signal, getRows, request, update}) {
  let polls=0;
  let timer=null;
  const stop=()=>{
    if(timer!==null) clearTimeout(timer);
    signal.removeEventListener('abort',stop);
  };
  const schedule=()=>{
    if(signal.aborted || !getRows().some(peerRefreshPending)) { stop(); return; }
    if(polls>=90) {
      update(getRows().map(row=>peerRefreshPending(row)?{...row,peerRefreshStatus:'background'}:row));
      stop(); return;
    }
    timer=setTimeout(async()=>{
      if(signal.aborted) return;
      polls++;
      try {
        const rows=await request(signal);
        if(!signal.aborted && Array.isArray(rows) && rows.some(row=>row?.found)) update(mergePeerSnapshots(getRows(),rows));
      } catch { /* Keep current rows if a poll or provider fails. */ }
      finally { schedule(); }
    },polls<6?3000:10000);
  };
  signal.addEventListener('abort',stop,{once:true});
  schedule();
}
