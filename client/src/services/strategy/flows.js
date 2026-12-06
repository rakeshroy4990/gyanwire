export function flowRead(ownership) {
  if (!ownership) return null;
  const hasChange = ['promoterQoq', 'fiiQoq', 'diiQoq', 'pledge'].some((key) => ownership[key] != null);
  if (!hasChange) return null;
  let score = 0;
  if (ownership.promoterQoq != null) score += Math.sign(ownership.promoterQoq);
  if (ownership.fiiQoq != null) score += Math.sign(ownership.fiiQoq) * 0.5;
  if (ownership.diiQoq != null) score += Math.sign(ownership.diiQoq) * 0.5;
  const pledgeJump = ownership.pledge != null
    && ownership.pledgePrev != null
    && ownership.pledge - ownership.pledgePrev >= 0.02;
  const bothSelling = ownership.fiiSellingTwoQuarters === true && ownership.diiSellingTwoQuarters === true;
  const pledgeHigh = ownership.pledge != null && ownership.pledge > 0.10;
  return {
    score,
    flag: Boolean(pledgeJump || bothSelling || pledgeHigh),
    pledgeJump,
    bothSelling,
  };
}
