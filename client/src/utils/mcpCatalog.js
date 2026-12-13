/** Segments of MCP servers. Add a segment here when a new group of servers ships. */
export const mcpSegments = [
  {
    id: 'share-market',
    title: 'Share Market',
    blurb: 'Connect a broker MCP so portfolio views, concentration, and learning steps use your real holdings—not a demo book.',
    servers: [
      {
        id: 'tickertape',
        title: 'Tickertape',
        hint: 'Holdings, news, and what to learn next',
        why: 'Share-market views stay generic until Gyanwire can read the holdings you already track in Tickertape.',
        gains: 'Live shares & mutual funds, concentration gaps, holding-linked news, and learning steps on what you own.',
        route: 'tickertape-mcp',
      },
      {
        id: 'kite',
        title: 'Kite',
        hint: 'Holdings, positions, margins, and mutual funds',
        why: 'Zerodha accounts need positions and margins with holdings—Kite opens that book inside Gyanwire.',
        gains: 'Holdings, open positions, equity margins, and mutual funds—plus concentration, news, and learning on your book.',
        route: 'kite-mcp',
      },
    ],
  },
];
