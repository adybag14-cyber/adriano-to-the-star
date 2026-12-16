// Dates describe substantial page inputs, not the date of a build or a registry
// edit. Inspect committed source only; never interpret a historical JS module.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const REGISTRY = 'scripts/site-pages.mjs';
const COMPILER = 'scripts/prepare-production-pages.mjs';
const HEADER_FACTORY = 'scripts/shared-site-header.mjs';
const ATLAS = 'navigation.js';
const optionalDecoration = new Set([
  'animations.js', 'cosmic-music-player.js', 'flight-field-worker.js',
  'ita-charge-outline.js', 'ita-universe-shell.js', 'stellar-lens.js',
  'stellar-labs.js', 'stellar-pages.js', 'theme-toggle.js',
]);
function formatDate(value) {
  if (!/^\d{4}-\d\d-\d\dT/.test(value)) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(+parsed) ? undefined : parsed.toISOString();
}

function gitReader(cwd) {
  let unavailable = false;
  const git = (...args) => {
    if (unavailable) return undefined;
    try {
      return execFileSync('git', ['--no-pager', ...args], {
        cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '' },
        timeout: 8000, maxBuffer: 32 * 1024 * 1024,
      });
    } catch { return undefined; }
  };
  unavailable = git('rev-parse', '--show-prefix')?.trim() !== '';
  return git;
}

// Deliberately supports only the literal grammar used by our registry. No VM,
// imports, dynamic evaluation, getters or consulting the filesystem.
function declaration(source, name) {
  const start = new RegExp('^[ \t]*(?:export )?const ' + name + '\\s*=\\s*', 'm').exec(source);
  if (!start) return undefined;
  let i = start.index + start[0].length;
  const trivia = /(?:\s+|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)/y;
  const identifier = /[A-Za-z_$][\w$]*/y;
  const number = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  function take(re) {
    re.lastIndex = i;
    const match = re.exec(source);
    if (match) i = re.lastIndex;
    return match?.[0];
  }
  const skip = () => { while (take(trivia)) {} };
  function string() {
    const quote = source[i++];
    let out = '';
    while (i < source.length) {
      const c = source[i++];
      if (c === quote) return out;
      if (c === '\r' || c === '\n') throw Error('unexpected newline');
      if (c !== '\\') { out += c; continue; }
      const e = source[i++];
      if (e === "'" || e === '"' || e === '\\' || e === '/') out += e;
      else if ('bfnrtv'.includes(e ?? '~')) out += ({ b:'\b', f:'\f', n:'\n', r:'\r', t:'\t', v:'\v' })[e];
      else if (e === 'u' || e === 'x') {
        const width = e === 'u' ? 4 : 2;
        const digits = source.slice(i, i + width);
        if (digits.length !== width || !/^[\da-f]+$/i.test(digits)) throw Error('invalid escape');
        out += String.fromCharCode(Number.parseInt(digits, 16)); i += width;
      } else { throw Error('unsupported escape'); }
    }
    throw Error('unterminated string');
  }
  function literal(depth = 0) {
    if (depth > 12) throw Error('excessive nesting');
    skip();
    const c = source[i];
    if (c === "'" || c === '"') return string();
    if (c === '[' || c === '{') {
      const list = c === '[';
      const end = list ? ']' : '}';
      const value = list ? [] : Object.create(null);
      i++; skip();
      while (source[i] !== end) {
        if (list) value.push(literal(depth+1));
        else {
          const key = source[i] === "'" || source[i] === '"' ? string() : take(identifier);
          skip();
          if (key === undefined || source[i++] !== ':' || Object.hasOwn(value, key)) throw Error('unsupported field');
          value[key] = literal(depth+1);
        }
        skip();
        if (source[i] === end) break;
        if (source[i++] !== ',') throw Error('expected separator');
        skip();
      }
      i++;
      return value;
    }
    const name = take(identifier);
    if (name === 'true' || name === 'false') return name === 'true';
    if (name === 'null') return null;
    if (name !== undefined) throw Error('expected literal');
    const n = take(number);
    if (n !== undefined) return Number(n);
    throw Error('unrecognized registry literal');
  }
  try { return literal(); } catch { return undefined; }
}

function pageDescription(page) {
  if (!page || typeof page.path !== 'string') return undefined;
  // Only exported values that affect present output; property and row order do
  // not establish a modification. Lab/ordinary defaults are supplied upstream.
  return [page.title, page.description, page.parent ?? null, page.indexable !== false, page.breadcrumbI18n ?? null];
}

function registryProjection(source) {
  const origin = declaration(source, 'SITE_ORIGIN');
  const pages = declaration(source, 'SITE_PAGES');
  const labs = declaration(source, 'INDEXABLE_LABS') ?? [];
  const exempt = declaration(source, 'FLIGHT_EXEMPT_PAGES') ?? [];
  const canonicalAt = source.indexOf('export function canonicalUrl(page)');
  if (typeof origin !== 'string' || !Array.isArray(pages) || !Array.isArray(labs)
      || !Array.isArray(exempt) || canonicalAt < 0) return undefined;
  const index = new Map();
  for (const record of [...pages, ...labs]) {
    let page = record;
    if (Array.isArray(record)) {
      const [name, title, description, options] = record;
      page = { path: name, title, description, ...(options || {}) };
    }
    if (index.has(page?.path) || !pageDescription(page)) return undefined;
    index.set(page.path, pageDescription(page));
  }
  return {
    origin, index, flight: new Map(exempt.filter(row => Array.isArray(row) && row.length === 2)),
    // Origin and canonical rule legitimately affect every produced canonical URL.
    canonicalRule: source.slice(canonicalAt).match(/^export function canonicalUrl\(page\) \{\s*return\s+([^;]*);/)?.[1]?.trim(),
  };
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function stripMarkupComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim();
}

function headerPart(source, kind) {
  const header = source.match(/<header\b[^>]*class=["'][^"']*\bsite-header\b[^"']*["'][^>]*>[\s\S]*?<\/header>/i)?.[0];
  if (!header) return undefined;
  if (kind === 'full') return stripMarkupComments(header);
  const mark = header.match(/<svg class="stellar-mark"[^>]*>[\s\S]*?<\/svg>/)?.[0];
  const actions = header.match(/<div class="stellar-instruments"[\s\S]*?<div class="ita-language-slot"[^>]*><\/div>/)?.[0];
  if (!actions || (kind === 'rail' && !mark)) return undefined;
  return [kind === 'rail' ? stripMarkupComments(mark) : '', stripMarkupComments(actions)];
}

function between(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  if (a < 0 || b < 0) return undefined;
  return source.slice(a, b);
}

function codeProjection(source) {
  return source?.replace(/^\s*\/\/[^\n]*\n/gm, '').replace(/\r\n/g, '\n').trim();
}

// Seen by visitors everywhere, but not a page rewrite: Atlas search labels,
// previous-name synonyms, optional-control readiness and alternate ways to
// reach an existing generic menu do not advance an article's date. Compare
// actual destinations separately from the rest of these interface modules.
function authoredDestinations(markup) {
  const result = new Set();
  for (const tag of markup.match(/<a\b[^>]*>/gi) ?? []) {
    if (/\sdata-atlas-fallback(?=\s|=|>)/i.test(tag)) continue;
    const href = attribute(tag, 'href');
    if (href) result.add(href);
  }
  return [...result].sort();
}

function sharedHeaderDestinations(source, kind) {
  const fullAt = source.indexOf('export function applySharedHeader(');
  const railAt = source.indexOf('export function applyInstrumentRail(');
  if (fullAt < 0 || railAt < 0 || railAt >= fullAt) return undefined;
  if (kind === 'controls') return [];
  if (kind === 'rail') return authoredDestinations(source.slice(railAt, fullAt));
  const full = source.slice(fullAt);
  const rewriting = full.match(/\bheader\s*=\s*header\.replace\([\s\S]{0,500}?\);/)?.[0];
  return [authoredDestinations(full), codeProjection(rewriting)];
}

function atlasDestinations(source) {
  const sectors = declaration(source, 'SECTORS');
  if (!Array.isArray(sectors) || !sectors.length) return undefined;
  const paths = new Set();
  for (const sector of sectors) {
    if (!Array.isArray(sector?.links)) return undefined;
    for (const entry of sector.links) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !entry[0]) return undefined;
      paths.add(entry[0]);
    }
  }
  const routeRule = source.match(/^[ \t]*function routeHref\(route\)\s*\{[^\r\n]*\}/m)?.[0]?.trim() ?? null;
  return [[...paths].sort(), routeRule];
}

function compilerProjection(source, kind, pagePath) {
  // Partition the normal-page renderer and published lab renderer. Release
  // boilerplate/sitemap writing, XR dependency copies, and imports are not
  // publication changes. Keep metadata, shared links and structured output.
  const theme = codeProjection(between(source, 'function stellarTheme(', 'const homeHeader'));
  const themes = declaration(source, 'themePages');
  const id = pagePath.replace(/\/index\.html$/, '').split('/').at(-1).replace(/\.html$/, '');
  const family = kind === 'lab' ? 'lab' : id === 'index' ? 'home' :
    Object.entries(themes ?? {}).find(([, members]) => Array.isArray(members) && members.includes(id))?.[0] ?? 'community';
  let renderer;
  let disclosure = null;
  if (kind === 'ordinary') {
    renderer = codeProjection(between(source, 'function removeUnsupportedStructuredData(', 'await Promise.all(SITE_PAGES.map(transformPage));'));
  } else {
    renderer = codeProjection(between(source, 'await Promise.all(experimentalPages.map(', 'await Promise.all(FLIGHT_EXEMPT_PAGES.map('));
    // A lab's own disclosure is a dated text input; neighbouring labs aren't.
    const labs = declaration(source, 'experimentalPages');
    if (!Array.isArray(labs)) return undefined;
    disclosure = labs.find(row => row[0] === pagePath)?.[1] ?? null;
  }
  return theme !== undefined && renderer !== undefined ? [family, theme, renderer, disclosure] : undefined;
}

function pathFrom(raw, href) {
  if (!raw || /^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(raw)) return undefined;
  try {
    const target = new URL(raw, new URL(href, 'https://build.invalid/'));
    if (target.origin === 'https://build.invalid') {
      const plain = decodeURIComponent(target.pathname).slice(1);
      if (plain && !/\\|\x00|(?:^|\/)\.\.(?:\/|$)/.test(plain)) return plain;
    }
  } catch {}
  return undefined;
}

function attribute(tag, name) {
  return new RegExp('(?:^|\\s)' + name + '=\\s*(["\'])(.*?)\\1', 'is').exec(tag)?.[2];
}

function collectRefs(html, pagePath) {
  const refs = new Set();
  const include = (value) => {
    const target = pathFrom(value, pagePath);
    if (target && !optionalDecoration.has(target)) refs.add(target);
  };
  const clean = html.replace(/<!--[\s\S]*?-->|(<script\b[^>]*>)[\s\S]*?<\/script>/gi, (_, start) => start ?? '');
  for (const t of clean.matchAll(/<(?:script|link|img|source)\b[^>]*>/gi)) {
    const tag = t[0];
    if (/^<link\b/i.test(tag)) {
      if (/^(?:stylesheet|modulepreload)$/i.test(attribute(tag, 'rel') ?? '')) include(attribute(tag, 'href'));
    } else {
      include(attribute(tag, 'src'));
      const srcset = attribute(tag, 'srcset');
      if (srcset && !srcset.startsWith('data:')) srcset.split(',').forEach(item => include(item.trim().split(/\s+/)[0]));
    }
  }
  return refs;
}

function literalDependencies(source, modulePath, pagePath) {
  const deps = new Set();
  if (source === undefined) return deps;
  const add = (value, base) => {
    const target = pathFrom(value, base);
    if (/\.(?:m?js|json|css)$/i.test(target ?? '') && !optionalDecoration.has(target)) deps.add(target);
  };
  for (const match of source.matchAll(/\b(?:from\s*|import\s*\(\s*|import\s+)(["'])(\.{1,2}\/[^"'\r\n]+)\1/g)) add(match[2], modulePath);
  for (const match of source.matchAll(/\bnew\s+URL\(\s*(["'])([^"'\r\n]+)\1\s*,\s*import\.meta\.url\s*\)/g)) add(match[2], modulePath);
  for (const match of source.matchAll(/\b(?:fetch|new\s+Worker)\(\s*(["'])([^"'\r\n]+)\1/g)) add(match[2], pagePath);
  // The static Pages build also has small legacy bootstraps that append a
  // versioned script relative to the current module instead of importing it.
  // Match an actual script-producing function, not arbitrary calls to load().
  for (const loader of source.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)\s*=>\s*new\s+Promise\([\s\S]{0,1200}?document\.createElement\(\s*['"]script['"]\s*\)[\s\S]{0,450}?\.src\s*=\s*versionedUrl\(\s*\2\s*\)\.href/g)) {
    const functionName = loader[1].replaceAll('$', '\\$');
    const call = new RegExp('(?:^|[^\\w$])' + functionName + '\\(\\s*(["\\\'])([^"\\\'\\r\\n]+)\\1\\s*\\)', 'g');
    for (const match of source.matchAll(call)) add(match[2], modulePath);
  }
  return deps;
}

function lineParents(git, commit) {
  const info = git('cat-file', '-p', commit);
  if (info === undefined) return undefined;
  const parent = info.split('\n\n', 1)[0].match(/^parent (\w+)$/m)?.[1];
  if (parent && git('cat-file', '-t', parent)?.trim() !== 'commit') return undefined;
  return parent || null; // null is a genuine root; undefined is unavailable history
}

export function pageLastModified(pages, htmlByPath, { cwd = process.cwd(), labPaths = new Set() } = {}) {
  const git = gitReader(cwd);
  const files = new Set((git('ls-files', '-z') ?? '').split('\0'));
  const result = new Map();
  const sources = new Map();
  const parents = new Map();
  const logByPath = new Map();
  const read = (ref, file) => {
    const k = ref + ':' + file;
    if (!sources.has(k)) sources.set(k, git('show', k));
    return sources.get(k);
  };
  function parentFor(ref) {
    if (!parents.has(ref)) parents.set(ref, lineParents(git, ref));
    return parents.get(ref);
  }
  function readLog(files, limit) {
    if (!files.length) return [];
    const raw = git('log', '--first-parent', '--format=%H%x09%cI',
      ...(limit ? ['-n', String(limit)] : []), '--', ...files) ?? '';
    return raw.trim().split('\n').filter(Boolean).map(line => line.split('\t'))
      .filter(([id, date]) => /^[\da-f]{40,64}$/.test(id) && formatDate(date));
  }
  function snapshots(file) {
    if (!logByPath.has(file)) {
      logByPath.set(file, readLog([file]).flatMap(([id, stamp]) => {
        const parent = parentFor(id);
        if (parent === undefined) return [];
        const after = read(id, file);
        const before = parent === null ? undefined : read(parent, file);
        // A failed blob read in a partial/broken checkout isn't evidence of a
        // new file. An available parent tree can independently prove absence.
        if ((after === undefined && git('ls-tree', '-z', id, '--', file) !== '')
            || (parent && before === undefined && git('ls-tree', '-z', parent, '--', file) !== '')) return [];
        return [[formatDate(stamp), after, before]];
      }));
    }
    return logByPath.get(file);
  }
  const fingerprints = new Map();
  function changedAt(file, project, cacheKey) {
    for (const [stamp, after, before] of snapshots(file)) {
      const cached = (source) => {
        if (source === undefined) return undefined;
        const key = file + '::' + cacheKey;
        if (!fingerprints.has(key)) fingerprints.set(key, new Map());
        const bySource = fingerprints.get(key);
        if (!bySource.has(source)) bySource.set(source, project(source));
        return bySource.get(source);
      };
      const a = cached(after), b = cached(before);
      // Do not invent a date across an unsupported dialect or missing Git object.
      if ((after !== undefined && a === undefined) || (before !== undefined && b === undefined)) continue;
      if (!same(a, b)) return stamp;
    }
    return undefined;
  }
  const parsedRegistry = new Map();
  const registry = (source, pagePath) => {
    if (!parsedRegistry.has(source)) parsedRegistry.set(source, registryProjection(source));
    const parsed = parsedRegistry.get(source);
    if (!parsed?.canonicalRule) return undefined;
    const descriptor = parsed.index.get(pagePath);
    return descriptor ? [parsed.origin, parsed.canonicalRule, descriptor, parsed.flight.get(pagePath) ?? null] : null;
  };

  const references = new Map(pages.map(page => [page.path, collectRefs(htmlByPath.get(page.path) ?? '', page.path)]));
  const styleFrequency = new Map();
  for (const refs of references.values()) {
    for (const file of refs) if (file.endsWith('.css')) styleFrequency.set(file, (styleFrequency.get(file) ?? 0) + 1);
  }

  for (const page of pages) {
    const html = htmlByPath.get(page.path) ?? '';
    const kind = labPaths.has(page.path) ? 'lab' : 'ordinary';
    const refs = references.get(page.path);
    const scoped = [page.path];
    for (const file of refs) {
      // Shared decorative skin alone isn't a substantial publication change;
      // a route's dedicated stylesheet and its actual runtime/media are.
      if (!file.endsWith('.css') || styleFrequency.get(file) === 1) scoped.push(file);
    }
    const seen = new Set(scoped);
    for (let i = 0; i < scoped.length; i++) {
      const file = scoped[i];
      if (!/\.m?js$/i.test(file) || !files.has(file)) continue;
      for (const dep of literalDependencies(read('HEAD', file), file, page.path)) {
        if (files.has(dep) && !seen.has(dep)) { seen.add(dep); scoped.push(dep); }
      }
    }
    const latestSource = readLog([...new Set(scoped)].filter(file => files.has(file) && file !== ATLAS), 1)[0];
    const header = html.includes('data-shared-site-header="home-v1"') ? 'full'
      : html.includes('data-instrument-rail') ? 'rail' : html.includes('sky-utilities') ? 'controls' : null;
    const shared = [
      html.includes('data-stellar-field-relay') && 'scripts/stellar-field-relay.mjs',
      html.includes('data-commons-deck=') && 'scripts/stellar-commons.mjs',
    ].filter(Boolean);
    const latestShared = readLog(shared.filter(file => files.has(file)), 1)[0];
    const candidates = [
      latestSource && parentFor(latestSource[0]) !== undefined && formatDate(latestSource[1]),
      latestShared && parentFor(latestShared[0]) !== undefined && formatDate(latestShared[1]),
      changedAt(REGISTRY, src => registry(src, page.path), page.path),
      changedAt(COMPILER, src => compilerProjection(src, kind, page.path), page.path),
      header && changedAt('index.html', src => headerPart(src, header), header),
      header && changedAt(HEADER_FACTORY, src => sharedHeaderDestinations(src, header), header),
      seen.has(ATLAS) && changedAt(ATLAS, atlasDestinations, 'destinations'),
    ];
    const date = candidates.filter(Boolean).sort().at(-1)?.slice(0, 10);
    if (date) result.set(page.path, date);
  }
  return result;
}
