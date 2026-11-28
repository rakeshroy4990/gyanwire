/** Daily quotas reset at 00:00 UTC on the server (UsageService). */
export function nextUsageReset(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export function resetLabel(now = new Date(), locale = undefined) {
  const reset = nextUsageReset(now);
  const hours = Math.max(0, Math.ceil((reset.getTime() - now.getTime()) / 3_600_000));
  const time = reset.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (hours <= 1) return `Resets within the hour, at ${time} your time`;
  return `Resets in about ${hours} hours, at ${time} your time`;
}
