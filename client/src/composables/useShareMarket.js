import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useKiteMcp } from './useKiteMcp.js';
import { useTickertapeMcp } from './useTickertapeMcp.js';
import { marketProfile } from '../utils/marketProfile.js';

export function useShareMarket() {
  const route = useRoute();
  const profile = computed(() => marketProfile(route.name));
  const kite = useKiteMcp();
  const tape = useTickertapeMcp();

  function source() {
    return profile.value.id === 'kite' ? kite : tape;
  }

  function read(key) {
    return computed(() => source()[key].value);
  }

  function call(name) {
    return (...args) => source()[name](...args);
  }

  return {
    profile,
    connected: read('connected'),
    saved: read('saved'),
    savedAt: read('savedAt'),
    error: read('error'),
    connectError: read('connectError'),
    notice: read('notice'),
    needsReconnect: read('needsReconnect'),
    loading: read('loading'),
    ready: read('ready'),
    busy: read('busy'),
    model: read('model'),
    results: read('results'),
    dismissConnectError: call('dismissConnectError'),
    load: call('load'),
    connect: call('connect'),
    refresh: call('refresh'),
    disconnect: call('disconnect'),
  };
}
