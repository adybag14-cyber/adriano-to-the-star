import test from 'node:test';
import assert from 'node:assert/strict';
import {insertFieldRelay} from '../../scripts/stellar-field-relay.mjs';

const page = `<body><header data-shared-site-header="home-v1">Original navigation</header>
<main><article>Evidence and measurements<footer class="paper-footer">Original article credit</footer></article></main>
<footer class="site-footer"><a href="/privacy.html">Policy stays here</a></footer>
</body>`;
const extraRoutes = (original, route, family) => {
  const output = insertFieldRelay(original, route, family);
  const addon = output.match(/<aside[\s\S]*?<\/aside>\n/)?.[0];
  assert.ok(addon, route);
  assert.equal(output.replace(addon, ''), original);
  assert.equal(insertFieldRelay(output, route, family), output);
  assert.ok(output.indexOf(addon) > output.indexOf('</main>'));
  assert.ok(output.indexOf(addon) < output.indexOf('<footer class="site-footer">'));
  assert.doesNotMatch(addon, /<(?:script|form|input|button)\b|\b(?:src|action|on\w+)="/i);
  assert.match(addon, /lang="en" dir="ltr"/);
  assert.match(addon, /<svg[^>]+aria-hidden="true"/);
  return [...addon.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
};

test('regular pages get static neighbour routes without losing any original legal or science content', () => {
  assert.deepEqual(extraRoutes(page, 'database.html', 'atlas'), ['tracker.html', 'star-maps.html', 'education.html']);
  assert.deepEqual(extraRoutes(page, 'projects.html', 'field'), ['database.html', 'education.html', 'star-maps.html']);
  assert.deepEqual(extraRoutes(page, 'followers.html', 'community'), ['database.html', 'star-maps.html', 'projects.html']);
  assert.deepEqual(extraRoutes(page, 'about.html', 'landing'), ['database.html', 'projects.html', 'star-maps.html']);
  assert.deepEqual(extraRoutes(page, 'service-page/projects.html', 'field'), ['../projects.html', '../database.html', '../education.html']);
});

test('home, redirects, lab tools, non-shared consoles and missing site footers keep their original surface', () => {
  for (const family of ['home', 'lab', 'instrument', 'constructor', '__proto__', undefined]) assert.equal(insertFieldRelay(page, 'about.html', family), page);
  const noShared = page.replace(' data-shared-site-header="home-v1"', '');
  assert.equal(insertFieldRelay(noShared, 'database.html', 'atlas'), noShared);
  const noGlobal = page.replace('site-footer', 'extra-panel');
  assert.equal(insertFieldRelay(noGlobal, 'database.html', 'atlas'), noGlobal);
  const policy = page.replace('site-footer', 'site-legal privacy-footer distinct').replaceAll('"site-legal privacy-footer distinct"', "'site-legal privacy-footer distinct'");
  assert.match(insertFieldRelay(policy, 'privacy.html', 'landing'), /<\/aside>\n<footer class='site-legal privacy-footer distinct'>/);
});
