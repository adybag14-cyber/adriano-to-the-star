// Dates describe substantial page inputs, not the date of a build or a registry
// edit. Inspect committed source only; never interpret a historical JS module.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const REGISTRY = 'scripts/site-pages.mjs';
const COMPILER = 'scripts/prepare-production-pages.mjs';
const HEADER_FACTORY = 'scripts/shared-site-header.mjs';
const HEADER_RUNTIME = 'site-header.js';
const ATLAS = 'navigation.js';
const LOCALIZER = 'i18n.js';
const LOSSLESS_PICTURES = 'scripts/sitemap-lossless-pictures.json';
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


// A shared header can close its own native disclosure without changing content.
// Recognize only a selector-only helper with this pure effect, and its two
// direct event bindings. Everything outside those spans (and the entire
// source when the shape is unfamiliar) retains ordinary source dating.
function sharedHeaderRuntimeProjection(source) {
  const candidates = [...source.matchAll(/^([ \t]*)const ([A-Za-z_$][\w$]*) = '([^'\r\n]+)';\r?\n\1const ([A-Za-z_$][\w$]*) = (\([A-Za-z_$][\w$]*\)|[A-Za-z_$][\w$]*) => \{\r?\n([^\r\n]+)\r?\n\1\};\r?\n/gm)];
  if (candidates.length !== 1) return source;
  const [, , selector, list, close, parameter, body] = candidates[0];
  const operation = /^[ \t]*if \(([A-Za-z_$][\w$]*)\?\.open && ([A-Za-z_$][\w$]*) && !\1\.contains\(\2\)\) \1\.open = false;$/.exec(body);
  if (!operation || operation[2] !== parameter.replace(/^\(|\)$/g, '')) return source;
  const disclosure = operation[1];
  const safeSelector = value => /^(?:[.#][a-z][\w-]*(?:\[aria-expanded="true"\])?|\[data-[a-z][\w-]*\])$/i.test(value);
  if (!list.split(',').every(value => safeSelector(value.trim()))
      || !source.includes("const " + disclosure + " = header.querySelector('.mobile-menu');")) return source;

  const escape = word => word.replace(/[$]/g, '\\$');
  const references = name => [...source.matchAll(new RegExp('(?:^|[^\\w$])' + escape(name) + '(?![\\w$])', 'g'))].length;
  if (references(selector) !== 2 || references(close) !== 3) return source;
  const click = [...source.matchAll(new RegExp('^[ \\t]*' + escape(close)
    + '\\(event\\.target\\.closest\\(' + escape(selector) + '\\)\\);\\r?\\n', 'gm'))];
  const keys = [...source.matchAll(/^(?:[ \t]*\/\/[^\r\n]*\r?\n)?[ \t]*if \(event\.key === 'Enter' \|\| event\.key === ' '\) \{\r?\n[ \t]+([A-Za-z_$][\w$]*)\(event\.target\.closest\('([^'\r\n]+)'\)\);\r?\n[ \t]*\}\r?\n/gm)]
    .filter(match => match[1] === close && safeSelector(match[2]));
  if (click.length !== 1 || keys.length !== 1) return source;

  const clickListener = source.indexOf("header.addEventListener('click', event => {");
  const keyboardListener = source.indexOf("header.addEventListener('keydown', (event) => {");
  const listenerEnd = keyboardListener < 0 ? -1 : source.indexOf('\n    });', keyboardListener);
  if (!(candidates[0].index < clickListener && clickListener < click[0].index
      && click[0].index < keyboardListener && keyboardListener < keys[0].index
      && keys[0].index + keys[0][0].length <= listenerEnd + 1)) return source;
  return [candidates[0], click[0], keys[0]].sort((a, b) => b.index - a.index)
    .reduce((text, part) => text.slice(0, part.index) + text.slice(part.index + part[0].length), source);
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

// Preference storage, requests, menu labels and focus rules are shared chrome.
// Publication dates follow the localized material actually available on the page.
function languageConfiguration(source) {
  if (source == null) return undefined;
  const languages = declaration(source, 'LANGUAGES');
  const meta = declaration(source, 'PAGE_META_KEYS');
  const bindings = declaration(source, 'PAGE_BINDINGS');
  const map = name => declaration(source.replace(new RegExp(
    String.raw`(^[ \t]*const ${name}\s*=\s*)new Map\s*\(`, 'm'), '$1'), name);
  const common = map('COMMON_TEXT_KEYS');
  const placeholders = map('COMMON_PLACEHOLDER_KEYS');
  const validEntries = list => Array.isArray(list) && list.every(row =>
    Array.isArray(row) && row.length === 2 && row.every(value => typeof value === 'string'));
  if (!Array.isArray(languages) || !languages.length
      || languages.some(row => !/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(row?.code ?? ''))
      || !meta || Array.isArray(meta) || !bindings || Array.isArray(bindings)
      || !validEntries(common) || !validEntries(placeholders)) return undefined;
  return { locales: [...new Set(languages.map(row => row.code))].sort(), meta, bindings,
    common: new Map(common), placeholders: new Map(placeholders) };
}

function plainText(s) {
  const entities = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", hellip:'…', nbsp:' ' };
  return s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, key) => {
    if (key[0] !== '#') return entities[key.toLowerCase()] ?? whole;
    const point = key[1].toLowerCase() === 'x' ? Number.parseInt(key.slice(2), 16) : Number(key.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  }).trim();
}

function pageLanguageInput(html, pagePath, scripts) {
  const clean = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const keys = new Set();
  const readDeclaredKeys = text => {
    for (const match of text.matchAll(/(?:^|[\s<])data-i18n(?:-(?:placeholder|aria-label|title))?\s*=\s*(['"])([\w.-]+)\1/g)) keys.add(match[2]);
  };
  readDeclaredKeys(clean);
  // Inline and page-associated scripts may create matching markup after load.
  for (const script of scripts) {
    readDeclaredKeys(script);
    for (const match of script.matchAll(/\b(?:window\.t|(?:window\.)?i18n(?:\(\))?\.t)\(\s*(['"])([\w.-]+)\1/g)) keys.add(match[2]);
  }
  const common = new Set();
  for (const item of clean.matchAll(/<(button|a|label|h2|h3|option|[\w-]+\b[^>]*role=["']button["'])\b([^>]*)>([^<]*)<\//gi)) {
    if (!attribute(item[2], 'data-i18n') && item[3]) common.add(plainText(item[3]));
  }
  const placeholders = new Set();
  for (const item of clean.matchAll(/<(?:input|textarea)\b[^>]*>/gi)) {
    const value = attribute(item[0], 'placeholder');
    if (value && !attribute(item[0], 'data-i18n-placeholder')) placeholders.add(plainText(value));
  }
  return { filename: pagePath.split('/').at(-1), keys: [...keys], common: [...common].sort(), placeholders: [...placeholders].sort() };
}

function inferredKeys(config, page) {
  const meta = config.meta[page.filename];
  const bindings = config.bindings[page.filename] ?? [];
  if (!Array.isArray(bindings)) return undefined;
  return {
    meta: typeof meta === 'string' ? meta : null,
    bindings,
    common: page.common.flatMap(name => config.common.has(name) ? [[name, config.common.get(name)]] : []),
    placeholders: page.placeholders.flatMap(name => config.placeholders.has(name) ? [[name, config.placeholders.get(name)]] : []),
  };
}

function localeProjection(source, page) {
  const config = languageConfiguration(source);
  if (!config) return undefined;
  const inferred = inferredKeys(config, page);
  const route = codeProjection(between(source, '  function currentFile(', '  class I18n'));
  const render = between(source, '    resolve(', '    observeDynamicContent(');
  if (!inferred || !route || !render) return undefined;
  // These assignments may move as the menu lifecycle changes; a real
  // change of direction rules still affects the localized output.
  const languageAttribute = /document\.documentElement\.(?:lang|dir)\s*=\s*([^;\r\n]+);/g;
  const stateLine = /^[ \t]*document\.documentElement\.(?:lang|dir)\s*=[^;\r\n]+;[ \t]*(?:\/\/[^\r\n]*)?\r?\n/gm;
  const directions = [...source.matchAll(languageAttribute)]
    .filter(match => match[0].startsWith('document.documentElement.dir'))
    .map(match => match[1].trim());
  return [config.locales, inferred, route,
    codeProjection(render.replace(stateLine, '').replace(languageAttribute, '')), [...new Set(directions)].sort(), authoredDestinations(source)];
}

function localeBundleProjection(source, keys, dictionaries) {
  if (!dictionaries.has(source)) {
    let data;
    try { data = JSON.parse(source); } catch {}
    dictionaries.set(source, data && typeof data === 'object' && !Array.isArray(data) ? data : undefined);
  }
  const bundle = dictionaries.get(source);
  if (!bundle) return undefined;
  return keys.map(key => {
    const value = key.split('.').reduce((object, part) =>
      object != null && Object.hasOwn(object, part) ? object[part] : undefined, bundle);
    return value == null ? null : String(value);
  });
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


// A record describes an independently reviewed lossless encoding, not an
// assertion made by HTML. The build never accepts it for assets other than
// the two exact Git blobs that passed decoded RGBA and browser presentation
// comparison. No manifest entry can exempt substantive page HTML or CSS.
function losslessPictureRecords(source) {
  let registry;
  try { registry = JSON.parse(source); } catch { return new Map(); }
  if (!registry || registry.version !== 1 || !Array.isArray(registry.pictures)) return new Map();
  const validPath = value => typeof value === 'string' && /^[\w./-]+$/.test(value) &&
    value.split('/').every(part => part && part !== '.' && part !== '..') && !value.startsWith('/');
  const hash = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
  const size = value => Number.isSafeInteger(value) && value >= 1 && value <= 16384;
  const records = new Map();
  for (const row of registry.pictures) {
    if (!row || !validPath(row.original) || !validPath(row.alternative) ||
        !row.original.endsWith('.png') || !row.alternative.endsWith('.webp') ||
        !hash(row.originalBlob) || !hash(row.alternativeBlob) || row.originalBlob === row.alternativeBlob ||
        typeof row.decodedRGBA256 !== 'string' || !/^[a-f0-9]{64}$/.test(row.decodedRGBA256) ||
        !size(row.width) || !size(row.height) || records.has(row.alternative)) return new Map();
    records.set(row.alternative, row);
  }
  return records;
}

function uniqueImageAttribute(tag, name) {
  const fields = [...tag.matchAll(/\s+([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
    .filter(field => field[1].toLowerCase() === name);
  if (fields.length !== 1) return undefined;
  return fields[0][2] ?? fields[0][3] ?? fields[0][4];
}

function losslessPictureProjection(html, pagePath, ref, records, gitBlobId) {
  if (!records.size || typeof html !== 'string') return { html, eligible: false };
  const rawPicture = /<!--[\s\S]*?-->|<(script|style|textarea|title|xmp)\b[^>]*>[\s\S]*?<\/\1\s*>|(<picture(?:\s[^>]*)?>)([\s\S]*?)(<\/picture\s*>)/gi;
  const simplePicture = /^(\s*)(<source\b[^>]*>)(\s*)(<img\b[^>]*>)(\s*)$/i;
  const sourceFields = /^<source\s+(?:(srcset)\s*=\s*(["'])([\w./-]+)\2\s+type\s*=\s*(["'])image\/webp\4|type\s*=\s*(["'])image\/webp\5\s+(srcset)\s*=\s*(["'])([\w./-]+)\7)\s*\/?>$/i;
  const localUrl = value => typeof value === 'string' && /^[\w./-]+$/.test(value) ? pathFrom(value, pagePath) : undefined;
  const fallbackOnly = /^\s*(<img\b[^>]*>)\s*$/i;
  const knownFallback = (img, row) => localUrl(uniqueImageAttribute(img, 'src')) === row.original &&
    uniqueImageAttribute(img, 'width') === String(row.width) &&
    uniqueImageAttribute(img, 'height') === String(row.height) &&
    !/\s(?:srcset|sizes)\s*(?:=|\/?>)/i.test(img) &&
    gitBlobId(ref, row.original) === row.originalBlob;
  let eligible = false;
  const projected = html.replace(rawPicture, (whole, rawText, opening, children, closing) => {
    if (rawText || !opening) return whole; // comments and literal text are not images
    const parts = simplePicture.exec(children);
    if (!parts) {
      const img = fallbackOnly.exec(children)?.[1];
      if (img && [...records.values()].some(row => knownFallback(img, row))) eligible = true;
      return whole; // conditions, multiple alternatives, or extra markup stay dated
    }
    const [, lead, source, between, img, tail] = parts;
    const attributes = sourceFields.exec(source);
    if (!attributes) return whole;
    const alternate = localUrl(attributes[3] ?? attributes[8]);
    const row = records.get(alternate);
    if (!row || !knownFallback(img, row) || gitBlobId(ref, row.alternative) !== row.alternativeBlob) return whole;
    eligible = true;
    // Preserve one authored indentation when there was one. Do not
    // normalize the retained image, caption, wrapper, links or surrounding HTML.
    return opening + (lead || between) + img + tail + closing;
  });
  return { html: projected, eligible };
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
  const localizedDictionaries = new Map();
  const localizer = files.has(LOCALIZER) ? languageConfiguration(read('HEAD', LOCALIZER)) : undefined;
  function changedAt(file, project, cacheKey, missing) {
    for (const [stamp, after, before] of snapshots(file)) {
      const cached = (source) => {
        if (source === undefined) return missing;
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

  const mediaRecords = losslessPictureRecords(files.has(LOSSLESS_PICTURES) ? read('HEAD', LOSSLESS_PICTURES) : undefined);
  const mediaBlobIds = new Map();
  const mediaBlobId = (ref, file) => {
    const key = ref + ':' + file;
    if (!mediaBlobIds.has(key)) {
      const record = git('ls-tree', '-z', ref, '--', file);
      const [info, filename] = record?.split('\t') ?? [];
      const id = filename === file + '\0' && /^100644 blob ([a-f0-9]{40}|[a-f0-9]{64})$/.exec(info ?? '')?.[1];
      mediaBlobIds.set(key, id || undefined);
    }
    return mediaBlobIds.get(key);
  };
  const normalizeMedia = (source, pagePath, ref) =>
    losslessPictureProjection(source, pagePath, ref, mediaRecords, mediaBlobId);
  const optimizedPages = new Set();
  const references = new Map(pages.map(page => {
    const emitted = htmlByPath.get(page.path) ?? '';
    const projected = normalizeMedia(emitted, page.path, 'HEAD');
    if (projected.eligible && normalizeMedia(read('HEAD', page.path), page.path, 'HEAD').eligible) {
      optimizedPages.add(page.path);
      return [page.path, collectRefs(projected.html, page.path)];
    }
    return [page.path, collectRefs(emitted, page.path)];
  }));

  function authoredPageDate(pagePath) {
    for (const [id, stamp] of readLog([pagePath])) {
      const parent = parentFor(id);
      if (parent === undefined) return formatDate(stamp);
      const after = read(id, pagePath);
      const before = parent === null ? undefined : read(parent, pagePath);
      if (after === undefined || before === undefined) return formatDate(stamp);
      if (normalizeMedia(after, pagePath, id).html !== normalizeMedia(before, pagePath, parent).html) return formatDate(stamp);
    }
    return undefined;
  }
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
    const hasLocalizer = seen.has(LOCALIZER) && localizer;
    const representationOnly = optimizedPages.has(page.path);
    const latestSource = readLog([...new Set(scoped)].filter(file =>
      files.has(file) && file !== ATLAS && file !== HEADER_RUNTIME && !(hasLocalizer && file === LOCALIZER) &&
      !(representationOnly && file === page.path)), 1)[0];
    const localized = [];
    if (hasLocalizer) {
      const inline = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]);
      const scripts = scoped.filter(file => /\.m?js$/i.test(file) && file !== LOCALIZER && files.has(file))
        .map(file => read('HEAD', file) ?? '');
      const input = pageLanguageInput(html, page.path, [...inline, ...scripts]);
      localized.push(changedAt(LOCALIZER, source => localeProjection(source, input), 'locale:' + page.path));
      const inferred = inferredKeys(localizer, input);
      const keys = inferred && [...new Set([...input.keys,
        ...(inferred.meta ? ['pages.' + inferred.meta + '.title', 'pages.' + inferred.meta + '.subtitle'] : []),
        ...inferred.bindings.map(row => row[1]), ...inferred.common.map(row => row[1]),
        ...inferred.placeholders.map(row => row[1]),
      ].filter(key => typeof key === 'string'))].sort();
      if (keys?.length) {
        const keyScope = 'localized-content:' + keys.join(',');
        for (const locale of localizer.locales) {
          const file = 'translations/' + locale + '.json';
          localized.push(changedAt(file,
            source => localeBundleProjection(source, keys, localizedDictionaries), keyScope, keys.map(() => null)));
        }
      }
    }
    const header = html.includes('data-shared-site-header="home-v1"') ? 'full'
      : html.includes('data-instrument-rail') ? 'rail' : html.includes('sky-utilities') ? 'controls' : null;
    const shared = [
      html.includes('data-stellar-field-relay') && 'scripts/stellar-field-relay.mjs',
      html.includes('data-commons-deck=') && 'scripts/stellar-commons.mjs',
    ].filter(Boolean);
    const latestShared = readLog(shared.filter(file => files.has(file)), 1)[0];
    const candidates = [
      representationOnly && authoredPageDate(page.path),
      latestSource && parentFor(latestSource[0]) !== undefined && formatDate(latestSource[1]),
      latestShared && parentFor(latestShared[0]) !== undefined && formatDate(latestShared[1]),
      changedAt(REGISTRY, src => registry(src, page.path), page.path),
      changedAt(COMPILER, src => compilerProjection(src, kind, page.path), page.path),
      header && changedAt('index.html', src => headerPart(src, header), header),
      header && changedAt(HEADER_FACTORY, src => sharedHeaderDestinations(src, header), header),
      seen.has(ATLAS) && changedAt(ATLAS, atlasDestinations, 'destinations'),
      seen.has(HEADER_RUNTIME) && changedAt(HEADER_RUNTIME, sharedHeaderRuntimeProjection, 'header-runtime'),
      ...localized,
    ];
    const date = candidates.filter(Boolean).sort().at(-1)?.slice(0, 10);
    if (date) result.set(page.path, date);
  }
  return result;
}
