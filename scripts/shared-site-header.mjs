// Homepage is the sole source of shared navigation markup. Full-screen studies
// retain their own controls; broadband is explicitly outside this release scope.
export const HEADER_EXEMPTIONS = new Map([
    ['education.html', 'planetary-viewer'],
    ['exoplanet-pioneer.html', 'full-screen-game'],
    ['star-maps.html', 'full-screen-map'],
    ['tracker.html', 'full-screen-map'],
    ['mechgen.html', 'full-screen-studio'],
    ['brotli2-memory-profiler.html', 'standalone-tool'],
    ['starsector.html', 'redirect'],
    ['starsector-login.html', 'game-launcher'],
    ['offline.html', 'offline-fallback'],
    ['broadband-checker.html', 'explicitly-out-of-scope'],
    ['service-page/galaxy-object-trading.html', 'standalone-study'],
]);

export function extractHomeHeader(html) {
    const header = html.match(
        /<header\b[^>]*class=["'][^"']*\bsite-header\b[^"']*["'][^>]*>[\s\S]*?<\/header>/i
    )?.[0];
    if (!header || !header.includes('ita-language-slot') || !header.includes('home-menu-trigger')) {
        throw new Error('The canonical homepage navigation is incomplete.');
    }
    return header;
}

// These tools need their work surface, not a second row of site navigation.
// Reuse the mark and control mounting points, keeping the original breadcrumb.
export const INSTRUMENT_RAILS = new Set([
    'broadband-checker.html', 'brotli2-memory-profiler.html', 'star-maps.html',
    'mechgen.html', 'service-page/galaxy-object-trading.html',
    'starsector-login.html', 'offline.html',
]);

// These older copies were verified as redundant native tab stops for the same
// main landmark. Do not remove a distinct shortcut, altered wording/semantics,
// or a duplicate class alone. Home and Projects keep their own source controls.
const duplicateMainSkip = new Map([
    ['privacy-skip-link', 'Skip to privacy information'],
    ['visually-hidden', 'Skip to stellar map'],
    ['tracker-skip-link', 'Skip to stellar tracker'],
]);

export function removeRedundantMainSkips(html) {
    // This is a deliberately narrow source rewrite, not a general HTML parser.
    // Keep the original offsets while excluding script, inert and literal text.
    const literal = /<!--[\s\S]*?-->|<(script|style|template|textarea|title|noscript|pre|code)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
    const markup = html.replace(literal, whole => whole.replace(/[^\r\n]/g, ' '));
    const first = markup.match(/<body\b[^>]*>\s*<a class="ita-skip-link" href="(#[a-z][\w.:-]*)">Skip to main content<\/a>/i);
    if (!first) return html;
    const [main, extraMain] = markup.match(/<main\b[^>]*>/gi) ?? [];
    const id = main?.match(/\sid\s*=\s*(["'])([^"']+)\1/i)?.[2];
    if (!id || extraMain || first[1] !== '#' + id) return html;
    if (!/\stabindex\s*=\s*(["'])-1\1/i.test(main)) return html;

    const removals = [];
    const plainLine = /^[\t ]*<a\b([^<>\r\n]+)>([^<>\r\n]+)<\/a>[\t ]*(?:\r?\n|$)/gim;
    for (const match of markup.matchAll(plainLine)) {
        if (match.index <= first.index) continue;
        const attrs = new Map();
        const plain = /\s+(class|href)\s*=\s*(["'])([^"']*)\2/gi;
        const rest = match[1].replace(plain, (whole, name, _, value) => {
            const key = name.toLowerCase();
            if (attrs.has(key)) return whole;
            attrs.set(key, value);
            return '';
        });
        if (rest.trim() || attrs.size !== 2 || attrs.get('href') !== first[1]) continue;
        if (duplicateMainSkip.get(attrs.get('class')) !== match[2].trim()) continue;
        removals.push([match.index, match.index + match[0].length]);
    }
    for (const [start, end] of removals.reverse()) {
        html = html.slice(0, start) + html.slice(end);
    }
    return html;
}

export function applyInstrumentRail(html, page, homeHeader) {
    const education = page.path === 'education.html';
    if (!education && !INSTRUMENT_RAILS.has(page.path)) return html;
    const mark = homeHeader.match(/<svg class="stellar-mark"[^>]*>[\s\S]*?<\/svg>/)?.[0];
    const controls = homeHeader.match(/<div class="stellar-instruments"[\s\S]*?<div class="ita-language-slot"[^>]*><\/div>/)?.[0];
    if (!mark || !controls) throw new Error('The instrument rail is missing its header source.');
    const prefix = '../'.repeat(page.path.split('/').length - 1);
    if (!/src=["'][^"']*\bsite-header\.js(?:\?|["'])/i.test(html)) {
        html = html.replace(/<\/head>/i, '<script src="' + prefix + 'site-header.js" defer></script>\n</head>');
    }
    if (education) {
        // A 3D target stays centred in the viewport. Preserve both existing
        // navigation buttons and put the overlay controls on one lower edge.
        return html.replace(/<\/body>/i,
            () => '<div class="nav-actions sky-utilities">' + controls + '</div>\n</body>');
    }
    const rail = [
        '<header class="stellar-rail" data-instrument-rail>',
        '<a class="rail-home" href="/" aria-label="Adriano to the Star home">' + mark + '</a>',
        '<button class="rail-atlas" type="button" data-atlas-trigger aria-haspopup="dialog" aria-expanded="false" aria-label="Systems: open systems atlas" hidden data-atlas-pending>Systems</button>',
        '<a class="rail-atlas" data-atlas-fallback href="/#routes">Routes</a>',
        '<div class="nav-actions">' + controls + '</div>',
        '</header>',
    ].join('\n');
    return html.replace(/<nav class="ita-breadcrumb(?: ita-breadcrumb--floating)?"/,
        () => rail + '\n<nav class="ita-breadcrumb"');
}


// Only Atlas controls that rely on navigation.js start hidden. Native route
// links and the mobile details disclosure remain usable before scripts run.
function deferAtlasControls(html) {
    return html.replace(/<button\b[^>]*>/gi, tag => {
        const atlas = /\sdata-atlas-trigger(?=\s|=|>)/i.test(tag)
            || /\sid\s*=\s*(?:"menu-toggle"|'menu-toggle')(?=\s|>)/i.test(tag);
        if (!atlas || /\shidden(?=\s|=|>)/i.test(tag)) return tag;
        return tag.slice(0, -1) + ' hidden data-atlas-pending>';
    });
}

export function applySharedHeader(html, page, homeHeader) {
    html = removeRedundantMainSkips(html);
    if (HEADER_EXEMPTIONS.has(page.path) || page.path.startsWith('experimental/')) return deferAtlasControls(html);
    // The source homepage can also be opened directly during design review.
    html = html.replace(/\s*<link\b[^>]*\bdata-source-navigation[^>]*>/gi, '');
    const prefix = page.path.includes('/') ? '../' : '';
    let header = homeHeader.replace('<header ', '<header data-shared-site-header="home-v1" ');
    if (page.path !== 'index.html') {
        header = header.replace(
            /href="(?!https?:|mailto:|\/)([^"]+)"/g,
            (_, href) => `href="/${href}"`
        );
    }
    html = html.replace(
        /<header\b[^>]*class=["'][^"']*\b(?:site-header|ita-db-header|privacy-header)\b[^"']*["'][^>]*>[\s\S]*?<\/header>/gi,
        ''
    );
    html = html.replace(
        /<body\b([^>]*)>/i,
        (_, attributes) => `<body${attributes.replace(/\s+data-site-header="home"/g, '')} data-site-header="home">`
    );
    const skipLink = /<a\b[^>]*class=["'][^"']*\bita-skip-link\b[^"']*["'][^>]*>[\s\S]*?<\/a>/i;
    html = skipLink.test(html)
        ? html.replace(skipLink, (match) => `${match}\n${header}`)
        : html.replace(/<body\b[^>]*>/i, (match) => `${match}\n${header}`);
    if (!/src=["'][^"']*\bnavigation\.js(?:[?"'])/i.test(html)) {
        html = html.replace(
            /<\/head>/i,
            `<script src="${prefix}navigation.js" defer></script>\n</head>`
        );
    }
    html = html.replace(
        /<\/head>/i,
        `<link rel="stylesheet" href="${prefix}site-header.css">\n<script src="${prefix}site-header.js" defer></script>\n</head>`
    );
    return deferAtlasControls(html);
}
