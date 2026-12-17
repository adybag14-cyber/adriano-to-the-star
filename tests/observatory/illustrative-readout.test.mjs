import test from 'node:test';
import assert from 'node:assert/strict';
import { addIllustrativeReadout } from '../../scripts/prepare-illustrative-readout.mjs';

const values = [1.1,0.33];
const encoded = Buffer.alloc(values.length * 8);
values.forEach((value,index) => encoded.writeDoubleLE(value, index * 8));
const trace = {type:'choropleth',locations:['AAA','BBB'],hovertext:['First & <Country>','Second > Country'],
  z:{dtype:'f8',bdata:encoded.toString('base64')}};
const layout = {title:{text:'Prior illustrative archive (Illustrative)'},geo:{},coloraxis:{colorbar:{},colorscale:[[0,'#ffffff'],[1,'#f00000']]}};
const fixture = (traces=[trace], L=layout) => '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="map-1"></div>' +
  '<script>window.historicalRendererBytes="DO NOT MODIFY";</script><script type="text/javascript">' +
  'if (document.getElementById("map-1")) { Plotly.newPlot("map-1", '+JSON.stringify(traces)+', '+JSON.stringify(L)+', {"responsive":true}) };</script></body></html>';

test('reuses archived encoded values, chart runtime and responsive settings; emits safe native rows', () => {
  const h = addIllustrativeReadout(fixture());
  const parse = /Plotly\.newPlot\("map-1", (\[\{.*\}\]), (\{.*\}), \{"responsive":true\}\)/.exec(h);
  assert.ok(parse);
  const [updated] = JSON.parse(parse[1]);
  assert.deepEqual(updated.z, trace.z);
  assert.deepEqual(updated.locations, trace.locations);
  assert.deepEqual(updated.hovertext, trace.hovertext);
  assert.deepEqual(JSON.parse(parse[2]).coloraxis.colorscale, layout.coloraxis.colorscale);
  assert.equal(JSON.parse(parse[2]).coloraxis.colorbar.orientation, 'h');
  assert.match(h, /window\.historicalRendererBytes="DO NOT MODIFY"/);
  assert.match(h, /<th scope="row">First &amp; &lt;Country&gt;<\/th><td>1\.1<\/td>/);
  assert.match(h, /<th scope="row">Second &gt; Country<\/th><td>0\.33<\/td>/);
  assert.match(h, /role="status"/);
  assert.match(h, /The interactive map needs JavaScript/);
  assert.match(h, /not current estimates or medical guidance/);
  assert.doesNotMatch(h, /name="robots"|rel="canonical"/);
  assert.throws(()=>addIllustrativeReadout(h), /duplicate/);
  assert.equal(values.length, (h.match(/<th scope="row">/g)||[]).length);
});

test('fails closed if the archive no longer provides an illustrative paired trace', () => {
  assert.throws(()=>addIllustrativeReadout(fixture([])),/historical plot shape/);
  assert.throws(()=>addIllustrativeReadout(fixture([trace],{...layout,title:{text:'Current figures'}})),/historical plot shape/);
  assert.throws(()=>addIllustrativeReadout(fixture([{...trace,z:{dtype:'f8',bdata:'BA=='}}])),/Incomplete/);
  assert.throws(()=>addIllustrativeReadout(fixture([{...trace,locations:['AAA']} ])),/geography labels/);
});

test('offers a native site-home path without changing the first map jump or escaping a mount prefix', () => {
  const h = addIllustrativeReadout(fixture());
  const nav = /<nav class="plot-actions" aria-label="Archive navigation">([\s\S]*?)<\/nav>/.exec(h)?.[1];
  assert.ok(nav);
  assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((match) => match[1]), ['#archived-map', '../../index.html']);
  const direct = 'https://site.example.invalid/mount/analysis/plots/hiv_southern_africa_choropleth.html';
  assert.equal(new URL('../../index.html', direct).pathname, '/mount/index.html');
  assert.equal(new URL('#archived-map', direct).hash, '#archived-map');
  assert.match(h, /\.plot-skip,\.plot-home\{[^}]*min-width:44px;min-height:44px/);
  assert.match(h, /\.plot-home:focus-visible\{color:LinkText;outline-color:Highlight\}/);
});
