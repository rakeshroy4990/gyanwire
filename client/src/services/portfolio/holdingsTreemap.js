import { hierarchy, treemap } from 'd3-hierarchy';

/**
 * Outfit 600 advances in em, measured so a label can be cut to its tile
 * before it is painted. Unknown characters use a wide fallback.
 */
const EM = {
  A: 0.725, B: 0.641, C: 0.696, D: 0.757, E: 0.612, F: 0.588, G: 0.788, H: 0.731,
  I: 0.29, J: 0.523, K: 0.698, L: 0.566, M: 0.86, N: 0.737, O: 0.81, P: 0.626,
  Q: 0.83, R: 0.65, S: 0.579, T: 0.639, U: 0.706, V: 0.715, W: 1.002, X: 0.717,
  Y: 0.689, Z: 0.608,
  a: 0.588, b: 0.588, c: 0.492, d: 0.588, e: 0.541, f: 0.419, g: 0.579, h: 0.562,
  i: 0.248, j: 0.257, k: 0.528, l: 0.247, m: 0.867, n: 0.562, o: 0.569, p: 0.588,
  q: 0.588, r: 0.434, s: 0.444, t: 0.389, u: 0.528, v: 0.523, w: 0.769, x: 0.523,
  y: 0.526, z: 0.466,
  0: 0.67, 1: 0.377, 2: 0.563, 3: 0.56, 4: 0.614, 5: 0.563, 6: 0.578, 7: 0.535,
  8: 0.565, 9: 0.578,
  ' ': 0.205, '.': 0.305, ',': 0.28, "'": 0.246, '%': 0.681, '+': 0.565,
  '-': 0.462, '&': 0.68, '(': 0.304, ')': 0.304, '/': 0.393, '…': 0.815,
};
const FALLBACK_EM = 1;
const PAD_X = 8;

/** Designed sizes in the 800-wide viewBox. On a narrow map these rise so type stays 11px on screen. */
function typeSizes(scale) {
  const safe = Number(scale) > 0 ? Number(scale) : 1;
  const floor = 11 / safe;
  return [13, 12, 11].map((size) => Math.max(size, floor));
}

export function measureTileText(text, fontSize) {
  const size = Number(fontSize) || 0;
  let em = 0;
  for (const ch of String(text || '')) em += EM[ch] ?? FALLBACK_EM;
  return em * size;
}

function fitsHeight(height, size) {
  return height >= size + 16;
}

function ellipsize(text, inner, size) {
  for (let count = text.length - 1; count >= 3; count -= 1) {
    const candidate = `${text.slice(0, count)}…`;
    if (measureTileText(candidate, size) <= inner) return candidate;
  }
  return '';
}

/**
 * Label and percent that fit inside one tile. A full name wins at the
 * largest size that fits. A shortened name uses the size that keeps the
 * most letters, then the larger size. The percent is omitted whole rather
 * than cut. `title` is the full name for the hover tip.
 */
export function tileInk({ width, height, label, share, scale = 1 } = {}) {
  const name = String(label || '').trim();
  const pct = String(share || '').trim();
  const inner = Math.max(0, (Number(width) || 0) - PAD_X * 2);
  const h = Number(height) || 0;
  const sizes = typeSizes(scale);
  const safe = Number(scale) > 0 ? Number(scale) : 1;
  let chosen = { text: '', size: 0 };

  if (name && inner > 0) {
    for (const size of sizes) {
      if (!fitsHeight(h, size)) continue;
      if (measureTileText(name, size) <= inner) {
        chosen = { text: name, size };
        break;
      }
    }
    if (!chosen.text) {
      let shown = 0;
      for (const size of sizes) {
        if (!fitsHeight(h, size)) continue;
        const fitted = ellipsize(name, inner, size);
        if (!fitted) continue;
        const letters = fitted.length - 1;
        if (letters > shown) {
          chosen = { text: fitted, size };
          shown = letters;
        }
      }
    }
  }

  const labelDy = chosen.size ? Math.round(8 + chosen.size * 0.72) : 0;
  const shareSize = Math.max(12, 11 / safe);
  const shareDy = chosen.size ? labelDy + Math.round(shareSize + 4) : 0;
  const shareOk = Boolean(
    chosen.text
    && pct
    && h >= shareDy + 8
    && measureTileText(pct, shareSize) <= inner,
  );

  return {
    label: chosen.text,
    labelSize: chosen.size || sizes[0],
    labelDy,
    share: shareOk ? pct : '',
    shareSize,
    shareDy,
    title: [name, pct].filter(Boolean).join(' · '),
  };
}

/** Squarified tiles. Area follows value. Empty and zero-value rows are left out. */
export function layoutTreemap(rows, width, height) {
  const children = (rows || []).filter((row) => Number(row?.value) > 0 && row?.id);
  if (!children.length || !(width > 0) || !(height > 0)) return [];
  const root = hierarchy({ children }).sum((node) => node.value || 0);
  treemap().size([width, height]).paddingInner(2).round(true)(root);
  return root.leaves().map((node) => ({
    id: node.data.id,
    x: node.x0,
    y: node.y0,
    width: Math.max(0, node.x1 - node.x0),
    height: Math.max(0, node.y1 - node.y0),
  }));
}
