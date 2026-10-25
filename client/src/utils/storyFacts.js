/** Up to three facts already on the story. Does not invent lines. */
export function storyFacts(source = {}) {
  const facts = [];
  const push = (text) => {
    const line = String(text || '').replace(/\s+/g, ' ').trim();
    if (line.length < 24) return;
    if (facts.some((fact) => fact.toLowerCase() === line.toLowerCase())) return;
    facts.push(line);
  };
  push(source.whyIdea);
  const parts = String(source.description || '').split(/(?<=[.!?])\s+/);
  for (const part of parts) {
    if (facts.length >= 3) break;
    push(part);
  }
  if (!facts.length) push(source.title);
  return facts.slice(0, 3);
}

export function sourceHost(url, sourceName) {
  const name = String(sourceName || '').trim();
  if (name) return name;
  try {
    return new URL(String(url || '')).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
