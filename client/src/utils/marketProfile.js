const TICKERTAPE = {
  id: 'tickertape',
  title: 'Tickertape',
  server: 'https://mcp.tickertape.in/mcp',
  approve: 'Approve market data and portfolio on Tickertape.',
  routes: {
    overview: 'tickertape-mcp',
    holdings: 'tickertape-holdings',
    analyst: 'tickertape-analyst',
    learn: 'tickertape-learn',
    news: 'tickertape-news',
    history: 'tickertape-history',
    historyShare: 'tickertape-history-share',
    deepAnalysis: 'tickertape-deep-analysis',
  },
};

const KITE = {
  id: 'kite',
  title: 'Kite',
  server: 'https://mcp.kite.trade/mcp',
  approve: 'Approve the connection in the Kite window. This page stays open.',
  routes: {
    overview: 'kite-mcp',
    holdings: 'kite-holdings',
    analyst: 'kite-analyst',
    learn: 'kite-learn',
    news: 'kite-news',
    history: 'kite-history',
    historyShare: 'kite-history-share',
    deepAnalysis: 'kite-deep-analysis',
  },
};

export function marketProfile(name) {
  return String(name || '').startsWith('kite') ? KITE : TICKERTAPE;
}
