// lo-aimc: builds docs/brand/loupe-wordmark-{dark,light}{,-plain}{,<tag>}.svg — "LOUPE" in Sora
// (DESIGN.md's brand face) outlined to paths, so GitHub renders it without the font.
// SPJ chose Sora 800 (2026-12-01). The README uses the -plain variants (no registration marks:
// SPJ 2026-12-03, "the point was for it to float"), copied to loupe-wordmark-{dark,light}.svg.
//
// opentype.js is not a repo dependency; run from a scratch dir:
//   mkdir /tmp/wm && cd /tmp/wm && npm i opentype.js@1.3.4
//   NODE_PATH=/tmp/wm/node_modules node <repo>/docs/brand/build-wordmark.cjs \
//     <repo>/node_modules/@fontsource/sora/files/sora-latin-800-normal.woff 800 /tmp/wm
//   then copy loupe-wordmark-{dark,light}-plain.svg into docs/brand/ as loupe-wordmark-{dark,light}.svg.
const opentype = require('opentype.js');
const fs = require('fs');
const [fontPath, weight, outDir, tag] = process.argv.slice(2);
const font = opentype.loadSync(fontPath);
const SIZE = 200, TRACK = 0.06 * SIZE; // 0.06em tracking, like the reference's open caps
let x = 0; const parts = [];
const glyphs = font.stringToGlyphs('LOUPE');
glyphs.forEach((g, i) => {
  const p = g.getPath(x, 0, SIZE);
  parts.push(p);
  const kern = i < glyphs.length - 1 ? font.getKerningValue(g, glyphs[i + 1]) : 0;
  x += (g.advanceWidth + kern) * SIZE / font.unitsPerEm + TRACK;
});
// Tight bbox of the ink
let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
for (const p of parts) { const b = p.getBoundingBox(); x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); }
const d = parts.map(p => p.toPathData(2)).join('');
const w = x2 - x1, h = y2 - y1;
const PAD = Math.round(h * 0.42);          // room for the registration marks
const vb = [x1 - PAD, y1 - PAD, w + 2 * PAD, h + 2 * PAD].map(n => +n.toFixed(2));
const MARK = Math.round(h * 0.2), SW = Math.max(3, Math.round(h * 0.035));
const [vx, vy, vw, vh] = vb; const i = SW / 2;
const marks = [
  `M${vx + i} ${vy + i + MARK}V${vy + i}H${vx + i + MARK}`,
  `M${vx + vw - i - MARK} ${vy + i}H${vx + vw - i}V${vy + i + MARK}`,
  `M${vx + i} ${vy + vh - i - MARK}V${vy + vh - i}H${vx + i + MARK}`,
  `M${vx + vw - i - MARK} ${vy + vh - i}H${vx + vw - i}V${vy + vh - i - MARK}`,
].map(s => s.replace(/(\d+\.\d{3,})/g, m => (+m).toFixed(2))).join('');
const MUSTARD = '#c8a44a';
const variants = { dark: '#e8e2d9', light: '#090a0b' }; // Carbon fg (cream) / Carbon void (near-black)
for (const [name, ink] of Object.entries(variants)) {
  for (const withMarks of [true, false]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="${Math.round(vw)}" height="${Math.round(vh)}" role="img" aria-labelledby="t">
  <title id="t">Loupe</title>
  <!-- Sora ${weight} caps, outlined to paths (no font needed). Colors from DESIGN.md: ink ${ink}${withMarks ? `, registration marks mustard ${MUSTARD}` : ''}. -->
  <path fill="${ink}" d="${d}"/>${withMarks ? `
  <path fill="none" stroke="${MUSTARD}" stroke-width="${SW}" stroke-linecap="square" d="${marks}"/>` : ''}
</svg>
`;
    fs.writeFileSync(`${outDir}/loupe-wordmark-${name}${withMarks ? '' : '-plain'}${tag || ''}.svg`, svg);
  }
}
console.log('viewBox', vb.join(' '), 'ink', Math.round(w), 'x', Math.round(h));
