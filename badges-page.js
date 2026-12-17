/** Browser-local achievement catalogue and progress calculator. */
(function () {
  'use strict';
  const known = value => ({ value, state: 'known' });
  const partial = value => ({ value, state: 'partial' });
  const unavailable = () => ({ value: 0, state: 'unavailable' });
  const readList = key => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return [];
      const value = JSON.parse(raw);
      return Array.isArray(value) ? value : null;
    } catch { return null; }
  };
  const shape = (key, valid) => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return known(0);
      return valid(JSON.parse(raw)) ? known(1) : unavailable();
    } catch { return unavailable(); }
  };
  const idOf = item => {
    const id = typeof item === 'string' || typeof item === 'number' ? item :
      item && typeof item === 'object' && !Array.isArray(item) ?
        item.recordId || item.planet?.kepoi_name || item.kepid || item.id || item.name : null;
    if (typeof id === 'string' && id.trim()) return id;
    if (typeof id === 'number' && Number.isFinite(id)) return String(id);
    return null;
  };
  function readWorlds() {
    const ids = new Set();
    let observed = 0, incomplete = false;
    for (const key of ['planet-claims', 'planet_favorites', 'favorites', 'saved-planets']) {
      const rows = readList(key);
      if (!rows) { incomplete = true; continue; }
      observed++;
      for (const row of rows) {
        const id = idOf(row);
        if (id === null) incomplete = true;
        else ids.add(id);
      }
    }
    return !observed ? unavailable() : incomplete ? partial(ids.size) : known(ids.size);
  }
  function readInteractions() {
    const rows = readList('planet-trends');
    if (!rows) return unavailable();
    const valid = rows.filter(item => item && typeof item === 'object' && !Array.isArray(item)).length;
    return valid === rows.length ? known(valid) : partial(valid);
  }
  function readProfile() {
    if (typeof window.authManager?.getCurrentUser !== 'function') return null;
    try {
      // Keep identity decisions with the auth manager; do not parse or copy a
      // session record here. A present-but-unreported session is unknown.
      const current = window.authManager.getCurrentUser();
      if (current && ((typeof current.id === 'string' && current.id) ||
          (typeof current.id === 'number' && current.id && Number.isFinite(current.id)))) {
        return { id: String(current.id), present: true };
      }
      return !current && localStorage.getItem('ita_local_session_v1') === null ? { id: 'guest', present: false } : null;
    } catch { return null; }
  }
  const newsletterFormat = value => Boolean(value && Array.isArray(value.categories) &&
    value.categories.length && value.categories.every(topic => typeof topic === 'string' && topic.trim()));
  const base64Format = text => typeof text === 'string' && text.length >= 24 && text.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(text);
  const notebookFormat = value => Boolean(value && value.version === 2 && value.iterations === 600000 &&
    typeof value.salt === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(value.salt) &&
    typeof value.iv === 'string' && /^[A-Za-z0-9+/]{16}$/.test(value.iv) && base64Format(value.ciphertext));
  const gpuInterface = () => {
    try { return known(Number(typeof navigator.gpu?.requestAdapter === 'function')); }
    catch { return unavailable(); }
  };
  const catalogue = [
    ['first-world', 'First World', 'Save or claim one exoplanet.', '🪐', 'exploration', 1, 'worlds'],
    ['five-worlds', 'Planet Collector', 'Save or claim five exoplanets.', '🌍', 'exploration', 5, 'worlds'],
    ['ten-worlds', 'System Cartographer', 'Save or claim ten exoplanets.', '🗺️', 'exploration', 10, 'worlds'],
    ['first-interaction', 'Console Online', 'Record one local planet interaction.', '🛰️', 'learning', 1, 'interactions'],
    ['ten-interactions', 'Persistent Observer', 'Record ten local planet interactions.', '🔭', 'learning', 10, 'interactions'],
    ['local-profile', 'Mission Identity', 'Create a browser-local profile.', '👤', 'platform', 1, 'profile'],
    ['newsletter-plan', 'Signal Planner', 'Save a browser-local newsletter preference plan.', '📡', 'platform', 1, 'newsletter'],
    ['encrypted-vault', 'Cipher Officer', 'An encrypted notebook record exists in this browser. This does not check whether it unlocks.', '🔐', 'platform', 1, 'vault'],
    ['webgpu-ready', 'WebGPU Interface', 'This browser exposes the WebGPU interface. No catalogue visit, rendering or hardware capability is checked.', '✨', 'technology', 1, 'webgpu']
  ].map(([id, name, description, icon, category, target, metric]) => ({ id, name, description, icon, category, target, metric }));

  // Hand-drawn marks echo the route's engraving, without animation or extra assets.
  const marks = Object.freeze({
    'first-world': 'M16 5a11 11 0 1 0 0 22a11 11 0 1 0 0-22M3 21c7-1 17-4 26-11M6 25c6 0 16-5 21-10',
    'five-worlds': 'M16 8a8 8 0 1 0 0 16a8 8 0 1 0 0-16M5 7h4m-2-2v4m16 1h6m-3-3v6M3 22h5m-2-2v4m18 1h4m-2-2v4M15 4h2',
    'ten-worlds': 'M4 26l8-19l8 16l8-12M4 26l16-3m-8-16l16 4M8 22h.1M16 14h.1M23 17h.1M4 26h.1M12 7h.1M20 23h.1M28 11h.1',
    'first-interaction': 'M16 25a9 9 0 0 0 9-9M16 21a5 5 0 0 0 5-5M15 14l13-9M16 16h.1M8 7h5l9 9a12 12 0 0 1-6 9L7 16z',
    'ten-interactions': 'M7 12l15-8l4 6l-15 8zM10 16l-2 5m7-2l-2 5m-6 3h16m-8-8v8m10-8h4m-2-2v4',
    'local-profile': 'M16 4a12 12 0 1 0 0 24a12 12 0 1 0 0-24M16 10a4 4 0 1 0 0 8a4 4 0 1 0 0-8M9 25c1-5 4-6 7-6s6 1 7 6',
    'newsletter-plan': 'M5 13h22v12H5zm0 0l11 8l11-8M11 9c3-4 7-4 10 0M8 6c5-6 11-6 16 0',
    'encrypted-vault': 'M8 13h16v13H8zm4 0V9a4 4 0 1 1 8 0v4m-4 5v3M4 8l2-3m22 3l-2-3M4 25l2 3m22-3l-2 3',
    'webgpu-ready': 'M10 10h12v12H10zm3 3h6v6h-6zM12 10V6m8 4V6M10 12H6m4 8H6m16-8h4m-4 8h4m-14 2v4m8-4v4'
  });
  function badgeMark(badge) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', marks[badge.id]);
    svg.append(path);
    return svg;
  }

  class BadgesPage {
    constructor() { this.filter = 'all'; }
    init() {
      this.render();
      addEventListener('ita:auth-changed', () => this.render());
    }
    metrics() {
      const profile = readProfile();
      return {
        worlds: readWorlds(),
        interactions: readInteractions(),
        profile: profile ? known(Number(profile.present)) : unavailable(),
        newsletter: shape('ita_newsletter_preferences_v2', newsletterFormat),
        vault: profile ? shape(`ita_encrypted_notebook_v2:${profile.id}`, notebookFormat) : unavailable(),
        webgpu: gpuInterface()
      };
    }
    render() {
      const metrics = this.metrics();
      const progress = catalogue.map(badge => {
        const metric = metrics[badge.metric];
        return { ...badge, ...metric, earned: metric.value >= badge.target };
      });
      const earned = progress.filter(item => item.earned).length;
      const unverified = progress.filter(item => !item.earned && item.state !== 'known').length;
      const summary = document.getElementById('reputation-summary');
      if (!summary.firstElementChild) {
        summary.innerHTML = `<section class="reputation-card"><div class="reputation-header"><div><h2>Local mission progress</h2><p>Computed on this device; not a public reputation score.</p></div><strong data-earn-count></strong></div><div class="progress-track" role="progressbar" aria-label="Badges earned" aria-valuemin="0"><div class="progress-fill"></div></div><p id="badges-read-status" role="status" hidden></p><div class="badges-header-actions"><div class="badge-filters" role="group" aria-label="Badge filters"><button type="button" data-badge-filter="all">All</button><button type="button" data-badge-filter="earned">Earned</button><button type="button" data-badge-filter="locked">In progress</button></div><button type="button" id="refresh-badges">Refresh progress</button></div></section>`;
        summary.querySelectorAll('[data-badge-filter]').forEach(button => button.addEventListener('click', () => {
          this.filter = button.dataset.badgeFilter;
          this.render();
        }));
        summary.querySelector('#refresh-badges').addEventListener('click', () => this.render());
      }
      const readStatus = summary.querySelector('#badges-read-status');
      const incomplete = Object.values(metrics).some(metric => metric.state !== 'known');
      readStatus.hidden = !incomplete;
      readStatus.textContent = unverified
        ? `${unverified} badge${unverified === 1 ? '' : 's'} could not be verified from the available local data. Refresh to retry.`
        : incomplete ? 'Some records were unreadable, but the badge states shown here are verified. Refresh to retry.' : '';
      summary.querySelector('[data-earn-count]').textContent = unverified
        ? `${earned} verified earned` : `${earned} / ${catalogue.length} earned`;
      const track = summary.querySelector('[role="progressbar"]');
      track.setAttribute('aria-valuemax', String(catalogue.length));
      track.setAttribute('aria-valuenow', String(earned));
      if (unverified) track.setAttribute('aria-valuetext', `${earned} verified earned; ${unverified} unverified`);
      else track.removeAttribute('aria-valuetext');
      track.querySelector('.progress-fill').style.width = `${earned / catalogue.length * 100}%`;
      summary.querySelectorAll('[data-badge-filter]').forEach(button => {
        button.setAttribute('aria-pressed', String(this.filter === button.dataset.badgeFilter));
      });
      this.renderBadges(progress);
      const fallback = document.getElementById('badges-fallback');
      if (fallback && !fallback.hidden) {
        if (!fallback.contains(document.activeElement)) fallback.hidden = true;
        else if (!fallback.dataset.ready) {
          fallback.dataset.ready = 'true';
          fallback.querySelector('p').textContent = 'Badge progress is ready below.';
          const onleave = () => setTimeout(() => {
            if (fallback.contains(document.activeElement)) return;
            fallback.hidden = true;
            fallback.removeEventListener('focusout', onleave);
          }, 0);
          fallback.addEventListener('focusout', onleave);
        }
      }
    }
    renderBadges(progress) {
      const visible = progress.filter(item => this.filter === 'all' || (this.filter === 'earned' ? item.earned : !item.earned && item.state === 'known'));
      const grouped = Map.groupBy ? Map.groupBy(visible, item => item.category) : visible.reduce((map, item) => map.set(item.category, [...(map.get(item.category) || []), item]), new Map());
      const target = document.getElementById('badges-container');
      target.replaceChildren();
      if (!visible.length) {
        const empty = document.createElement('p');
        empty.textContent = this.filter === 'locked' && progress.some(item => !item.earned && item.state !== 'known')
          ? 'No verified in-progress badges. Use All to see badges with unavailable progress.'
          : 'No badges match this filter.';
        target.append(empty);
        return;
      }
      for (const [category, badges] of grouped) {
        const section = document.createElement('section');
        section.className = 'badges-category';
        const title = document.createElement('h3');
        title.textContent = category[0].toUpperCase() + category.slice(1);
        const grid = document.createElement('div');
        grid.className = 'badges-grid';
        badges.forEach(badge => {
          const card = document.createElement('article');
          card.className = `badge-card ${badge.earned ? 'earned' : badge.state === 'known' ? 'locked' : 'unverified'}`;
          const icon = document.createElement('div');
          icon.className = 'badge-icon';
          icon.setAttribute('aria-hidden', 'true');
          icon.append(badgeMark(badge));
          const info = document.createElement('div');
          info.className = 'badge-info';
          const name = document.createElement('h4');
          name.className = 'badge-name';
          name.textContent = badge.name;
          const description = document.createElement('p');
          description.className = 'badge-description';
          description.textContent = badge.description;
          const state = document.createElement('p');
          state.className = 'badge-state';
          state.textContent = badge.earned ? 'Earned on this device' :
            badge.state === 'unavailable' ? 'Progress unavailable' :
            badge.state === 'partial' ? `${badge.value} verified of ${badge.target}; more may be unavailable` :
            `${badge.value} of ${badge.target}`;
          info.append(name, description, state);
          card.append(icon, info);
          grid.append(card);
        });
        section.append(title, grid);
        target.append(section);
      }
    }
  }
  const init = () => {
    const page = new BadgesPage();
    page.init();
    window.badgesPageInstance = page;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
