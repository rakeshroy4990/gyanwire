import { rememberIdeaSource } from './ideaSource.js';

/** Route for "Get an idea" on a news card. Stored items go to the news-ideas page. */
export async function ideaLocationFor(item, scopedIndustry) {
  const payload = {
    url: item.url || '',
    title: item.title || '',
    description: item.description || item.why || '',
    industry: scopedIndustry,
    ideaCount: item.ideaCount,
    signalType: item.signalType || '',
    whyIdea: item.whyIdea || '',
    source: item.source || '',
    newsId: item.id || '',
  };
  const src = await rememberIdeaSource(payload);
  if (!item.id) {
    return {
      name: 'idea',
      query: src ? { src } : {
        url: payload.url,
        title: payload.title,
        description: payload.description.slice(0, 1500),
        industry: scopedIndustry,
        ideaCount: item.ideaCount ? String(item.ideaCount) : '',
      },
    };
  }
  return {
    name: 'news-ideas',
    params: { id: item.id },
    query: {
      ...(src ? { src } : {}),
      ...(payload.title ? { title: payload.title } : {}),
      ...(payload.url ? { url: payload.url } : {}),
    },
  };
}
