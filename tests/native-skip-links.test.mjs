import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applySharedHeader, removeRedundantMainSkips } from '../scripts/shared-site-header.mjs';

const lead = '<body>\n<a class="ita-skip-link" href="#main-content">Skip to main content</a>\n';
const end = '<main id="main-content" tabindex="-1">Data</main>\n</body>';
const originals = [
  '<a class="privacy-skip-link" href="#main-content">Skip to privacy information</a>\n',
  '<a class="visually-hidden" href="#main-content">Skip to stellar map</a>\n',
  '<a class="tracker-skip-link" href="#main-content">Skip to stellar tracker</a>\n',
];

test('keeps the first native main skip and removes just the confirmed copies', () => {
  for (const link of originals) {
    assert.equal(removeRedundantMainSkips(lead + link + end), lead + end);
  }
  assert.equal(removeRedundantMainSkips(lead + originals.join('') + end), lead + end);
});

test('does nothing without the leading usable native skip and matching focusable main', () => {
  for (const markup of [
    '<body>\n' + originals[0] + end,
    lead.replace('class=', 'hidden class=') + originals[0] + end,
    lead.replace('#main-content', '#other') + originals[0] + end,
    lead + originals[0] + end.replace('tabindex="-1"',''),
    lead + originals[0] + end.replace('</body>', '<main id="alt"></main></body>'),
  ]) assert.equal(removeRedundantMainSkips(markup), markup);
});

test('leaves other labels, destinations, ordinary references and customized links alone', () => {
  const nearby = [
    originals[0].replace('#main-content', '#browser-storage'),
    originals[0].replace('class=', 'aria-label="Additional meaning" class='),
    originals[0].replace('class=', 'id="native-fallback" class='),
    originals[0].replace(' class=', ' class="bespoke" class='),
    originals[0].replace(' href=', ' href="https://example.invalid" href='),
    originals[1].replace('Skip to stellar map', 'Open route information'),
    '<a class="skip-link" href="#main-content">Skip to main content</a>\n',
    '<a href="#main-content">Jump back to main content</a>\n',
    '<a class="visually-hidden" href="#main-content"><span>Skip to stellar map</span></a>\n',
    '<a class="tracker-skip-link" href="#main-content" download>Skip to stellar tracker</a>\n',
  ].join('');
  assert.equal(removeRedundantMainSkips(lead + nearby + originals[0] + end), lead + nearby + end);
});

test('excludes comments, application code, templates and literal examples', () => {
  for (const kind of ['script','style','template','noscript','textarea','title','pre','code']) {
    const part = '<' + kind + '>\n' + originals[0] + '</' + kind + '>\n';
    assert.equal(removeRedundantMainSkips(lead + part + originals[0] + end), lead + part + end);
  }
  const comment = '<!--\n' + lead + originals[0] + '-->\n';
  assert.equal(removeRedundantMainSkips(comment + '<body>\n' + originals[0] + end), comment + '<body>\n' + originals[0] + end);
});

test('retains stable whitespace, covers CRLF, and supports reordered plain attributes', () => {
  const adjacent = '<p>Body line stays byte-identical.</p>\n';
  const pair = lead + '    <a href="#main-content" class=\'privacy-skip-link\'>Skip to privacy information</a>\n' + adjacent + end;
  assert.equal(removeRedundantMainSkips(pair.replaceAll('\n','\r\n')), (lead + adjacent + end).replaceAll('\n','\r\n'));
});

test('retains the correction in routes with both a shared header and exempt local headers', () => {
  const header = '<header class="site-header"><nav><a href="index.html">Home</a></nav></header>';
  const snow = applySharedHeader('<head></head>' + lead + originals[0] + end,{path:'privacy.html'}, header);
  assert.ok(snow.includes('data-shared-site-header="home-v1"') && snow.includes('ita-skip-link') && !snow.includes('privacy-skip-link'));
  assert.equal(applySharedHeader(lead + originals[2] + end,{path:'tracker.html'},header),lead + end);
});
