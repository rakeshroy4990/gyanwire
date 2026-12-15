/**
 * Lifestyle story bands for monthly dividend cash.
 * Each band splits the whole month by weight so every rupee is spoken for.
 * Illustrative India-urban feel only — not a budget, not advice.
 */
export const DIVIDEND_LIFESTYLE_BANDS = [
  {
    max: 1_500,
    tagline: 'Seed money',
    headline: (cash) => `${cash} a month is already a spark.`,
    parts: [
      { id: 'seed', label: 'a seed stash for small top-ups and treats', weight: 1 },
    ],
  },
  {
    max: 8_000,
    tagline: 'Lights stay on',
    headline: (cash) => `${cash} a month quietly runs a slice of the house.`,
    parts: [
      { id: 'electricity', label: 'electricity bill', weight: 0.18 },
      { id: 'mobile', label: 'phone + data', weight: 0.1 },
      { id: 'streaming', label: 'OTT stack', weight: 0.1 },
      { id: 'grocery', label: 'a solid grocery run', weight: 0.42 },
      { id: 'joy', label: 'chai, tips, and one small treat', weight: 0.2 },
    ],
  },
  {
    max: 25_000,
    tagline: 'Kitchen territory',
    headline: (cash) => `${cash} a month covers the rhythm of ordinary India life.`,
    parts: [
      { id: 'electricity', label: 'electricity bill', weight: 0.08 },
      { id: 'mobile', label: 'phone + data', weight: 0.05 },
      { id: 'grocery', label: 'groceries for the home', weight: 0.32 },
      { id: 'petrol', label: 'fuel for the month', weight: 0.18 },
      { id: 'dinner', label: 'a family dinner out', weight: 0.12 },
      { id: 'help', label: 'a hand with the house', weight: 0.15 },
      { id: 'joy', label: 'weekend float and little joys', weight: 0.1 },
    ],
  },
  {
    max: 75_000,
    tagline: 'Rent-adjacent',
    headline: (cash) => `${cash} a month starts to feel like real breathing room.`,
    parts: [
      { id: 'rent', label: 'a serious slice of city rent', weight: 0.28 },
      { id: 'grocery', label: 'groceries for the home', weight: 0.16 },
      { id: 'school', label: 'school and learning', weight: 0.14 },
      { id: 'petrol', label: 'fuel and city moves', weight: 0.1 },
      { id: 'help', label: 'help that keeps the house running', weight: 0.1 },
      { id: 'trip', label: 'a short getaway fund', weight: 0.12 },
      { id: 'nest', label: 'a quiet nest-egg add', weight: 0.1 },
    ],
  },
  {
    max: Number.POSITIVE_INFINITY,
    tagline: 'Serious freedom cash',
    headline: (cash) => `${cash} a month is bold passive power from the book.`,
    parts: [
      { id: 'emi', label: 'home or car EMI muscle', weight: 0.26 },
      { id: 'rent', label: 'a full city-rent month', weight: 0.16 },
      { id: 'trip', label: 'family travel fund', weight: 0.14 },
      { id: 'school', label: 'school, courses, and learning', weight: 0.1 },
      { id: 'nest', label: 'long-game nest egg', weight: 0.16 },
      { id: 'life', label: 'everyday life still covered', weight: 0.1 },
      { id: 'flex', label: 'a bold month-end flex fund', weight: 0.08 },
    ],
  },
];

function rupeeLabel(value) {
  const body = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(value));
  return `₹${body}`;
}

function sentenceCase(text) {
  const body = String(text || '').trim();
  if (!body) return '';
  return body.charAt(0).toUpperCase() + body.slice(1);
}

function joinLabels(labels) {
  if (!labels.length) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

function pickBand(monthly) {
  return DIVIDEND_LIFESTYLE_BANDS.find((band) => monthly <= band.max) || DIVIDEND_LIFESTYLE_BANDS.at(-1);
}

/**
 * Split `total` across weighted parts so the integer amounts sum exactly.
 * Largest-remainder method keeps every rupee on the table.
 */
export function allocateExact(total, parts) {
  const list = (parts || []).filter((part) => part && Number(part.weight) > 0);
  if (!list.length || !(total > 0)) return [];
  const weightSum = list.reduce((sum, part) => sum + Number(part.weight), 0);
  if (!(weightSum > 0)) return [];

  const rows = list.map((part) => {
    const exact = (total * Number(part.weight)) / weightSum;
    const amount = Math.floor(exact);
    return {
      id: part.id,
      label: part.label,
      weight: Number(part.weight),
      exact,
      amount,
    };
  });

  let left = total - rows.reduce((sum, row) => sum + row.amount, 0);
  const order = [...rows].sort((a, b) => (b.exact - b.amount) - (a.exact - a.amount) || a.id.localeCompare(b.id));
  for (let i = 0; left > 0 && order.length; i += 1, left -= 1) {
    order[i % order.length].amount += 1;
  }

  return rows
    .filter((row) => row.amount > 0)
    .map(({ id, label, amount }) => ({ id, label, amount }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
}

/**
 * Turn a monthly dividend into a short “what this cash could cover” story.
 * Every rupee is assigned — leftover is never left on the table.
 */
export function dividendLifestyleCover(monthly) {
  const cash = Number(monthly);
  if (!Number.isFinite(cash) || !(cash > 0)) return null;

  const rounded = Math.round(cash);
  if (!(rounded > 0)) return null;

  const band = pickBand(rounded);
  const covered = allocateExact(rounded, band.parts);
  if (!covered.length) return null;

  const labels = covered.map((row) => row.label);
  return {
    monthly: rounded,
    covered,
    leftover: 0,
    recharges: 0,
    tagline: band.tagline,
    headline: band.headline(rupeeLabel(rounded)),
    line: `${sentenceCase(joinLabels(labels))}.`,
  };
}
