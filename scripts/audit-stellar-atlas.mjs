// Read-only companion to audit-production-pages.mjs. Inspect the generated
// artifact, not source templates; never fetch from a host or update a snapshot.
import { strict as assert } from 'node:assert';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { FLIGHT_EXEMPT_PAGES, SITE_PAGES } from './site-pages.mjs';
import { HEADER_EXEMPTIONS, INSTRUMENT_RAILS } from './shared-site-header.mjs';

const root = path.resolve(process.argv[2] || 'public');
const files = (await readdir(root, { recursive: true }))
  .filter(file => file.endsWith('.html'))
  .map(file => file.split(path.sep).join('/')).sort();
const expected = new Map(SITE_PAGES.map(page => [page.path, 'page']));
expected.set('starsector.html','redirect');
for (const {path: file, reason} of FLIGHT_EXEMPT_PAGES) {
  const kind = { 'legacy-redirect':'redirect', 'generated-data-visualization':'plot',
    'self-contained-browser-lab':'lab' }[reason];
  assert.ok(kind, 'New renderer type requires an explicit style decision: ' + file);
  expected.set(file,kind);
}
assert.deepEqual(files, [...expected.keys()].sort(), 'Unexpected or missing HTML route');
const counts = { page: 0, lab: 0, plot: 0, redirect: 0, header: 0 };
for (const file of files) {
  const kind = expected.get(file);
  counts[kind]++;
  const html = await readFile(path.join(root, file), 'utf8');
  if (kind === 'plot' || kind === 'redirect') {
    assert.doesNotMatch(html, /stellar-(atlas|home|labs|pages|instruments)\.(css|js)/, file);
    if (kind === 'redirect') assert.match(html, /http-equiv=["']refresh["']|location\.replace\s*\(/i,file);
    continue;
  }
  const body = html.match(/<body\b[^>]*>/i)?.[0] || '';
  const pageId = file.replace(/\/index\.html$/, '').split('/').at(-1).replace(/\.html$/, '');
  assert.ok(body.includes('data-stellar-page="' + pageId + '"'), file + ': missing route identity');
  const isHome = file === 'index.html';
  const family = body.match(/data-stellar-family="([^"]+)"/)?.[1];
  assert.ok(['home','lab','atlas','landing','community','field','instrument'].includes(family), file + ': missing family');
  assert.equal(family === 'home', isHome, file);
  assert.equal(family === 'lab', kind === 'lab', file);
  const sheets = [...html.matchAll(/<link\b[^>]*href=["']([^"']*stellar-(?:home|atlas|pages|labs|instruments)\.css)(?:\?[^"']*)?["'][^>]*>/gi)]
    .map(match => path.posix.normalize(path.posix.join(path.posix.dirname(file),match[1])));
  const linked = ['stellar-atlas.css', isHome ? 'stellar-home.css' : kind === 'lab' ? 'stellar-labs.css' : 'stellar-pages.css'];
  if (family === 'instrument') linked.push('stellar-instruments.css');
  assert.deepEqual(sheets, linked, file);
  const header = kind === 'page' && !HEADER_EXEMPTIONS.has(file);
  const rail = kind === 'page' && INSTRUMENT_RAILS.has(file);
  assert.equal((html.match(/data-instrument-rail/g) || []).length, Number(rail), file + ': tool rail');
  if (header) counts.header++;
  assert.equal((html.match(/data-shared-site-header=/g) || []).length, Number(header), file + ': header count');
  for (const control of ['audio','theme','motion']) {
    const hasToolControls = header || rail || file === 'tracker.html' || file === 'education.html';
    assert.equal((html.split('data-berth="' + control + '"').length - 1), Number(hasToolControls), file + ': ' + control);
  }
  assert.equal(html.includes('class="stellar-vista"'), header && !isHome, file + ': vista placement');
  assert.equal(html.includes('stellar-lens.js'), isHome, file + ': shader is restricted to home');
  assert.equal(html.includes('stellar-transit.js'), isHome, file + ': illustrative photometry is restricted to home');
  if (isHome) {
    for (const src of ['stellar-lens.js','stellar-transit.js','stellar-transit-model.js','stellar-photosphere.js']) {
      const bytes = (await stat(path.join(root,src))).size;
      assert.ok(bytes > 0 && bytes < 24_000, src + ': missing or unexpected script size');
    }
  }
  if (file === 'education.html') {
    assert.doesNotMatch(html,/class="stellar-vista"|stellar-lens\.js|images\/stellar\//, 'Education must only show its data sky.');
  }
  if (kind === 'lab') assert.match(html, /class="ita-lab-disclosure"/, file);
}
const assets = new Set();
for (const stylesheet of ['stellar-home.css','stellar-atlas.css','stellar-pages.css','stellar-labs.css','stellar-instruments.css']) {
  const css = await readFile(path.join(root, stylesheet), 'utf8');
  for (const match of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    assert.match(match[1],/^(?:fonts|images\/stellar)\//,stylesheet + ': non-local request');
    assets.add(match[1].split('?')[0]);
  }
}
let bytes = 0;
for (const asset of assets) {
  const size = (await stat(path.join(root,asset))).size;
  assert.ok(size > 1024 && size < 500_000, 'Unexpected plate/font size: ' + asset + ' (' + size + ')');
  bytes += size;
}
assert.equal(assets.size, 7, 'Five illustrations and two locally licensed typefaces');
assert.ok(bytes < 1_500_000,'Keep the complete art and type library under 1.5 MB');
console.log(JSON.stringify({ html:files.length, ...counts, assets:assets.size, bytes },null,2));
