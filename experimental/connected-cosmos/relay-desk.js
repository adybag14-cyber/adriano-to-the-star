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
const recovery=$('mesh-recovery');
const retry=$('mesh-retry');
let phase='standby';
let returnToSend=false;

// P2PManager already owns the channel and its lifecycle. This page only
// reflects that state after its existing pagehide and pageshow listeners run.
function reflectChannel(paused=false,{restore=false}={}) {
  const available=relay.available && !paused;
  const next=available ? 'connected' : paused ? 'paused' : 'unavailable';
  const active=document.activeElement;
  const restoreTarget=restore && returnToSend && (!active || active===document.body || active===document.documentElement);
  button.disabled=!available;
  button.hidden=!available;
  recovery.hidden=available && !recovery.contains(active);
  // A failed core restart can redraw the empty peer list even when the phase
  // did not change. An inaccessible channel is not a confirmed zero count.
  if (!available) $('peer-count').textContent='Not connected';
  if (phase!==next) {
    phase=next;
    if (available) {
      $('self-label').textContent='This tab / '+relay.nodeId;
      $('channel-note').textContent='Open Tab mesh in a second tab to see whether it receives the sample.';
      $('peer-empty').textContent='Listening for another tab…';
      showPeers(relay.peers);
      log('Channel open in this browser.');
    } else {
      $('self-label').textContent=paused ? 'Local channel paused' : 'Local channel unavailable';
      $('peer-empty').textContent='No active channel to listen on.';
      $('channel-note').textContent=paused
        ? 'Local sharing is paused while this page is away. No packets can be sent.'
        : 'A local channel could not open in this browser. No packets were sent by this check. Retry Tab mesh or return to Projects.';
    }
  }
  if (restoreTarget) (available ? button : retry).focus({preventScroll:true});
}

recovery.addEventListener('focusout',event=>{
  if (phase==='connected' && !recovery.contains(event.relatedTarget)) recovery.hidden=true;
});
window.addEventListener('pagehide',()=>{
  returnToSend=document.activeElement===button;
  reflectChannel(true);
});
window.addEventListener('pageshow',()=>{
  reflectChannel(false,{restore:true});
  returnToSend=false;
});
reflectChannel();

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
