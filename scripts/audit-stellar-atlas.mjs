// Read-only companion to audit-production-pages.mjs. Inspect the generated
// artifact, not source templates; never fetch from a host or update a snapshot.
import { strict as assert } from 'node:assert';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { FLIGHT_EXEMPT_PAGES, SITE_PAGES } from './site-pages.mjs';
import { HEADER_EXEMPTIONS, INSTRUMENT_RAILS } from './shared-site-header.mjs';
import { STELLAR_WORKSPACES } from './stellar-workspaces.mjs';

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
const counts = { page: 0, lab: 0, plot: 0, redirect: 0, header: 0, relay: 0 };
for (const file of files) {
  const kind = expected.get(file);
  counts[kind]++;
  const html = await readFile(path.join(root, file), 'utf8');
  if (kind === 'plot' || kind === 'redirect') {
    assert.doesNotMatch(html, /stellar-(atlas|home|labs|pages|instruments|workspace)\.(css|js)/, file);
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
  const sheets = [...html.matchAll(/<link\b[^>]*href=["']([^"']*stellar-(?:home|atlas|pages|labs|instruments|workspace)\.css)(?:\?[^"']*)?["'][^>]*>/gi)]
    .map(match => path.posix.normalize(path.posix.join(path.posix.dirname(file),match[1])));
  const linked = ['stellar-atlas.css', isHome ? 'stellar-home.css' : kind === 'lab' ? 'stellar-labs.css' : 'stellar-pages.css'];
  if (family === 'instrument') linked.push('stellar-instruments.css');
  if (kind === 'page' && STELLAR_WORKSPACES.has(pageId)) linked.push('stellar-workspace.css');
  assert.deepEqual(sheets, linked, file);
  const header = kind === 'page' && !HEADER_EXEMPTIONS.has(file);
  if (header && !isHome) assert.doesNotMatch(html, /universal-graphics\.js/, file + ': second decorative sky');
  const rail = kind === 'page' && INSTRUMENT_RAILS.has(file);
  assert.equal((html.match(/data-instrument-rail/g) || []).length, Number(rail), file + ': tool rail');
  if (header) counts.header++;
  assert.equal((html.match(/data-shared-site-header=/g) || []).length, Number(header), file + ': header count');
  const relays = [...html.matchAll(/<aside\b[^>]*\bdata-stellar-field-relay\b[^>]*>[\s\S]*?<\/aside>/g)];
  assert.equal(relays.length, Number(header && !isHome), file + ': field relays belong on ordinary shared pages');
  if (relays.length) {
    const relay = relays[0][0];
    counts.relay++;
    assert.ok(relays[0].index > html.lastIndexOf('</main>') &&
      html.slice(relays[0].index + relay.length).includes('<footer '), file + ': scope and original footer');
    assert.ok(Buffer.byteLength(relay) < 3500, file + ': keep this shelf lightweight');
    assert.doesNotMatch(relay, /<(?:script|form|input|button)\b|\b(?:src|action|on\w+)="/i, file + ': static only');
    const neighbours = [...relay.matchAll(/href="([^"]+)"/g)].map(match => {
      assert.match(match[1], /^(?:\.\.\/)*[a-z-]+\.html$/, file + ': local route only');
      return path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]));
    });
    assert.equal(new Set(neighbours).size, 3, file + ': three distinct next routes');
    for (const neighbour of neighbours) {
      assert.ok(neighbour !== file && expected.get(neighbour) === 'page', file + ': non-self destination ' + neighbour);
    }
  }
  for (const control of ['audio','theme','motion']) {
    const hasToolControls = header || rail || file === 'tracker.html' || file === 'education.html';
    assert.equal((html.split('data-berth="' + control + '"').length - 1), Number(hasToolControls), file + ': ' + control);
  }
  assert.equal(html.includes('class="stellar-vista"'), header && !isHome, file + ': vista placement');
  assert.equal(html.includes('stellar-lens.js'), isHome, file + ': shader is restricted to home');
  assert.equal(html.includes('stellar-transit.js'), isHome, file + ': illustrative photometry is restricted to home');
  const plate = ['star-maps','broadband-checker','mechgen','brotli2-memory-profiler','galaxy-object-trading'].includes(pageId);
  assert.equal((html.match(/<svg class="atlas-engraving" /g) || []).length, Number(plate), file + ': decorative plate count');
  if (plate) assert.match(html, /<svg class="atlas-engraving"[^>]+aria-hidden="true" focusable="false"/, file);
  if (isHome) {
    for (const src of ['stellar-lens.js','stellar-transit.js','stellar-transit-model.js','stellar-photosphere.js']) {
      const bytes = (await stat(path.join(root,src))).size;
      assert.ok(bytes > 0 && bytes < 24_000, src + ': missing or unexpected script size');
    }
  }
  if (file === 'education.html') {
    assert.doesNotMatch(html,/class="stellar-vista"|stellar-lens\.js|images\/stellar\//, 'Education must only show its data sky.');
  }
  if (kind === 'lab') {
    assert.match(html, /class="ita-lab-disclosure"/, file);
    assert.doesNotMatch(html, /fonts\.(?:googleapis|gstatic)\.com/, file + ': remote type request');
  }
  if (file.startsWith('experimental/holographic-xr/')) {
    assert.doesNotMatch(html, /unpkg\.com|cdn\.jsdelivr\.net/, file);
    assert.match(html, /id="xr-bearing"/, file);
    for (const name of ['xr-brief.js','xr-brief.css','xr-core.js','xr-study.js']) {
      assert.ok((await stat(path.join(root, path.dirname(file), name))).size, name);
    }
    for (const name of ['three.module.min.js','LICENSE.txt']) {
      assert.ok((await stat(path.join(root, 'vendor/xr/0.160.1', name))).size, name);
    }
  }
  const renderer = kind === 'lab' && ['procedural-planets','fluid-nebula','galaxy-sim','nebula-sim'].includes(pageId);
  assert.equal((html.match(/stellar-labs\.js/g) || []).length, Number(renderer), file + ': unobstructed renderer toggle');
}
const assets = new Set();
for (const stylesheet of ['stellar-home.css','stellar-atlas.css','stellar-pages.css','stellar-labs.css','stellar-instruments.css','stellar-workspace.css']) {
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
const aperture = 'images/stellar/spectral-aperture-v1.svg';
const eligibleAssets = [
  'fonts/cormorant-garamond-latin-500-italic.woff2',
  'fonts/outfit-latin-wght-normal.woff2',
  'images/stellar/andromeda.webp',
  'images/stellar/corona.webp',
  'images/stellar/landfall.webp',
  'images/stellar/pulsar.webp',
  'images/stellar/rings.webp',
  aperture,
].sort();
assert.deepEqual([...assets].sort(), eligibleAssets, 'Keep the original seven local assets and exactly one Atlas engraving');
assert.ok((await stat(path.join(root, aperture))).size <= 2_500, 'The Atlas engraving must remain below 2.5 kB');
const engraving = await readFile(path.join(root, aperture), 'utf8');
assert.match(engraving, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, 'Expected static local SVG');
assert.doesNotMatch(engraving, /<(?:script|animate\w*|filter|foreignObject)\b|\b(?:src|href)\s*=|url\((?!#[a-z][\w-]*\))/i, 'Atlas engraving has no runtime or external resources');
const atlasArtSheet = await readFile(path.join(root, 'stellar-atlas.css'), 'utf8');
assert.equal((atlasArtSheet.match(/spectral-aperture-v1\.svg/g) || []).length, 1, 'One local art reference');
assert.match(atlasArtSheet, /#ita-atlas-overlay\.is-open::before\s*\{[^}]*url\("images\/stellar\/spectral-aperture-v1\.svg"\)/, 'Request Atlas art only from the open Atlas plate');
assert.ok(bytes < 1_500_000,'Keep the complete art and type library under 1.5 MB');
console.log(JSON.stringify({ html:files.length, ...counts, assets:assets.size, bytes },null,2));
