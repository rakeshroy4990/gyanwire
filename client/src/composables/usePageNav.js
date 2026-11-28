import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from './useAuth.js';
import { useUiStore } from '../stores/ui.store.js';
import { previousLocation, samePage } from '../utils/pageTrail.js';

/** Home and the previous in-app page. Shared by the header and page Back buttons. */
export function usePageNav() {
  const router = useRouter();
  const ui = useUiStore();
  const { isAuthenticated } = useAuth();

  const homeTo = computed(() => (
    isAuthenticated.value ? { name: 'research' } : { name: 'home' }
  ));

  async function goHome() {
    if (isAuthenticated.value) {
      ui.requestHome();
      if (router.currentRoute.value.name !== 'research') {
        await router.push({ name: 'research' });
      }
    } else if (router.currentRoute.value.name !== 'home') {
      await router.push({ name: 'home' });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function goPrevious() {
    const prev = previousLocation();
    if (prev && !samePage(router.currentRoute.value, prev)) {
      try {
        await router.push(prev);
        return;
      } catch {
        if (samePage(router.currentRoute.value, prev)) return;
      }
    }
    await goHome();
  }

  return { homeTo, goHome, goPrevious };
}
