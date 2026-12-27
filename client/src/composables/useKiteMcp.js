import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useAuth } from './useAuth.js';
import { openLoginPopup } from '../services/auth.service.js';
import {
  connectKite,
  disconnectKite,
  fetchKiteSaved,
  fetchKiteStatus,
} from '../services/kite.service.js';
import { kiteAccount, kiteNotice, kiteReturn, openKiteSignIn, safeKiteAuthorizeUrl } from '../utils/kiteView.js';
import { shouldReconnectAfterRefresh } from './usePortfolioInsights.js';

const connected = ref(false);
const server = ref('https://mcp.kite.trade/mcp');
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
let cancelSignIn = null;
/** Only the newest load may write state, so an older reply cannot undo a newer one. */
let loadSeq = 0;

export function useKiteMcp() {
  const route = useRoute();
  const { isAuthenticated, userId } = useAuth();
  const scopedResults = computed(() =>
    userId.value && resultsOwner.value === userId.value ? results.value : [],
  );
  const model = computed(() => kiteAccount(scopedResults.value));

  function queryError() {
    if (route.query.error === 'denied') return 'Kite did not connect.';
    if (route.query.error === 'failed') return 'Kite could not finish connecting.';
    return '';
  }

  async function load({ quiet = false } = {}) {
    const seq = ++loadSeq;
    const owner = userId.value;
    if (resultsOwner.value !== owner) {
      results.value = [];
      resultsOwner.value = '';
    }
    const isCurrent = () => seq === loadSeq && owner === userId.value;
    if (!quiet) loading.value = true;
    error.value = queryError();
    try {
      const status = await fetchKiteStatus();
      if (!isCurrent()) return;
      connected.value = Boolean(status?.connected);
      server.value = status?.server || server.value;
      scope.value = status?.scope || '';
      if (connected.value) {
        const data = await fetchKiteSaved();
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
      const message = kiteNotice(err.message);
      error.value = message && message !== 'Failed to fetch'
        ? message
        : 'Could not check whether Kite is connected.';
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
      openLoginPopup('Sign in to connect Kite.', { name: 'kite-mcp' });
      return;
    }
    const alreadyConnected = connected.value;
    busy.value = true;
    connectError.value = '';
    try {
      const data = await connectKite();
      const url = safeKiteAuthorizeUrl(data?.authorizeUrl);
      if (!url) {
        connectError.value = 'Kite returned an unexpected address.';
        busy.value = false;
        return;
      }
      const opened = openKiteSignIn(url, (href, name, features) => window.open(href, name, features));
      if (!opened.ok) {
        connectError.value = opened.message;
        busy.value = false;
        return;
      }
      watchSignIn(opened.popup, alreadyConnected);
    } catch (err) {
      connectError.value = kiteNotice(err.message) || 'Kite blocked the connection. You can try again from this page.';
      busy.value = false;
    }
  }

  function watchSignIn(popup, alreadyConnected) {
    if (cancelSignIn) cancelSignIn();
    let settled = false;
    let closedAt = 0;
    function finish(message) {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      window.clearInterval(timer);
      cancelSignIn = null;
      busy.value = false;
      const reload = () => load(alreadyConnected ? { quiet: true } : undefined);
      if (message) {
        if (alreadyConnected && message === 'Kite sign-in was closed before it finished.') {
          reload();
          return;
        }
        connectError.value = message;
        return;
      }
      reload();
    }
    function onMessage(event) {
      const result = kiteReturn(event.data, event.origin, window.location.origin);
      if (!result) return;
      try {
        popup.close();
      } catch {
        // The Kite window may already have closed itself.
      }
      finish(result.error || '');
    }
    window.addEventListener('message', onMessage);
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      if (!closedAt) closedAt = Date.now();
      if (Date.now() - closedAt < 1500) return;
      finish('Kite sign-in was closed before it finished.');
    }, 200);
    cancelSignIn = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      window.clearInterval(timer);
    };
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
      ? (data.notice || 'Kite blocked this refresh. The last saved copy is unchanged. Connect again to download a new copy.')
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
      await disconnectKite();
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
      error.value = err.message || 'Could not disconnect Kite.';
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
