/**
 * In-app pages the person can return to.
 * Browser history is not this list: a plan opened by URL, or a step query
 * on that plan, must not count as a previous page.
 */

import { ref } from 'vue';

const STORAGE_KEY = 'gw-page-trail';
const MAX = 20;

export const pageTrail = ref(readTrail());

function readTrail() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function commit(next) {
  pageTrail.value = next;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode and the test runner have no storage. The ref still updates.
  }
}

export function resetPageTrail() {
  commit([]);
}

function stableParams(params) {
  const entries = Object.entries(params || {}).filter(([, value]) => value != null && value !== '');
  entries.sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

/** Same screen. A new query, such as the selected plan step, is still this page. */
export function samePage(a, b) {
  if (!a?.name || !b?.name) return false;
  return a.name === b.name && stableParams(a.params) === stableParams(b.params);
}

function snapshot(route) {
  return {
    name: route.name,
    params: { ...(route.params || {}) },
    query: { ...(route.query || {}) },
  };
}

export function previousLocation() {
  return pageTrail.value[pageTrail.value.length - 1] || null;
}

export function recordNavigation(to, from) {
  if (!from?.name || !to?.name) return;
  if (samePage(to, from)) return;
  const next = pageTrail.value.slice();
  const top = next[next.length - 1];
  if (top && samePage(top, to)) {
    next.pop();
    commit(next);
    return;
  }
  if (!top || !samePage(top, from)) {
    next.push(snapshot(from));
    commit(next.length > MAX ? next.slice(-MAX) : next);
  }
}
