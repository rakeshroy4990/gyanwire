/** Segments of MCP servers. Add a segment here when a new group of servers ships. */
export const mcpSegments = [
  {
    id: 'share-market',
    title: 'Share Market',
    servers: [
      {
        id: 'tickertape',
        title: 'Tickertape',
        hint: 'Holdings, news, and what to learn next',
        route: 'tickertape-mcp',
      },
      {
        id: 'kite',
        title: 'Kite',
        hint: 'Holdings, positions, margins, and mutual funds',
        route: 'kite-mcp',
      },
    ],
  },
];
