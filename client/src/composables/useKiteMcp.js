import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useAuth } from './useAuth.js';
import { openLoginPopup } from '../services/auth.service.js';
import {
  connectKite,
  disconnectKite,
  fetchKiteSaved,
  fetchKiteStatus,
  refreshKiteData,
} from '../services/kite.service.js';
import { kiteAccount, kiteNotice, kiteReturn, openKiteSignIn, safeKiteAuthorizeUrl } from '../utils/kiteView.js';
import { shouldReconnectAfterRefresh } from './usePortfolioInsights.js';

const connected = ref(false);
const server = ref('https://mcp.kite.trade/mcp');
const scope = ref('');
const results = ref([]);
const saved = ref(false);
const savedAt = ref('');
const error = ref('');
const connectError = ref('');
const notice = ref('');
const needsReconnect = ref(false);
const loading = ref(false);
const busy = ref(false);
const ready = ref(false);
let cancelSignIn = null;

export function useKiteMcp() {
  const route = useRoute();
  const { isAuthenticated } = useAuth();
  const model = computed(() => kiteAccount(results.value));

  function queryError() {
    if (route.query.error === 'denied') return 'Kite did not connect.';
    if (route.query.error === 'failed') return 'Kite could not finish connecting.';
    return '';
  }

  async function load() {
    loading.value = true;
    error.value = queryError();
    try {
      const status = await fetchKiteStatus();
      connected.value = Boolean(status?.connected);
      server.value = status?.server || server.value;
      scope.value = status?.scope || '';
      if (connected.value) {
        applySaved(await fetchKiteSaved());
      } else {
        saved.value = false;
        savedAt.value = '';
        results.value = [];
        notice.value = '';
        needsReconnect.value = false;
      }
    } catch (err) {
      notice.value = '';
      needsReconnect.value = false;
      const message = kiteNotice(err.message);
      error.value = message && message !== 'Failed to fetch'
        ? message
        : 'Could not check whether Kite is connected.';
    } finally {
      loading.value = false;
      ready.value = true;
    }
  }

  async function connect() {
    if (!isAuthenticated.value) {
      openLoginPopup('Sign in to connect Kite.', { name: 'kite-mcp' });
      return;
    }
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
      watchSignIn(opened.popup);
    } catch (err) {
      connectError.value = kiteNotice(err.message) || 'Kite blocked the connection. You can try again from this page.';
      busy.value = false;
    }
  }

  function watchSignIn(popup) {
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
      if (message) {
        connectError.value = message;
        return;
      }
      load();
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
    if (!connected.value) {
      await connect();
      return;
    }
    busy.value = true;
    error.value = '';
    let reconnect = false;
    try {
      const data = await refreshKiteData();
      applySaved(data);
      reconnect = shouldReconnectAfterRefresh(data);
    } catch (err) {
      notice.value = '';
      error.value = kiteNotice(err.message) || 'Could not refresh the saved Kite data.';
      needsReconnect.value = shouldReconnectAfterRefresh(null, err.code);
      reconnect = needsReconnect.value;
    } finally {
      busy.value = false;
    }
    if (reconnect) await connect();
  }

  async function disconnect() {
    busy.value = true;
    error.value = '';
    try {
      await disconnectKite();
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
    results,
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
