/** Shares is the default book. Analyst pages stay on shares. */
export function tickertapeBook(query, routeName) {
  if (String(routeName || '').endsWith('-analyst')) return 'shares';
  return query?.book === 'funds' ? 'funds' : 'shares';
}

/** Keep the chosen book on links inside Tickertape. Shares omits the query. */
export function withBook(to, book) {
  const location = typeof to === 'string' ? { name: to } : { ...to };
  const query = { ...(location.query || {}) };
  if (book === 'funds') query.book = 'funds';
  else delete query.book;
  location.query = query;
  return location;
}
