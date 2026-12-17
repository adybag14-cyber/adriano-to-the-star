(() => {
  'use strict';
  // Scoped declarations opt in a semantic group. A later default declaration
  // (for example, a lazy control surface) adds default coverage to the same engine.
  const scope = document.currentScript?.getAttribute('data-ita-charge-scope') ?? null;
  if (scope !== null && !/^data-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(scope)) return;
  const already = window.__itaChargeRegisterScope;
  if (typeof already === 'function') { already(scope); return; }
  const scopes = new Set([scope]);
  window.__itaChargeRegisterScope = value => scopes.add(value);
  document.documentElement.dataset.itaChargeEngine = 'true';
  const marker = '[data-ita-charge]';
  const groupOf = element => [...scopes].find(value => value !== null && element.hasAttribute(value));
  const active = new Map();
  const SVG = 'http://www.w3.org/2000/svg';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const forced = matchMedia('(forced-colors: active)');
  const lifetime = 480;
  const muted = () => motion.matches || forced.matches || window.__itaMotionPaused === true;

  function controlFor(target) {
    if (!(target instanceof Element)) return null;
    const labelled = target.closest('label')?.control;
    const el = target.closest(marker) || (labelled?.matches(marker) ? labelled : null);
    if (!el || (!scopes.has(null) && !groupOf(el)) || !el.matches('a[href],button,summary,input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="radio"],[role="switch"]')) return null;
    if (el.matches('summary')) {
      const details = el.parentElement;
      if (!details?.matches('details') || [...details.children].find(node => node.localName === 'summary') !== el) return null;
    }
    return el.matches(':disabled,[aria-disabled="true"]') || el.closest('[inert]') ? null : el;
  }

  function roundedRect(el, w, h, stroke) {
    const css = getComputedStyle(el);
    const units = (s, length) => Math.max(0, (parseFloat(s) || 0) * (s.endsWith('%') ? length / 100 : 1));
    const corners = ['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].map(name => {
      const [x,y=x] = css[name].trim().split(/\s+/);
      return [units(x, w), units(y, h)];
    });
    const max = (length, sum) => sum > 0 ? length / sum : 1;
    const f = Math.min(1, max(w,corners[0][0]+corners[1][0]), max(w,corners[3][0]+corners[2][0]),
      max(h,corners[0][1]+corners[3][1]), max(h,corners[1][1]+corners[2][1]));
    const i = stroke / 2;
    const r = w-i, b=h-i;
    const [tl,tr,br,bl] = corners.map(([x,y]) => {
      const a = Math.max(0,x*f-i), c = Math.max(0,y*f-i);
      return a && c ? [a,c] : [0,0];
    });
    const arc = ([x,y], a, b) => x && y ? 'A '+x+' '+y+' 0 0 1 '+a+' '+b : 'L '+a+' '+b;
    return [
      'M',i+tl[0],i,'L',r-tr[0],i,arc(tr,r,i+tr[1]),
      'L',r,b-br[1],arc(br,r-br[0],b),
      'L',i+bl[0],b,arc(bl,i,b-bl[1]),
      'L',i,i+tl[1],arc(tl,i+tl[0],i),'Z'
    ].join(' ');
  }

  function nearestPoint(path, span, x, y) {
    const count = Math.max(40, Math.min(108, Math.ceil(span / 7)));
    const step = span / count;
    const wrap = value => (value % span + span) % span;
    const distance = value => {
      const p = path.getPointAtLength(wrap(value));
      return (p.x-x)**2+(p.y-y)**2;
    };
    let best = 0, score = distance(0);
    for (let j=1;j<count;j++) {
      const d = distance(step*j);
      if (d < score) {score=d;best=step*j;}
    }
    let lo = best-step, hi=best+step;
    for (let i=0;i<14;i++) {
      const l=lo+(hi-lo)/3, r=hi-(hi-lo)/3;
      if (distance(l)<distance(r)) hi=r;
      else lo=l;
    }
    return wrap((lo+hi)/2);
  }

  function clear(el) {
    const running=active.get(el);
    if (!running) return;
    active.delete(el);
    clearTimeout(running.timer);
    running.observer?.disconnect();
    running.anim?.cancel();
    running.svg?.remove();
    el.removeAttribute('data-ita-charge-static');
  }

  function charge(el, event, source) {
    // Keep the charge attached to the most recent intentional action only.
    for (const target of active.keys()) clear(target);
    if (muted() || typeof Element.prototype.animate !== 'function') {
      el.setAttribute('data-ita-charge-static','');
      active.set(el,{timer:setTimeout(() => clear(el),690),source});
      return;
    }

    const r=el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    const relX=source==='pointer'?(event.clientX-r.left)/r.width:.5;
    const relY=source==='pointer'?(event.clientY-r.top)/r.height:0;
    const stroke=1.8;
    const svg=document.createElementNS(SVG,'svg');
    const path=document.createElementNS(SVG,'path');
    svg.classList.add('ita-charge-perimeter');
    const group = groupOf(el);
    if (group) svg.dataset.itaChargeTargetGroup = group;
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    svg.setAttribute('preserveAspectRatio','none');
    path.setAttribute('fill','none');
    path.setAttribute('stroke','white');
    path.setAttribute('stroke-width',stroke);
    path.setAttribute('stroke-linecap','round');
    path.setAttribute('stroke-linejoin','round');
    svg.append(path);
    // A body-layer outline cannot paint above a native modal's top layer.
    const dialog = el.closest('dialog[open]');
    const modal = dialog && (!globalThis.CSS?.supports?.('selector(:modal)') || dialog.matches(':modal')) ? dialog : null;
    if (modal) svg.style.position = 'absolute';
    (modal || document.body).append(svg);
    const run={svg,source,pointerId:event.pointerId,timer:setTimeout(() => clear(el),lifetime+340)};
    active.set(el,run);
    const draw = b => {
      const w=Number(el.offsetWidth)||b.width, h=Number(el.offsetHeight)||b.height;
      if (!el.isConnected || (modal && !modal.open) || b.width<8 || b.height<8) {clear(el);return;}
      let left=b.left, top=b.top, width=b.width, height=b.height;
      if (modal) {
        const box=modal.getBoundingClientRect();
        const sx=box.width/Math.max(1,modal.offsetWidth);
        const sy=box.height/Math.max(1,modal.offsetHeight);
        if (!(sx>0&&sy>0)) {clear(el);return;}
        left=(b.left-box.left)/sx-modal.clientLeft+modal.scrollLeft;
        top=(b.top-box.top)/sy-modal.clientTop+modal.scrollTop;
        width=b.width/sx; height=b.height/sy;
      }
      const key=[left,top,width,height,w,h].join('/');
      if (run.key===key) return;
      const progressed=run.anim?.currentTime ?? 0;
      run.key=key;
      Object.assign(svg.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
      svg.setAttribute('viewBox','0 0 '+w+' '+h);
      path.setAttribute('d',roundedRect(el,w,h,stroke));
      const span=path.getTotalLength();
      if (!(span > 0)) {clear(el);return;}
      const offset=nearestPoint(path,span,relX*w,relY*h);
      path.style.strokeDashoffset=String(-offset);
      path.style.strokeDasharray='0 '+span;
      run.anim?.cancel();
      run.anim=path.animate(
        [{strokeDasharray:'0 '+span},{strokeDasharray:span+' 0'}],
        {duration:lifetime,easing:'linear',fill:'forwards'}
      );
      run.anim.currentTime=progressed;
    };
    run.draw=()=>draw(el.getBoundingClientRect());
    draw(r);
    if (!active.has(el)) return;
    if (typeof ResizeObserver==='function') {
      run.observer=new ResizeObserver(run.draw);
      run.observer.observe(el);
      if (modal) run.observer.observe(modal);
    }
  }

  document.addEventListener('close', event => {
    if (!(event.target instanceof Element) || !event.target.matches('dialog')) return;
    for (const [control,run] of active) if (run.svg?.parentElement === event.target || event.target.contains(control)) clear(control);
  }, true);

  document.addEventListener('pointerdown', event => {
    if (event.defaultPrevented || !event.isPrimary || event.button !== 0) return;
    const el=controlFor(event.target);
    if (el) charge(el,event,'pointer');
  }, {passive:true});
  document.addEventListener('pointercancel', event => {
    const el=controlFor(event.target);
    if (el && active.get(el)?.pointerId === event.pointerId) clear(el);
  }, {passive:true});
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || !['Enter',' '].includes(event.key)) return;
    const el=controlFor(event.target);
    if (el && (!(el.matches('input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="radio"]')) || event.key===' ')) charge(el,event,'keyboard');
  });
  document.addEventListener('click', event => {
    const el=controlFor(event.target);
    if (!el) return;
    if (event.detail===0 && !active.has(el)) charge(el,event,'keyboard');
    // Native activation may synchronously change label width or layout. Follow
    // the real box at the next frame, continuing the same timed perimeter.
    requestAnimationFrame(() => active.get(el)?.draw?.());
  });

  // Keep the opt-in outline in the actual hit box; never float after a scroll,
  // resize, device rotation, backgrounding, or a live motion-policy change.
  const clearAll=() => {for (const el of active.keys()) clear(el);};
  window.addEventListener('scroll',event => {
    const scroller=event.target;
    if (scroller===document || scroller===window) {clearAll();return;}
    // A text input can scroll its own contents as it loses focus without
    // moving any control. Only cancel outlines the scroller can move.
    if (scroller instanceof Element) {
      for (const el of active.keys()) if (scroller!==el && scroller.contains(el)) clear(el);
    }
  },{passive:true,capture:true});
  window.addEventListener('resize',clearAll,{passive:true});
  window.addEventListener('pagehide',clearAll);
  document.addEventListener('visibilitychange',() => {if(document.hidden)clearAll();});
  window.addEventListener('ita:motion-preference',clearAll);
  motion.addEventListener('change',clearAll);
  forced.addEventListener('change',clearAll);
})();

