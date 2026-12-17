// Make the archived plot readable as a paper figure without changing its source
// document, underlying values, data files or original bundled Plotly runtime.
const escape = text => String(text).replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function readGeneratedArgs(html) {
  const start = html.lastIndexOf('Plotly.newPlot(');
  if (start < 0) throw Error('Expected an archived Plotly initializer.');
  let pos = start + 'Plotly.newPlot('.length;
  const args = [];
  for (let index = 0; index < 4; index++) {
    if (index) {
      while (/\s/.test(html[pos] ?? '')) pos++;
      if (html[pos++] !== ',') throw Error('The archived plot initializer changed.');
    }
    while (/\s/.test(html[pos] ?? '')) pos++;
    const begin = pos;
    let quotes = false, levels = 0;
    for (; pos < html.length; pos++) {
      const token = html[pos];
      if (quotes && token === '\\') { pos++; continue; }
      if (token === '"') quotes = !quotes;
      if (!quotes && (token === '[' || token === '{')) levels++;
      if (!quotes && (token === ']' || token === '}')) levels--;
      if (!quotes && levels === 0 && (token === ',' || token === ')')) break;
    }
    args.push([begin, pos, JSON.parse(html.slice(begin, pos))]);
  }
  if (!/^\s*\)\s*\};\s*<\/script>/i.test(html.slice(pos))) throw Error('Unknown generated plot suffix.');
  return args;
}

function decodeValues(trace) {
  if (Array.isArray(trace.z) && trace.z.every(Number.isFinite)) return trace.z;
  if (trace.z?.dtype !== 'f8' || !/^[A-Za-z0-9+/]+={0,2}$/.test(trace.z.bdata)) throw Error('Unsupported illustrative plot values.');
  const data = Buffer.from(trace.z.bdata, 'base64');
  if (data.length !== 8 * trace.locations.length) throw Error('Incomplete illustrative plot values.');
  const values = Array.from(trace.locations, (_, i) => data.readDoubleLE(i * 8));
  if (values.some(value => !Number.isFinite(value))) throw Error('Nonfinite illustrative plot value.');
  return values;
}

const css = `
:root{color-scheme:dark;font-family:ui-sans-serif,system-ui,sans-serif;background:#091222;color:#f3f6fe}
*,*::before,*::after{box-sizing:border-box}
body{margin:0}
.plot-readout{margin:auto;max-width:1220px;padding:clamp(18px,4vw,54px);line-height:1.5}
.plot-intro{margin-bottom:1.2rem;max-width:61rem}
.plot-eyebrow{color:#ffbd9b;margin:0 0 .34rem;font-weight:750;font-size:.77rem;letter-spacing:.11em;text-transform:uppercase}
.plot-readout h1{font-size:clamp(1.8rem,4.4vw,2.84rem);line-height:1.08;letter-spacing:-.035em;margin:0 0 .52rem}
.plot-intro > p:last-of-type{margin:.42rem 0;color:#c7d4e9;max-width:70ch}
.plot-actions{display:flex;flex-wrap:wrap;align-items:center;column-gap:1rem}
.plot-skip,.plot-home{display:inline-grid;place-items:center;min-width:44px;min-height:44px;color:#afdfff;text-underline-offset:.22em}
.plot-records{display:grid;grid-template-columns:minmax(235px,.48fr) minmax(0,1fr);gap:clamp(12px,2vw,22px);align-items:start}
.plot-card{min-width:0;border:1px solid #384e73;border-radius:15px;background:#101e36;padding:clamp(12px,2.25vw,22px)}
.plot-card h2{font-size:1.17rem;margin:0 0 .35rem;letter-spacing:-.025em}
.plot-card p{margin:.25rem 0 .5rem;color:#c7d4e9;font-size:.89rem}
.plot-card table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.plot-card caption{text-align:left;font-weight:600;color:#c7d4e9;font-size:.83rem;margin-bottom:.2rem}
.plot-card th,.plot-card td{padding:.31rem .12rem;vertical-align:baseline;border-bottom:1px solid #324464}
.plot-card thead th{font-size:.8rem;text-align:left;color:#b9cbea}
.plot-card th[scope=row]{text-align:left;font-weight:550}
.plot-card tbody tr:last-child th,.plot-card tbody tr:last-child td{border-bottom:0}
.plot-card td:last-child,.plot-card thead th:last-child{text-align:right}
.plot-map .plotly-graph-div{width:100%!important;height:min(54vh,514px)!important;min-height:320px}
.plot-map[data-geometry-state=unavailable] .plotly-graph-div{display:none}
.plot-map .modebar-btn:focus-visible,.plot-skip:focus-visible,.plot-home:focus-visible,.plot-map:focus-visible{outline:2px solid #fff;outline-offset:4px}
@media(max-width:740px){
 .plot-records{grid-template-columns:minmax(0,1fr)}
 .plot-map .plotly-graph-div{height:418px!important;min-height:0}
}
@media(max-height:460px) and (orientation:landscape){
 .plot-map .plotly-graph-div{height:350px!important;min-height:0}
}
@media(min-width:640px) and (max-height:460px) and (orientation:landscape){
 .plot-records{grid-template-columns:minmax(195px,.60fr) minmax(0,1fr)}
}
@media(forced-colors:active){
 .plot-card,.plot-card th,.plot-card td{border-color:CanvasText}
 .plot-skip,.plot-home,.plot-skip:focus-visible,.plot-home:focus-visible{color:LinkText;outline-color:Highlight}
}
`.trim();

export function addIllustrativeReadout(source) {
  if (source.includes('data-ita-illustrative-plot')) throw Error('Unexpected duplicate illustrative readout.');
  const args = readGeneratedArgs(source);
  const [, [a, b, traces], [c, d, layout], [, endArgs]] = args;
  if (!Array.isArray(traces) || traces.length !== 1 || traces[0].type !== 'choropleth'
      || !layout?.title?.text?.includes('Illustrative')) throw Error('Unexpected historical plot shape.');
  const trace = traces[0];
  if (!Array.isArray(trace.locations) || !Array.isArray(trace.hovertext)
      || trace.locations.length !== trace.hovertext.length || !trace.locations.length
      || trace.locations.some(code => !/^[A-Z]{3}$/.test(code))) throw Error('Corrupt illustrative geography labels.');
  const values = decodeValues(trace);
  if (values.length !== trace.locations.length) throw Error('Values and geographic labels differ.');
  const cells = trace.hovertext.map((name, i) =>
    '<tr><th scope="row">' + escape(name) + '</th><td>' + escape(values[i]) + '</td></tr>').join('\n');
  trace.marker = {line:{color:'#d6e2f4',width:.65}};
  trace.hovertemplate = '<b>%{hovertext}</b><br>%{z} million (illustrative)<extra></extra>';
  layout.margin = {l:8,r:8,t:10,b:13};
  layout.paper_bgcolor = '#101e36';
  layout.plot_bgcolor = '#101e36';
  layout.font = {family:'system-ui, sans-serif',color:'#e7efff',size:12};
  layout.title = {text:''};
  // The original nine countries' pinned geometry spans 11.74–40.84° E
  // and 34.80–8.28° S. Leave room around all outlines. An explicit view
  // lets Plotly's native Zoom/Reset work; auto-fit can reapply after zoom.
  layout.geo = { ...layout.geo, domain:{x:[0,1],y:[.18,1]}, fitbounds:false,
    projection:{type:'equirectangular',scale:1}, center:{lon:26.3,lat:-21.5},
    lonaxis:{range:[8.8,43.8]}, lataxis:{range:[-38,-5]},
    showframe:false, showland:true, landcolor:'#254268', bgcolor:'#101e36',
    showcountries:true, countrycolor:'#8ea2ba', coastlinecolor:'#a7bfdc',
    showocean:true, oceancolor:'#0a182e', showlakes:true, lakecolor:'#435d85' };
  layout.coloraxis.colorbar = {orientation:'h', x:.5, xanchor:'center', y:.01, yanchor:'bottom',
    len:.82, thickness:12, tickfont:{color:'#edf3ff'}, title:{text:'People living with HIV (millions)',side:'top',font:{size:12,color:'#edf3ff'}}};
  const close = source.indexOf(')', endArgs);
  const settle = `.catch(() => {
    const message = document.getElementById('ita-plot-map-unavailable');
    if (message) { message.hidden = false; message.textContent = 'The map outline could not load. All nine illustrative values remain in the table.'; }
    const card = document.getElementById('archived-map');
    if (card) card.dataset.geometryState = 'unavailable';
  })`;
  let html = source.slice(0,a) + JSON.stringify(traces) + source.slice(b,c) + JSON.stringify(layout) +
    source.slice(d,close+1) + settle + source.slice(close+1);
  const head = html.slice(0, html.search(/<\/head>/i));
  html=html.replace(/<html\b([^>]*)>/i,(full, attrs) => /\blang=/.test(attrs) ? full : '<html'+attrs+' lang="en">');
  if (!/<meta\b[^>]*name=["']viewport/i.test(head)) html=html.replace(/<\/head>/i,'<meta name="viewport" content="width=device-width, initial-scale=1">\n</head>');
  if (!/<title\b/i.test(head)) html=html.replace(/<\/head>/i,'<title>Southern Africa | Illustrative HIV map and table</title>\n</head>');
  html=html.replace(/<\/head>/i,'<style id="ita-illustrative-plot-style">\n'+css+'\n</style>\n</head>');
  html=html.replace(/<body\b[^>]*>/i, match=>match+`\n<main class="plot-readout" data-ita-illustrative-plot aria-labelledby="plot-title">
  <header class="plot-intro">
    <p class="plot-eyebrow">Archive / illustrative figure</p>
    <h1 id="plot-title">Southern Africa: illustrative HIV figures</h1>
    <p>These historical placeholder figures are not current estimates or medical guidance. The table and map show the same nine values, in millions.</p>
    <nav class="plot-actions" aria-label="Archive navigation">
      <a class="plot-skip" href="#archived-map">Jump to the map</a>
      <a class="plot-home" href="../../index.html">Site home</a>
    </nav>
  </header>
  <div class="plot-records">
    <section class="plot-card" aria-labelledby="plot-table">
      <h2 id="plot-table">Values by country</h2>
      <table><caption>People living with HIV (millions) · illustrative</caption>
        <thead><tr><th scope="col">Country</th><th scope="col">Millions</th></tr></thead>
        <tbody>${cells}</tbody>
      </table>
    </section>
    <section id="archived-map" class="plot-card plot-map" aria-labelledby="map-heading" tabindex="-1">
      <h2 id="map-heading">Regional map</h2>
      <p>Hover, tap or use the map controls to explore. The table has every value if the map cannot load.</p>
      <p id="ita-plot-map-unavailable" role="status" hidden></p>
      <noscript><p id="ita-plot-js-unavailable">The interactive map needs JavaScript; the complete illustrated values are available above.</p><style>.plot-map .plotly-graph-div{display:none}</style></noscript>
`);
  return html.replace(/<\/body>/i,'\n</section></div></main>\n</body>');
}
