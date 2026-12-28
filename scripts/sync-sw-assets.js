'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const swPath = path.join(ROOT, 'sw.js');
const swSrc = fs.readFileSync(swPath, 'utf8');

const assets = new Set([
  '',
  'index.html',
  'remote.html',
  'docs/ArduSim_Guide.html',
  'css/remote.css',
  'js/remote.js',
  'js/examples-index.json',
]);

// Collect all local CSS stylesheets & JS scripts referenced in index.html
const linkRe = /<link\s+[^>]*href="((?:css)\/[^"?#]+)(?:\?[^"]*)?"/g;
let m;
while ((m = linkRe.exec(indexHtml)) !== null) {
  assets.add(m[1]);
}

const scriptRe = /<script\s+[^>]*src="((?:js)\/[^"?#]+)(?:\?[^"]*)?"/g;
while ((m = scriptRe.exec(indexHtml)) !== null) {
  assets.add(m[1]);
}

// Keep any extra existing local assets in sw.js (e.g. remote-only or dynamic) if file exists
const existingListMatch = swSrc.match(/const STATIC_ASSETS = \[([\s\S]*?)\]\.map/);
if (existingListMatch) {
  const itemRe = /'([^']*)'/g;
  let im;
  while ((im = itemRe.exec(existingListMatch[1])) !== null) {
    const rel = im[1];
    if (!rel || fs.existsSync(path.join(ROOT, rel))) {
      assets.add(rel);
    }
  }
}

const sorted = ['', ...Array.from(assets).filter(Boolean).sort()];
const newArrayBlock = `const STATIC_ASSETS = [\n${sorted.map(a => `  '${a}',`).join('\n')}\n].map(p => BASE + p);`;

let updated = swSrc.replace(/const STATIC_ASSETS = \[[\s\S]*?\]\.map\(p => BASE \+ p\);/, newArrayBlock);
if (updated !== swSrc) {
  updated = updated.replace(/const CACHE_NAME = 'ardusim-v(\d+)';/, (_, num) => {
    return `const CACHE_NAME = 'ardusim-v${Number(num) + 1}';`;
  });
  fs.writeFileSync(swPath, updated, 'utf8');
  console.log(`Synced sw.js STATIC_ASSETS (${sorted.length} entries)`);
} else {
  console.log(`sw.js STATIC_ASSETS already up to date (${sorted.length} entries)`);
}
