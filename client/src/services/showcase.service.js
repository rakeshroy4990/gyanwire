import { apiUrl } from './apiBase.js';

/** Real story, idea and first steps for the public landing. Cached on the server; no model call. */
export async function fetchShowcase(limit = 3) {
  const res = await fetch(apiUrl(`/api/public/showcase?limit=${limit}`), { credentials: 'omit' });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Showcase failed.');
    error.status = res.status;
    throw error;
  }
  return Array.isArray(payload.data?.items) ? payload.data.items : [];
}

/** Shown when the server has no recent ideas yet. Marked as an example in the UI. */
export const EXAMPLE_SHOWCASE = [
  {
    story: {
      title: 'Labs told to file calibration logs by 1 November',
      source: 'Health ministry notice',
      industry: 'Medical',
    },
    idea: {
      title: 'Calibration-log filing service for small labs',
      oneLiner: 'A done-for-you filing service for labs that will miss the date.',
      forWhom: 'Diagnostic lab owners',
      price: '₹6,000 per lab',
      whyNow: 'The deadline is weeks away and the notice is already published.',
      whyTheyPay: 'Missing the date can pause testing.',
      effort: 'days',
    },
    steps: [
      'Call 10 labs near you and ask if the form is done',
      'Turn the notice into a one-page checklist',
      'File for the first 2 paying labs',
    ],
  },
];

export function normalizeShowcase(items) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item?.story?.title && item?.idea?.title)
    .map((item) => ({
      story: {
        title: String(item.story.title),
        source: String(item.story.source || ''),
        industry: String(item.story.industry || ''),
      },
      idea: {
        title: String(item.idea.title),
        oneLiner: String(item.idea.oneLiner || ''),
        forWhom: String(item.idea.forWhom || ''),
        price: String(item.idea.price || ''),
        whyNow: String(item.idea.whyNow || ''),
        whyTheyPay: String(item.idea.whyTheyPay || ''),
        effort: String(item.idea.effort || ''),
      },
      steps: (Array.isArray(item.steps) ? item.steps : []).map(String).filter(Boolean).slice(0, 3),
    }));
}
