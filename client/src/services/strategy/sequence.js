/** Sells before buys. Does not change any playbook's call. */
export function sequenceActions(playbooks) {
  const rows = playbooks || [];
  const sells = rows.filter((row) => row.call === 'TRIM' || row.call === 'EXIT');
  const buys = rows.filter((row) => row.call === 'ADD');
  if (sells.length + buys.length < 2) return null;
  if (!sells.length || !buys.length) {
    if (sells.length < 2 && buys.length < 2) return null;
  }
  const proceeds = sells.reduce((sum, row) => sum + stepValue(row, 'SELL'), 0);
  return {
    sells: sells.map((row) => ({ symbol: row.symbol, call: row.call, value: stepValue(row, 'SELL') })),
    buys: buys.map((row) => ({ symbol: row.symbol, call: row.call, value: stepValue(row, 'BUY') })),
    proceeds,
    note: sells.length && buys.length
      ? `Consider the trims first. Their combined value is about ₹${Math.round(proceeds).toLocaleString('en-IN')}, which can fund the adds.`
      : 'These holdings share a call. Review them in the order shown.',
  };
}

function stepValue(playbook, action) {
  return (playbook.steps || [])
    .filter((step) => step.action === action)
    .reduce((sum, step) => sum + (step.approxValue || 0), 0);
}
