/** Segments of MCP servers. Add a segment here when a new group of servers ships. */
export const mcpSegments = [
  {
    id: 'share-market',
    title: 'Share Market',
    blurb: 'Connect a broker MCP so portfolio views, concentration, and learning steps use your real holdings—not a generic demo book.',
    servers: [
      {
        id: 'tickertape',
        title: 'Tickertape',
        hint: 'Holdings, news, and what to learn next',
        why: 'Gyanwire can only tailor share-market insights to you after it can read the book you already track in Tickertape.',
        gains: 'Live shares and mutual funds, concentration and sector gaps, holding-linked news, and learning steps grounded in what you own.',
        route: 'tickertape-mcp',
      },
      {
        id: 'kite',
        title: 'Kite',
        hint: 'Holdings, positions, margins, and mutual funds',
        why: 'Zerodha users need positions and margins alongside holdings—Kite is the MCP that unlocks that full trading book.',
        gains: 'Holdings, open positions, equity margins, and mutual funds in one workspace, with the same insight and reconnect flows as Tickertape.',
        route: 'kite-mcp',
      },
    ],
  },
];
