// Small instrument engravings. These are decorative constructions, never
// measured data. They're generated once at build time, not by the browser.
const n = x => Math.round(x * 10) / 10;
const tau = Math.PI * 2;
const points = rows => rows.map(([x,y]) => n(x) + ',' + n(y)).join(' ');
const repeat = (count, render) => Array.from({length:count},(_,i)=>render(i)).join('');
const line = (pairs, attrs='') => '<path d="M' + points(pairs) + '"' + attrs + '/>';
const circle = (x,y,r,attrs='') => '<circle cx="' + n(x) + '" cy="' + n(y) + '" r="' + n(r) + '"' + attrs + '/>';
const oval = (x,y,w,h,attrs='') => '<ellipse cx="' + n(x) + '" cy="' + n(y) + '" rx="' + n(w) + '" ry="' + n(h) + '"' + attrs + '/>';
const copper = ' class="atlas-copper"';
const fine = ' class="atlas-fine"';
const dashed = ' stroke-dasharray="2 5"';
const closed = ' class="atlas-closed"';
const anchor = (x,y,r=3) => circle(x,y,r,' class="atlas-anchor"');
const light = (x,y,r=7) => '<g transform="translate(' + n(x) + ' ' + n(y) + ')" class="atlas-light">' +
    line([[-r,0],[r,0]]) + line([[0,-r],[0,r]]) + circle(0,0,1.5,' fill="currentColor"') + '</g>';
const dial = () => repeat(60,i => {
  const a = tau*i/60, s = i%5===0 ? 126 : 132;
  return line([[s*Math.cos(a),s*Math.sin(a)],[136*Math.cos(a),136*Math.sin(a)]], i%5===0?'':fine);
});

function cartography() {
  const grid = repeat(5,i => {
    const z = (i-2)/3;
    const radius = Math.sqrt(1-z*z)*99;
    return oval(0,z*96,radius,radius*.245,fine);
  }) + repeat(3,i => oval(0,0,[72,43,16][i],99,fine));
  return '<g transform="rotate(-22)">' + dial() +
    circle(0,0,101)+grid+line([[0,-151],[0,151]],dashed) +
    oval(0,0,156,28,copper) + anchor(0,-101,4)+anchor(-125,16.8) +
    line([[-166,0],[166,0]],fine) + light(81,-40,11) + light(114,66) + light(-62,-84) +
    line([[81,-40],[126,-40],[157,-62],[202,-62]]) + anchor(202,-62) +
    line([[-62,-84],[-101,-84],[-141,-118],[-185,-118]],dashed) + '</g>';
}

function relay() {
  const waves = repeat(7,i =>
    '<path d="M' + n(30+i*19) + ',' + n(-12-i*15) + ' q' + n(17+i*11) + ',' +
    n(12+i*15) + ' 0,' + n(24+i*30) + '"' + (i%3===0?copper:fine) + '/>');
  const cone = repeat(9,i=>line([[0,0],[-92, (i-4)*23]],fine));
  return '<g transform="rotate(-16)">' +
    circle(0,0,114,fine+dashed) + cone + waves +
    '<path d="M-92,-92 Q-165,0 -92,92" class="atlas-copper"/>' +
    oval(-92,0,30,92) +
    line([[-110,53],[-180,88],[-113,88],[-96,87]]) +
    line([[-208,88],[-53,88]],dashed) + line([[-173,0],[201,0]],dashed) +
    line([[0,0],[-92,-92]]) + line([[0,0],[-92,92]]) +
    anchor(0,0,6) + light(120,-51) + light(-163,-76,10) + light(79,92) + '</g>';
}

function lattice() {
  const nodes = [[-158,11],[-92,-45],[-86,62],[-34,-96],[-16,10],[1,108],[76,66],[88,-39],[152,17],[131,-99]];
  const edges = [[0,1],[0,2],[1,2],[1,3],[1,4],[2,4],[2,5],[3,4],[3,7],[4,5],[4,6],[4,7],[5,6],[6,7],[6,8],[7,8],[7,9],[8,9]];
  return circle(0,0,124,fine+dashed)+
    '<g transform="rotate(19)">'+oval(0,0,196,68,fine)+'</g>' +
    edges.map(([a,b])=>line([nodes[a],nodes[b]],a===4 ? copper : a===7 ? dashed : '')).join('') +
    nodes.map(([x,y],i) => circle(x,y,i===4?24:12,closed) + anchor(x,y,i===4?9:4)).join('') +
    light(-138,-76,10) + light(34,-48,11) + light(148,69,8);
}

function memory() {
  const frame = d => [[-142,d-8],[0,d-65],[142,d-8],[0,d+49],[-142,d-8]];
  return line([[-142,-74],[-142,78]],dashed)+line([[142,-74],[142,78]],dashed)+
    repeat(5,i=>{
      const y=76-35*i;
      return line(frame(y),i===2?copper:closed) + repeat(4,j=>{
        const a=(j+1)/5;
        return line([[-142*(1-a),y-8-57*a],[142*a,y+49-57*a]],fine)+
          line([[142*(1-a),y-8-57*a],[-142*a,y+49-57*a]],fine);
      });
    }) +
    line([[-167,-22],[-167,116],[-80,146]],dashed)+anchor(-167,-22) +
    line([[0,-15],[96,-15],[171,-66],[207,-66]],copper)+anchor(0,-15,5)+
    light(153,66)+light(-121,-105,10);
}

function exchange() {
  return '<g transform="rotate(-23)">'+
    repeat(5,i => oval(0,0,65+i*36,23+i*14,i===2?copper:fine)) +
    circle(0,0,61,closed) +
    '<path d="M-61 0 C-61 55 61 55 61 0" class="atlas-copper"/>' +
    repeat(4,i => '<path d="M-55 -23 Q0 '+(10+i*13)+' 55 -23"' + fine + '/>') +
    line([[-180,0],[174,0]],dashed) + line([[0,-124],[0,124]],dashed) +
    anchor(-136,-6,5) + anchor(98,57,4) + circle(-174,44,11,closed)+anchor(-174,44,3)+
    light(140,-39,11)+light(-61,-120,9)+light(37,126)+'</g>';
}

const engravings = new Map([
  ['star-maps',['page-hero',cartography]],
  ['broadband-checker',['page-hero',relay]],
  ['mechgen',['mechgen-header',lattice]],
  ['brotli2-memory-profiler',['profiler-hero',memory]],
  ['galaxy-object-trading',['exchange-hero',exchange]]
]);

export function engrave(html,id) {
  const spec = engravings.get(id);
  if (!spec) return html;
  const [hero,draw] = spec;
  const opening = new RegExp('<(?:section|header|div) class="' + hero + '"[^>]*>');
  if (!opening.test(html)) throw new Error('Missing instrument header: ' + id);
  const plate = '<svg class="atlas-engraving" viewBox="-235 -170 470 340" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">' + draw() + '</svg>';
  return html.replace(/<svg class="atlas-engraving"[^>]*>.*?<\/svg>/g,'').replace(opening, tag => tag + plate);
}
