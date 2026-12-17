(() => {
  'use strict';
  // Inspect the interface shapes only. Never start a device check here.
  const capabilities = {
    webgpu: () => typeof navigator.gpu?.requestAdapter === 'function',
    webxr: () => typeof navigator.xr?.isSessionSupported === 'function',
    webrtc: () => typeof window.RTCPeerConnection === 'function' && typeof window.BroadcastChannel === 'function',
    filesystem: () => typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function',
    webserial: () => typeof navigator.serial?.requestPort === 'function'
  };

  function checkInterfaces() {
    let detected = 0;
    let unchecked = 0;
    for (const [name, check] of Object.entries(capabilities)) {
      let present;
      try { present = check(); }
      catch { present = null; }
      if (present === true) detected++;
      if (present === null) unchecked++;
      const item = document.querySelector(`[data-capability="${name}"]`);
      if (item) {
        item.classList.toggle('is-ready', present === true);
        item.classList.toggle('is-limited', present === false);
        const label = item.querySelector('b');
        if (label) label.textContent = present === true ? 'Detected' : present === false ? 'Not detected' : 'Not checked';
      }
      document.querySelectorAll(`[data-requires="${name}"]`).forEach(card => {
        const label = card.querySelector('[data-requirement-label]');
        if (label) {
          label.classList.toggle('is-ready', present === true);
          label.title = present === true ? 'Browser interface detected. Lab compatibility was not tested.'
            : present === false ? 'Browser interface not detected. Check the lab’s listed requirements.'
            : 'Browser interface could not be checked.';
        }
      });
    }
    const summary = document.getElementById('readiness-summary');
    if (summary) summary.textContent = `${detected} / ${Object.keys(capabilities).length} detected` +
      (unchecked ? ` · ${unchecked} not checked` : '');
  }

  function setupCatalog() {
    const search = document.getElementById('project-search');
    const chips = [...document.querySelectorAll('[data-filter]')];
    const cards = [...document.querySelectorAll('.project-card')];
    const count = document.getElementById('project-result-count');
    const empty = document.getElementById('project-empty');
    const reset = document.getElementById('project-reset-filters');
    const tools = document.querySelector('.catalog-tools');
    const fallback = document.getElementById('project-filter-fallback');
    if (!tools || !search || !count || !empty || !chips.length || !cards.length) return;
    let category = 'all';
    const apply = () => {
      const query = search?.value.trim().toLocaleLowerCase() || '';
      let visible = 0;
      cards.forEach(card => {
        const matches = (category === 'all' || card.dataset.category === category) && (!query || `${card.dataset.search || ''} ${card.textContent}`.toLocaleLowerCase().includes(query));
        card.hidden = !matches;
        visible += Number(matches);
      });
      if (count) count.textContent = visible === cards.length ? `Showing all ${cards.length} projects` : `Showing ${visible} of ${cards.length} projects`;
      if (empty) empty.hidden = visible !== 0;
    };
    const selectCategory = chip => {
      category = chip.dataset.filter;
      chips.forEach(option => { const active = option === chip; option.classList.toggle('is-active', active); option.setAttribute('aria-pressed', String(active)); });
      apply();
    };
    search.addEventListener('input', apply);
    chips.forEach(chip => chip.addEventListener('click', () => selectCategory(chip)));
    const all = chips.find(chip => chip.dataset.filter === 'all');
    if (reset && all) reset.addEventListener('click', () => {
      search.value = '';
      selectCategory(all);
      const box = search.getBoundingClientRect();
      const headerBottom = document.querySelector('header.site-header')?.getBoundingClientRect().bottom || 0;
      if (box.top < headerBottom + 8 || box.bottom > innerHeight) {
        search.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
      search.focus({ preventScroll: true });
    });
    apply();
    tools.hidden = false;
    if (fallback) fallback.hidden = true;
  }
  const boot = () => { setupCatalog(); checkInterfaces(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
