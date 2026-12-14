import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { FLIGHT_EXEMPT_PAGES, INDEXABLE_LABS, SITE_ORIGIN, SITE_PAGES, canonicalUrl } from './site-pages.mjs';
import { extractHomeHeader, applySharedHeader, applyInstrumentRail } from './shared-site-header.mjs';
import { STELLAR_WORKSPACES } from './stellar-workspaces.mjs';
import { engrave } from './stellar-plates.mjs';
import { appendCommonsDeck } from './stellar-commons.mjs';
import { insertFieldRelay } from './stellar-field-relay.mjs';

const publicRoot = path.resolve(process.argv[2] || 'public');
// Theme after the instrument-specific sheets; leave hand-offs and generated
// plots completely untouched. Full-screen tools own their viewport and renderer.
const themePages = {
  'atlas': ['database', 'database-analytics', 'ai-predictions', 'api', 'blog', 'space-dashboard', 'monitor', 'ai-metrics-dashboard', 'analytics-dashboard', 'ai-fairness', 'hiv-market-analysis'],
  'field': ['projects', 'stellar-ai', 'games', 'gta-6-videos', 'total-war-2', 'starsector-login', 'events', 'event-calendar'],
  'landing': ['about', 'book-online', 'business-promise', 'marketplace', 'shop', 'loyalty', 'privacy', 'newsletter', 'offline'],
  'instrument': ['education', 'tracker', 'star-maps', 'mechgen', 'brotli2-memory-profiler', 'exoplanet-pioneer', 'broadband-checker', 'galaxy-object-trading'],
};

function stellarTheme(html, route, lab = false) {
  if (route === 'starsector.html') return html;
  const prefix = '../'.repeat(route.split('/').length - 1);
  const id = route.replace(/\/index\.html$/, '').split('/').at(-1).replace(/\.html$/, '');
  const family = lab ? 'lab' : id === 'index' ? 'home' :
    Object.entries(themePages).find(([, pages]) => pages.includes(id))?.[0] || 'community';
  const layers = ['stellar-atlas', family === 'home' ? 'stellar-home' : lab ? 'stellar-labs' : 'stellar-pages'];
  if (family === 'instrument') layers.push('stellar-instruments');
  if (!lab && STELLAR_WORKSPACES.has(id)) layers.push('stellar-workspace');
  const includes = layers.map(layer => `<link rel="stylesheet" href="${prefix}${layer}.css">`);
  if (family === 'instrument') html = engrave(html, id);
  html = insertFieldRelay(html, route, family);
  if (lab && ['procedural-planets','fluid-nebula','galaxy-sim','nebula-sim'].includes(id)) {
    html = html.replace(/\s*<script\b[^>]*src=["'](?:\.\.\/)*stellar-labs\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi, '');
    includes.push(`<script src="${prefix}stellar-labs.js" defer></script>`);
  }
  if (family !== 'home' && html.includes('data-site-header="home"')) {
    includes.push(`<script src="${prefix}stellar-pages.js" defer></script>`);
    // One motion-aware sky. The old overlay would also run its own animation
    // loop, follow the mouse and put sections back at opacity zero.
    html = html.replace(/\s*<script\b[^>]*src=["'](?:\.\.\/)*(?:stellar-pages|universal-graphics)\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi, '')
      .replace(/\s*<div class="stellar-vista" aria-hidden="true"><\/div>/gi, '')
      .replace(/<main\b/i, '<div class="stellar-vista" aria-hidden="true"></div>\n<main');
  }
  return html.replace(/<body\b([^>]*)>/i, (_, attrs) =>
    `<body${attrs.replace(/\s+data-stellar-(?:page|family)="[^"]*"/g, '')} data-stellar-page="${id}" data-stellar-family="${family}">`)
    .replace(/\s*<link\b[^>]*href=["'](?:\.\.\/)*stellar-(?:atlas|home|labs|pages|instruments|workspace)\.css(?:\?[^"']*)?["'][^>]*>/gi, '')
    .replace(/<\/head>/i, `${includes.join('\n')}\n</head>`);
}

const homeHeader = extractHomeHeader(await fs.readFile(path.join(publicRoot, 'index.html'), 'utf8'));
const atmosphereSnapshot = JSON.parse(await fs.readFile(path.join(publicRoot, 'data/exoplanet-atmospheres.json'), 'utf8'));
const observatoryPointer = JSON.parse(await fs.readFile(path.join(publicRoot, 'data/observatory/current.json'), 'utf8'));
const observatoryManifest = JSON.parse(await fs.readFile(path.join(publicRoot, 'data/observatory', observatoryPointer.manifest.path), 'utf8'));
const legacyMegaEnginePattern = /\s*(?:<!--\s*MASTER MEGA-ENGINE ARCHITECTURE\s*-->)?\s*<script\b[^>]*src=["']\/?(?:universal-simulation-hub|void-warfare-engine|planetary-environment-engine|galactic-governance-engine|mining-resource-engine|xeno-intelligence-engine|quantum-propulsion-engine|intelligence-shadow-engine|fleet-command-mega-engine|deep-space-industry-engine|procedural-content-engine|galactic-commerce-engine|metaphysics-apotheosis-engine)\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi;
const retiredSupabaseScriptPattern = /\s*<script\b[^>]*src=["'][^"']*(?:@supabase\/supabase-js|supabase-config\.js|auth-supabase\.js|supabase-integration\.js)[^"']*["'][^>]*><\/script>/gi;
const googleFontPattern = /\s*<(?:link|style)\b[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>(?:<\/style>)?/gi;
const escapeHtml = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeJsonForHtml = value => JSON.stringify(value, null, 2).replaceAll('<', '\\u003c');

function releaseDate() {
  const candidates = [process.env.SITE_RELEASE_DATE, process.env.CI_COMMIT_TIMESTAMP];
  try {
    candidates.push(execFileSync('git', ['show', '-s', '--format=%cI', 'HEAD'], { encoding: 'utf8' }).trim());
  } catch {}
  for (const candidate of candidates) {
    if (!candidate) continue;
    const parsed = new Date(candidate);
    if (!Number.isNaN(parsed.valueOf())) return parsed.toISOString().slice(0, 10);
  }
  throw new Error('Unable to determine an accurate release date for the sitemap.');
}

function removeUnsupportedStructuredData(value) {
  if (Array.isArray(value)) return value.map(removeUnsupportedStructuredData).filter(item => item !== null);
  if (!value || typeof value !== 'object') return value;
  const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
  if (types.includes('BreadcrumbList') || types.includes('SearchAction') || types.includes('SpeakableSpecification')) return null;
  const result = {};
  for (const [key, child] of Object.entries(value)) {
    const cleaned = removeUnsupportedStructuredData(child);
    if (cleaned !== null && (!Array.isArray(cleaned) || cleaned.length)) result[key] = cleaned;
  }
  return result;
}

function normalizeStructuredData(html) {
  return html.replace(/<script\b([^>]*type=["']application\/ld\+json["'][^>]*)>([\s\S]*?)<\/script>/gi, (full, attributes, source) => {
    try {
      const cleaned = removeUnsupportedStructuredData(JSON.parse(source));
      if (cleaned === null || (Array.isArray(cleaned) && !cleaned.length)) return '';
      return `<script${attributes}>\n${escapeJsonForHtml(cleaned)}\n</script>`;
    } catch {
      return full;
    }
  });
}

function replaceTitle(html, title) {
  const tag = `<title>${escapeHtml(title)}</title>`;
  return /<title>[\s\S]*?<\/title>/i.test(html) ? html.replace(/<title>[\s\S]*?<\/title>/i, tag) : html.replace(/<head\b[^>]*>/i, match => `${match}\n${tag}`);
}

function removeHeadTag(html, pattern) {
  return html.replace(pattern, '');
}

function headMetadata(page) {
  const url = canonicalUrl(page);
  const prefix = page.path.includes('/') ? '../' : '';
  const robots = page.indexable ? 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1' : 'noindex,follow';
  const metadata = [
    '<meta name="ita-production-metadata" content="2026-09-09">',
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    `<meta name="robots" content="${robots}">`,
    '<meta name="googlebot" content="max-image-preview:large,max-snippet:-1,max-video-preview:-1">',
    '<meta name="theme-color" content="#050814">',
    '<meta name="color-scheme" content="dark">',
    `<link rel="icon" type="image/png" sizes="192x192" href="${prefix}images/icon-192x192.png">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:title" content="${escapeHtml(page.title)}">`,
    `<meta property="og:description" content="${escapeHtml(page.description)}">`,
    `<meta property="og:url" content="${url}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Adriano To The Star">',
    `<meta property="og:image" content="${SITE_ORIGIN}/images/bg-large.jpg">`,
    '<meta property="og:image:width" content="1905">',
    '<meta property="og:image:height" content="646">',
    '<meta property="og:image:alt" content="Adriano To The Star deep-space research interface">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escapeHtml(page.title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(page.description)}">`,
    `<meta name="twitter:image" content="${SITE_ORIGIN}/images/bg-large.jpg">`,
    '<meta name="twitter:image:alt" content="Adriano To The Star deep-space research interface">',
    `<link rel="stylesheet" href="${prefix}site-experience.css">`,
    `<link rel="stylesheet" href="${prefix}i18n-styles.css">`,
    `<link rel="stylesheet" href="${prefix}ita-music-player.css">`,
    `<link rel="stylesheet" href="${prefix}ita-universe-shell.css" data-ita-universe-shell>`,
    `<link rel="stylesheet" href="${prefix}observatory-experience.css">`,
    `<script src="${prefix}observatory-experience.js" defer></script>`
  ];
  // Pioneer consolidates its own ordered startup graph. Keep the shared visual
  // shell independent and load it after that graph instead of bundling it into
  // the simulation's systems payload.
  if (page.path !== 'exoplanet-pioneer.html') {
    metadata.push(`<script src="${prefix}ita-universe-shell.js" defer data-ita-universe-shell></script>`);
  }
  if (page.path === 'database.html') {
    const dataset = {
      '@context': 'https://schema.org', '@type': 'Dataset', '@id': `${url}#atmosphere-dataset`,
      name: 'Nearby exoplanet atmosphere metadata and physical parameters',
      description: 'A normalized NASA Exoplanet Archive research snapshot linking nearby planetary systems, published physical parameters, measurement provenance and planetary spectroscopy metadata. Model-generated geography is not an observation and is not included as measured data.',
      url: `${url}#atmosphere-catalog-panel`, dateModified: atmosphereSnapshot.generatedAt,
      creator: { '@type': 'Organization', name: 'NASA Exoplanet Archive', url: 'https://exoplanetarchive.ipac.caltech.edu/' },
      publisher: { '@type': 'Organization', name: 'Adriano To The Star', url: SITE_ORIGIN },
      isAccessibleForFree: true, keywords: ['exoplanets', 'planetary atmospheres', 'spectroscopy', 'astronomy'],
      isBasedOn: ['https://doi.org/10.26133/NEA12','https://doi.org/10.26133/NEA13','https://doi.org/10.26133/NEA36'],
      variableMeasured: ['Planet radius', 'Planet mass', 'Equilibrium temperature', 'Planetary spectrum metadata availability'],
      distribution: { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE_ORIGIN}/data/exoplanet-atmospheres.json` }
    };
    metadata.push(`<script id="ita-dataset-structured-data" type="application/ld+json">${escapeJsonForHtml(dataset)}</script>`);
  }
  return metadata.join('\n    ');
}

function breadcrumbFor(page, floating = false) {
  const depth = page.path.split('/').length - 1;
  const homeHref = depth ? '../' : '/';
  const crumbs = [{ name: 'Home', href: homeHref, url: `${SITE_ORIGIN}/`, i18n: 'common.home' }];
  if (page.parent) crumbs.push({ name: page.parent[0], href: depth ? `../${page.parent[1]}` : page.parent[1], url: `${SITE_ORIGIN}/${page.parent[1]}` });
  crumbs.push({ name: page.title.split('|')[0].trim(), href: null, url: canonicalUrl(page), i18n: page.breadcrumbI18n });
  const visible = crumbs.map((crumb, index) => {
    const i18n = crumb.i18n ? ` data-i18n="${escapeHtml(crumb.i18n)}"` : '';
    const content = crumb.href ? `<a href="${crumb.href}"${i18n}>${escapeHtml(crumb.name)}</a>` : `<span aria-current="page"${i18n}>${escapeHtml(crumb.name)}</span>`;
    return `<li>${content}${index < crumbs.length - 1 ? '<span aria-hidden="true">/</span>' : ''}</li>`;
  }).join('');
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': `${canonicalUrl(page)}#breadcrumb`,
    itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, name: crumb.name, item: crumb.url }))
  };
  return {
    visible: `<nav class="ita-breadcrumb${floating ? ' ita-breadcrumb--floating' : ''}" aria-label="Breadcrumb"><ol>${visible}</ol></nav>`,
    structured: `<script id="ita-breadcrumb-structured-data" type="application/ld+json">\n${escapeJsonForHtml(structured)}\n</script>`
  };
}

function refreshBodyClass(html, page) {
  const immersive = new Set(['index.html', 'database.html', 'education.html', 'exoplanet-pioneer.html', 'mechgen.html', 'projects.html', 'star-maps.html']);
  return html.replace(/<body\b([^>]*)>/i, (full, attributes) => {
    const classMatch = attributes.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
    const additions = ['ita-site-refresh', immersive.has(page.path) ? 'ita-site-immersive' : 'ita-site-standard'];
    if (classMatch) {
      const classes = new Set(`${classMatch[2]} ${additions.join(' ')}`.trim().split(/\s+/));
      return `<body${attributes.replace(classMatch[0], `class="${[...classes].join(' ')}"`)}>`;
    }
    return `<body${attributes} class="${additions.join(' ')}">`;
  });
}

function ensureMainTarget(html) {
  return html.replace(/<main\b([^>]*)>/i, (full, attributes) => {
    let updated = attributes;
    if (!/\bid\s*=/i.test(updated)) updated += ' id="main-content"';
    if (!/\btabindex\s*=/i.test(updated)) updated += ' tabindex="-1"';
    return `<main${updated}>`;
  });
}

function ensurePolicyLink(html, page) {
  const prefix = page.path.includes('/') ? '../' : '';
  if (/href=["'][^"']*privacy\.html(?:[?#][^"']*)?["']/i.test(html)) return html;
  const links = `<nav class="ita-policy-links" aria-label="Site policies"><a href="${prefix}privacy.html">Privacy notice</a></nav>`;
  if (/<footer\b/i.test(html)) return html.replace(/<\/footer>/i, `${links}\n</footer>`);
  return html.replace(/<\/body>/i, `${links}\n</body>`);
}

async function transformPage(page) {
  const file = path.join(publicRoot, ...page.path.split('/'));
  let html = await fs.readFile(file, 'utf8');
  html = removeHeadTag(html, /\s*<link\b[^>]*rel=["'](?:shortcut\s+)?icon["'][^>]*>/gi);
  html = html.replace(legacyMegaEnginePattern, '');
  html = html.replace(retiredSupabaseScriptPattern, '');
  html = html.replace(googleFontPattern, '');
  html = normalizeStructuredData(html);
  html = replaceTitle(html, page.title);
  html = removeHeadTag(html, /\s*<meta\b[^>]*name=["']keywords["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<meta\b[^>]*name=["'](?:description|robots|googlebot)["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<meta\b[^>]*property=["']og:(?:title|description|url|type|site_name|image)["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<meta\b[^>]*name=["']twitter:(?:card|title|description|image)["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<meta\b[^>]*name=["'](?:theme-color|color-scheme)["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<link\b[^>]*rel=["']canonical["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<link\b[^>]*href=["'](?:\.\.\/)?(?:site-experience|i18n-styles|ita-music-player|ita-universe-shell|observatory-experience)\.css(?:\?[^"']*)?["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<script\b[^>]*src=["'](?:\.\.\/)?(?:ita-universe-shell|observatory-experience)\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi);
  html = removeHeadTag(html, /\s*<meta\b[^>]*name=["']ita-production-metadata["'][^>]*>/gi);
  html = html.replace(/<\/head>/i, `    ${headMetadata(page)}\n</head>`);
  html = refreshBodyClass(html, page);
  if (page.path === 'index.html') html = html.replace(/(<dl class="hero-stats"[^>]*><div><dt>)[^<]+/, (_, prefix) => prefix + observatoryManifest.statistics.objects.toLocaleString('en-US'));

  html = ensureMainTarget(html);
  html = ensurePolicyLink(html, page);
  html = html.replace(/\s*<nav\b[^>]*class=["'][^"']*\bita-breadcrumb\b[^"']*["'][^>]*>[\s\S]*?<\/nav>/gi, '');
  html = html.replace(/\s*<script\b[^>]*id=["']ita-breadcrumb-structured-data["'][^>]*>[\s\S]*?<\/script>/gi, '');
  const hasMain = /<main\b/i.test(html);
  const floatingBreadcrumbPages = new Set(['education.html', 'exoplanet-pioneer.html', 'starsector-login.html']);
  const breadcrumb = breadcrumbFor(page, !hasMain || floatingBreadcrumbPages.has(page.path));
  html = html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, head => {
    if (/<script\b/i.test(head)) return head.replace(/<script\b/i, `${breadcrumb.structured}\n<script`);
    return head.replace(/<\/head>/i, `${breadcrumb.structured}\n</head>`);
  });
  const mainId = html.match(/<main\b[^>]*\bid=["']([^"']+)["']/i)?.[1] || 'main-content';
  const skip = hasMain ? `<a class="ita-skip-link" href="#${mainId}">Skip to main content</a>\n` : '';
  html = html.replace(/<body\b[^>]*>/i, match => `${match}\n${skip}${breadcrumb.visible}`);
  html = applySharedHeader(html, page, homeHeader);
  html = applyInstrumentRail(html, page, homeHeader);
  html = stellarTheme(html, page.path);
  html = appendCommonsDeck(html, page.path);
  const selfContainedRuntime = new Set(['exoplanet-pioneer.html', 'starsector.html']);
  if (!selfContainedRuntime.has(page.path) && !/(?:src=["'](?:\.\.\/)?i18n\.js(?:\?|["']))/i.test(html)) {
    const prefix = page.path.includes('/') ? '../' : '';
    html = html.replace(/<\/body>/i, `  <script src="${prefix}i18n.js" defer></script>\n</body>`);
  }
  if (page.path !== 'starsector.html' && !/(?:src=["'](?:\.\.\/)?site-runtime\.js(?:\?|["']))/i.test(html)) {
    const prefix = page.path.includes('/') ? '../' : '';
    html = html.replace(/<\/body>/i, `  <script src="${prefix}site-runtime.js" defer></script>\n</body>`);
  }
  if (page.path === 'exoplanet-pioneer.html' && !/(?:src=["']ita-universe-shell\.js(?:\?|["']))/i.test(html)) {
    html = html.replace(/<\/body>/i, '  <script src="ita-universe-shell.js" defer data-ita-universe-shell></script>\n</body>');
  }
  await fs.writeFile(file, html, 'utf8');
}

await Promise.all(SITE_PAGES.map(transformPage));

// The immersive extension is opt-in, but must still work in the local preview
// without a CDN, controller-profile requests or a floating dependency version.
// Keep this legacy XR build separate from the 0.186 scientific renderer.
const xrSource = new URL('../node_modules/three/', import.meta.url);
const xrPackage = JSON.parse(await fs.readFile(new URL('package.json', xrSource), 'utf8'));
if (xrPackage.version !== '0.160.1' || xrPackage.license !== 'MIT') throw new Error('Review the XR runtime before vendoring a new release.');
const xrRoot = path.join(publicRoot, 'vendor/xr/0.160.1');
await fs.mkdir(xrRoot, { recursive: true });
await fs.copyFile(new URL('build/three.module.min.js', xrSource), path.join(xrRoot, 'three.module.min.js'));
await fs.copyFile(new URL('LICENSE', xrSource), path.join(xrRoot, 'LICENSE.txt'));

const experimentalPages = [
  ['experimental/webgpu-galaxy/galaxy-sim.html', 'Browser-local WebGPU or full-detail CPU worker rendering; no application backend.'],
  ['experimental/webgpu-galaxy/nebula-sim.html', 'Browser-local WebGPU nebula renderer; no application backend.'],
  ['experimental/procedural-planets/index.html', 'Browser-local v5 adaptive terrain and volumetric rendering. Generated geography is fictional; WebGL2 enables the advanced renderer, with a labelled CPU preview when unavailable.'],
  ['experimental/fluid-nebula/index.html', 'Browser-local pressure-projected fluid simulation with a volumetric reconstruction. This is not an observed nebula or a full astrophysical MHD calculation.'],
  ['experimental/sentient-browser/hal-interface.html', 'WebGPU or network-assisted AI experiment; remote inference is operated separately from this website release.'],
  ['experimental/holographic-xr/surface-explorer.html', 'Illustrated terrain, not a measured map. The optional VR experience needs a compatible headset and WebXR.'],
  ['experimental/holographic-xr/ar-star-chart.html', 'The 2D sky is synthetic. Placing a star in your surroundings needs immersive AR, surface detection and permission.'],
  ['experimental/connected-cosmos/cosmic-radio.html', 'Same-origin tab communication simulation; no public radio backend.'],
  ['experimental/connected-cosmos/p2p-network.html', 'Same-origin tab data-mesh simulation; no internet-wide peer backend.'],
  ['experimental/native-integration/captains-log.html', 'Permission-based local File System Access experiment.'],
  ['experimental/native-integration/telemetry.html', 'Permission-based WebSerial experiment with a browser-only simulation fallback.']
];
await Promise.all(experimentalPages.map(async ([relativePath, disclosure]) => {
  const file = path.join(publicRoot, ...relativePath.split('/'));
  let html = await fs.readFile(file, 'utf8');
  html = html.replace(legacyMegaEnginePattern, '');
  html = removeHeadTag(html, /\s*<meta\b[^>]*name=["'](?:robots|googlebot)["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<link\b[^>]*rel=["']canonical["'][^>]*>/gi);
  html = removeHeadTag(html, /\s*<meta\b[^>]*(?:property=["']og:(?:url|site_name|image|image:alt)["']|name=["']twitter:(?:card|image|image:alt)["'])[^>]*>/gi);
  const canonical = `${SITE_ORIGIN}/${relativePath}`;
  const published = INDEXABLE_LABS.find(page => page.path === relativePath);
  const robots = published ? 'index,follow,max-image-preview:large' : 'noindex,follow,max-image-preview:large';
  let labMetadata = `<meta name="robots" content="${robots}"><meta name="googlebot" content="${robots}"><link rel="canonical" href="${canonical}"><meta property="og:url" content="${canonical}"><meta property="og:site_name" content="Adriano To The Star"><meta property="og:image" content="${SITE_ORIGIN}/images/bg-large.jpg"><meta property="og:image:alt" content="Adriano To The Star experimental browser lab"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${SITE_ORIGIN}/images/bg-large.jpg"><meta name="twitter:image:alt" content="Adriano To The Star experimental browser lab">`;
  html = removeHeadTag(html, /\s*<link\b[^>]*rel=["'](?:shortcut\s+)?icon["'][^>]*>/gi);
  labMetadata += '<link rel="icon" type="image/png" sizes="192x192" href="../../images/icon-192x192.png">';
  if (published) {
    html = replaceTitle(html, published.title);
    html = removeHeadTag(html, /\s*<meta\b[^>]*name=["']description["'][^>]*>/gi);
    labMetadata += `<meta name="description" content="${escapeHtml(published.description)}"><meta property="og:title" content="${escapeHtml(published.title)}"><meta property="og:description" content="${escapeHtml(published.description)}">`;
    labMetadata += `<script type="application/ld+json">${escapeJsonForHtml({ '@context': 'https://schema.org', '@type': 'WebApplication', name: published.title.split('|')[0].trim(), url: canonical, description: published.description, applicationCategory: 'EducationalApplication', operatingSystem: 'Web browser', browserRequirements: 'WebGL2 for advanced rendering; current browser with worker support for compatibility rendering', isAccessibleForFree: true, softwareVersion: '5' })}</script>`;
  }
  html = html.replace(/<\/head>/i, `  ${labMetadata}\n</head>`);
  if (!html.includes('experimental-lab.css')) html = html.replace(/<\/head>/i, '  <link rel="stylesheet" href="../../experimental-lab.css">\n</head>');
  html = html.replace(/\s*<details\b[^>]*class=["'][^"']*\bita-lab-disclosure\b[^"']*["'][^>]*>[\s\S]*?<\/details>/gi, '');
  html = stellarTheme(html.replace(googleFontPattern, ''), relativePath, true);
  const notice = `<details class="ita-lab-disclosure"><summary>Lab status</summary><div><strong>Experimental browser system</strong><p>${escapeHtml(disclosure)}</p><a href="../../projects.html">Return to the project catalog</a></div></details>`;
  html = html.replace(/<body\b[^>]*>/i, match => `${match}\n${notice}`);
  await fs.writeFile(file, html, 'utf8');
}));

await Promise.all(FLIGHT_EXEMPT_PAGES.map(async ({ path: relativePath, reason }) => {
  const file = path.join(publicRoot, ...relativePath.split('/'));
  let html = await fs.readFile(file, 'utf8');
  html = removeHeadTag(html, /\s*<meta\b[^>]*name=["']ita-flight-exempt["'][^>]*>/gi);
  html = html.replace(/<\/head>/i, `  <meta name="ita-flight-exempt" content="${escapeHtml(reason)}">\n</head>`);
  await fs.writeFile(file, html, 'utf8');
}));

const lastmod = releaseDate();
const sitemapPages = [...SITE_PAGES.filter(page => page.indexable), ...INDEXABLE_LABS];
function gitLastModified(page) {
  const candidates = [page.path, 'scripts/site-pages.mjs', 'scripts/prepare-production-pages.mjs'];
  try {
    const commitDate = execFileSync('git', ['log', '-1', '--format=%cI', '--', ...candidates], { encoding: 'utf8' }).trim();
    if (commitDate) return new Date(commitDate).toISOString().slice(0, 10);
  } catch {}
  return lastmod;
}

const sitemapEntries = sitemapPages.map(page => ({ page, lastmod: gitLastModified(page) }));
const sitemapLastmod = sitemapEntries.map(entry => entry.lastmod).sort().at(-1) || lastmod;
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries.map(({ page, lastmod: pageLastmod }) => `  <url>\n    <loc>${canonicalUrl(page)}</loc>\n    <lastmod>${pageLastmod}</lastmod>\n  </url>`).join('\n')}\n</urlset>\n`;
const sitemapIndex = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <sitemap>\n    <loc>${SITE_ORIGIN}/sitemap.xml</loc>\n    <lastmod>${sitemapLastmod}</lastmod>\n  </sitemap>\n</sitemapindex>\n`;
await fs.writeFile(path.join(publicRoot, 'sitemap.xml'), sitemap, 'utf8');
await fs.writeFile(path.join(publicRoot, 'sitemap_index.xml'), sitemapIndex, 'utf8');

console.log(`Prepared ${SITE_PAGES.length} public pages, ${experimentalPages.length} bounded project labs, ${FLIGHT_EXEMPT_PAGES.length} explicit flight-rendering exemptions, and ${sitemapPages.length} indexable sitemap URLs for ${lastmod}.`);
