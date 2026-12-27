import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useAuth } from './useAuth.js';
import { openLoginPopup } from '../services/auth.service.js';
import {
  connectTickertape,
  disconnectTickertape,
  fetchTickertapeSaved,
  fetchTickertapeStatus,
} from '../services/tickertape.service.js';
import { readTickertape, safeTickertapeAuthorizeUrl, tickertapeNotice } from '../utils/mcpView.js';
import { shouldReconnectAfterRefresh } from './usePortfolioInsights.js';

const connected = ref(false);
const server = ref('https://mcp.tickertape.in/mcp');
const scope = ref('');
const results = ref([]);
const resultsOwner = ref('');
const saved = ref(false);
const savedAt = ref('');
const error = ref('');
const connectError = ref('');
const notice = ref('');
const needsReconnect = ref(false);
const loading = ref(true);
const busy = ref(false);
const ready = ref(false);
/** Only the newest load may write state, so an older reply cannot undo a newer one. */
let loadSeq = 0;

export function useTickertapeMcp() {
  const route = useRoute();
  const { isAuthenticated, userId } = useAuth();
  const scopedResults = computed(() =>
    userId.value && resultsOwner.value === userId.value ? results.value : [],
  );
  const model = computed(() => readTickertape(scopedResults.value));

  function queryError() {
    if (route.query.error === 'denied') return 'Tickertape did not connect.';
    if (route.query.error === 'failed') return 'Tickertape could not finish connecting.';
    return '';
  }

  async function load() {
    const seq = ++loadSeq;
    const owner = userId.value;
    if (resultsOwner.value !== owner) {
      results.value = [];
      resultsOwner.value = '';
    }
    const isCurrent = () => seq === loadSeq && owner === userId.value;
    loading.value = true;
    error.value = queryError();
    try {
      const status = await fetchTickertapeStatus();
      if (!isCurrent()) return;
      connected.value = Boolean(status?.connected);
      server.value = status?.server || server.value;
      scope.value = status?.scope || '';
      if (connected.value) {
        const data = await fetchTickertapeSaved();
        if (!isCurrent()) return;
        if (owner) {
          resultsOwner.value = owner;
          applySaved(data);
        }
      } else {
        saved.value = false;
        savedAt.value = '';
        results.value = [];
        notice.value = '';
        needsReconnect.value = false;
      }
    } catch (err) {
      if (!isCurrent()) return;
      notice.value = '';
      needsReconnect.value = false;
      const message = tickertapeNotice(err.message);
      error.value = message && message !== 'Failed to fetch'
        ? message
        : 'Could not check whether Tickertape is connected.';
    } finally {
      if (isCurrent()) {
        loading.value = false;
        ready.value = true;
      }
    }
  }

  async function connect() {
    if (busy.value) return;
    if (!isAuthenticated.value) {
      openLoginPopup('Sign in to connect Tickertape.', { name: 'tickertape-mcp' });
      return;
    }
    busy.value = true;
    connectError.value = '';
    let navigating = false;
    try {
      const data = await connectTickertape();
      const url = safeTickertapeAuthorizeUrl(data?.authorizeUrl);
      if (!url) {
        connectError.value = 'Tickertape returned an unexpected address.';
        return;
      }
      window.location.assign(url);
      navigating = true;
    } catch (err) {
      connectError.value = tickertapeNotice(err.message) || 'Tickertape blocked the connection. You can try again from this page.';
    } finally {
      if (!navigating) busy.value = false;
    }
  }

  function dismissConnectError() {
    connectError.value = '';
  }

  function applySaved(data) {
    server.value = data?.server || server.value;
    if (Array.isArray(data?.results)) results.value = data.results;
    saved.value = data?.saved !== false;
    savedAt.value = data?.savedAt || '';
    notice.value = data?.stale
      ? (data.notice || 'Tickertape blocked this refresh. Showing the last saved copy.')
      : '';
    needsReconnect.value = shouldReconnectAfterRefresh(data);
  }

  async function refresh() {
    await connect();
  }

  async function disconnect() {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    try {
      await disconnectTickertape();
      loadSeq += 1;
      loading.value = false;
      ready.value = true;
      connected.value = false;
      results.value = [];
      saved.value = false;
      savedAt.value = '';
      notice.value = '';
      needsReconnect.value = false;
      scope.value = '';
    } catch (err) {
      error.value = err.message || 'Could not disconnect Tickertape.';
    } finally {
      busy.value = false;
    }
  }

  return {
    connected,
    server,
    scope,
    results: scopedResults,
    saved,
    savedAt,
    model,
    error,
    connectError,
    dismissConnectError,
    notice,
    needsReconnect,
    loading,
    busy,
    ready,
    load,
    connect,
    refresh,
    disconnect,
  };
}
