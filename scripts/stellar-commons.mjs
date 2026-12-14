// Editorial navigation for the community routes. No session, API or account
// access. The graphic is an index of these four routes, not a sky chart.
const DECK_ROUTE = Object.freeze([
  {id:'members', href:'members.html', label:'Member profile', key:'01', hint:'Browser-local profile'},
  {id:'groups', href:'groups.html', label:'Groups', key:'02', hint:'Group workspace'},
  {id:'forum', href:'forum.html', label:'Forum', key:'03', hint:'Discussion index'},
  {id:'followers', href:'followers.html', label:'Followers', key:'04', hint:'Connection preview'}
]);
const DISCLOSURE = Object.freeze({
  members:'The profile on this page belongs to this browser. It is not an account shared with other browsers.',
  groups:'In this static preview, group membership and posts stay in this browser. They are not shared with other people.',
  forum:'Browse the discussion areas. This index does not publish or send a post.',
  followers:'This preview does not show a public follower count or an online network.'
});
const XML = 'http://www.w3.org/2000/svg';

// Fixed positions make this single graphic an easy mnemonic in all four places.
const ANCHORS = [
  {x:87,y:157,tx:45,ty:204,align:'start',to:'M87 157L64 186H45'},
  {x:249,y:78,tx:205,ty:44,align:'start',to:'M249 78L225 55H205'},
  {x:350,y:155,tx:394,ty:132,align:'end',to:'M350 155L374 143H394'},
  {x:192,y:223,tx:164,ty:267,align:'start',to:'M192 223L176 250H164'}
];
const escapeAttr = value => String(value).replace(/[&"'<>]/g,
    token=>({'&':'&amp;','"':'&quot;',"'":'&#39;','<':'&lt;','>':'&gt;'})[token]);

function indexPlate(current) {
  const all = ANCHORS.map(({x,y,tx,ty,align,to},index)=>{
    const active = index===current;
    const ink = active ? '#ff9e7a' : '#b9d3f6';
    return '<g class="commons-point'+(active?' active':'')+'" fill="'+ink+'">' +
      '<path d="'+to+'" fill="none" stroke="currentColor" stroke-opacity=".46"/>'+
      '<circle cx="'+x+'" cy="'+y+'" r="'+(active?27:14)+'" fill="url(#commons-ray)"/>'+
      '<circle cx="'+x+'" cy="'+y+'" r="'+(active?5.3:3)+'"/>'+
      '<circle cx="'+x+'" cy="'+y+'" r="'+(active?9:6)+'" fill="none" stroke="currentColor" stroke-opacity=".64"/>'+
      '<text x="'+tx+'" y="'+ty+'" text-anchor="'+align+'">'+DECK_ROUTE[index].key+'</text></g>';
  }).join('');
  return '<svg class="commons-engraving" viewBox="0 0 440 287" xmlns="'+XML+
    '" aria-hidden="true" focusable="false"><defs><radialGradient id="commons-ray">'+
    '<stop stop-color="#ffab85" stop-opacity=".62"/><stop offset=".32" stop-color="#ff9870" stop-opacity=".25"/>'+
    '<stop offset="1" stop-color="#ff9870" stop-opacity="0"/></radialGradient></defs>'+
    '<g fill="none" stroke="#96b7e0" stroke-width=".85">'+
    '<path d="M50 145H390M220 30V255" opacity=".24" stroke-dasharray="2 4"/>'+
    '<ellipse cx="220" cy="145" rx="146" ry="54" transform="rotate(-25 220 145)" opacity=".60"/>'+
    '<ellipse cx="220" cy="145" rx="150" ry="55" transform="rotate(25 220 145)" opacity=".38"/>'+
    '<ellipse cx="220" cy="145" rx="150" ry="41" transform="rotate(65 220 145)" opacity=".22"/>'+
    '<circle cx="220" cy="145" r="78" opacity=".38" stroke-dasharray="1 5"/>'+
    '<circle cx="220" cy="145" r="52" opacity=".28"/>'+
    '<circle cx="220" cy="145" r="31" opacity=".22"/>'+
    '</g><path d="M220 140V150M215 145H225" fill="none" stroke="#ffc09e" stroke-width="1.2"/>'+
    all+'</svg>';
}

export function commonsDeck(route, {referenceOnly = false} = {}) {
  const current = DECK_ROUTE.findIndex(row=>row.href===route);
  if (current<0) return '';
  const {id,key}=DECK_ROUTE[current];
  // Reference-only remains an explicit option for unknown implementations.
  const statement = !referenceOnly && DISCLOSURE[id] || 'Explore the community routes below.';
  const systems = DECK_ROUTE.map(row=>
      '<li><a href="'+escapeAttr(row.href)+'"'+(row.id===id?' aria-current="page"':'')+'>'+
      '<span class="commons-number" aria-hidden="true">'+row.key+'</span><span class="commons-label">'+
      '<strong>'+escapeAttr(row.label)+'</strong><small>'+escapeAttr(row.hint)+'</small></span></a></li>'
  ).join('');
  return '<section class="commons-deck" data-commons-deck="'+key+'" aria-labelledby="commons-heading">'+
    '<div class="commons-lead"><p class="commons-overline">'+key+' / 04 <span aria-hidden="true"></span> Mission commons</p>'+
    '<h2 id="commons-heading">The <em>community deck</em>.</h2><p class="commons-disclosure">'+
    escapeAttr(statement)+'</p></div>'+
    '<figure class="commons-plate">'+indexPlate(current)+
    '<figcaption>Route index <span aria-hidden="true">/</span> not a sky chart</figcaption></figure>'+
    '<nav class="commons-nav" aria-label="Community routes"><ol>'+systems+'</ol></nav></section>';
}


export function appendCommonsDeck(html,route,options) {
  const deck=commonsDeck(route,options);
  if(!deck) return html;
  if(html.includes('data-commons-deck=') || html.includes('id="commons-heading"')) {
    throw new Error('Unexpected existing community deck: '+route);
  }
  const markers=[...html.matchAll(/<\/?main\b[^>]*>/gi)];
  if(markers.length!==2 || markers[0][0][1]==='/' || markers[1][0][1]!=='/') {
    throw new Error('Expected one main content region for '+route);
  }
  const index=markers[1].index;
  return html.slice(0,index)+'\n'+deck+'\n'+html.slice(index);
}
