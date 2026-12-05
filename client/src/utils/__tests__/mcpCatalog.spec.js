import { describe, expect, it } from 'vitest';
import { mcpSegments } from '../mcpCatalog.js';

describe('mcpSegments', () => {
  it('lists Share Market brokers as their own segment', () => {
    const share = mcpSegments.find((segment) => segment.id === 'share-market');
    expect(share?.title).toBe('Share Market');
    expect(share?.servers.map((server) => server.route)).toEqual([
      'tickertape-mcp',
      'kite-mcp',
    ]);
    expect(mcpSegments.map((segment) => segment.id)).toEqual(['share-market']);
  });
});
