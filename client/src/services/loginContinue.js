/** Where a signed-out click should land after sign-in. In memory for this tab only. */
let pending = null;
/** Stays set until the click has navigated, so login cannot reload the feed first. */
let pausingFeed = false;

export function setLoginContinue(next) {
  pending = next ?? null;
  pausingFeed = pending != null;
}

export function hasLoginContinue() {
  return pending != null;
}

export function feedPausedForLogin() {
  return pausingFeed;
}

export function clearLoginContinue() {
  pending = null;
  pausingFeed = false;
}

const MCP_PAGE = '/share-market/mcp';

/** A sign-in on the Tickertape pages reloads that page so holdings load for this session. */
export function reloadMcpPageAfterLogin(signedIn, wasSignedIn, location = globalThis.location) {
  if (!signedIn || wasSignedIn || !location) return false;
  const path = String(location.pathname || '');
  if (path !== MCP_PAGE && !path.startsWith(`${MCP_PAGE}/`)) return false;
  location.reload();
  return true;
}

/**
 * Run the stored click once. A route location is pushed; a function is called.
 */
export async function resumeLoginContinue(router) {
  const next = pending;
  pending = null;
  if (next == null) return false;
  try {
    if (typeof next === 'function') await next();
    else if (router) await router.push(next);
    return true;
  } finally {
    pausingFeed = false;
  }
}
