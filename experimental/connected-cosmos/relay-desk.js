import { P2PManager } from './p2p-core.js';

const $ = id => document.getElementById(id);
const diagram = $('mesh-arcs');
const button = $('broadcast-btn');
const logPanel = $('data-log');
let sent = 0, received = 0;

function log(message,kind='') {
  const entry = document.createElement('div');
  entry.className = 'log-entry '+kind;
  entry.textContent = message;
  logPanel.prepend(entry);
  while (logPanel.children.length>60) logPanel.lastElementChild.remove();
}

function glyph(tag,attributes,text='') {
  const element = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attributes)) element.setAttribute(key,value);
  element.textContent=text;
  diagram.append(element);
}

// Plot a legible subset, never an imaginary neighbour. The list is complete.
function showPeers(peers) {
  const count=peers.size;
  const visible=Math.min(8,count);
  const list=$('peer-list');
  list.replaceChildren();
  diagram.replaceChildren();
  $('peer-empty').hidden=count>0;
  $('peer-count').textContent=count+' neighbour'+(count===1?'':'s')+
    (count>visible ? ' ('+visible+' drawn)' : '');
  for (const [i,id] of [...peers.keys()].sort().entries()) {
    const item=document.createElement('li');
    item.textContent=id;
    list.append(item);
    if (i>=visible) continue;
    const angle=i*Math.PI*2/visible-Math.PI*.5;
    const cx=Math.cos(angle), cy=Math.sin(angle);
    const x=256+107*cx, y=167+107*cy;
    glyph('path',{d:'M256 167Q'+(256+64*cx-30*cy)+' '+(167+64*cy+30*cx)+' '+x+' '+y,
      stroke:'#ff9167', 'stroke-width':1.3,fill:'none'});
    glyph('circle',{cx:x,cy:y,r:10,stroke:'#a0d8ff',fill:'#102542'});
    glyph('circle',{cx:x,cy:y,r:3.7,fill:'#d1ebff'});
    glyph('text',{x:256+151*cx,y:171+141*cy,fill:'#d1ebff',
      'text-anchor':Math.abs(cx)<.2 ? 'middle' : cx<0 ? 'end':'start'},id);
  }
}

const relay=new P2PManager({log,onPeers:showPeers});
$('self-label').textContent='This tab / '+relay.nodeId;
if (!relay.available) {
  $('peer-empty').textContent='No local channel available.';
  $('channel-note').textContent='This browser cannot share packets between tabs. No connection was made.';
} else {
  button.disabled=false;
  log('Channel open in this browser.');
}

relay.onDataReceived=(id,data)=>{
  log('Received Data Chunk: '+data.name+' · '+Number(data.temp).toFixed(1)+' K · from '+id,'rx');
  $('rx-total').textContent=(++received)+' received';
};

button.addEventListener('click',()=>{
  const packet={id:sent+1,name:'Practice world '+String(sent+1).padStart(3,'0'),
    temp:Math.round(2000+Math.random()*10000)/10};
  if (!relay.broadcastData(packet)) {
    log('Packet not sent. Check browser support.');
    return;
  }
  $('tx-total').textContent=(++sent)+' sent';
  log('Broadcasting Chunk: '+packet.name+' · '+packet.temp.toFixed(1)+' K','tx');
});
