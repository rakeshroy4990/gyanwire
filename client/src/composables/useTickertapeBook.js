import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { marketProfile } from '../utils/marketProfile.js';
import { tickertapeBook, withBook } from '../utils/tickertapeBook.js';

export function useTickertapeBook() {
  const route = useRoute();
  const router = useRouter();
  const book = computed(() => tickertapeBook(route.query, route.name));

  function location(to) {
    return withBook(to, book.value);
  }

  function select(next) {
    const bookName = next === 'funds' ? 'funds' : 'shares';
    if (book.value === bookName) return;
    const profile = marketProfile(route.name);
    const leavingAnalyst = route.name === profile.routes.analyst && bookName === 'funds';
    const leavingHistoryShare = route.name === profile.routes.historyShare && bookName === 'funds';
    const query = { ...route.query };
    if (bookName === 'funds') query.book = 'funds';
    else delete query.book;
    const name = leavingAnalyst
      ? profile.routes.holdings
      : leavingHistoryShare
        ? profile.routes.history
        : route.name;
    return router.push({
      name,
      params: leavingAnalyst || leavingHistoryShare ? {} : route.params,
      query,
    });
  }

  return { book, location, select };
}
