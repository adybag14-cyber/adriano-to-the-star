import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pageLastModified } from '../../scripts/sitemap-lastmod.mjs';

const old = '2026-04-01';
const cd = day => '2026-04-' + String(day).padStart(2, '0');
const routes = ['a.html','b.html','business-promise.html','experimental/lab/index.html','experimental/lab-two/index.html'];
const pages = routes.map(path => ({ path }));
const labs = new Set(routes.slice(3));
const ancestor = (scope, suffix) => scope + '/' + suffix;
const header = '<header class="site-header"><a href="/catalog">Catalogue</a></header>';
const page = (body, head = '') => '<!doctype html><html lang="en"><head>' + head + '</head><body>' + body + '</body></html>';
const atlas = (destination = 'catalogue.html', label = 'Catalogue', readiness = '') => `
(() => {
  const SECTORS = [{ key:'work', title:'Work', links:[['${destination}', '${label}']] }];
  function routeHref(route) { return route; }
  ${readiness}
})();
`;
const sharedHeader = (destination = '/catalogue', fallback = '') => `
export function applyInstrumentRail() {
  return '<a class="rail-home" href="/">Home</a>' + '${fallback}';
}
export function applySharedHeader() {
  return '<nav><a href="${destination}">Catalogue</a></nav>';
}
`;
const ordinary = src => page('<header data-shared-site-header="home-v1"></header><main>Editorial page.</main>', src);
const html = new Map([
  [routes[0], ordinary('<script src="navigation.js" defer></script><script src="entry.js" defer></script><link rel="stylesheet" href="shared.css">')],
  [routes[1], ordinary('<script src="navigation.js" defer></script><link rel="stylesheet" href="shared.css">')],
  [routes[2], ordinary('<script src="navigation.js" defer></script><script src="animations.js" defer></script><link rel="stylesheet" href="shared.css">')],
  [routes[3], page('<main>A lab.</main>', '<script src="../../lab-runtime.js"></script>')],
  [routes[4], page('<main>Another lab.</main>')]
]);
const registry = (bTitle = 'B', reordered = false, origin = 'https://example.invalid') => {
  const rows = [
    "['a.html', 'A', 'First route', { breadcrumbI18n:'common.a', indexable:true }]",
    "['b.html', '" + bTitle + "', 'Second route']",
    "['business-promise.html', 'Business Promise', 'Control']",
  ];
  if (reordered) {
    rows.reverse();
    rows[2] = "['a.html', 'A', 'First route', { indexable:true, /* no output */ breadcrumbI18n:'common.a' }]";
  }
  return "export const SITE_ORIGIN = '" + origin + "';\n" +
    "export const INDEXABLE_LABS = [{path:'experimental/lab/index.html',title:'Lab',description:'Experiment'},{path:'experimental/lab-two/index.html',title:'Lab two',description:'Experiment'}];\n" +
    "export const FLIGHT_EXEMPT_PAGES = [];\n" +
    "export const SITE_PAGES = [\n" + rows.join(',\n') + "\n];\n" +
    'export function canonicalUrl(page) { return SITE_ORIGIN + "/" + page.path; }\n';
};
const compiler = (day = 1, description = 'Museum copy', labCopy = 'Lab disclosure') => `const themePages = {'landing':['business-promise']};
function stellarTheme(html) {
  return html;
}
const homeHeader = 'owned nav';
function removeUnsupportedStructuredData(value) {
  return {...value, description: '${description}', attachedLink:'/catalogue'};
}
await Promise.all(SITE_PAGES.map(transformPage));
const experimentalPages = [
  ['experimental/lab/index.html', '${labCopy}'],
  ['experimental/lab-two/index.html', 'Other lab']
];
await Promise.all(experimentalPages.map(renderLab));
await Promise.all(FLIGHT_EXEMPT_PAGES.map(renderExempt));
const dateOnly = ${day};
`;
function fixture() {
  const cwd = mkdtempSync(path.join(tmpdir(), 'sitemap-dates-git-'));
  const git = (args, env = {}) => execFileSync('git', args, { cwd, encoding:'utf8', stdio:['ignore', 'pipe', 'pipe'], env:{...process.env,...env} }).trim();
  git(['init','-q']); git(['config','user.email','database-fixture@example.invalid']); git(['config','user.name','Fictional fixture']); git(['config','commit.gpgsign','false']);
  function write(file, source) {
    const location = ancestor(cwd,file);
    mkdirSync(path.dirname(location), { recursive:true });
    writeFileSync(location, source);
  }
  function commit(day, label, files) {
    for (const [file, source] of Object.entries(files)) write(file, source);
    git(['add','--','.']);
    const stamp = cd(day) + 'T13:00:00+00:00';
    git(['commit','-q','-m',label], { GIT_AUTHOR_DATE:stamp,GIT_COMMITTER_DATE:stamp });
  }
  commit(1,'original authored sources', {
    ...Object.fromEntries(html), 'index.html':page(header+'<main>Home before.</main>'),
    'scripts/site-pages.mjs':registry(), 'scripts/prepare-production-pages.mjs':compiler(),
    'scripts/shared-site-header.mjs':sharedHeader(),
    'entry.js':"import { copy } from './entry-copy.js'; export const title = copy;",
    'entry-copy.js':'export const copy = "Original";',
    'navigation.js':atlas(), 'animations.js':'/* an idle animation */',
    'lab-runtime.js':'export const view = "original";', 'shared.css':':root{}',
  });
  return { cwd, git, write, commit, get:()=>Object.fromEntries(pageLastModified(pages,html,{cwd,labPaths:labs})), cleanup:()=>rmSync(cwd,{recursive:true,force:true}) };
}
const dates = (...days) => Object.fromEntries(routes.map((r,i)=>[r,days[i] ? cd(days[i]) : old]));
test('real Git: sibling metadata, row/property reorder and sitemap-only edits do not misdate other URLs', t => {
  const f=fixture(); t.after(f.cleanup);
  assert.deepEqual(f.get(),dates());
  f.commit(2,'change B metadata only',{ 'scripts/site-pages.mjs':registry('B refined') });
  assert.deepEqual(f.get(),dates(1,2));
  f.commit(3,'reorder/comment without any output change',{ 'scripts/site-pages.mjs':registry('B refined',true) });
  assert.deepEqual(f.get(),dates(1,2));
  f.commit(4,'alter unrelated date code',{ 'scripts/prepare-production-pages.mjs':compiler(4) });
  assert.deepEqual(f.get(),dates(1,2));
  f.commit(5,'home body alone, not reused elsewhere',{ 'index.html':page(header+'<main>Different observatory hero</main>') });
  assert.deepEqual(f.get(),dates(1,2));
});
test('real Git: page files, statically linked runtime, shared navigation, and actual shared header receive scoped dates', t => {
  const f=fixture(); t.after(f.cleanup);
  f.commit(2,'A runtime dependency',{ 'entry-copy.js':'export const copy = "Changed";' });
  assert.deepEqual(f.get(),dates(2));
  f.commit(3,'optional ambient design changes only',{ 'animations.js':'/* new animation only */','shared.css':':root{color:navy}' });
  assert.deepEqual(f.get(),dates(2));
  f.commit(4,'actual Atlas destination changed',{ 'navigation.js':atlas('new-citations.html') });
  assert.deepEqual(f.get(),dates(4,4,4));
  f.commit(5,'shared visible header link',{ 'index.html':page(header.replace('/catalog','/articles')+'<main>Home before.</main>') });
  assert.deepEqual(f.get(),dates(5,5,5));
  f.commit(6,'direct document and lab runtime',{ 'a.html':ordinary('<h2>New chapter</h2>'),'lab-runtime.js':'export const view = "updated";' });
  assert.deepEqual(f.get(),dates(6,5,5,6));
  assert.equal(readFileSync(ancestor(f.cwd,'business-promise.html'),'utf8'),html.get(routes[2]));
});
test('real Git: shared structured-data and lab disclosure have different applicability; canonical origin is global', t => {
  const f=fixture(); t.after(f.cleanup);
  f.commit(2,'normal renderer emits shared structured update',{ 'scripts/prepare-production-pages.mjs':compiler(1,'A new verified description') });
  assert.deepEqual(f.get(),dates(2,2,2));
  f.commit(3,'one lab updates the usage disclosure',{ 'scripts/prepare-production-pages.mjs':compiler(1,'A new verified description','More precise lab capabilities') });
  assert.deepEqual(f.get(),dates(2,2,2,3));
  f.commit(4,'true canonical origin change',{ 'scripts/site-pages.mjs':registry('B',false,'https://new.example.invalid') });
  assert.deepEqual(f.get(),dates(4,4,4,4,4));
});
test('real Git: a versioned dynamic script belongs to its consumer, not unrelated pages', t => {
  const f=fixture(); t.after(f.cleanup);
  const generated = new Map(html);
  generated.set(routes[3], page('<main>Versioned lesson.</main>', '<script src="../../boot.js"></script>'));
  f.commit(2,'introduce a static-literal dynamic script loader',{
    'boot.js':`const versionedUrl = name => new URL(name, location.href);
const startup = name => new Promise(resolve => {
  const node = document.createElement("script");
  node.src = versionedUrl(name).href;
  document.head.append(node);
});
startup("lesson.js");
const load = x => x;
load("irrelevant.js");`,
    'lesson.js':'const projectedStars = 20;', 'irrelevant.js':'const color = "pink";'
  });
  f.commit(3,'functional script changes',{ 'lesson.js':'const projectedStars = 30;' });
  f.commit(4,'unrelated generic load call',{ 'irrelevant.js':'const color = "blue";' });
  assert.deepEqual(Object.fromEntries(pageLastModified(pages,generated,{cwd:f.cwd,labPaths:labs})),dates(1,1,1,3));
});
test('no repository or shallow boundary is not an invented release date; visible commits in shallow git count', t => {
  const f=fixture(); t.after(f.cleanup);
  const bare = mkdtempSync(path.join(tmpdir(),'sitemap-dates-no-git-'));
  t.after(()=>rmSync(bare,{recursive:true,force:true}));
  assert.equal(pageLastModified(pages,html,{cwd:bare,labPaths:labs}).size,0);
  f.commit(2,'an unrelated file at the later shallow boundary',{ 'notes.txt':'No page output.' });
  f.commit(3,'touch only A',{ 'a.html':ordinary('This change is genuine') });
  const shallow = ancestor(bare,'shallow');
  execFileSync('git',['clone','-q','--depth','1',pathToFileURL(f.cwd).href,shallow]);
  assert.equal(pageLastModified(pages,html,{cwd:shallow,labPaths:labs}).size,0);
  const two = ancestor(bare,'two');
  execFileSync('git',['clone','-q','--depth','2',pathToFileURL(f.cwd).href,two]);
  assert.deepEqual(Object.fromEntries(pageLastModified(pages,html,{cwd:two,labPaths:labs})), { 'a.html': cd(3) });
});

test('real Git: generic Atlas readiness, names and fallback do not redate articles; relevant destinations and page logic do', t => {
  const f=fixture(); t.after(f.cleanup);
  const generated = new Map(html);
  generated.set(routes[3], page('<header data-instrument-rail></header><main>A rail study.</main>', '<script src="../../lab-runtime.js"></script>'));
  const get = () => Object.fromEntries(pageLastModified(pages,generated,{cwd:f.cwd,labPaths:labs}));
  f.commit(2,'same Atlas paths with new friendly labels and prior aliases',{
    'navigation.js':atlas('catalogue.html','Research catalogue','const aliases = {catalogue:"Old name"};'),
  });
  assert.deepEqual(get(),dates());
  f.commit(3,'only shared controls change readiness and expose an alternative native fallback',{
    'scripts/shared-site-header.mjs':sharedHeader('/catalogue','<a href="/#routes" data-atlas-fallback>Routes</a>'),
    'navigation.js':atlas('catalogue.html','Research catalogue','const showWhenReady = true;'),
  });
  assert.deepEqual(get(),dates());
  f.commit(4,'actual shared header anchor changes destination',{
    'scripts/shared-site-header.mjs':sharedHeader('/verified-documentation','<a href="/#routes" data-atlas-fallback>Routes</a>'),
  });
  assert.deepEqual(get(),dates(4,4,4));
  f.commit(5,'only a route-specific script changes function',{
    'entry-copy.js':'export const copy = "A real route-specific update";',
  });
  assert.deepEqual(get(),dates(5,4,4));
  f.commit(6,'real Atlas destination changes on pages which actually load it',{
    'navigation.js':atlas('verified-archive.html','Research catalogue','const showWhenReady = true;'),
  });
  assert.deepEqual(get(),dates(6,6,6));
  assert.equal(readFileSync(ancestor(f.cwd,'business-promise.html'),'utf8'),html.get(routes[2]));
});

const languageSource = (control = 'original', routeKey = 'first', direction = 'ltr', destination = '/routes', stateInRender = false) => `
  const LANGUAGES = [{code:'en',name:'English'},{code:'es',name:'Español'},{code:'fr',name:'Français'}];
  const COMMON_TEXT_KEYS = new Map([['Search','common.search'], ['Home','common.home']]);
  const COMMON_PLACEHOLDER_KEYS = new Map([['Search...','common.search']]);
  const PAGE_META_KEYS = {'b.html':'second'};
  const PAGE_BINDINGS = {'a.html':[['main h1','pages.${routeKey}.title']]};
  function currentFile() { return location.pathname.split('/').at(-1); }
  class I18n {
    init() { ${stateInRender ? '' : `document.documentElement.dir = '${direction}';`} this.createLanguageSwitcher(); }
    resolve(key) { return this.entries[key]; }
    bindLegacyContent(root) { this.bind(root); }
    applyTranslations(root) {
      document.documentElement.lang = this.currentLanguage;
${stateInRender ? `      document.documentElement.dir = '${direction}'; // State belongs to current content.
` : ''}      this.changeVisibleText(root);
    }
    observeDynamicContent() { this.observe(); }
    createLanguageSwitcher() { return '${control}<a href="${destination}">Routes</a>'; }
  }
`;
const bundles = (first = 'Primera', second = 'Segunda', unused = 'Otros') => JSON.stringify({
  pages:{first:{title:first},second:{title:second},neighbour:{title:unused}},
  common:{home:'Inicio', search:'Buscar'},
});
test('real Git: locale preference/menu maintenance and unapplied translation keys do not redate content', t => {
  const f=fixture(); t.after(f.cleanup);
  const generated = new Map(html);
  const locale = '<script src="/i18n.js?v=verified"></script>';
  generated.set(routes[0], page('<main><h1>First</h1><a href="/">Home</a></main>', locale+'<script src="entry.js"></script>'));
  generated.set(routes[1], page('<main><h1>Second</h1><input placeholder="Search..."></main>',locale));
  generated.set(routes[2], page('<main><h1>Editorial article control</h1><a href="/">Home</a></main>',locale));
  const get = () => Object.fromEntries(pageLastModified(pages,generated,{cwd:f.cwd,labPaths:labs}));
  f.commit(2,'introduce the content-bearing localization module and real translations',{
    'a.html':generated.get(routes[0]), 'b.html':generated.get(routes[1]),
    'i18n.js':languageSource(), 'translations/es.json':bundles()
  });
  assert.deepEqual(get(),dates(2,2,2));
  f.commit(3,'next-day change only to preferences, focus and menu rendering',{ 'i18n.js':languageSource('storage and focus repair','first','ltr','/routes',true) });
  assert.deepEqual(get(),dates(2,2,2));
  f.commit(4,'edit an unrelated dictionary key and add a bundle with only unused keys',{
    'translations/es.json':bundles(undefined,undefined,'No se utiliza'),
    'translations/fr.json':JSON.stringify({unused:'Non utilisé'})
  });
  assert.deepEqual(get(),dates(2,2,2));
  f.commit(5,'correct translated copy used on A only',{ 'translations/es.json':bundles('Primera corregida',undefined,'No se utiliza') });
  assert.deepEqual(get(),dates(5,2,2));
  f.commit(6,'change B authored lookup via new page material',{
    'translations/es.json':bundles('Primera corregida','Segunda corregida','No se utiliza')
  });
  assert.deepEqual(get(),dates(5,6,2));
  f.commit(7,'change genuine A-only title binding',{ 'i18n.js':languageSource('storage and focus repair','neighbour') });
  assert.deepEqual(get(),dates(7,6,2));
  f.commit(8,'change shared localization destination',{
    'i18n.js':languageSource('storage and focus repair','neighbour','ltr','/verified-route')
  });
  assert.deepEqual(get(),dates(8,8,8));
  f.commit(9,'change A-specific application logic',{ 'entry-copy.js':'export const copy = "observable content";' });
  assert.deepEqual(get(),dates(9,8,8));
  f.commit(10,'change normal page structured metadata',{
    'scripts/prepare-production-pages.mjs':compiler(1,'Updated substantive shared structured metadata')
  });
  assert.deepEqual(get(),dates(10,10,10));
  assert.equal(readFileSync(ancestor(f.cwd,'business-promise.html'),'utf8'),html.get(routes[2]));
});

test('real Git: localized shared labels, page-advertised accessible names and direction retain genuine dating', t => {
  const f=fixture(); t.after(f.cleanup);
  const generated = new Map(html);
  const locale = '<script src="/i18n.js"></script>';
  generated.set(routes[0], page('<main><button data-i18n-aria-label="tools.open">⋯</button></main>',locale));
  generated.set(routes[1], page('<p>Unrelated article.</p>',locale));
  generated.set(routes[2], page('<h1>Editorial control</h1><a href="/">Home</a>',locale));
  const get = () => Object.fromEntries(pageLastModified(pages,generated,{cwd:f.cwd,labPaths:labs}));
  const original = { common:{home:'Inicio'},tools:{open:'Abrir'} };
  f.commit(2,'initial shared language capability',{
    'i18n.js':languageSource(),
    'translations/es.json':JSON.stringify(original),
  });
  assert.deepEqual(get(),dates(2,2,2));
  f.commit(3,'update translated accessible name used only by A',{
    'translations/es.json':JSON.stringify({...original,tools:{open:'Abrir el instrumento'}})
  });
  assert.deepEqual(get(),dates(3,2,2));
  f.commit(4,'advance only uses of the translated common label',{
    'translations/es.json':JSON.stringify({common:{home:'Página principal'},tools:{open:'Abrir el instrumento'}})
  });
  assert.deepEqual(get(),dates(3,2,4));
  f.commit(5,'real writing direction change in localized document projection',{
    'i18n.js':languageSource('unchanged','first','rtl')
  });
  assert.deepEqual(get(),dates(5,5,5));
});


test('real Git: pure header disclosure coordination does not redate pages, but substantive or unfamiliar runtime changes do', t => {
  const f = fixture();
  t.after(f.cleanup);
  const rendered = new Map(html);
  for (const route of ['a.html', 'business-promise.html']) {
    rendered.set(route, rendered.get(route).replace('</head>', '<script src="site-header.js"></script></head>'));
  }
  const values = () => Object.fromEntries(pageLastModified(pages, rendered, { cwd: f.cwd, labPaths: labs }));
  const skeleton = destination => [
    '(() => {',
    "    const header = document.querySelector('[data-shared-site-header]');",
    "    const menu = header.querySelector('.mobile-menu');",
    "    const related = '/" + destination + "';",
    '    /* helper binding */',
    "    header.addEventListener('click', event => {",
    '        /* click binding */',
    '        if (event.target.matches("[data-route]")) location.href = related;',
    '    });',
    "    header.addEventListener('keydown', (event) => {",
    '        /* keyboard binding */',
    '    });',
    '})();',
    '',
  ].join('\n').replace(/^ *\/\* [a-z]+ binding \*\/\n/gm, '');
  const coordinated = (destination, extra = '') => skeleton(destination)
    .replace("    header.addEventListener('click'", [
      "    const controlList = '.chooser,#view-selector,[data-panel-toggle]';",
      '    const dismissDisclosure = (control) => {',
      '        if (menu?.open && control && !menu.contains(control)) menu.open = false;',
      extra,
      '    };',
      "    header.addEventListener('click'",
    ].filter(Boolean).join('\n'))
    .replace('        if (event.target.matches', '        dismissDisclosure(event.target.closest(controlList));\n        if (event.target.matches')
    .replace("    header.addEventListener('keydown', (event) => {\n", [
      "    header.addEventListener('keydown', (event) => {",
      '        // Isolate keyboard-only utility activation.',
      "        if (event.key === 'Enter' || event.key === ' ') {",
      "            dismissDisclosure(event.target.closest('.chooser[aria-expanded=\"true\"]'));",
      '        }',
      '',
    ].join('\n'));

  f.commit(2, 'shared header runtime starts owning these readers', { 'site-header.js': skeleton('catalogue') });
  assert.deepEqual(values(), dates(2,1,2));
  f.commit(3, 'coordinate only the existing native disclosure', { 'site-header.js': coordinated('catalogue') });
  assert.deepEqual(values(), dates(2,1,2));
  f.commit(3, 'allow the same pure disclosure helper with a bare arrow parameter', {
    'site-header.js': coordinated('catalogue').replace('(control) =>', 'control =>')
  });
  assert.deepEqual(values(), dates(2,1,2));
  f.commit(4, 'change a genuine navigational destination', { 'site-header.js': coordinated('source-index') });
  assert.deepEqual(values(), dates(4,1,4));
  f.commit(5, 'change a non-reader page-specific runtime', { 'entry-copy.js': 'export const copy = "Updated teaching contents";' });
  assert.deepEqual(values(), dates(5,1,4));
  const withDependency = "import './header-dependency.js';\n" + coordinated('source-index');
  f.commit(6,'add an actual header runtime dependency',{
    'site-header.js':withDependency, 'header-dependency.js':'export const feature = "Original";'
  });
  assert.deepEqual(values(), dates(6,1,6));
  f.commit(7,'change the newly discovered dependency',{ 'header-dependency.js':'export const feature = "Updated";' });
  assert.deepEqual(values(), dates(7,1,7));
  f.commit(8,'an unfamiliar helper with an additional effect must date the content', {
    'site-header.js':"import './header-dependency.js';\n" + coordinated('source-index', '        menu.dataset.routeMode = "source";')
  });
  assert.deepEqual(values(), dates(8,1,8));
});
