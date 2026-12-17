(() => {
  'use strict';
  const boot=document.getElementById('telemetry-startup');
  const text=document.getElementById('telemetry-startup-status');
  const controls=document.getElementById('telemetry-interface');
  const command=document.getElementById('telemetry-command');
  const terminal=document.getElementById('telemetry-terminal-start');
  const hint=document.getElementById('telemetry-simulation-hint');
  const simulate=document.getElementById('simulate-btn');
  if (!boot || !text || !controls || !command || !terminal || !hint || !simulate) return;

  text.textContent='Loading the browser simulator…';
  const deadline=setTimeout(()=>{
    text.textContent='The simulator has not loaded yet. You can retry or use the links below.';
  },5500);

  const fail=()=>{
    clearTimeout(deadline);
    text.textContent='The telemetry controls could not start. Retry or use the links below.';
  };

  import('./sensor-console.js').then(()=>{
    clearTimeout(deadline);
    if (simulate.disabled) { fail(); return; }
    terminal.textContent='SYSTEM READY...';
    hint.textContent='Start the simulation to plot temperature and pressure here.';
    controls.hidden=false;
    command.hidden=false;
    if (!boot.contains(document.activeElement)) {
      boot.hidden=true;
      return;
    }
    text.textContent='The simulator is ready below.';
    const release=()=>{
      if (boot.contains(document.activeElement)) return;
      boot.hidden=true;
      boot.removeEventListener('focusout',handoff);
    };
    const handoff=()=>setTimeout(release,0);
    boot.addEventListener('focusout',handoff);
  },fail);
})();
