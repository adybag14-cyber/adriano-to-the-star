import { P2PManager } from './p2p-core.js';

const $=id=>document.getElementById(id);
const canvas=$('viz');
const plot=canvas.getContext('2d');
if (plot) initialize(plot);
else {
  canvas.dataset.radioUnavailable='true';
  $('radio-startup-status').textContent='The simulated waveform is unavailable because this browser could not start Canvas. You can retry or visit Projects or Tab Mesh.';
  $('signal-strength').textContent='Waveform unavailable';
}

function initialize(scope) {
const knob=$('knob-freq');
const gain=$('knob-gain');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const relay=new P2PManager();
const pause=$('radio-pause');
let paused=false, timer, remote=null, previous='', current, w, h, scale;

function revealRadio() {
  if (canvas.dataset.radioReady==='true') return;
  delete canvas.dataset.radioUnavailable;
  canvas.dataset.radioReady='true';
  canvas.removeAttribute('aria-hidden');
  $('radio-ruler').hidden=false;
  $('radio-tune').hidden=false;
  pause.hidden=false;
  pause.disabled=false;
  knob.disabled=false;
  gain.disabled=false;
  const startup=$('radio-startup');
  if (!startup.contains(document.activeElement)) {
    startup.hidden=true;
  } else {
    $('radio-startup-status').textContent='The waveform is ready below.';
    const retire=event=>{
      if (!startup.contains(event.target)) {
        startup.hidden=true;
        document.removeEventListener('focusin',retire);
      }
    };
    document.addEventListener('focusin',retire);
  }
  canvas.dispatchEvent(new Event('ita:radio-ready'));
}

function say(node,text) {
  if (node.textContent!==text) node.textContent=text;
}

function outgoing(time) {
  const phase=motion.matches ? 0 : time/100;
  const rate=.1*Number(knob.value);
  return Array.from({length:100},(_,index)=>Math.sin(index*rate+phase)*.8);
}

// The angular trace and the linear one contain exactly the same samples.
// No fake spectrum, FFT or physical frequency calibration is implied.
function draw(samples) {
  current=samples;
  const values=samples.map(sample=>sample*Number(gain.value));
  const peak=Math.max(...values.map(Math.abs)).toFixed(2);
  say($('peak-value'),peak);
  if (!scope || !w || !h) return;
  const g=scope;
  const small=w<500;
  const base=Math.min(w*.146,h*.365);
  const ox=w*.23,oy=h*.5;
  const x0=w*.45, x1=w*.967;
  g.setTransform(scale,0,0,scale,0,0);
  g.clearRect(0,0,w,h);
  function line(x,y,endX,endY) {
    g.beginPath(); g.moveTo(x,y); g.lineTo(endX,endY); g.stroke();
  }
  function ring(x,y,r) {
    g.beginPath(); g.arc(x,y,Math.max(0,r),0,Math.PI*2); g.stroke();
  }

  g.lineWidth=1;
  g.strokeStyle='rgba(186,208,240,.2)';
  for (const r of [.28,.56,.84,1.1,1.27]) ring(ox,oy,r*base);
  for (let i=0;i<72;i++) {
    const a=Math.PI*2*i/72;
    const x=Math.cos(a)*base, y=Math.sin(a)*base;
    const r=i%6===0 ? .22 : 1.17;
    line(ox+x*r,oy+y*r,ox+x*1.26,oy+y*1.26);
  }
  for (let i=0;i<=10;i++) {
    const x=x0+(x1-x0)*i/10;
    line(x,h*.15,x,h*.85);
  }
  for (let i=-3;i<=3;i++) line(x0,oy+i*h*.116,x1,oy+i*h*.116);
  g.strokeStyle='rgba(230,227,209,.6)';
  line(x0,oy,x1,oy);

  for (let i=0;i<values.length;i++) {
    const a=i*Math.PI*2/100-Math.PI*.5, radius=base*(.76+values[i]*.265);
    const c=Math.cos(a), s=Math.sin(a);
    g.strokeStyle=values[i]<0 ? 'rgba(152,205,250,.64)' : 'rgba(255,152,107,.75)';
    line(ox+base*.76*c,oy+base*.76*s,ox+radius*c,oy+radius*s);
    if (!(i%5)) {
      const x=x0+(x1-x0)*i/99;
      line(x,oy,x,oy-values[i]*h*.20);
    }
  }

  for (const radial of [true,false]) {
    g.beginPath();
    for (let i=0;i<values.length;i++) {
      const a=i*Math.PI*2/100-Math.PI*.5, radius=base*(.76+values[i]*.265);
      const x=radial ? ox+Math.cos(a)*radius : x0+(x1-x0)*i/99;
      const y=radial ? oy+Math.sin(a)*radius : oy-values[i]*h*.20;
      if (i) g.lineTo(x,y); else g.moveTo(x,y);
    }
    g.lineJoin='round';
    g.lineCap='round';
    g.strokeStyle=radial ? '#ff9c72' : '#9bdeff';
    g.globalAlpha=.14;
    g.lineWidth=small?4:8;
    g.stroke();
    g.globalAlpha=1;
    g.lineWidth=small?1.4:2.4;
    g.stroke();
  }
  const glow=g.createRadialGradient(ox,oy,0,ox,oy,base*.28);
  glow.addColorStop(0,'#fff2d6'); glow.addColorStop(.22,'#ffb280');
  glow.addColorStop(1,'rgba(234,98,44,0)');
  g.fillStyle=glow;
  g.fillRect(ox-.28*base,oy-.28*base,.56*base,.56*base);
  revealRadio();
}

function resize() {
  w=canvas.clientWidth; h=canvas.clientHeight;
  if (w<=0 || h<=0 || !scope) return;
  scale=Math.min(devicePixelRatio||1,1.8,Math.sqrt(1650000/(w*h)));
  canvas.width=Math.round(w*scale);
  canvas.height=Math.round(h*scale);
  draw(current||outgoing(0));
}

function refresh(force=false) {
  if (paused || document.hidden) return;
  const now=performance.now();
  if (remote && now-remote.time>900) remote=null;
  const channel=remote ? 'RX / '+remote.id : relay.available ? 'TX / BROADCASTING' : 'LOCAL ONLY';
  const local=outgoing(now);
  if (!force && relay.available) relay.broadcastRadio(local);
  if (!motion.matches || force || previous!==channel) draw(remote?.samples||local);
  if (previous!==channel) {
    say($('signal-strength'),channel);
    say($('trace-source'),remote?'Incoming trace':'Local trace');
    previous=channel;
  }
}

relay.onRadioReceived=(id,samples)=>{
  if (!paused && !document.hidden) remote={id,samples,time:performance.now()};
};

function run() {
  clearInterval(timer);
  if (paused || document.hidden) return;
  refresh(true);
  // No animation-frame loop while the instrument is stopped. Under
  // reduced motion keep a single frame until input or a source change.
  if (relay.available || !motion.matches) timer=setInterval(refresh,motion.matches?300:50);
}
function updateMotion() {
  say($('radio-motion'),motion.matches?'Reduced motion holds a still trace until input or a source change.':'');
  run();
}

knob.addEventListener('input',()=>{
  $('frequency-value').textContent=Number(knob.value).toFixed(1);
  refresh(true);
});
gain.addEventListener('input',()=>{
  $('gain-value').textContent=Number(gain.value).toFixed(1);
  if (current) draw(current);
});
pause.addEventListener('click',()=>{
  paused=!paused;
  previous=''; remote=null;
  pause.textContent=paused?'Resume transmission':'Pause transmission';
  if (paused) {
    say($('signal-strength'),'PAUSED');
    say($('trace-source'),'Last trace');
  }
  run();
});
motion.addEventListener('change',updateMotion);
document.addEventListener('visibilitychange',run);
window.addEventListener('pagehide',()=>clearInterval(timer));
window.addEventListener('pageshow',run);
if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
else window.addEventListener('resize',resize);
resize();
updateMotion();
}
