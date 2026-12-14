import { NativeBridge } from './native-core.js';

const $=id=>document.getElementById(id);
const bridge=new NativeBridge();
const term=$('terminal');
const connectBtn=$('connect-btn');
const simulateBtn=$('simulate-btn');
const sendBtn=$('send-btn');
const input=$('cmd-input');
const status=$('connection-status');
const decoder=new TextDecoder();
const history=[];
let interval=null, samples=0, linked=false;

function log(message,type='') {
  const div=document.createElement('div');
  div.className='line '+type;
  div.textContent=message;
  const atEnd=term.scrollHeight-term.scrollTop-term.clientHeight<20;
  term.appendChild(div);
  while (term.children.length>220) term.firstElementChild.remove();
  if (atEnd) term.scrollTop=term.scrollHeight;
}

// The two plots take numbers directly from the local simulator, never the
// device stream. A fixed ordinate scale makes runs comparable.
function plot(key,unit,floor,span) {
  const svg=$(key+'-plot');
  const data=history.map((row,i)=>[5+350*i/29,60-54*(row[key]-floor)/span]);
  const [cx,cy]=data.at(-1);
  const marker=svg.querySelector('circle');
  svg.querySelector('polyline').setAttribute('points',data.map(p=>p.join(',')).join(' '));
  marker.setAttribute('cx',cx);
  marker.setAttribute('cy',cy);
  const value=history.at(-1)[key].toFixed(2)+' '+unit;
  $(key+'-value').textContent=value;
  svg.setAttribute('aria-label','Latest value '+value+', fixed scale '+floor+' to '+(floor+span)+' '+unit+'. Full values below.');
}

function recordSample() {
  const row={sample:++samples,temp:Number((Math.random()*5+20).toFixed(2)),
    pressure:Number((Math.random()*10+100).toFixed(2))};
  log('[TELEMETRY] TEMP: '+row.temp.toFixed(2)+'C | PRESS: '+row.pressure.toFixed(2)+'kPa');
  history.push(row);
  if (history.length>30) history.shift();
  $('sample-empty').hidden=true;
  $('sample-plots').hidden=false;
  $('sample-table').hidden=false;
  $('sample-count').textContent=samples+(samples===1?' sample':' samples');
  plot('temp','°C',20,5);
  plot('pressure','kPa',100,10);
  const body=$('sample-rows');
  const tr=document.createElement('tr');
  for (const value of [row.sample,row.temp.toFixed(2),row.pressure.toFixed(2)]) {
    const td=document.createElement('td');
    td.textContent=value; tr.append(td);
  }
  body.append(tr);
  while (body.children.length>30) body.firstElementChild.remove();
}

function renderControls() {
  const sim=interval!==null;
  status.textContent=sim?'SIMULATION':linked?'CONNECTED (9600 BAUD)':'DISCONNECTED';
  connectBtn.textContent=!bridge.supportsSerial?'DEVICE API UNAVAILABLE':linked?'DISCONNECT':'CONNECT DEVICE';
  connectBtn.disabled=sim || !bridge.supportsSerial;
  simulateBtn.disabled=linked;
  simulateBtn.textContent=sim?'STOP SIMULATION':'START SIMULATION';
  input.disabled=sendBtn.disabled=!linked && !sim;
  $('command-note').textContent=sim ? 'Simulated samples. Commands echo to the terminal only.'
    : linked?'Send writes to the connected device. The plots do not read device output.'
    : 'Commands stay in this browser unless a device is connected.';
}

simulateBtn.addEventListener('click',()=>{
  if (linked) return;
  input.value='';
  if (interval!==null) {
    clearInterval(interval); interval=null;
    log('SIMULATION ENDED.','sys');
    $('sample-count').textContent='Stopped / '+samples;
  } else {
    history.length=0;
    samples=0;
    $('sample-rows').replaceChildren();
    log('STARTING BROWSER-LOCAL SIMULATION MODE…','sys');
    recordSample();
    interval=setInterval(recordSample,1000);
  }
  renderControls();
});

connectBtn.addEventListener('click',async()=>{
  if (interval!==null || !bridge.supportsSerial) return;
  input.value='';
  connectBtn.disabled=simulateBtn.disabled=input.disabled=sendBtn.disabled=true;
  try {
    if (linked) {
      await bridge.disconnectSerial();
      linked=false;
      log('CONNECTION TERMINATED.','sys');
    } else {
      // The existing native bridge still requires an explicit device picker.
      bridge.onSerialData=chunk=>log(decoder.decode(chunk,{stream:true}));
      await bridge.connectSerial(9600);
      linked=true;
      log('SERIAL PORT OPENED.','sys');
    }
  } catch (error) {
    log(error.name==='NotFoundError'?'DEVICE SELECTION CANCELLED. NO CONNECTION WAS OPENED.':
      'Could not change the device connection.','sys');
  } finally {
    renderControls();
  }
});

async function send() {
  if (sendBtn.disabled || !input.value) return;
  const text=input.value;
  if (linked) {
    try { await bridge.sendSerial(text+'\n'); }
    catch { log('Could not send the command.','sys'); return; }
  }
  log('> '+text,'tx');
  if (input.value===text) input.value='';
}
sendBtn.addEventListener('click',send);
input.addEventListener('keydown',event=>{
  if (event.key==='Enter') {event.preventDefault(); void send();}
});

if (!bridge.supportsSerial) log('Only simulation mode available.','sys');
renderControls();
