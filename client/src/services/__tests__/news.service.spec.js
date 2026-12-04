import { afterEach, expect, it, vi } from 'vitest';
import {
  fetchDefaultNews,
  fetchIndustryNews,
  fetchIndustryNewsChunks,
  fetchMustKnow,
  INDUSTRY_WINDOWS,
  WARMING_RETRY_MS,
} from '../news.service.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function jsonResponse(data) {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function ndjsonResponse(lines) {
  return new Response(`${lines.join('\n')}\n`, {
    status: 200,
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
}

it('loads industry findings in one request for the selected window', async () => {
  const urls = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    urls.push(String(url));
    return jsonResponse({
      results: [{ title: 'Week launch', url: 'https://a.example/7' }],
      freshness: 'last 7 days',
      windowDays: 7,
      total: 1,
      returned: 1,
      page: 1,
      label: 'AI products',
    });
  }));

  const chunks = [];
  const data = await fetchIndustryNewsChunks({
    industry: 'AI',
    onChunk: async (chunk, windowDays) => {
      chunks.push({ windowDays, title: chunk.results[0].title, freshness: chunk.freshness });
    },
  });

  expect(INDUSTRY_WINDOWS).toEqual([1, 7, 30]);
  expect(urls).toHaveLength(1);
  expect(urls[0]).toContain('window=7d');
  expect(chunks).toEqual([
    { windowDays: 7, title: 'Week launch', freshness: 'last 7 days' },
  ]);
  expect(data.windowDays).toBe(7);
});

it('paints the first streamed item before the response finishes', async () => {
  const painted = [];
  vi.stubGlobal('fetch', vi.fn(async () => ndjsonResponse([
    JSON.stringify({ type: 'open', engine: 'gyanwire' }),
    JSON.stringify({
      type: 'meta',
      success: true,
      freshness: 'fresh',
      windowDays: 1,
      paintFirst: 1,
      results: [
        { title: 'Today launch', url: 'https://a.example/1' },
        { title: 'Week launch', url: 'https://a.example/7' },
      ],
    }),
    JSON.stringify({ type: 'item', item: { title: 'Today launch', url: 'https://a.example/1' } }),
    JSON.stringify({ type: 'item', item: { title: 'Week launch', url: 'https://a.example/7' } }),
    JSON.stringify({ type: 'done', success: true, returned: 2 }),
  ])));

  const data = await fetchIndustryNewsChunks({
    industry: 'AI',
    onItem: async (item) => {
      painted.push(item.title);
    },
  });

  expect(painted[0]).toBe('Today launch');
  expect(painted).toEqual(['Today launch', 'Week launch']);
  expect(data.freshness).toBe('fresh');
  expect(data.returned).toBe(2);
});

it('retries once when the first response is warming_up with no rows', async () => {
  vi.useFakeTimers();
  const urls = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    urls.push(String(url));
    if (urls.length === 1) {
      return jsonResponse({
        results: [],
        freshness: 'warming_up',
        windowDays: 30,
        returned: 0,
        page: 1,
      });
    }
    return jsonResponse({
      results: [{ title: 'Late launch', url: 'https://a.example/late' }],
      freshness: 'fresh',
      windowDays: 1,
      returned: 1,
      page: 1,
    });
  }));

  const pending = fetchIndustryNewsChunks({ industry: 'AI' });
  await vi.advanceTimersByTimeAsync(WARMING_RETRY_MS);
  const data = await pending;

  expect(urls).toHaveLength(2);
  expect(urls.every((url) => url.includes('window=7d'))).toBe(true);
  expect(data.results[0].title).toBe('Late launch');
  expect(data.freshness).toBe('fresh');
});

it('settles empty after warming_up retry still has no rows', async () => {
  vi.useFakeTimers();
  const urls = [];
  const chunks = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    urls.push(String(url));
    return jsonResponse({
      results: [],
      freshness: 'warming_up',
      windowDays: 7,
      returned: 0,
      page: 1,
      message: 'No business-relevant news from pack sources yet.',
    });
  }));

  const pending = fetchIndustryNewsChunks({
    industry: 'AI',
    sub: 'Anthropic',
    onChunk: async (chunk) => {
      chunks.push(chunk.freshness);
    },
  });
  await vi.advanceTimersByTimeAsync(WARMING_RETRY_MS);
  const data = await pending;

  expect(urls).toHaveLength(2);
  expect(urls.every((url) => url.includes('sub=Anthropic'))).toBe(true);
  expect(chunks).toEqual(['warming_up', 'last 7 days']);
  expect(data.freshness).toBe('last 7 days');
  expect(data.results).toEqual([]);
  expect(data.message).toContain('No business-relevant news');
});

it('sends sort and filters on industry and default browse', async () => {
  const urls = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    urls.push(String(url));
    return jsonResponse({ results: [{ title: 'A' }], freshness: 'last 7 days', windowDays: 7 });
  }));
  const browse = {
    sort: 'popular',
    signals: ['funding', 'launch', 'bogus'],
    windowDays: 7,
    businessOnly: true,
    minImpact: 40,
  };

  await fetchIndustryNewsChunks({ industry: 'AI', page: 2, browse });
  await fetchDefaultNews({ browse: { sort: 'business' } });

  const industry = new URL(urls[0], 'http://x');
  expect(industry.searchParams.get('sort')).toBe('popular');
  expect(industry.searchParams.get('signal')).toBe('funding,launch');
  expect(industry.searchParams.get('window')).toBe('7d');
  expect(industry.searchParams.get('businessOnly')).toBe('true');
  expect(industry.searchParams.get('minImpact')).toBe('40');

  const defaults = new URL(urls[1], 'http://x');
  expect(defaults.searchParams.get('sort')).toBe('business');
  expect(defaults.searchParams.get('window')).toBe('7d');
  expect(defaults.searchParams.has('signal')).toBe(false);
  expect(defaults.searchParams.has('businessOnly')).toBe(false);
});

it('replaces a 14 day window with 30 days', async () => {
  const urls = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    urls.push(String(url));
    return jsonResponse({ results: [{ title: 'A' }] });
  }));
  await fetchIndustryNews({ industry: 'Share Market', limit: 40, page: 1, windowDays: 14 });
  const url = new URL(urls[0], 'http://x');
  expect(url.pathname).toBe('/api/news/Share%20Market');
  expect(url.searchParams.get('window')).toBe('30d');
  expect(url.searchParams.get('limit')).toBe('40');
});

it('defaults browse to the top sort and a 7 day window', async () => {
  const urls = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    urls.push(String(url));
    return jsonResponse({ results: [{ title: 'A' }], freshness: 'fresh' });
  }));
  await fetchIndustryNewsChunks({ industry: 'AI', browse: { sort: 'loudest', windowDays: 14 } });
  const url = new URL(urls[0], 'http://x');
  expect(url.searchParams.get('sort')).toBe('top');
  expect(url.searchParams.get('window')).toBe('7d');
});

it('loads must-know news with a 7 day default window', async () => {
  const urls = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    urls.push(String(url));
    return jsonResponse({ hero: { title: 'Big' }, sections: [{ category: 'AI', items: [] }] });
  }));
  const data = await fetchMustKnow({ categories: ['AI', 'Medical'], browse: { sort: 'top' } });
  const url = new URL(urls[0], 'http://x');
  expect(url.pathname).toBe('/api/news/must-know');
  expect(url.searchParams.get('window')).toBe('7d');
  expect(url.searchParams.get('categories')).toBe('AI,Medical');
  expect(url.searchParams.get('perCategory')).toBe('3');
  expect(data.hero.title).toBe('Big');
});

it('throws the server message when must-know fails', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(
    JSON.stringify({ success: false, message: 'Unknown category: Nope.', errorCode: 'UNKNOWN_CATEGORY' }),
    { status: 400, headers: { 'Content-Type': 'application/json' } },
  )));
  await expect(fetchMustKnow({ categories: ['Nope'] })).rejects.toMatchObject({
    message: 'Unknown category: Nope.',
    code: 'UNKNOWN_CATEGORY',
  });
});
