import { transitModel } from './stellar-transit-model.js';

function install(scope) {
  const tabs = scope.querySelector('.scope-tabs');
  const reader = scope.querySelector('#transit-bench');
  const sketch = scope.querySelector('#route-sketch');
  const position = reader.querySelector('#transit-position');
  const output = reader.querySelector('#transit-light');
  const marker = reader.querySelector('.crossing-marker');
  const curve = reader.querySelector('.plot-curve');
  const canvas = reader.querySelector('.photosphere');
  const report = reader.querySelector('.crossing-depth');
  const fraction = n => (100 * n).toFixed(3) + '%';
  const x = tick => (tick - 100) * 1.35 / 100;
  // A common vertical scale across all radii: baseline 100%, floor 95%.
  const y = loss => 6 + 1000 * loss;
  let loss;

  function measure() {
    const tick = position.valueAsNumber;
    const offset = x(tick);
    const obscured = loss(offset);
    const flux = fraction(1 - obscured);
    reader.style.setProperty('--body-x', (50 + 19 * offset) + '%');
    marker.style.left = (tick / 2) + '%';
    marker.style.top = (100 * y(obscured) / 62) + '%';
    output.value = flux;
    const where = tick === 100 ? 'Mid-transit' : Math.abs(offset).toFixed(2) + ' stellar radii ' + (tick < 100 ? 'left' : 'right') + ' of centre';
    position.setAttribute('aria-valuetext', where + ', ' + flux + ' of light received');
  }
  function recalculate() {
    const radius = Number(reader.querySelector('input[name="transit-radius"]:checked').value);
    loss = transitModel(radius);
    reader.style.setProperty('--body-diameter', (38 * radius) + '%');
    const samples = Array.from({length:201},(_,i) => i + ' ' + y(loss(x(i))).toFixed(4));
    curve.setAttribute('d','M' + samples.join(' L'));
    report.textContent = 'For this size, the light falls from 100% before the crossing to ' + fraction(1 - loss(0)) + ' at the centre, then returns to 100%.';
    measure();
  }
  function select(id) {
    reader.hidden = id !== reader.id;
    sketch.hidden = id !== sketch.id;
    for (const button of tabs.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-controls') === id));
    }
  }
  tabs.addEventListener('click', e => {
    const button = e.target.closest('button[aria-controls]');
    if (button) select(button.getAttribute('aria-controls'));
  });
  position.addEventListener('input', measure);
  reader.querySelector('.crossing-size').addEventListener('change', recalculate);
  // Optional direct manipulation. The native slider remains the sole
  // keyboard/assistive control. On touch, vertical swipes keep scrolling.
  const scene = reader.querySelector('.crossing');
  let drag = null;
  const fromScreen = x => {
    const bounds = scene.getBoundingClientRect();
    if (bounds.width <= 0) return;
    const centre = (x - bounds.left) / bounds.width - .5;
    const tick = Math.round(100 + 100 * centre / (.19 * 1.35));
    position.value = String(Math.min(200, Math.max(0, tick)));
    measure();
  };
  scene.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || !scene.setPointerCapture) return;
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, horizontal:e.pointerType === 'mouse'};
    scene.setPointerCapture(e.pointerId);
    if (drag.horizontal) fromScreen(e.clientX);
  });
  scene.addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return;
    const dx = Math.abs(e.clientX - drag.x);
    const dy = Math.abs(e.clientY - drag.y);
    if (!drag.horizontal && Math.max(dx,dy) > 6) {
      if (dy > dx) { drag = null; return; }
      drag.horizontal = true;
    }
    if (drag.horizontal) fromScreen(e.clientX);
  });
  scene.addEventListener('pointerup', e => {
    if (e.pointerId !== drag?.id) return;
    fromScreen(e.clientX);
    drag = null;
  });
  scene.addEventListener('lostpointercapture', () => { drag = null; });
  scene.addEventListener('pointercancel', () => { drag = null; });
  window.addEventListener('pageshow', recalculate);
  recalculate();
  tabs.hidden = false;
  select(reader.id);

  // Leave the built-in, scalable star in place on low-resource devices or
  // if the optional shader cannot be loaded, compiled or copied to a bitmap.
  canvas.dataset.star = 'poster';
  if (!('IntersectionObserver' in window) || navigator.connection?.saveData || navigator.deviceMemory <= 2) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const paused = () => reduced.matches || document.documentElement.dataset.motionPaused === 'true';
  const observer = new IntersectionObserver(async entries => {
    if (!entries.some(e => e.isIntersecting) || paused()) return;
    observer.disconnect();
    try {
      const { paintPhotosphere } = await import('./stellar-photosphere.js');
      if (!paused() && !reader.hidden && !document.hidden && paintPhotosphere(canvas)) {
        canvas.dataset.star = 'illustrated';
      }
    } catch {
      // An optional portrait is not required for any interaction or number.
    }
  }, {rootMargin:'48px'});
  observer.observe(canvas);
}
const scope = document.querySelector('.mission-scope');
if (scope) install(scope);
