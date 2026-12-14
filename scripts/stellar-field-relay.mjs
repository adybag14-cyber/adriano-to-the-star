// Editorial ways out of ordinary pages. This does not inspect a user's
// search, profile or session; it ships as static markup in the Pages build.
const routes = Object.freeze({
  database: ['database.html', 'World database', 'Compare catalogue records and their source evidence.'],
  tracker: ['tracker.html', 'Stellar tracker', 'Inspect a system and project the catalogue from a different observer.'],
  education: ['education.html', 'Education', 'Explore a modelled sky and learn what the display can show.'],
  maps: ['star-maps.html', 'Star maps', 'Find a star and inspect the map’s scale and distance notes.'],
  projects: ['projects.html', 'Projects', 'Open browser experiments with clear limits and fallbacks.'],
  privacy: ['privacy.html', 'Privacy notice', 'See what stays in this browser and what uses a service.'],
});

const shelves = Object.freeze({
  atlas: ['Evidence to sky', 'database', 'tracker', 'maps', 'education'],
  field: ['Back to the instruments', 'projects', 'database', 'education', 'maps'],
  landing: ['Choose your next stop', 'database', 'projects', 'maps', 'education'],
  community: ['Leave the commons', 'database', 'maps', 'projects', 'privacy'],
});

const engraving = `<svg viewBox="0 0 350 112" aria-hidden="true" focusable="false" class="relay-engraving">
  <path class="relay-grid" d="M14 20h322M14 40h322M14 60h322M14 80h322M14 100h322M34 10v100M74 10v100M114 10v100M154 10v100M194 10v100M234 10v100M274 10v100M314 10v100"/>
  <g class="relay-orbits"><ellipse cx="83" cy="58" rx="46" ry="24" transform="rotate(-24 83 58)"/><ellipse cx="83" cy="58" rx="62" ry="34" transform="rotate(21 83 58)"/><ellipse cx="281" cy="49" rx="45" ry="19" transform="rotate(28 281 49)"/><ellipse cx="281" cy="49" rx="30" ry="42" transform="rotate(32 281 49)"/><path d="M15 58h133m68-9h113M83 10v93m198-93v87"/></g>
  <path class="relay-signal" d="M83 58C127 12 156 26 183 46s60 60 98 3"/>
  <path class="relay-node" d="M83 52v12m-6-6h12m192-15v12m-6-6h12"/>
  <circle class="relay-node relay-node-ring" cx="180" cy="44" r="4"/>
</svg>`;

const globalFooter = /<footer\b[^>]*class=["'](?:[^"']*\s)?(?:site-footer|privacy-footer)(?=\s|["'])[^"']*["'][^>]*>/i;

export function insertFieldRelay(html, route, family) {
  const shelf = Object.hasOwn(shelves, family) ? shelves[family] : null;
  if (!shelf || !/\bdata-shared-site-header="home-v1"/.test(html) ||
      html.includes('data-stellar-field-relay')) return html;
  const mainEnd = html.lastIndexOf('</main>');
  if (mainEnd === -1) return html;
  const footer = html.slice(mainEnd + 7).match(globalFooter);
  if (!footer) return html;

  const [title, ...keys] = shelf;
  const depth = '../'.repeat(route.split('/').length - 1);
  const links = keys
    .map(key => routes[key])
    .filter(([target]) => target !== route)
    .slice(0, 3)
    .map(([target, label, detail], i) => `<li>
      <a href="${depth}${target}">
        <span class="relay-order" aria-hidden="true">0${i + 1}</span>
        <span class="relay-target"><b>${label}</b><small>${detail}</small></span>
        <span class="relay-arrow" aria-hidden="true">→</span>
      </a></li>`).join('\n');
  const aside = `<aside class="stellar-field-relay" data-stellar-field-relay data-relay-family="${family}" lang="en" dir="ltr" aria-labelledby="stellar-relay-title">
    <header class="relay-header"><div><p class="relay-kicker">I.T.A. / FIELD RELAY</p><h2 id="stellar-relay-title">${title}<i aria-hidden="true">.</i></h2></div>${engraving}</header>
    <nav aria-label="Related exploration routes"><ul>${links}</ul></nav>
  </aside>\n`;
  const offset = mainEnd + 7 + footer.index;
  return html.slice(0, offset) + aside + html.slice(offset);
}
