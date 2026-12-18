(() => {
  'use strict';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  try { history.scrollRestoration = 'manual'; } catch {}
  // Keep the clean-start behavior, but don't reset focus or a scroll position
  // the visitor or browser already established before this script arrived.
  const atUnmovedStart = () => document.activeElement === document.body && scrollX === 0 && scrollY === 0;
  if (!location.hash && atUnmovedStart()) {
    requestAnimationFrame(() => {
      if (atUnmovedStart()) scrollTo({ top: 0, left: 0, behavior: 'instant' });
    });
  }

  const header = document.querySelector('[data-shared-site-header]') || document.querySelector('.ita-db-header');

  function integrateCommunityAuth() {
    const actions = document.querySelector('.site-header .nav-actions') || document.querySelector('.ita-db-actions');
    const authControls = document.getElementById('auth-controls');
    if (!actions || !authControls) return false;
    if (authControls.parentElement !== actions) actions.prepend(authControls);
    authControls.style.removeProperty('position');
    authControls.style.removeProperty('top');
    authControls.style.removeProperty('right');
    authControls.style.removeProperty('z-index');
    return true;
  }

  if (!integrateCommunityAuth()) {
    let authAttempts = 0;
    const authTimer = setInterval(() => {
      if (integrateCommunityAuth() || ++authAttempts > 35) clearInterval(authTimer);
    }, 120);
  }
  let pendingCatalogueMove = null;

  function cancelCatalogueMove() {
    if (!pendingCatalogueMove) return;
    const pending = pendingCatalogueMove;
    pendingCatalogueMove = null;
    pending.catalogue.removeEventListener('focusout', pending.onFocusOut);
    if (pending.frame !== null) cancelAnimationFrame(pending.frame);
  }

  function deferCatalogueMove(catalogue) {
    if (pendingCatalogueMove?.catalogue === catalogue) return;
    cancelCatalogueMove();
    const pending = { catalogue, frame: null, onFocusOut: () => {
      if (pending.frame !== null) return;
      // Wait for the destination focus to settle: Tab can stay in this catalogue.
      pending.frame = requestAnimationFrame(() => {
        pending.frame = null;
        if (pendingCatalogueMove !== pending || catalogue.contains(document.activeElement)) return;
        cancelCatalogueMove();
        if (catalogue.isConnected) arrangePrimaryFlow();
      });
    } };
    pendingCatalogueMove = pending;
    catalogue.addEventListener('focusout', pending.onFocusOut);
  }

  function arrangePrimaryFlow() {
    const main = document.querySelector('main');
    const contentSection = main?.querySelector('section.content-section');
    const trends = document.getElementById('popular-planet-trends');
    const claims = document.getElementById('claim-statistics-dashboard');
    const databaseConsole = contentSection?.querySelector('.content-container.database-console');
    const catalogue = document.getElementById('nasa-data-container');
    const atmosphereRegistry = document.getElementById('atmosphere-catalog-panel');
    const observatory = document.getElementById('observatory-catalogue-controls');
    const ready = Boolean(contentSection && trends && claims && databaseConsole && catalogue && atmosphereRegistry);
    const presentation = catalogue?.itaCataloguePresentation;
    if (presentation?.held()) {
      presentation.publish('catalogue-layout', arrangePrimaryFlow);
      return ready;
    }

    if (main && contentSection && trends && (trends.compareDocumentPosition(contentSection) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      main.insertBefore(contentSection, trends);
    }
    if (databaseConsole && observatory && databaseConsole.firstElementChild !== observatory) {
      databaseConsole.insertBefore(observatory, databaseConsole.firstElementChild);
    }
    if (databaseConsole && atmosphereRegistry && (observatory ? observatory.nextElementSibling !== atmosphereRegistry : databaseConsole.firstElementChild !== atmosphereRegistry)) {
      databaseConsole.insertBefore(atmosphereRegistry, observatory ? observatory.nextElementSibling : databaseConsole.firstElementChild);
    }
    if (databaseConsole && catalogue && atmosphereRegistry?.nextElementSibling !== catalogue) {
      // Moving the catalogue while someone is using it can shift their view
      // even if the browser preserves DOM focus. Keep their current position.
      const active = document.activeElement;
      if (active instanceof HTMLElement && catalogue.contains(active)) {
        deferCatalogueMove(catalogue);
      } else {
        cancelCatalogueMove();
        databaseConsole.insertBefore(catalogue, atmosphereRegistry.nextElementSibling);
      }
    }
    return ready;
  }

  let flowAttempts = 0;
  const flowTimer = setInterval(() => {
    if (arrangePrimaryFlow() || ++flowAttempts > 50) clearInterval(flowTimer);
  }, 180);
  arrangePrimaryFlow();

  const legacyMenuToggle = document.getElementById('menu-toggle');
  if (legacyMenuToggle) {
    legacyMenuToggle.hidden = true;
    legacyMenuToggle.style.setProperty('display', 'none', 'important');
    legacyMenuToggle.setAttribute('aria-hidden', 'true');
  }
  let ticking = false;
  const updateProgress = () => {
    const range = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    header?.style.setProperty('--db-progress', Math.min(1, scrollY / range));
    header?.classList.toggle('is-scrolled', scrollY > 18);
    ticking = false;
  };
  addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(updateProgress); }
  }, { passive: true });
  updateProgress();

  const hero = document.querySelector('.page-hero');
  if (hero && !hero.querySelector('.db-hero-status')) {
    const status = document.createElement('div');
    status.className = 'db-hero-status';
    status.innerHTML = '<span class="db-status-chip"><i></i> Research snapshot</span><span class="db-status-chip" data-observatory-hero-count>Verifying catalogue</span><span class="db-status-chip">Browser-local tools</span>';
    const presentation = document.getElementById('nasa-data-container')?.itaCataloguePresentation;
    const attachStatus = () => {
      if (hero.isConnected && !hero.querySelector('.db-hero-status')) hero.appendChild(status);
    };
    if (presentation) presentation.publish('catalogue-hero', attachStatus);
    else attachStatus();
    const count = status.querySelector('[data-observatory-hero-count]');
    const setCount = message => {
      if (count && count.textContent !== message) count.textContent = message;
    };
    const statistics = document.getElementById('data-visualization');
    const observer = new MutationObserver(syncCatalogueStatus);
    function syncCatalogueStatus() {
      const db = window.databaseInstance;
      const source = db?.catalogueSummary?.source;
      if (source === 'unavailable') {
        setCount('Catalogue unavailable');
        observer.disconnect();
        return false;
      }
      // The chip describes searchable records, never a preliminary fetch.
      if (!document.getElementById('planet-search') || !db?.allData?.length) return false;
      if (source === 'combined') setCount(`${db.allData.length.toLocaleString()} indexed objects`);
      else if (source === 'kepler') setCount('Limited Kepler snapshot');
      else return false;
      observer.disconnect();
      document.removeEventListener('ita:database-ready', syncCatalogueStatus);
      return true;
    }
    document.addEventListener('ita:database-ready', syncCatalogueStatus);
    if (statistics) observer.observe(statistics, { childList: true });
    if (typeof window.initDatabase !== 'function') {
      setCount('Catalogue search unavailable');
    } else if (!syncCatalogueStatus() && window.databaseInstance?.catalogueSummary?.source !== 'unavailable') {
      // Preserve the existing warm-up and quick transient recovery opportunity.
      // Its response must never override the search's authoritative outcome.
      window.ObservatoryCatalogue?.load().catch(() => {});
    }
  }

  // The legacy player forces itself expanded on every page. On the information-dense
  // database screen, start it compact while preserving playback and the user's controls.
  let musicAttempts = 0;
  const compactPlayer = setInterval(() => {
    const player = window.cosmicMusicPlayer?.() || window.globalMusicPlayer;
    const element = document.getElementById('cosmic-music-player');
    if (player && element) {
      if (!player.isMinimized && typeof player.toggleMinimize === 'function') player.toggleMinimize();
      clearInterval(compactPlayer);
      return;
    }
    if (++musicAttempts > 35) clearInterval(compactPlayer);
  }, 180);

  if (!reduceMotion.matches && matchMedia('(pointer:fine)').matches && hero) {
    hero.addEventListener('pointermove', event => {
      const r = hero.getBoundingClientRect();
      const x = ((event.clientX - r.left) / Math.max(1, r.width) - .5) * 2;
      const y = ((event.clientY - r.top) / Math.max(1, r.height) - .5) * 2;
      hero.style.setProperty('--hero-x', `${50 + x * 4}%`);
      hero.style.setProperty('--hero-y', `${50 + y * 4}%`);
    }, { passive: true });
  }

})();
