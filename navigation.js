/* I.T.A Systems Atlas — shared navigation for the public website */
(() => {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__navigationJsLoaded) return;
  window.__navigationJsLoaded = true;

  const selfScript = document.currentScript;
  const assetBase = selfScript?.src ? new URL('.', selfScript.src) : new URL('.', window.location.href);
  const asset = path => new URL(path, assetBase).href;

  const SECTORS = [
    {
      key: 'mission', title: 'Mission systems',
      links: [
        ['index.html', 'Home'], ['database.html', 'World Database'], ['star-maps.html', 'Star Maps'],
        ['stellar-ai.html', 'Stellar AI'], ['projects.html', 'Projects'], ['education.html', 'Education'],
        ['about.html', 'About'], ['business-promise.html', 'Business Promise'], ['mechgen.html', 'MechGen'],
        ['privacy.html', 'Privacy Centre']
      ]
    },
    {
      key: 'intelligence', title: 'Intelligence',
      links: [
        ['analytics-dashboard.html', 'Analytics'], ['space-dashboard.html', 'Space Dashboard'],
        ['ai-metrics-dashboard.html', 'AI Metrics'], ['ai-fairness.html', 'AI & Fairness'],
        ['database-analytics.html', 'Database Analytics'], ['dashboard.html', 'Mission Workspace'], ['api.html', 'Developer API'],
        ['ai-predictions.html', 'AI Predictions'], ['monitor.html', 'System Monitor']
      ]
    },
    {
      key: 'community', title: 'Community',
      links: [
        ['messaging.html', 'Local Draft Desk'], ['secure-chat.html', 'Encrypted Notebook'], ['groups.html', 'Groups'],
        ['members.html', 'Local Profile'], ['followers.html', 'Connections Preview'], ['forum.html', 'Forum'],
        ['badges.html', 'Badges & Achievements'], ['event-calendar.html', 'Launch Calendar'],
        ['newsletter.html', 'Local Space Update Planner']
      ]
    },
    {
      key: 'services', title: 'Services & exchange',
      links: [
        ['marketplace.html', 'Marketplace'], ['service-page/galaxy-object-trading.html', 'Galaxy Object Trading'],
        ['tracker.html', 'Tracker'], ['file-storage.html', 'Local Mission Vault'], ['book-online.html', 'Book Online'],
        ['loyalty.html', 'Local Learning Badges'], ['shop.html', 'Artwork Downloads'], ['events.html', 'Events']
      ]
    },
    {
      key: 'experiences', title: 'Experiences & research',
      links: [
        ['games.html', 'Games'], ['starsector.html', 'Starsector'], ['total-war-2.html', 'Total War II'],
        ['gta-6-videos.html', 'GTA VI Video Archive'], ['broadband-checker.html', 'Broadband Checker'],
        ['blog.html', 'Blog'], ['hiv-market-analysis.html', 'HIV Market Analysis'],
        ['exoplanet-pioneer.html', 'Exoplanet Pioneer'], ['brotli2-memory-profiler.html', 'Brotli2 Memory Profiler'],
        ['starsector-login.html', 'Starsector Access']
      ]
    }
  ];

  const allLinks = SECTORS.flatMap(sector => sector.links);
  // Search the language on the screen, the stable page name and its common
  // subjects. A visitor shouldn't have to know that “planet” means “World”.
  const subjects = {
    'index.html': 'home inicio portada',
    'database.html': 'planets exoplanets world catalogue catalog evidence candidates discoveries spectra radius mass nasa mundos planetas exoplanetas catalogo datos candidatos',
    'star-maps.html': 'stars astrometry sky celestial coordinates constellations maps mapas estrellas coordenadas cielo',
    'education.html': '3d planet planets exoplanets viewer sky solar system observer earth mars jupiter education planetas sistema solar educacion cielo',
    'tracker.html': 'nearby nearest stars neighbourhood neighborhood stellar distances light years gaia estrellas cercanas distancia',
    'database-analytics.html': 'exoplanet statistics catalogue catalog datos estadisticas',
    'ai-predictions.html': 'planets exoplanets forecasts predictions planetas predicciones',
    'stellar-ai.html': 'assistant chat questions research asistente preguntas',
    'projects.html': 'simulations experiments demos lab laboratory proyectos experimentos simulaciones',
    'privacy.html': 'cookies browser data storage permissions privacidad datos permisos',
    'monitor.html': 'health status uptime availability estado',
    'mechgen.html': 'chemistry mechanisms reaction organic quimica reacciones',
    'exoplanet-pioneer.html': 'simulator colony game kepler juego colonia',
    'brotli2-memory-profiler.html': 'compression diagnostics memory memoria compresion',
    'games.html': 'play simulator games juegos jugar',
    'file-storage.html': 'files documents vault archivos documentos',
    'event-calendar.html': 'schedule agenda calendario eventos',
    'broadband-checker.html': 'internet speed providers uk fibre fibra proveedores',
  };
  // Keep previous names as search aliases without advertising retired capabilities.
  const legacyLabels = Object.freeze({
    'dashboard.html': 'Mission Dashboard',
    'messaging.html': 'Direct Messages',
    'secure-chat.html': 'Secure Chat',
    'members.html': 'Members',
    'followers.html': 'Followers',
    'event-calendar.html': 'Events Calendar',
    'newsletter.html': 'Newsletter',
    'file-storage.html': 'File Storage',
    'loyalty.html': 'Loyalty',
    'shop.html': 'Shop',
    'gta-6-videos.html': 'GTA 6 Videos',
  });
  const searchable = text => String(text ?? '').normalize('NFD').toLowerCase()
    .replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const currentPath = decodeURIComponent(location.pathname).replace(/^\/+/, '').toLowerCase() || 'index.html';

  function ensureSharedAssets() {
    if (!document.querySelector('link[data-ita-universe-shell]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = asset('ita-universe-shell.css');
      link.dataset.itaUniverseShell = '1';
      document.head.appendChild(link);
    }
    if (!document.querySelector('script[data-ita-universe-shell]') && !window.__itaUniverseShellLoaded) {
      const script = document.createElement('script');
      script.src = asset('ita-universe-shell.js');
      script.defer = true;
      script.dataset.itaUniverseShell = '1';
      document.head.appendChild(script);
    }
    if (!document.querySelector('link[href*="i18n-styles.css"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = asset('i18n-styles.css');
      document.head.appendChild(link);
    }
    const i18nPresent = window.__itaI18nLoaded || document.querySelector('script[src$="i18n.js"],script[src*="/i18n.js?"]');
    if (!i18nPresent) {
      const script = document.createElement('script');
      script.src = asset('i18n.js');
      script.defer = true;
      document.head.appendChild(script);
    }
  }

  function routeHref(route) { return asset(route); }
  function routeIsCurrent(route) {
    const normalized = route.toLowerCase();
    if (normalized === 'index.html') return currentPath === 'index.html' || currentPath === '';
    return currentPath.endsWith(normalized);
  }

  class NavigationMenu {
    constructor() {
      this.isOpen = false;
      this.overlay = null;
      this.search = null;
      this.lastFocus = null;
      this.triggers = [];
      this.inertSiblings = [];
      this.onKeyDown = this.onKeyDown.bind(this);
      this.init();
    }

    init() {
      ensureSharedAssets();
      this.createMenuOverlay();
      this.installTriggers();
      this.setupEventListeners();
      this.markCurrentRoute();
      this.reapplyTranslations();
      this.refreshReadiness(true);
    }

    createMenuButton() { this.installTriggers(); }
    
    refreshReadiness(ready) {
      this.triggers.forEach(trigger => {
        if (trigger.hasAttribute('data-atlas-pending')) trigger.hidden = !ready;
      });
      document.querySelectorAll('a[data-atlas-fallback]').forEach(link => {
        if (ready && document.activeElement === link) {
          link.addEventListener('blur', () => {
            if (this.overlay?.isConnected) link.hidden = true;
          }, { once: true });
        } else {
          link.hidden = ready;
        }
      });
    }

    installTriggers() {
      const existing = document.getElementById('menu-toggle');
      if (existing) {
        existing.classList.add('ita-atlas-trigger', 'ita-atlas-trigger--floating');
        existing.type = 'button';
        existing.dataset.atlasTrigger = '1';
        existing.dataset.label = 'Systems';
        existing.setAttribute('aria-label', 'Systems: open systems atlas');
        existing.setAttribute('aria-haspopup', 'dialog');
        existing.setAttribute('aria-expanded', 'false');
      }

      const explicitTrigger = document.querySelector('[data-atlas-trigger]');
      if (!existing) {
        const desktopNav = document.querySelector('.desktop-nav');
        if (desktopNav && !desktopNav.querySelector('[data-atlas-trigger]')) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'ita-atlas-trigger ita-atlas-trigger--compact';
          button.dataset.atlasTrigger = '1';
          button.dataset.i18n = 'atlas.open';
          button.textContent = 'All systems';
          desktopNav.appendChild(button);
        }
        const mobileMenu = document.querySelector('.mobile-menu');
        if (mobileMenu && !mobileMenu.querySelector('[data-atlas-trigger]')) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'ita-atlas-trigger';
          button.dataset.atlasTrigger = '1';
          button.dataset.i18n = 'atlas.open';
          button.textContent = 'All systems';
          mobileMenu.appendChild(button);
        }
        if (!desktopNav && !mobileMenu && !explicitTrigger) {
          const button = document.createElement('button');
          button.type = 'button';
          button.id = 'menu-toggle';
          button.className = 'ita-atlas-trigger ita-atlas-trigger--floating';
          button.dataset.atlasTrigger = '1';
          button.dataset.label = 'Systems';
          button.setAttribute('aria-label', 'Systems: open systems atlas');
          button.setAttribute('aria-haspopup', 'dialog');
          button.setAttribute('aria-expanded', 'false');
          document.body.appendChild(button);
        }
      }
      this.triggers = [...document.querySelectorAll('[data-atlas-trigger], #menu-toggle')];
    }

    createMenuOverlay() {
      document.getElementById('menu-overlay')?.remove();
      document.getElementById('ita-atlas-overlay')?.remove();
      const overlay = document.createElement('div');
      overlay.id = 'ita-atlas-overlay';
      overlay.className = 'ita-atlas-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'I.T.A systems atlas');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.hidden = true;
      overlay.innerHTML = `
        <div class="ita-atlas-shell">
          <div class="ita-atlas-topbar">
            <div class="ita-atlas-brand">
              <span class="ita-atlas-kicker" data-i18n="atlas.kicker">I.T.A navigation matrix</span>
              <strong data-i18n="atlas.title">Systems Atlas</strong>
            </div>
            <div class="ita-atlas-search-wrap">
              <input id="ita-atlas-search" class="ita-atlas-search" type="search" autocomplete="off"
                     placeholder="Search destinations, systems and services…" data-i18n-placeholder="atlas.search"
                     aria-label="Search website systems" data-i18n-aria-label="atlas.searchAria">
              <svg class="ita-atlas-search-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>
            </div>
            <button class="ita-atlas-close" type="button" aria-label="Close systems atlas" data-i18n-aria-label="atlas.close">×</button>
          </div>
          <div class="ita-atlas-status" aria-live="polite" aria-atomic="true">
            <span><i class="ita-atlas-status-dot"></i><b>${allLinks.length}</b> <span data-i18n="atlas.systemsOnline">public systems indexed</span></span>
            <span data-i18n="atlas.hint">Type to filter · Esc to close</span>
          </div>
          <div class="ita-atlas-grid">
            ${SECTORS.map((sector, index) => `
              <section class="ita-atlas-sector" data-sector="${sector.key}">
                <div class="ita-atlas-sector-head">
                  <span class="ita-atlas-sector-index">0${index + 1}</span>
                  <h2 data-i18n="atlas.sectors.${sector.key}">${sector.title}</h2>
                </div>
                <div class="ita-atlas-links">
                  ${sector.links.map(([route, label]) => `<a class="ita-atlas-link" href="${routeHref(route)}" data-route="${route}" data-search="${label.toLowerCase()}"${routeIsCurrent(route) ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
                </div>
              </section>`).join('')}
          </div>
          <div class="ita-atlas-empty" data-i18n="atlas.empty">No systems match that search.</div>
        </div>`;
      document.body.appendChild(overlay);
      this.overlay = overlay;
      this.search = overlay.querySelector('#ita-atlas-search');
    }

    setupEventListeners() {
      this.triggers.forEach(trigger => {
        trigger.addEventListener('click', event => {
          event.preventDefault();
          this.toggleMenu(trigger);
        });
        trigger.addEventListener('keydown', event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (!event.repeat) this.toggleMenu(trigger);
        });
      });
      this.overlay.querySelector('.ita-atlas-close')?.addEventListener('click', () => this.closeMenu());
      this.overlay.addEventListener('click', event => { if (event.target === this.overlay) this.closeMenu(); });
      this.search?.addEventListener('input', () => this.filter(this.search.value));
      document.addEventListener('keydown', this.onKeyDown);
      document.addEventListener('i18n:ready', () => this.reapplyTranslations());
      document.addEventListener('i18n:language-changed', () => this.reapplyTranslations());
    }

    onKeyDown(event) {
      if (!this.isOpen) return;
      if (event.key === 'Escape') { event.preventDefault(); this.closeMenu(); return; }
      if (!event.isComposing && ['ArrowDown', 'ArrowUp'].includes(event.key) &&
          (event.target === this.search || event.target.closest?.('.ita-atlas-link'))) {
        const matches = [...this.overlay.querySelectorAll('.ita-atlas-link:not([hidden])')];
        if (!matches.length) return;
        const index = matches.indexOf(event.target);
        const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? matches.length - 1 : index - 1;
        event.preventDefault();
        (matches[next] || this.search)?.focus();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...this.overlay.querySelectorAll('button:not([disabled]),input:not([disabled]),a[href]')]
        .filter(node => !node.closest('[hidden]') && node.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (!this.overlay.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }

    filter(rawQuery) {
      const query = searchable(rawQuery);
      const words = query.split(' ');
      let visible = 0;
      this.overlay.querySelectorAll('.ita-atlas-sector').forEach(section => {
        let sectionVisible = 0;
        section.querySelectorAll('.ita-atlas-link').forEach(link => {
          const route = link.dataset.route;
          const index = searchable([link.dataset.search,link.textContent,subjects[route],legacyLabels[route],route.replace(/\.html$/, '')].join(' '));
          const matches = !query || words.every(word => index.includes(word));
          link.hidden = !matches;
          if (matches) { sectionVisible++; visible++; }
        });
        section.hidden = sectionVisible === 0;
      });
      const count = this.overlay.querySelector('.ita-atlas-status b');
      if (count) count.textContent = query ? `${visible} / ${allLinks.length}` : String(allLinks.length);
      this.overlay.querySelector('.ita-atlas-empty')?.classList.toggle('is-visible', visible === 0);
      if (this.overlay.scrollTop && document.activeElement === this.search) this.overlay.scrollTop = 0;
    }

    openMenu(trigger = document.activeElement) {
      if (!this.overlay || this.isOpen) return;
      // A trigger in a narrow menu is hidden when the atlas replaces it.
      // Escape must return to the still-visible summary, not an inert link.
      const narrow = trigger?.closest?.('details.mobile-menu');
      this.lastFocus = narrow?.querySelector('summary') || trigger;
      if (narrow) narrow.open = false;
      this.isOpen = true;
      this.overlay.hidden = false;
      this.overlay.classList.add('is-open');
      this.overlay.setAttribute('aria-hidden', 'false');
      this.overlay.scrollTop = 0;
      document.body.classList.add('ita-atlas-open');
      window.dispatchEvent(new Event('ita:atlas-visibility'));
      this.triggers.forEach(trigger => trigger.setAttribute('aria-expanded', 'true'));
      this.inertSiblings = [...document.body.children].filter(node => node !== this.overlay && !node.inert && !['SCRIPT', 'STYLE'].includes(node.tagName));
      this.inertSiblings.forEach(node => { node.inert = true; });
      // Open the native search within the same gesture (also for touch
      // keyboards). Never steal focus from an already-selected result.
      this.search?.focus({ preventScroll: true });
      if (document.activeElement !== this.search) requestAnimationFrame(() => {
        if (this.isOpen && !this.overlay.contains(document.activeElement)) this.search?.focus({ preventScroll: true });
      });
    }

    closeMenu() {
      if (!this.overlay || !this.isOpen) return;
      this.isOpen = false;
      this.overlay.classList.remove('is-open');
      this.overlay.setAttribute('aria-hidden', 'true');
      this.overlay.hidden = true;
      document.body.classList.remove('ita-atlas-open');
      window.dispatchEvent(new Event('ita:atlas-visibility'));
      this.triggers.forEach(trigger => trigger.setAttribute('aria-expanded', 'false'));
      this.inertSiblings.forEach(node => { node.inert = false; });
      this.inertSiblings = [];
      if (this.search) { this.search.value = ''; this.filter(''); }
      this.lastFocus?.focus?.({ preventScroll: true });
    }

    toggleMenu(trigger) { this.isOpen ? this.closeMenu() : this.openMenu(trigger); }

    markCurrentRoute() {
      this.overlay.querySelectorAll('.ita-atlas-link').forEach(link => {
        if (routeIsCurrent(link.dataset.route)) link.setAttribute('aria-current', 'page');
      });
    }

    reapplyTranslations() {
      const i18n = window.i18n?.();
      if (i18n?.applyTranslations) i18n.applyTranslations(this.overlay);
      const label = i18n?.t?.('atlas.trigger') || 'Systems';
      this.triggers.forEach(trigger => {
        trigger.dataset.label = label;
        if (trigger.id === 'menu-toggle') {
          const openLabel = i18n?.t?.('atlas.openAria') || 'Open systems atlas';
          trigger.setAttribute('aria-label', `${label}: ${openLabel.toLowerCase()}`);
        }
      });
    }

    cleanup() {
      document.removeEventListener('keydown', this.onKeyDown);
      this.overlay?.remove();
      this.refreshReadiness(false);
      document.body.classList.remove('ita-atlas-open');
      this.inertSiblings.forEach(node => { node.inert = false; });
      this.inertSiblings = [];
    }
  }

  function initNavigation() {
    if (window.navigationMenuInstance) return window.navigationMenuInstance;
    if (!document.body) return null;
    window.navigationMenuInstance = new NavigationMenu();
    return window.navigationMenuInstance;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initNavigation, { once: true });
  else initNavigation();

  window.NavigationMenu = NavigationMenu;
  window.initNavigation = initNavigation;
})();
