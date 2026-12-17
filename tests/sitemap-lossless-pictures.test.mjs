import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pageLastModified } from '../scripts/sitemap-lastmod.mjs';

// A paired 3 × 2 RGBA fixture, independently decoded before pinning. The
// changed files have the same dimensions and container but different pixels.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAI0lEQVR4nGNgl2v6f+fjr/9NRlz/GQUW2Pxn2RDFcHXaYwYAqbsMcpcHhMIAAAAASUVORK5CYII=', 'base64');
const webp = Buffer.from('UklGRkwAAABXRUJQVlA4TD8AAAAvAkAAAC+gGAAayKlXGLFlemwuhNlGBFMY5HgP5R5EAiSZzl/fOMdBpvmP7J+gANLLDRSkbcDi7jlaRP/DuwAA', 'base64');
const newPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAI0lEQVR4nGP8X/nsJYNsljbDsoA/DP+5jJr+//p453+THDsAqJANFiTH0m0AAAAASUVORK5CYII=', 'base64');
const newWebp = Buffer.from('UklGRk4AAABXRUJQVlA4TEIAAAAvAkAAEC+gEAACRCG+SPIL6kjmX1EAMlA2jb0lEIYdDRQzkgTN5TKkq7JU+1qS+D/ASib8phIDAgHKVOGhiP7HZwA=', 'base64');
const pixelDigest = '036711cdd9f82de7ca23619e9bd34a6b9b289c3d954e53c8c5dadbef8ade27af';
const blob = data => createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
const originalUrl = 'images/plate.png';
const altUrl = 'images/plate-lossless.webp';
const manifest = 'scripts/sitemap-lossless-pictures.json';
const mediaProof = {
  original: originalUrl,
  alternative: altUrl,
  originalBlob: blob(png),
  alternativeBlob: blob(webp),
  decodedRGBA256: pixelDigest,
  width: 3,
  height: 2
};
const mainPage = 'observations.html';
const control = 'unchanged-control.html';
const img = `<img src="${originalUrl}" width="3" height="2" alt="Original night sky">`;
const alternative = `<source srcset="${altUrl}" type="image/webp">`;
const sheet = '<link rel="stylesheet" href="observations.css">';
const picturePage = (source = '', image = img, caption = 'Archived plate', footer = '') =>
  `<!doctype html><html><head>${sheet}</head><body><h1>Observation</h1><a href="archive.html"><picture>${source}${image}</picture></a><figcaption>${caption}</figcaption>${footer}</body></html>\n`;
const initDay = '2026-12-15';
const articleDay = '2026-12-16';
const altDay = '2026-12-17';
const changeDay = '2026-12-18';
const env = { ...process.env, GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };

function fixture(t, total = 3) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ita-sitemap-picture-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (args, extra = {}) => execFileSync('git', ['-c', 'core.hooksPath=' + path.join(dir, '.no-hooks'), ...args], {
    cwd: dir, env: { ...env, ...extra }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']
  });
  git(['init', '--quiet', '--object-format=sha1']);
  git(['config', 'user.name', 'Offline HTML fixture']);
  git(['config', 'user.email', 'fixture@example.invalid']);
  git(['config', 'commit.gpgsign', 'false']);
  git(['config', 'core.autocrlf', 'false']);
  const put = (name, data) => {
    const target = path.join(dir, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, data);
  };
  const commit = (day, message) => {
    const stamp = day + 'T12:00:00Z';
    git(['add', '--all']);
    git(['commit', '--quiet', '-m', message], { GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp });
  };
  const urls = [mainPage, control, ...Array.from({ length: total-2 }, (_, i) => `archive-${i}.html`)];
  for (const page of urls) put(page, '<!doctype html><p>Independent source: ' + page + '</p>');
  put(mainPage, picturePage('', img, 'Initial plate caption'));
  put(originalUrl, png);
  put('observations.css', 'picture {display:block}\n');
  commit(initDay, 'Original route and PNG');
  put(mainPage, picturePage());
  commit(articleDay, 'Meaningful caption improvement');
  const dates = () => pageLastModified(urls.map(p => ({ path: p })),
    new Map(urls.map(p => [p, readFileSync(path.join(dir, p), 'utf8')])), { cwd: dir });
  const add = ({ record = mediaProof, source = alternative, data = webp } = {}) => {
    put(altUrl, data);
    put(mainPage, picturePage(source));
    if (record) put(manifest, JSON.stringify({ version: 1, pictures: [record] }));
    commit(altDay, 'Add delivery representation');
  };
  return { dir, git, put, commit, add, dates };
}

test('only a reviewed exact lossless picture source preserves all 47 prior dates', t => {
  const f = fixture(t, 47);
  const prior = f.dates();
  assert.equal(prior.size, 47);
  assert.equal(prior.get(mainPage), articleDay);
  assert.equal(prior.get(control), initDay);
  f.add();
  assert.deepEqual(f.dates(), prior);
  f.put(mainPage, picturePage());
  f.commit(changeDay, 'Remove alternate encoding; keep the same fallback');
  assert.deepEqual(f.dates(), prior);
});

test('order and indentation of native picture source do not manufacture a date', t => {
  const g = fixture(t);
  g.put(mainPage, picturePage().replace('<picture>', '<picture>\n  '));
  g.commit(articleDay, 'Record the indented native image');
  const prev = g.dates();
  g.put(altUrl, webp);
  g.put(manifest, JSON.stringify({ version: 1, pictures: [mediaProof] }));
  g.put(mainPage, picturePage().replace('<picture>', `<picture>\n  <source type='image/webp' srcset='${altUrl}'>\n  `));
  g.commit(altDay, 'Equivalent line-wrapped representation');
  assert.equal(prev.get(mainPage), articleDay);
  assert.deepEqual(g.dates(), prev);
});

test('unregistered alternate and wrong asset-hash record remain date-worthy', t => {
  for (const opts of [{ record: null }, { record: { ...mediaProof, alternativeBlob: blob(newWebp) } },
    { record: { ...mediaProof, originalBlob: blob(newPng) } }]) {
    const f = fixture(t);
    f.add(opts);
    assert.equal(f.dates().get(mainPage), altDay);
    assert.equal(f.dates().get(control), initDay);
  }
});

test('changing actual image bytes preserves the date of the real change', t => {
  for (const [file, bytes] of [[altUrl, newWebp], [originalUrl, newPng]]) {
    const f = fixture(t);
    f.add();
    assert.equal(f.dates().get(mainPage), articleDay);
    f.put(file, bytes);
    f.commit(changeDay, 'Change pixels in an already referenced image');
    assert.equal(f.dates().get(mainPage), changeDay);
    assert.equal(f.dates().get(control), initDay);
  }
});

test('nonmatching dimensions, responsive choices and media conditions never qualify', t => {
  for (const invalid of [
    alternative.replace(' type=', ' media="(max-width: 420px)" type='),
    alternative.replace('.webp"', '.webp 2x"'),
    alternative.replace(' type=', ' width="2" type='),
    alternative.replace(' type=', ' sizes="100vw" type='),
    alternative.replace(' type=', ' crossorigin="anonymous" type='),
    alternative + '<source srcset="images/another.webp" type="image/webp">'
  ]) {
    const f = fixture(t);
    f.add({ source: invalid });
    assert.equal(f.dates().get(mainPage), altDay);
  }
  for (const image of [img.replace('width="3"', 'width="2"'), img.replace(' alt=', ' srcset="images/other.png 2x" alt=')]) {
    const f = fixture(t);
    f.add();
    f.put(mainPage, picturePage(alternative, image));
    f.commit(changeDay, 'Resize or change native fallback');
    assert.equal(f.dates().get(mainPage), changeDay);
  }
});

test('caption, alt, crop, destination and page copy changes are dated', t => {
  for (const text of [
    picturePage(alternative, img, 'Revised caption'),
    picturePage(alternative, img.replace('Original night sky', 'Different night sky')),
    picturePage(alternative).replace('archive.html', 'new-destination.html'),
    picturePage(alternative, img, 'Archived plate', '<p>Additional observation.</p>')
  ]) {
    const f = fixture(t);
    f.add();
    f.put(mainPage, text);
    f.commit(changeDay, 'Substantive page HTML change');
    assert.equal(f.dates().get(mainPage), changeDay);
    assert.equal(f.dates().get(control), initDay);
  }
  const f = fixture(t);
  f.add();
  f.put('observations.css', 'picture {display:block} img {object-fit:cover;object-position:top}\n');
  f.commit(changeDay, 'Change the observed crop');
  assert.equal(f.dates().get(mainPage), changeDay);
});

test('an equivalent-looking tag inside an existing script or textarea stays date-worthy', t => {
  for (const wrap of [
    markup => `<script>window.rawMarkup = '${markup}';</script>`,
    markup => `<textarea>${markup}</textarea>`
  ]) {
    const f = fixture(t);
    f.put(mainPage, picturePage('', img, 'Archived plate', wrap(`<picture>${img}</picture>`)));
    f.commit(articleDay, 'Keep an original code or text example');
    f.put(manifest, JSON.stringify({ version: 1, pictures: [mediaProof] }));
    f.put(altUrl, webp);
    f.put(mainPage, picturePage(alternative, img, 'Archived plate', wrap(`<picture>${img}</picture>`)));
    f.commit(altDay, 'Qualify only the actual rendered picture');
    assert.equal(f.dates().get(mainPage), articleDay);
    f.put(mainPage, picturePage(alternative, img, 'Archived plate', wrap(`<picture>${alternative}${img}</picture>`)));
    f.commit(changeDay, 'Change an existing code or text example');
    assert.equal(f.dates().get(mainPage), changeDay);
  }
});
