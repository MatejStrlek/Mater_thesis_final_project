/**
 * Main figure: how the time from S0 to P0 is lost, step by step.
 *
 *   node benchmark/ablation/waterfall.js [results dir with runs.jsonl]
 *
 * writes waterfall.svg to the results directory.
 */

const fs = require('fs');
const path = require('path');

const OUT = path.resolve(process.argv[2] ?? path.join(__dirname, 'results/batch-b-local'));
const runs = fs.readFileSync(path.join(OUT, 'runs.jsonl'), 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
const median = (variant) => {
  const v = runs.filter((r) => r.variant === variant).map((r) => r.wallMs / 1000).sort((a, b) => a - b);
  return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2;
};
const [s0, s1, s2, s3, p0] = ['S0', 'S1', 'S2', 'S3', 'P0'].map(median);

const TOTAL = '#8a8a8a';
const DESIGN = '#257de0';
const FRAMEWORK = '#f47230';
const rows = [
  { name: 'S0', note: 'Selenium, basic design', from: 0, to: s0, color: TOTAL },
  { name: 'S0 → S1', note: 'one browser per spec file', from: s1, to: s0, color: DESIGN },
  { name: 'S1 → S2', note: 'login once per role', from: s2, to: s1, color: DESIGN },
  { name: 'S2 → S3', note: 'better explicit waits', from: s3, to: s2, color: DESIGN },
  { name: 'S3 → P0', note: 'switch to Playwright', from: p0, to: s3, color: FRAMEWORK },
  { name: 'P0', note: 'Playwright, optimized design', from: 0, to: p0, color: TOTAL },
];

const W = 760, LEFT = 210, RIGHT = 120, TOP = 52, ROW = 44, BAR = 22;
const bottom = TOP + rows.length * ROW;
const max = Math.ceil(s0 / 10) * 10;
const x = (s) => LEFT + (s / max) * (W - LEFT - RIGHT);
const n = (v) => v.toFixed(1);
const text = (tx, ty, s, attrs = '') => `<text x="${n(tx)}" y="${n(ty)}" ${attrs}>${s}</text>`;

const out = [];
[[DESIGN, 'Suite design (still Selenium)'], [FRAMEWORK, 'Framework']].forEach(([color, label], i) => {
  const lx = LEFT + i * 210;
  out.push(`<rect x="${lx}" y="16" width="12" height="12" rx="2" fill="${color}"/>`, text(lx + 18, 26, label, 'class="note"'));
});
for (let t = 0; t <= max; t += 10) {
  out.push(`<line x1="${n(x(t))}" x2="${n(x(t))}" y1="${TOP}" y2="${bottom}" class="${t ? 'grid' : 'axis'}"/>`);
  out.push(text(x(t), bottom + 18, t, 'class="note" text-anchor="middle"'));
}
out.push(text((LEFT + W - RIGHT) / 2, bottom + 38, 'Suite time, median of 30 runs (s)', 'class="note" text-anchor="middle"'));
rows.forEach((r, i) => {
  const y = TOP + i * ROW + (ROW - BAR) / 2;
  const width = x(r.to) - x(r.from);
  const isTotal = r.color === TOTAL;
  out.push(text(LEFT - 12, y + 9, r.name, 'class="name" text-anchor="end"'), text(LEFT - 12, y + 24, r.note, 'class="note" text-anchor="end"'));
  out.push(`<rect x="${n(x(r.from))}" y="${n(y)}" width="${n(width)}" height="${BAR}" rx="${Math.min(3, width / 2).toFixed(1)}" fill="${r.color}"/>`);
  if (i < rows.length - 1) {
    const edge = x(i === 0 ? r.to : r.from);
    out.push(`<line x1="${n(edge)}" x2="${n(edge)}" y1="${n(y + BAR)}" y2="${n(y + ROW)}" class="link"/>`);
  }
  const saved = r.to - r.from;
  const label = isTotal ? `${n(r.to)} s` : `−${n(saved)} s (${((100 * saved) / (s0 - p0)).toFixed(1)} %)`;
  out.push(text(x(r.to) + 8, y + 15, label, 'class="name"'));
});

const height = bottom + 52;
fs.writeFileSync(path.join(OUT, 'waterfall.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="img" aria-label="Waterfall of suite time from S0 (${n(s0)} s) to P0 (${n(p0)} s)">
<style>text{font-family:Arial,Helvetica,sans-serif}.name{font-size:13px;font-weight:600;fill:#191919}.note{font-size:12px;fill:#555}.grid{stroke:#e6e6e6}.axis{stroke:#999}.link{stroke:#999;stroke-dasharray:2 2}</style>
<rect width="100%" height="100%" fill="#fff"/>
${out.join('\n')}
</svg>
`);
