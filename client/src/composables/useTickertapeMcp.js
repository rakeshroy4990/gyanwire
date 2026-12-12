import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useAuth } from './useAuth.js';
import { openLoginPopup } from '../services/auth.service.js';
import {
  connectTickertape,
  disconnectTickertape,
  fetchTickertapeSaved,
  fetchTickertapeStatus,
  refreshTickertapeData,
} from '../services/tickertape.service.js';
import { readTickertape, safeTickertapeAuthorizeUrl, tickertapeNotice } from '../utils/mcpView.js';
import { shouldReconnectAfterRefresh } from './usePortfolioInsights.js';

const connected = ref(false);
const server = ref('https://mcp.tickertape.in/mcp');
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

export function useTickertapeMcp() {
  const route = useRoute();
  const { isAuthenticated } = useAuth();
  const model = computed(() => readTickertape(results.value));

  function queryError() {
    if (route.query.error === 'denied') return 'Tickertape did not connect.';
    if (route.query.error === 'failed') return 'Tickertape could not finish connecting.';
    return '';
  }

  async function load() {
    loading.value = true;
    error.value = queryError();
    try {
      const status = await fetchTickertapeStatus();
      connected.value = Boolean(status?.connected);
      server.value = status?.server || server.value;
      scope.value = status?.scope || '';
      if (connected.value) {
        applySaved(await fetchTickertapeSaved());
      } else {
        saved.value = false;
        savedAt.value = '';
        notice.value = '';
        needsReconnect.value = false;
      }
    } catch (err) {
      notice.value = '';
      needsReconnect.value = false;
      const message = tickertapeNotice(err.message);
      error.value = message && message !== 'Failed to fetch'
        ? message
        : 'Could not check whether Tickertape is connected.';
    } finally {
      loading.value = false;
      ready.value = true;
    }
  }

  async function connect() {
    if (!isAuthenticated.value) {
      openLoginPopup('Sign in to connect Tickertape.', { name: 'tickertape-mcp' });
      return;
    }
    busy.value = true;
    connectError.value = '';
    try {
      const data = await connectTickertape();
      const url = safeTickertapeAuthorizeUrl(data?.authorizeUrl);
      if (!url) {
        connectError.value = 'Tickertape returned an unexpected address.';
        return;
      }
      window.location.assign(url);
    } catch (err) {
      connectError.value = tickertapeNotice(err.message) || 'Tickertape blocked the connection. You can try again from this page.';
    } finally {
      busy.value = false;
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
    if (!connected.value) {
      await connect();
      return;
    }
    busy.value = true;
    error.value = '';
    let reconnect = false;
    try {
      const data = await refreshTickertapeData();
      applySaved(data);
      reconnect = shouldReconnectAfterRefresh(data);
    } catch (err) {
      notice.value = '';
      error.value = tickertapeNotice(err.message) || 'Could not refresh the saved Tickertape data.';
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
      await disconnectTickertape();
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
