/**
 * Optimized Database System with Pagination & Statistics
 * 
 * Handles loading, filtering, searching, and displaying exoplanet data from:
 * - Kepler database (kepler_data_parsed.js)
 * - Large exoplanet dataset (optional, loaded asynchronously)
 * 
 * Features:
 * - Real-time search with debouncing
 * - Advanced filtering (status, type, availability)
 * - Pagination for performance
 * - Statistics calculation
 * - Planet claiming system
 * - Browser-local teaching claim records
 * 
 * @class OptimizedDatabase
 * @example
 * const database = new OptimizedDatabase();
 * // Database auto-initializes and loads data
 */
class OptimizedDatabase {
    constructor() {
        this.allData = [];
        this.filteredData = [];
        this.currentPage = 1;
        const isNarrowScreen = typeof window !== 'undefined' && window && typeof window.innerWidth === 'number' && window.innerWidth < 768;
        this.itemsPerPage = isNarrowScreen ? 24 : 50;
        this.searchTerm = '';
        this.activeFilters = {
            status: 'all',
            type: 'all',
            availability: 'all'
        };
        this.rangeFilters = {
            radiusMin: null,
            radiusMax: null,
            distanceMin: null,
            distanceMax: null,
            yearMin: null,
            yearMax: null
        };
        // This filter describes the current view, not a shared URL or saved setting.
        this.reportedMassRange = { min: null, max: null };
        this.selectedPlanetKepid = null;
        this.stats = {
            total: 0,
            confirmed: 0,
            candidates: 0,
            earthLike: 0,
            superEarths: 0,
            gasGiants: 0,
            miniNeptunes: 0,
            available: 0,
            claimed: 0,
            avgRadius: null,
            avgDistance: null
        };
        this.catalogueSummary = { source: 'loading', date: null };
        this.largeDatasetLoader = null;
        this.largeDatasetLoaded = false;
        this.isClaiming = false; // Prevent race conditions
        this.searchIndex = new Map(); // Search index for fast lookups
        this.indexBuilt = false; // Track if index is built
        this.lastSearchLogQuery = '';
        this.lastSearchLogTime = 0;
        this.renderGeneration = 0; // Track batched render cycles
        this.scrollResultsAfterInteraction = false;
        if (typeof document !== 'undefined') {
            const markResultNavigation = (event) => {
                const target = event.target && event.target.closest
                    ? event.target.closest('#nasa-data-container input, #nasa-data-container select, #nasa-data-container [data-quick-filter]')
                    : null;
                if (target && !target.closest('#catalogue-mass-fields')) this.scrollResultsAfterInteraction = true;
            };
            document.addEventListener('pointerdown', markResultNavigation, true);
            document.addEventListener('keydown', markResultNavigation, true);
            document.addEventListener('change', markResultNavigation, true);
        }
        this.init();
    }

    /**
     * Normalize kepid to number for consistent comparison
     * Handles string, number, and edge cases
     * @param {string|number} kepid - The kepid to normalize
     * @returns {number} Normalized kepid as number
     */
    normalizeKepid(kepid) {
        if (kepid === null || kepid === undefined) return null;
        const num = typeof kepid === 'string' ? parseInt(kepid, 10) : Number(kepid);
        return isNaN(num) ? null : num;
    }

    /**
     * Compare two kepids for equality (handles type mismatches)
     * @param {string|number} kepid1 - First kepid
     * @param {string|number} kepid2 - Second kepid
     * @returns {boolean} True if kepids match
     */
    compareKepid(kepid1, kepid2) {
        const n1 = this.normalizeKepid(kepid1);
        const n2 = this.normalizeKepid(kepid2);
        if (n1 === null || n2 === null) return false;
        return n1 === n2;
    }

    // KEPID identifies the host star. A KOI identifier identifies one object in
    // that system, so card actions and links must preserve it end to end.
    recordKey(planet) {
        return String(planet.record_id || planet.kepoi_name || planet.kepler_name || planet.kepid);
    }

    // A dated disposition check, not a rewrite of an immutable catalogue row.
    hasLaterDispositionCheck(planet) {
        return String(planet?.kepid) === '10714072' && planet.kepoi_name === 'K04024.01'
            && (planet.record_id == null || planet.record_id === 'K04024.01');
    }

    renderLaterDispositionCheck(planet) {
        if (!this.hasLaterDispositionCheck(planet)) return null;
        const node = (tag, value) => {
            const element = document.createElement(tag);
            if (value) element.textContent = value;
            return element;
        };
        const note = node('aside');
        note.className = 'ita-later-disposition';
        note.setAttribute('aria-label', 'Later source disagreement');
        const header = node('div');
        header.className = 'ita-later-disposition-header';
        const reviewed = node('time', 'Checked 15 Dec 2026');
        reviewed.dateTime = '2026-12-15';
        header.append(node('strong', 'Sources disagree'), reviewed);
        const sources = node('ul');
        for (const [label, url, disposition, updated] of [
            ['NASA Exoplanet Archive', 'https://exoplanetarchive.ipac.caltech.edu/overview/kepler-1541', 'False Positive Planet'],
            ['Paris Observatory', 'https://exoplanet.eu/catalog/kepler_1541_ab--3088/', 'Confirmed', '2025-09-05']
        ]) {
            const item = node('li');
            const link = node('a', label);
            link.href = url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            item.append(link, document.createTextNode(' — ' + disposition));
            if (updated) {
                const date = node('time', '5 Sep 2025');
                date.dateTime = updated;
                item.append(document.createTextNode(' (record updated '), date, document.createTextNode(')'));
            }
            sources.append(item);
        }
        note.append(header, sources, node('p', 'The snapshot keeps its original status. This is not a current consensus.'));
        return note;
    }

    findPlanet(reference) {
        const key = String(reference ?? '');
        return this.allData.find(planet => this.recordKey(planet) === key || planet.kepler_name === key)
            || this.allData.find(planet => String(planet.kepid) === key);
    }

    /**
     * Show enhanced empty state with helpful suggestions
     * Provides contextual help based on current filters/search
     */
    /**
     * Show enhanced empty state with helpful suggestions
     * Provides contextual help based on current filters/search
     */
    showEmptyState(container) {
        const hasSearch = this.searchTerm && this.searchTerm.length >= 2;
        const hasFilters = this.activeFilters.status !== 'all' ||
            this.activeFilters.type !== 'all' ||
            this.activeFilters.availability !== 'all' ||
            this.reportedMassRange.min !== null || this.reportedMassRange.max !== null;

        const suggestions = [];
        let actionButtonConfig = null;

        if (hasSearch) {
            suggestions.push('Try a different search term');
            suggestions.push('Check for typos in your search');
            suggestions.push('Search by planet name, type, or KEPID');
            actionButtonConfig = {
                text: 'Clear Search',
                handler: () => {
                    const input = document.getElementById('planet-search');
                    if (input) {
                        input.value = '';
                        input.dispatchEvent(new Event('input'));
                    }
                }
            };
        } else if (hasFilters) {
            suggestions.push('Try removing some filters');
            suggestions.push('Check if filters are too restrictive');
            suggestions.push('Try different filter combinations');
            actionButtonConfig = {
                text: 'Reset Filters',
                handler: () => {
                    const btn = document.getElementById('reset-filters');
                    if (btn) btn.click();
                }
            };
        } else {
            suggestions.push('Browse all planets in the database');
            suggestions.push('Try searching by planet name or KEPID');
            suggestions.push('Explore confirmed planets');
            suggestions.push('Filter by planet type or status');
        }

        container.innerHTML = `
            <div style="text-align: center; padding: 4rem 2rem; background: linear-gradient(135deg, rgba(186, 148, 79, 0.1), rgba(186, 148, 79, 0.05)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 20px; margin: 2rem 0;">
                <div style="font-size: 5rem; margin-bottom: 1.5rem; animation: float 3s ease-in-out infinite;">🔭</div>
                <h3 style="color: #ba944f; margin-bottom: 0.5rem; font-size: 1.8rem; font-weight: 600;">No planets found</h3>
                <p style="opacity: 0.8; margin-bottom: 2rem; font-size: 1.1rem;">We couldn't find any planets matching your criteria</p>
                
                <div style="background: rgba(0, 0, 0, 0.3); border-radius: 12px; padding: 1.5rem; margin: 2rem auto; max-width: 500px; text-align: left;">
                    <h4 style="color: #ba944f; margin-bottom: 1rem; font-size: 1.1rem; text-align: center;">💡 Suggestions:</h4>
                    <ul style="list-style: none; padding: 0; margin: 0;">
                        ${suggestions.map(s => `<li style="padding: 0.5rem 0; opacity: 0.9; display: flex; align-items: start;"><span style="margin-right: 0.5rem; color: #ba944f;">•</span><span>${s}</span></li>`).join('')}
                    </ul>
                </div>
                
                <div id="empty-state-action-container"></div>
            </div>
            <style>
                @keyframes float {
                    0%, 100% { transform: translateY(0px); }
                    50% { transform: translateY(-10px); }
                }
            </style>
        `;

        if (actionButtonConfig) {
            const actionContainer = container.querySelector('#empty-state-action-container');
            if (actionContainer) {
                const btn = document.createElement('button');
                btn.textContent = actionButtonConfig.text;
                btn.style.cssText = 'padding: 0.75rem 2rem; background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: #ba944f; border-radius: 10px; cursor: pointer; font-weight: 600; margin-top: 1rem; transition: all 0.3s ease;';
                btn.addEventListener('click', actionButtonConfig.handler);
                actionContainer.appendChild(btn);
            }
        }
    }

    /**
     * Initialize the database system
     * 
     * Shows skeleton loader immediately for better UX, then loads exoplanet data.
     * This is the entry point for the database system.
     * 
     * @public
     * @async
     * @returns {Promise<void>}
     */
    async init() {
        let loadingGrid = null;
        // Show skeleton loader immediately for better UX
        try {
            this.createStatsSection();
            this.createSearchBar();
            this.createFilterButtons();

            const resultsContainer = document.getElementById('catalogue-result-mount') || document.getElementById('nasa-data-container') || document.getElementById('results-container');
            if (resultsContainer) {
                loadingGrid = this.showSkeletonLoader(resultsContainer);
            }
        } catch (e) { }

        try {
            if (typeof window !== 'undefined' && typeof window.databaseDebug === 'function') {
                window.databaseDebug('Initializing optimized database – loading data...');
            }
        } catch (e) { }

        try {
            // Initialize Galactic Events
            if (window.galacticEventsManager && !window.galacticEventsManager.isInitialized) {
                window.galacticEventsManager.init();
                window.galacticEventsManager.notifyUI(); // Initial render
            } else if (window.galacticEventsManager) {
                window.galacticEventsManager.notifyUI();
            }

            // Load data first (async)
            await this.loadData();
            this.setupDelegatedEvents();
            this.favouritesStatusNode();
            window.addEventListener('storage', event => {
                if (event.key === 'planet_favorites' || event.key === null) {
                    window.databaseAdvancedFeatures?.acceptFavouritesSnapshot(this.readSavedFavourites());
                }
            });
            document.dispatchEvent(new CustomEvent('ita:database-ready'));
            this.trackEvent('db_optimized_initialized');

            try {
                if (typeof window !== 'undefined' && typeof window.databaseDebug === 'function') {
                    const total = this.allData && typeof this.allData.length === 'number' ? this.allData.length : 0;
                    window.databaseDebug('Optimized database initialized with ' + String(total) + ' planets');
                }
            } catch (e) { }
        } catch (error) {
            console.error('❌ OptimizedDatabase.init loadData() failed:', error);
            if (!this.allData.length) {
                this.catalogueSummary = { source: 'unavailable', date: null };
                this.retireFailedLoadingGrid(loadingGrid);
                this.createStatsSection();
            }
            try {
                if (typeof window !== 'undefined' && typeof window.databaseDebug === 'function') {
                    window.databaseDebug('Error initializing database: ' + (error && error.message ? String(error.message) : 'Unknown error'));
                }
            } catch (e) { }
        }
    }

    retireFailedLoadingGrid(grid) {
        const fragment = document.getElementById('nasa-data-container');
        const mount = document.getElementById('catalogue-result-mount') || fragment;
        if (!mount || !grid || grid.parentElement !== mount) return;
        const sourceDesk = fragment.querySelector(':scope > .catalogue-recovery')
            || fragment.parentElement?.querySelector(':scope > .catalogue-recovery');
        let activeLink = document.activeElement;
        const focusInSources = activeLink instanceof HTMLAnchorElement
            && sourceDesk?.matches('.catalogue-recovery') && sourceDesk.contains(activeLink);
        const header = document.querySelector('[data-shared-site-header]');
        const visible = (rect) => rect.top >= Math.max(0, header?.getBoundingClientRect().bottom ?? 0)
            && rect.bottom <= innerHeight;
        if (!focusInSources) {
            grid.remove();
            return;
        }

        // A native focus scroll can still be moving toward a source link.
        // Pause only our decoration now; let native scrolling finish before collapse.
        grid.querySelectorAll('.planet-card-skeleton [style*="skeleton-shimmer"]').forEach(node => {
            node.style.animationPlayState = 'paused';
        });
        const guard = new AbortController();
        let frame, last, still = 0;
        let start = performance.now();
        const finish = () => {
            guard.abort();
            cancelAnimationFrame(frame);
            if (grid.parentElement === mount) grid.remove();
        };
        document.addEventListener('focusin', event => {
            if (!(event.target instanceof HTMLAnchorElement) || !sourceDesk.contains(event.target)) {
                finish();
            } else if (event.target !== activeLink) {
                activeLink = event.target;
                still = 0;
                last = null;
                start = performance.now();
            }
        }, { signal: guard.signal });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) finish();
        }, { signal: guard.signal });
        function settle(time) {
            if (grid.parentElement !== mount || document.activeElement !== activeLink) {
                finish();
                return;
            }
            const rect = activeLink.getBoundingClientRect();
            const position = [scrollY, rect.top, rect.bottom];
            still = last && position.every((value, index) => Math.abs(value - last[index]) < 0.5) ? still + 1 : 0;
            last = position;
            // Bounds work without scrollend, including no-motion and interrupted scrolling.
            if (still >= (visible(rect) ? 4 : 8) || time - start >= 2200) finish();
            else frame = requestAnimationFrame(settle);
        }
        frame = requestAnimationFrame(settle);
    }

    trackEvent(eventName, data = {}) {
        try {
            if (window.performanceMonitoring) {
                window.performanceMonitoring.recordMetric(`db_optimized_${eventName}`, 1, data);
            }
        } catch (e) { /* Silent fail */ }
    }

    /**
     * Show skeleton loader matching planet card layout
     * 
     * Provides better perceived performance and professional appearance.
     * Displays animated placeholder cards while data loads.
     * 
     * @private
     * @param {HTMLElement} container - Container element to display skeleton loader in
     * @returns {void}
     */
    favouriteReference(value) {
        const scalar = v => typeof v === 'string' && v.trim() || Number.isSafeInteger(v) && v > 0;
        if (scalar(value)) return value;
        if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
        return [value.recordId, value.record_id, value.planet?.kepoi_name, value.kepoi_name, value.planet?.kepid, value.kepid, value.planet?.id, value.id]
            .find(scalar) ?? null;
    }

    favouriteRecord(value) {
        const reference = this.favouriteReference(value);
        return reference === null ? null : this.findPlanet(reference);
    }

    readSavedFavourites() {
      let raw;
      try { raw = localStorage.getItem('planet_favorites'); }
      catch { return { ok: false, reason: 'unavailable' }; }
      if (raw === null) return { ok: true, raw, values: [] };

      let values;
      try { values = JSON.parse(raw); }
      catch { return { ok: false, reason: 'unreadable' }; }
      if (!Array.isArray(values)) return { ok: false, reason: 'unreadable' };
      const readable = values.filter(value => this.favouriteReference(value) !== null);
      if (readable.length !== values.length) return { ok: false, reason: 'partial', raw, readable };
      return { ok: true, raw, values };
    }

    favouritesStatusNode() {
        let live = document.getElementById('catalogue-favourites-feedback');
        if (!live) {
            live = document.createElement('p');
            live.id = 'catalogue-favourites-feedback';
            live.setAttribute('role', 'status');
            live.setAttribute('aria-atomic', 'true');
            live.style.cssText = 'position:absolute;inset:0 auto auto 0;width:1px;height:1px;margin:0;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;';
            document.body.append(live);
        }
        return live;
    }

    refreshFavouriteNotice() {
      if (!this.latestFavouriteNotice) return;
      const { target, kind, message } = this.latestFavouriteNotice;
      let card;
      for (const candidate of document.querySelectorAll('.planet-card[data-record-id],.planet-card[data-kepid]')) {
        let key;
        if (candidate.classList.contains('ita-planet-card')) {
          key = candidate.dataset.recordId;
        } else {
          const reference = candidate.dataset.recordId || candidate.dataset.kepid;
          const planet = this.findPlanet(reference);
          if (planet) key = this.recordKey(planet);
        }
        if (key != null && key === target && candidate.querySelector(kind)) { card = candidate; break; }
      }
      for (const old of document.querySelectorAll('[data-catalogue-favourite-notice]')) {
        if (old.parentElement !== card) old.remove();
      }
      if (!card) return;
      let note = card.querySelector('[data-catalogue-favourite-notice]');
      if (!note) {
        note = document.createElement('p');
        note.dataset.catalogueFavouriteNotice = '';
        note.setAttribute('aria-hidden', 'true');
        note.style.cssText = 'margin: .45rem 0 0; font-size: .825rem; overflow-wrap: anywhere;';
        card.append(note);
      }
      if (note.textContent !== message) note.textContent = message;
    }

    reportFavouriteNotice(control, target, message) {
      this.latestFavouriteNotice = { target, kind: control?.classList.contains('favorite-btn') ? '.favorite-btn' : '.bookmark-btn', message };
      const live = this.favouritesStatusNode();
      live.textContent = message;
      this.refreshFavouriteNotice();
    }

    /**
     * Setup delegated event listeners for planet cards
     * Handles clicks on Wishlist, Share, 3D View, etc. without inline handlers
     */
    setupDelegatedEvents() {
        const container = document.getElementById('nasa-data-container');
        if (!container) return;

        container.addEventListener('click', async (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;

            const kepid = btn.closest('[data-record-id]')?.dataset.recordId || btn.dataset.kepid;
            if (!kepid) return;

            // Find planet data
            const planet = this.findPlanet(kepid);
            if (!planet) return;

            if (btn.classList.contains('wishlist-btn')) {
                if (typeof window.toggleWishlist === 'function') window.toggleWishlist(kepid, planet);
            } else if (btn.classList.contains('share-btn')) {
                if (typeof window.sharePlanet === 'function') window.sharePlanet(planet);
            } else if (btn.classList.contains('claim-button')) {
                if (typeof window.claimPlanet === 'function') window.claimPlanet(kepid);
            } else if (btn.classList.contains('view-3d-btn')) {
                if (typeof window.viewPlanet3D === 'function') await window.viewPlanet3D(kepid);
            } else if (btn.classList.contains('habitability-btn')) {
                if (typeof window.analyzeHabitability === 'function') window.analyzeHabitability(kepid);
            } else if (btn.classList.contains('details-btn')) {
                if (typeof window.showPlanetDetails === 'function') window.showPlanetDetails(kepid);
            } else if (btn.classList.contains('rarity-btn')) {
                if (typeof window.showPlanetRarity === 'function') window.showPlanetRarity(planet);
            } else if (btn.classList.contains('bookmark-btn')) {
                const edit = window.itaCatalogueFavourites?.toggle;
                if (typeof edit === 'function') edit(kepid, planet, btn);
                else this.reportFavouriteNotice(btn, this.recordKey(planet), 'Favourites are read-only until the local editor is available. Nothing was changed.');
            } else if (btn.classList.contains('compare-btn')) {
                if (typeof window.addToComparison === 'function') window.addToComparison(kepid, planet, btn);
            }
        });
    }

    /**
     * Show skeleton loader matching planet card layout
     * @returns {void}
     */
    showSkeletonLoader(container) {
        const skeletonCount = 6; // Show 6 skeleton cards
        const skeletonHTML = Array(skeletonCount).fill(0).map(() => `
            <div class="planet-card-skeleton" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.7), rgba(20, 20, 30, 0.9)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem;">
                <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 1rem;">
                    <div class="skeleton-planet-icon" style="width: 48px; height: 48px; border-radius: 50%; background: linear-gradient(90deg, rgba(186, 148, 79, 0.2), rgba(186, 148, 79, 0.4), rgba(186, 148, 79, 0.2)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite;"></div>
                    <div style="text-align: right;">
                        <div class="skeleton-badge" style="width: 80px; height: 24px; border-radius: 20px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.2), rgba(186, 148, 79, 0.4), rgba(186, 148, 79, 0.2)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite; margin-bottom: 0.5rem;"></div>
                        <div class="skeleton-icon" style="width: 24px; height: 24px; border-radius: 50%; background: linear-gradient(90deg, rgba(186, 148, 79, 0.2), rgba(186, 148, 79, 0.4), rgba(186, 148, 79, 0.2)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite; margin-left: auto;"></div>
                    </div>
                </div>
                
                <div class="skeleton-title" style="width: 70%; height: 24px; border-radius: 4px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.2), rgba(186, 148, 79, 0.4), rgba(186, 148, 79, 0.2)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite; margin: 0.5rem 0;"></div>
                
                <div class="skeleton-subtitle" style="width: 50%; height: 16px; border-radius: 4px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.2), rgba(186, 148, 79, 0.4), rgba(186, 148, 79, 0.2)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite; margin-bottom: 1rem;"></div>
                
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin: 1rem 0;">
                    ${Array(4).fill(0).map(() => `
                        <div>
                            <div class="skeleton-label" style="width: 60%; height: 12px; border-radius: 4px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.15), rgba(186, 148, 79, 0.3), rgba(186, 148, 79, 0.15)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite; margin-bottom: 0.5rem;"></div>
                            <div class="skeleton-value" style="width: 80%; height: 16px; border-radius: 4px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.2), rgba(186, 148, 79, 0.4), rgba(186, 148, 79, 0.2)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite;"></div>
                        </div>
                    `).join('')}
                </div>

                <div style="display: flex; gap: 0.5rem; margin-top: 1rem;">
                    <div class="skeleton-score" style="flex: 1; height: 60px; border-radius: 8px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.15), rgba(186, 148, 79, 0.3), rgba(186, 148, 79, 0.15)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite;"></div>
                    <div class="skeleton-year" style="flex: 1; height: 60px; border-radius: 8px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.15), rgba(186, 148, 79, 0.3), rgba(186, 148, 79, 0.15)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite;"></div>
                </div>
                
                <div class="skeleton-button" style="width: 100%; height: 44px; border-radius: 10px; background: linear-gradient(90deg, rgba(186, 148, 79, 0.2), rgba(186, 148, 79, 0.4), rgba(186, 148, 79, 0.2)); background-size: 200% 100%; animation: skeleton-shimmer 1.5s infinite; margin-top: 1rem;"></div>
            </div>
        `).join('');

        container.innerHTML = `
            <style>
                @keyframes skeleton-shimmer {
                    0% { background-position: -200% 0; }
                    100% { background-position: 200% 0; }
                }
            </style>
            <div class="planets-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 1.5rem; margin: 2rem 0;">
                ${skeletonHTML}
            </div>
        `;
        return container.lastElementChild;
    }

    /**
     * Load exoplanet data from multiple sources
     * 
     * Loads data from:
     * 1. Kepler database (kepler_data_parsed.js) - primary source
     * 2. Large exoplanet dataset (optional, loaded asynchronously)
     * 
     * Merges datasets avoiding duplicates and calculates statistics.
     * 
     * @async
     * @method loadData
     * @returns {Promise<void>}
     */
    async loadData() {
        let catalogue = null;
        try {
            if (!window.ObservatoryCatalogue) throw new Error('The multi-archive loader is unavailable');
            catalogue = await window.ObservatoryCatalogue.load();
            this.allData = catalogue.records;
            const archiveDate = String(catalogue.manifest?.generatedAt ?? '').slice(0, 10);
            this.catalogueSummary = { source: 'combined', date: /^\d{4}-\d{2}-\d{2}$/.test(archiveDate) ? archiveDate : null };
        } catch (error) {
            // A degraded catalogue must be visible, not mistaken for a complete result.
            console.warn('Multi-archive catalogue unavailable; using the checked-in Kepler snapshot:', error.message);
            const fallbackRecords = await this.loadLargeDataset();
            if (!fallbackRecords?.length) throw new Error('Neither catalogue snapshot could be loaded.');
            this.allData = fallbackRecords;
            this.catalogueSummary = { source: 'kepler', date: null };
            const status = document.getElementById('observatory-catalogue-controls');
            if (status) {
                const present = () => {
                    if (!status.isConnected) return;
                    status.textContent = `Limited catalogue: only the older Kepler snapshot is available. Multi-institution data could not be verified (${error.message}).`;
                    status.classList.add('observatory-warning');
                    status.setAttribute('role', 'status');
                };
                const presentation = document.getElementById('nasa-data-container')?.itaCataloguePresentation;
                if (presentation) presentation.publish('snapshot-scope', present);
                else present();
            }
        }
        this.buildSearchIndex();
        this.filteredData = [...this.allData];
        this.calculateStatistics();
        this.createStatsSection();
        this.renderPlanetOfDayCard();
        if (!document.getElementById('results-container')) this.createSearchBar();
        this.createFilterButtons();
        if (catalogue) {
            const region = document.getElementById('observatory-catalogue-controls');
            const presentation = document.getElementById('nasa-data-container')?.itaCataloguePresentation;
            const deferView = region && presentation?.held();
            const standbyNodes = deferView ? [...region.childNodes] : null;
            // Initialize the genuine metadata, URL filters and handlers now.
            window.ObservatoryCatalogue.mount(this, catalogue);
            if (standbyNodes) {
                const readyNodes = [...region.childNodes];
                // Stay in the same task so neither the expanded rail nor its
                // related hero style paints above the active source reader.
                region.replaceChildren(...standbyNodes);
                presentation.publish('snapshot-scope', () => {
                    if (!region.isConnected) return;
                    region.replaceChildren(...readyNodes);
                    for (const name of ['catalogue', 'facility']) {
                        const select = region.querySelector(`#observatory-${name}`);
                        if (select) select.value = this.observatoryFilters?.[name] ?? 'all';
                    }
                });
            }
        }
        this.applyStateFromURL();
        this.applyLastSearchFromHistoryIfNeeded();
        this.loadUserClaims().catch(error => console.info('Local teaching claims unavailable:', error.message));
    }

    /**
     * Load large exoplanet dataset from external sources
     * 
     * Attempts to load additional exoplanet data from JSON/JSONL files.
     * Tries multiple possible file paths and handles timeouts gracefully.
     * 
     * @private
     * @async
     * @returns {Promise<Array|null>}
     * @throws {Error} If loading times out after 10 seconds
     */
    async loadLargeDataset() {
        // Primary locations for large dataset
        const possiblePaths = [
            'data/exoplanets.jsonl',
            'data/exoplanets.json'
        ];

        // Initialize loader if available
        const Loader = window.LargeExoplanetLoader;
        if (typeof Loader === 'function') {
            this.largeDatasetLoader = new Loader();
        } else {
            console.info('Large optional dataset loader is unavailable; the bundled Kepler catalog remains active.');
            return null;
        }

        // Add timeout to prevent hanging (10 seconds max)
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error('Large dataset loading timeout')), 10000);
        });

        // Try to load from paths with timeout
        for (const filePath of possiblePaths) {
            try {
                console.log(`🔍 Trying to load large dataset from: ${filePath}`);
                const loadPromise = this.largeDatasetLoader.loadLargeDataset(filePath);
                const largeData = await Promise.race([loadPromise, timeoutPromise]);

                if (Array.isArray(largeData) && largeData.length > 0) {
                    console.log(`✅ Successfully loaded ${largeData.length.toLocaleString()} exoplanets from large dataset`);
                    this.largeDatasetLoaded = true;
                    return largeData;
                }
            } catch (error) {
                // File not found or timeout, try next path
                if (error.message.includes('timeout')) {
                    console.log(`⏱️ Timeout loading ${filePath} - skipping large dataset`);
                    break; // Don't try other paths if we timed out
                } else {
                    console.log(`   File not found: ${filePath} - ${error.message}`);
                    continue;
                }
            }
        }

        console.log('⚠️ Large dataset file not found or timed out. Using Kepler data only.');
        return null;
    }

    // Merge datasets, avoiding duplicates
    /**
     * Merge large dataset with existing Kepler data
     * 
     * Combines datasets while avoiding duplicates based on kepid.
     * Prioritizes confirmed planets and updates statistics.
     * 
     * @private
     * @returns {void}
     */
    mergeDatasets() {
        if (!this.largeDatasetLoader || !this.largeDatasetLoaded) {
            console.log('📊 Using Kepler database only');
            return;
        }

        const largeData = this.largeDatasetLoader.largeDataset;
        if (!largeData || largeData.length === 0) {
            console.log('⚠️ Large dataset is empty');
            return;
        }

        // Create a set of unique identifiers: kepid + kepoi_name combination
        // This ensures we don't count the same planet twice, but allows multiple planets per star
        const existingPlanets = new Set(
            this.allData.map(p => {
                // Use both kepid and kepoi_name to create unique identifier
                return `${p.kepid || 'unknown'}_${p.kepoi_name || 'unknown'}`;
            })
        );

        // Add large dataset records that aren't duplicates
        let added = 0;
        let skipped = 0;

        largeData.forEach((planet, idx) => {
            // Create unique identifier for this planet
            const planetId = `${planet.kepid || 'unknown'}_${planet.kepoi_name || 'unknown'}`;

            // Check if this exact planet (kepid + kepoi_name combination) already exists
            const isDuplicate = existingPlanets.has(planetId);

            if (!isDuplicate) {
                const planetIndex = this.allData.length; // Get index before push
                this.allData.push(planet);
                existingPlanets.add(planetId);
                added++;
                // Index the new planet immediately (use index before push)
                this.indexPlanet(planet, planetIndex);
            } else {
                skipped++;
            }
        });

        // Count status breakdown after merge (optimized single-pass)
        let confirmedCount = 0;
        let candidateCount = 0;
        this.allData.forEach(p => {
            const s = (p.status || '').toUpperCase();
            if (s.includes('CONFIRMED') || p.status === 'Confirmed Planet') {
                confirmedCount++;
            } else if ((s.includes('CANDIDATE') || p.status === 'CANDIDATE') &&
                !s.includes('CONFIRMED') && !s.includes('FALSE')) {
                candidateCount++;
            }
        });

        console.log(`📊 Merged datasets: ${this.allData.length.toLocaleString()} total exoplanets`);
        console.log(`   - Kepler: ${this.allData.length - added} exoplanets`);
        console.log(`   - Large dataset: ${added.toLocaleString()} additional exoplanets`);
        console.log(`   - Confirmed: ${confirmedCount.toLocaleString()}`);
        console.log(`   - Candidates: ${candidateCount.toLocaleString()}`);
        if (skipped > 0) {
            console.log(`   - Skipped duplicates: ${skipped.toLocaleString()}`);
        }
    }

    buildSearchIndex() {
        try {
            this.searchIndex = new Map();

            if (!Array.isArray(this.allData) || this.allData.length === 0) {
                this.indexBuilt = true;
                return;
            }

            for (let i = 0; i < this.allData.length; i++) {
                this.indexPlanet(this.allData[i], i);
            }

            this.indexBuilt = true;
        } catch (error) {
            console.warn('Search index build failed:', error);
            this.indexBuilt = false;
        }
    }

    indexPlanet(planet, index) {
        if (!planet || index === null || index === undefined) {
            return;
        }

        if (!this.searchIndex || typeof this.searchIndex.set !== 'function') {
            this.searchIndex = new Map();
        }

        const terms = [];

        const addTermsFromValue = (value) => {
            if (!value) {
                return;
            }
            const str = String(value).toLowerCase();
            str.split(/[^a-z0-9]+/).forEach((part) => {
                if (part) {
                    terms.push(part);
                }
            });
        };

        addTermsFromValue(planet.kepler_name);
        addTermsFromValue(planet.kepoi_name);
        addTermsFromValue(planet.host);
        addTermsFromValue(planet.facility);
        addTermsFromValue(planet.discovery_method);
        for (const alias of planet.aliases || []) addTermsFromValue(alias);
        for (const source of planet.sources || []) addTermsFromValue(window.ObservatoryCatalogue?.labels[source] || source);

        if (planet.kepid !== undefined && planet.kepid !== null) {
            terms.push(String(planet.kepid).toLowerCase());
        }

        for (let i = 0; i < terms.length; i++) {
            const term = terms[i];
            let bucket = this.searchIndex.get(term);
            if (!bucket) {
                bucket = new Set();
                this.searchIndex.set(term, bucket);
            }
            bucket.add(index);
        }
    }

    searchUsingIndex(query) {
        if (query === null || query === undefined) {
            return this.allData;
        }

        const q = String(query).trim().toLowerCase();
        if (!q) {
            return this.allData;
        }

        if (!this.indexBuilt || !this.searchIndex || this.searchIndex.size === 0) {
            this.buildSearchIndex();
        }

        if (!this.searchIndex || this.searchIndex.size === 0) {
            return this.allData;
        }

        const tokens = q.split(/[^a-z0-9]+/).filter(Boolean);
        if (tokens.length === 0) {
            return this.allData;
        }

        let resultIndexes = null;

        for (let i = 0; i < tokens.length; i++) {
            const term = tokens[i];
            const tokenMatches = new Set();
            // A partial name may match an indexed word prefix, but every query
            // token must describe the same object. Unioning query tokens made
            // "Kepler-227" match every object containing the word "Kepler".
            for (const [indexedTerm, bucket] of this.searchIndex) {
                // Numeric designators are complete tokens: 227 must not match
                // KOI-2271 just because another alias says Kepler. Alphabetic
                // prefixes still support discovery queries such as 'Kepl'.
                if (/^\d+$/.test(term) ? indexedTerm !== term : !indexedTerm.startsWith(term)) continue;
                bucket.forEach((idx) => {
                    if (idx >= 0 && idx < this.allData.length) {
                        tokenMatches.add(idx);
                    }
                });
            }
            resultIndexes = resultIndexes === null
                ? tokenMatches
                : new Set([...resultIndexes].filter(index => tokenMatches.has(index)));
            if (resultIndexes.size === 0) return [];
        }

        if (resultIndexes.size === 0) {
            return [];
        }

        const matches = Array.from(resultIndexes).map((idx) => this.allData[idx]);
        // Prefer names, host identifiers and published aliases over institution
        // labels. Otherwise typing 'Kepl' returns every KOI simply because its
        // source is the Kepler archive, including records with no Kepler name.
        const identities = matches.filter(planet => [
            planet.kepler_name, planet.kepoi_name, planet.host, planet.kepid,
            ...(planet.aliases || [])
        ].some(value => {
            if (value === null || value === undefined) return false;
            const words = String(value).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
            return tokens.every(term => words.some(word => /^\d+$/.test(term) ? word === term : word.startsWith(term)));
        }));
        return identities.length ? identities : matches;
    }

    showAutocompleteSuggestions() {
    }

    /**
     * Calculate comprehensive statistics from all planet data
     * 
     * Uses optimized single-pass algorithm for better performance.
     * Calculates: total, confirmed, candidates, types, availability, averages.
     * 
     * @method calculateStatistics
     * @returns {void}
     */
    calculateStatistics() {
        this.stats = {
            total: this.allData.length,
            confirmed: 0,
            candidates: 0,
            earthLike: 0,
            superEarths: 0,
            gasGiants: 0,
            miniNeptunes: 0,
            available: 0,
            claimed: 0,
            avgRadius: null,
            avgDistance: null,
            measurementCoverage: { radius: {}, distance: {} },
            years: { first: null, last: null, count: 0 }
        };

        let totalRadius = 0;
        let totalDistance = 0;
        let validRadiusCount = 0;
        let validDistanceCount = 0;
        const { measurementCoverage, years } = this.stats;
        const measuredDispositions = ['CONFIRMED', 'CANDIDATE', 'FALSE POSITIVE', 'DISPUTED', 'CONTROVERSIAL', 'RETRACTED', 'UNKNOWN'];

        // Single-pass loop for better performance
        this.allData.forEach(planet => {
            // Status counts - handle 'CONFIRMED', 'Confirmed Planet', 'CANDIDATE', and variations
            const status = planet.status || '';
            const statusUpper = status.toUpperCase();

            // Check for confirmed status (handles "CONFIRMED", "Confirmed Planet", "CONFIRMED PLANET", etc.)
            if (statusUpper.includes('CONFIRMED') || statusUpper === 'CONFIRMED PLANET' || status === 'Confirmed Planet') {
                this.stats.confirmed++;
            }
            // Check for candidate status (but not if it's already confirmed or false positive)
            else if ((statusUpper.includes('CANDIDATE') || status === 'CANDIDATE') &&
                !statusUpper.includes('CONFIRMED') &&
                !statusUpper.includes('FALSE')) {
                this.stats.candidates++;
            }

            // Type counts
            if (planet.type === 'Earth-like') {
                this.stats.earthLike++;
            } else if (planet.type === 'Super-Earth') {
                this.stats.superEarths++;
            } else if (planet.type === 'Gas Giant') {
                this.stats.gasGiants++;
            } else if (planet.type === 'Mini-Neptune') {
                this.stats.miniNeptunes++;
            }

            // Availability
            if (planet.availability === 'available') {
                this.stats.available++;
            } else {
                this.stats.claimed++;
            }

            // Only usable reported measurements contribute; absent values are not zeroes.
            const disposition = measuredDispositions.includes(statusUpper) ? statusUpper : 'OTHER';
            const radius = Number(planet.radius);
            const distance = Number(planet.distance);
            if (Number.isFinite(radius) && radius > 0) {
                totalRadius += radius;
                validRadiusCount++;
                measurementCoverage.radius[disposition] = (measurementCoverage.radius[disposition] || 0) + 1;
            }
            if (Number.isFinite(distance) && distance > 0) {
                totalDistance += distance;
                validDistanceCount++;
                measurementCoverage.distance[disposition] = (measurementCoverage.distance[disposition] || 0) + 1;
            }
            const year = Number(planet.disc_year);
            if (Number.isInteger(year) && year > 0) {
                years.first = years.first == null ? year : Math.min(years.first, year);
                years.last = years.last == null ? year : Math.max(years.last, year);
                years.count++;
            }
        });

        this.stats.avgRadius = validRadiusCount ? (totalRadius / validRadiusCount).toFixed(2) : null;
        this.stats.avgDistance = validDistanceCount ? (totalDistance / validDistanceCount).toFixed(0) : null;

        console.log(`📊 Statistics calculated: ${this.stats.total.toLocaleString()} total exoplanets`);
        console.log(`   - Confirmed: ${this.stats.confirmed.toLocaleString()}`);
        console.log(`   - Candidates: ${this.stats.candidates.toLocaleString()}`);
    }

    renderPlanetOfDayCard() {
        try {
            const container = document.getElementById('planet-of-day-container');
            if (!container || !Array.isArray(this.allData) || this.allData.length === 0) {
                return;
            }

            const today = new Date();
            const daySeed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
            const index = daySeed % this.allData.length;
            const planet = this.allData[index];
            if (!planet) {
                return;
            }

            const recordId = this.recordKey(planet);
            const chosenName = planet.kepler_name || planet.kepoi_name || `KOI-${planet.kepid}`;
            const statuses = {
                CONFIRMED: 'Confirmed',
                CANDIDATE: 'Candidate',
                'FALSE POSITIVE': 'False positive',
                DISPUTED: 'Disputed',
                CONTROVERSIAL: 'Controversial',
                RETRACTED: 'Retracted'
            };
            const disposition = statuses[String(planet.status || '').toUpperCase()] || 'Not reported';
            const type = planet.type === 'Earth-like' ? 'Earth-sized'
                : planet.type && planet.type !== 'Unknown' ? planet.type : 'Not reported';
            const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
            const radius = positive(planet.radius) ? `${planet.radius.toFixed(2)}× Earth` : 'Not reported';
            const distance = positive(planet.distance) ? `${Math.round(planet.distance).toLocaleString()} ly` : 'Not reported';
            const year = Number(planet.disc_year);
            const yearText = Number.isInteger(year) && year > 0 ? String(year) : 'Not reported';

            container.innerHTML = `
                <style>
                    @media (forced-colors: active) and (pointer: coarse) and (any-hover: none) {
                        #planet-of-day-container :is([data-highlight-details], [data-highlight-renderer]) {
                            cursor: auto !important;
                        }
                        #planet-of-day-container :is([data-highlight-details], [data-highlight-renderer])[data-highlight-touch-pressed] {
                            outline: 2px solid Highlight;
                            outline-offset: -2px;
                        }
                    }
                </style>
                <section aria-labelledby="catalogue-highlight-name" style="background: linear-gradient(135deg, rgba(15, 23, 42, 0.95), rgba(30, 64, 175, 0.85)); border-radius: 18px; border: 2px solid rgba(186, 148, 79, 0.7); padding: clamp(1rem, 2.2vw, 1.75rem); margin: 1.5rem 0; box-shadow: 0 20px 45px rgba(0, 0, 0, 0.8);">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap;">
                        <div style="flex: 2 1 240px; min-width: 0; text-align: start;">
                            <p style="font-size: 0.8rem; letter-spacing: 0.15em; text-transform: uppercase; color: #d6e5fa; margin: 0 0 0.35rem;">Catalogue highlight</p>
                            <h2 id="catalogue-highlight-name" style="margin: 0 0 0.4rem; color: #f9fafb; font-size: 1.6rem; overflow-wrap: anywhere;"></h2>
                            <p style="color: #e6f4ff; margin: 0 0 0.5rem;">Status in this snapshot: <strong data-highlight-status></strong></p>
                            <p data-highlight-note hidden style="margin: 0 0 0.55rem; color: #e6f4ff;"></p>
                            <div style="display: grid; gap: 0.25rem; font-size: 0.9rem; color: #e6f4ff;">
                                <div>Size class: <strong data-highlight-type></strong></div>
                                <div>Radius: <strong data-highlight-radius></strong></div>
                                <div>Distance: <strong data-highlight-distance></strong></div>
                                <div>Reported discovery year: <strong data-highlight-year></strong></div>
                            </div>
                        </div>
                        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 0.55rem;">
                            <button type="button" data-highlight-details style="min-height: 44px; padding: 0.6rem 1.1rem; border-radius: 999px; border: 1px solid rgba(186, 148, 79, 0.8); background: rgba(15, 23, 42, 0.8); color: #f9fafb; font-size: 0.85rem; font-weight: 600; cursor: pointer;">
                                🔍 View details
                            </button>
                            <button type="button" data-highlight-renderer style="min-height: 44px; padding: 0.55rem 1.05rem; border-radius: 999px; border: 1px solid rgba(129, 140, 248, 0.7); background: rgba(30, 64, 175, 0.85); color: #e0e7ff; font-size: 0.85rem; font-weight: 600; cursor: pointer;">
                                🪐 View in 3D
                            </button>
                        </div>
                    </div>
                </section>
            `;

            const field = name => container.querySelector(`[data-highlight-${name}]`);
            container.querySelector('#catalogue-highlight-name').textContent = chosenName;
            field('status').textContent = disposition;
            field('type').textContent = type;
            field('radius').textContent = radius;
            field('distance').textContent = distance;
            field('year').textContent = yearText;
            if (disposition === 'False positive') {
                field('note').textContent = 'This entry is not classified as a confirmed planet in the loaded snapshot.';
                field('note').hidden = false;
            }
            const details = field('details');
            const renderer = field('renderer');
            this.highlightPressEvents?.abort();
            const pressEvents = new AbortController();
            this.highlightPressEvents = pressEvents;
            const touchMode = window.matchMedia('(forced-colors: active) and (pointer: coarse) and (any-hover: none)');
            const buttons = [details, renderer];
            const passive = { passive: true, signal: pressEvents.signal };
            const clear = () => buttons.forEach(button => { delete button.dataset.highlightTouchPressed; });
            touchMode.addEventListener('change', clear, passive);
            window.addEventListener('blur', clear, passive);
            document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); }, passive);
            for (const button of buttons) {
                button.addEventListener('pointerdown', event => {
                    if (!touchMode.matches || event.pointerType !== 'touch' || !event.isPrimary || event.button !== 0) return;
                    button.dataset.highlightTouchPressed = String(event.pointerId);
                }, passive);
                const release = event => {
                    if (button.dataset.highlightTouchPressed === String(event.pointerId)) {
                        delete button.dataset.highlightTouchPressed;
                    }
                };
                for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
                    button.addEventListener(type, release, passive);
                }
                button.addEventListener('blur', clear, passive);
            }
            details.addEventListener('click', () => { clear(); window.showPlanetDetails?.(recordId); });
            renderer.addEventListener('click', () => { clear(); window.viewPlanet3D?.(recordId); });

            this.highlightDescriptionObserver?.disconnect();
            this.highlightDescriptionObserver = null;
            try {
                // Preserve the existing optional description hook without reserving blank space.
                if (typeof window.aiPlanetDescriptions === 'function') {
                    const helper = window.aiPlanetDescriptions();
                    if (helper && typeof helper.renderDescription === 'function') {
                        const panel = document.createElement('div');
                        panel.id = 'planet-of-day-description';
                        panel.hidden = true;
                        panel.style.cssText = 'margin-top: 1rem; font-size: 0.9rem; line-height: 1.6; color: #eff6ff; background: rgba(15, 23, 42, 0.9); border-radius: 0.9rem; border: 1px solid rgba(148, 163, 184, 0.45); padding: 0.9rem;';
                        container.querySelector('section').append(panel);
                        const sync = () => {
                            const copy = panel.textContent?.trim() || '';
                            panel.hidden = !copy || copy === 'Loading…' || copy === 'Loading...';
                        };
                        this.highlightDescriptionObserver = new MutationObserver(sync);
                        this.highlightDescriptionObserver.observe(panel, { subtree: true, childList: true, characterData: true });
                        const requested = helper.renderDescription(panel, planet);
                        sync();
                        if (requested && typeof requested.then === 'function') {
                            Promise.resolve(requested).catch(error => {
                                console.warn('Catalogue highlight description unavailable:', error);
                            });
                        }
                    }
                }
            } catch (error) {
                console.warn('Catalogue highlight description unavailable:', error);
            }
        } catch (error) {
            console.warn('Failed to render Planet of the Day card:', error);
        }
    }

    /** Load this profile's browser-local teaching claim records. */
    async loadUserClaims() {
        await this.loadLocalClaims();
    }

    async loadLocalClaims() {
        try {
            const user = (typeof authManager !== 'undefined' && authManager && typeof authManager.getCurrentUser === 'function')
                ? authManager.getCurrentUser()
                : null;
            if (!user) return;
            const legacy = JSON.parse(localStorage.getItem('user_claims') || '[]');
            const canonical = JSON.parse(localStorage.getItem('planet-claims') || '[]');
            const combined = [...legacy, ...canonical];
            const userClaims = combined.filter((claim, index, all) => {
                const ownerMatches = claim.userId === user.id || claim.email === user.email || claim.username === user.username;
                const claimKey = item => item.recordId || item.planet?.kepoi_name || String(item.kepid);
                return ownerMatches && all.findIndex(other => claimKey(other) === claimKey(claim) && (other.userId || other.email) === (claim.userId || claim.email)) === index;
            });

            if (userClaims.length > 0) {
                // Update availability for claimed planets
                const claimedKepids = new Set(userClaims.map(c => this.findPlanet(c.recordId || c.planet?.kepoi_name || c.kepid)).filter(Boolean).map(p => this.recordKey(p)));
                let updatedCount = 0;
                this.allData.forEach(planet => {
                    if (claimedKepids.has(this.recordKey(planet))) {
                        planet.availability = 'claimed';
                        updatedCount++;
                    }
                });
                console.info(`Updated ${updatedCount} local claim markers.`);

                // Recalculate stats and re-render if page is already rendered
                if (this.filteredData.length > 0) {
                    this.calculateStatistics();
                    this.createStatsSection();
                    this.renderPage();
                }
            }
        } catch (error) {
            console.error('Error loading local claims:', error);
        }
    }

    /**
     * Create statistics overview section
     * 
     * Displays comprehensive statistics cards showing total planets,
     * confirmed planets, candidates, types, and averages.
     * 
     * @private
     * @returns {void}
     */
    createStatsSection() {
        const container = document.getElementById('data-visualization');
        if (!container) return;
        if (!this.stats.total || !this.stats.measurementCoverage) {
            const summary = document.createElement('p');
            summary.setAttribute('role', 'status');
            summary.dataset.summaryState = this.catalogueSummary.source;
            summary.textContent = this.catalogueSummary.source === 'unavailable'
                ? 'Catalogue statistics are unavailable because neither snapshot could load.'
                : 'Loading catalogue statistics…';
            container.replaceChildren(summary);
            return;
        }

        const { total, avgRadius, avgDistance, measurementCoverage, years } = this.stats;
        const display = count => count.toLocaleString();
        const measured = metric => Object.values(measurementCoverage[metric]).reduce((sum, count) => sum + count, 0);
        const radiusCount = measured('radius');
        const distanceCount = measured('distance');
        const sized = count => radiusCount ? display(count) : 'Not reported';
        const source = this.catalogueSummary.source === 'combined'
            ? 'NASA Exoplanet Archive and Paris Observatory'
            : 'NASA Exoplanet Archive · older Kepler-only fallback';
        const sourceDate = this.catalogueSummary.date ? ` · archive release ${this.catalogueSummary.date}` : '';
        const yearSpan = years.first === years.last ? String(years.first) : `${years.first}–${years.last}`;
        const yearLabel = years.count
            ? `${yearSpan} across ${display(years.count)} dated entries; ${display(total - years.count)} undated.`
            : `Not reported in any of the ${display(total)} entries.`;
        const labels = {
            CONFIRMED: 'confirmed',
            CANDIDATE: 'candidate',
            'FALSE POSITIVE': 'false positive',
            DISPUTED: 'disputed',
            CONTROVERSIAL: 'controversial',
            RETRACTED: 'retracted',
            UNKNOWN: 'unknown',
            OTHER: 'other or unlabelled'
        };
        const dispositions = metric => Object.entries(labels)
            .filter(([state]) => measurementCoverage[metric][state])
            .map(([state, label]) => `${display(measurementCoverage[metric][state])} ${label}`)
            .join('; ');
        const averageNote = (metric, count) => count
            ? `${display(count)} of ${display(total)} entries with a usable reported ${metric}. Dispositions in this average: ${dispositions(metric)}.`
            : `No usable ${metric} is reported in any of the ${display(total)} entries.`;
        const radiusText = avgRadius == null ? 'Not reported' : `${avgRadius}× Earth`;
        const distanceText = avgDistance == null ? 'Not reported' : `${display(Number(avgDistance))} light-years`;


        container.innerHTML = `
            <div class="stats-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1.5rem; margin: 2rem 0;">
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">🌍</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #ba944f;">${this.stats.total.toLocaleString()}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Catalogue entries</div>
                </div>
                
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">✅</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #4ade80;">${this.stats.confirmed.toLocaleString()}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Confirmed in snapshot</div>
                </div>
                
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">🔍</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #60a5fa;">${this.stats.candidates.toLocaleString()}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Candidate entries</div>
                </div>
                
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">🌎</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #22d3ee;">${sized(this.stats.earthLike)}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Earth-sized entries</div>
                </div>
                
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">🪐</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #f59e0b;">${sized(this.stats.gasGiants)}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Gas Giants</div>
                </div>
                
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">💫</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #a78bfa;">${sized(this.stats.superEarths)}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Super-Earths</div>
                </div>
                
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">🟢</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #4ade80;">${this.stats.available.toLocaleString()}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Available for local teaching claims</div>
                </div>
                
                <div class="stat-card" data-entrance="fadeIn" data-hover="lift" style="background: linear-gradient(135deg, rgba(0, 0, 0, 0.6), rgba(20, 20, 30, 0.8)); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 15px; padding: 1.5rem; text-align: center;">
                    <div class="stat-icon" style="font-size: 2.5rem; margin-bottom: 0.5rem;">📏</div>
                    <div class="stat-value" style="font-size: 2rem; font-weight: bold; color: #ba944f;">${radiusText}</div>
                    <div class="stat-label" style="color: rgba(255, 255, 255, 0.7); margin-top: 0.5rem;">Mean of reported radii</div>
                </div>
            </div>
            
            <div class="stats-description" style="text-align: start; margin: 2rem 0; padding: clamp(0.85rem, 2vw, 1.4rem); background: rgba(186, 148, 79, 0.1); border-radius: 12px; border: 1px solid rgba(186, 148, 79, 0.2);">
                <div class="catalogue-summary-measures" style="max-inline-size: 74ch; margin-inline: auto; display: grid; gap: 0.7rem;">
                    <p style="margin: 0; line-height: 1.55;" data-summary-source><strong>Loaded snapshot:</strong> ${source}${sourceDate}.</p>
                    <p style="margin: 0; line-height: 1.55;" data-summary-years><strong>Reported discovery years:</strong> ${yearLabel}</p>
                    <p style="margin: 0; line-height: 1.55;" data-summary-radius><strong>Mean reported radius:</strong> ${radiusText}. ${averageNote('radius', radiusCount)}</p>
                    <p style="margin: 0; line-height: 1.55;" data-summary-distance><strong>Mean reported distance:</strong> ${distanceText}. ${averageNote('distance', distanceCount)}</p>
                    <p style="margin: 0; line-height: 1.55;">These figures describe the loaded snapshot, not the current search or a census of confirmed planets. Averages are not typical planet values.</p>
                </div>
            </div>
        `;
    }

    /**
     * Create search bar with autocomplete
     * 
     * Creates search input with debounced search functionality.
     * Shows autocomplete suggestions and handles search events.
     * 
     * @private
     * @returns {void}
     */
    createSearchBar() {
        const container = document.getElementById('catalogue-result-mount') || document.getElementById('nasa-data-container');
        if (!container) return;

        const searchHTML = `
            <div class="search-filter-container" style="margin-bottom: 2rem;">
                <div class="db-intro" style="margin-bottom: 1.5rem; text-align: center;">
                    <h2 style="font-size: 1.5rem; margin-bottom: 0.5rem; color: #ba944f;">Search the exoplanet catalogue</h2>
                    <p style="margin: 0; font-size: 0.95rem; color: rgba(255, 255, 255, 0.8);">
                        Find worlds by name or catalogue ID, then narrow results by type, status or measured properties.
                    </p>
                    <div class="quick-filter-buttons" style="margin-top: 0.75rem; display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center;">
                        <button type="button" class="quick-filter-btn" data-quick-filter="habitable" style="padding: 0.35rem 0.9rem; font-size: 0.85rem; border-radius: 999px; border: 1px solid rgba(186, 148, 79, 0.6); background: rgba(186, 148, 79, 0.12); color: #fbbf24; cursor: pointer;">
                            🌍 Earth-sized · confirmed in snapshot
                        </button>
                        <button type="button" class="quick-filter-btn" data-quick-filter="super-earths" style="padding: 0.35rem 0.9rem; font-size: 0.85rem; border-radius: 999px; border: 1px solid rgba(186, 148, 79, 0.6); background: rgba(186, 148, 79, 0.08); color: #bae6fd; cursor: pointer;">
                            🪐 Super-Earths
                        </button>
                        <button type="button" class="quick-filter-btn" data-quick-filter="gas-giants" style="padding: 0.35rem 0.9rem; font-size: 0.85rem; border-radius: 999px; border: 1px solid rgba(186, 148, 79, 0.6); background: rgba(186, 148, 79, 0.08); color: #a5b4fc; cursor: pointer;">
                            ☄️ Gas giants
                        </button>
                        <button type="button" class="quick-filter-btn" data-quick-filter="available" style="padding: 0.35rem 0.9rem; font-size: 0.85rem; border-radius: 999px; border: 1px solid rgba(34, 197, 94, 0.7); background: rgba(34, 197, 94, 0.15); color: #bbf7d0; cursor: pointer;">
                            🟢 Available to claim
                        </button>
                        <button type="button" class="quick-filter-btn" data-quick-filter="random" style="padding: 0.35rem 0.9rem; font-size: 0.85rem; border-radius: 999px; border: 1px solid rgba(94, 234, 212, 0.8); background: rgba(45, 212, 191, 0.16); color: #a5f3fc; cursor: pointer;">
                            ✨ Surprise me
                        </button>
                        <button type="button" class="quick-filter-btn" data-quick-filter="reset" style="padding: 0.35rem 0.9rem; font-size: 0.85rem; border-radius: 999px; border: 1px solid rgba(148, 163, 184, 0.7); background: rgba(15, 23, 42, 0.9); color: #e5e7eb; cursor: pointer;">
                            ↺ Clear filters
                        </button>
                    </div>
                </div>
                <div class="ita-catalogue-input-heading">
                    <label for="planet-search">Search by planet name or catalogue ID</label>
                    <span id="search-count"></span>
                </div>
                <div class="search-box-wrapper" style="position: relative; margin-bottom: 1.5rem;">
                    <input 
                        type="text" 
                        id="planet-search" 
                        class="search-input" 
                        placeholder="🔍 Search by name, KOI, or Kepler ID..." 
                        style="width: 100%; padding: 1rem 3rem 1rem 1.5rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.5); border-radius: 15px; color: white; font-size: 1rem; transition: all 0.3s ease;"
                    />
                    <div class="search-icon" style="position: absolute; right: 1rem; top: 50%; transform: translateY(-50%); color: #ba944f; font-size: 1.2rem;">
                        🔎
                    </div>
                </div>
                <div id="search-performance-status" style="min-height: 1.1rem; font-size: 0.8rem; color: rgba(252, 211, 77, 0.9); opacity: 0; visibility: hidden; margin-bottom: 0.5rem;"></div>
                <div id="nl-query-context" style="min-height: 1.1rem; font-size: 0.85rem; color: rgba(186, 148, 79, 0.9); opacity: 0; visibility: hidden; margin-bottom: 0.5rem;"></div>
                
                <div id="filter-buttons"></div>
                <p id="catalogue-radius-coverage-note" role="status" aria-atomic="true" style="margin:0; font-size:.95rem; line-height:1.5; overflow-wrap:anywhere;"></p>
                <details id="catalogue-advanced-panel">
                    <summary id="toggle-advanced-filters"><span>Advanced filters</span><span class="catalogue-advanced-tag">Reported mass</span></summary>
                    <div id="catalogue-advanced-controls">
                        <p>Advanced filters aren’t available yet. Search and the standard filters still work.</p>
                    </div>
                </details>
                <details id="catalogue-saved-worlds" style="margin:.55rem 0;">
                    <summary style="min-height:44px;padding:.65rem .8rem;border:1px solid currentColor;border-radius:.5rem;font-weight:600;background:rgba(4,8,14,.78);color:inherit;cursor:pointer;">Saved worlds</summary>
                    <p data-saved-worlds-note style="margin:.55rem 0 .25rem;" role="status" aria-atomic="true">The saved-worlds controls are not ready yet. The catalogue search still works.</p>
                    <ul style="margin:.25rem 0 .65rem;padding-inline-start:1.4rem;max-height:min(18rem,40dvh);overflow:auto;overflow-wrap:anywhere;" aria-label="Readable saved worlds"></ul>
                </details>
                <div id="pagination-container" style="margin: 1.25rem 0;"></div>
                <div class="catalogue-results-body">
                    <div id="catalogue-instruments"></div>
                    <div id="results-container"></div>
                    <button id="catalogue-return-to-pager" type="button" hidden>Back to result pages</button>
                    <div id="results-export-container" style="margin-top: 1rem;"></div>
                </div>
            </div>
        `;

        container.innerHTML = searchHTML;

        const performanceStatus = document.getElementById('search-performance-status');
        if (performanceStatus && typeof window !== 'undefined' && window && typeof window.addEventListener === 'function') {
            try {
                if (!window.SLOW_QUERY_CLIENT_HOOK_INITIALIZED) {
                    window.SLOW_QUERY_CLIENT_HOOK_INITIALIZED = true;
                    window.addEventListener('slow-api-response', (event) => {
                        try {
                            if (!performanceStatus) {
                                return;
                            }
                            const detail = event && event.detail ? event.detail : {};
                            const duration = typeof detail.duration === 'number' ? detail.duration : null;
                            const threshold = typeof detail.threshold === 'number' ? detail.threshold : null;
                            let message = 'Some data requests are slower than expected.';
                            if (duration !== null && threshold !== null) {
                                message = `Some data requests are slower than expected (${duration}ms > ${threshold}ms).`;
                            }
                            performanceStatus.textContent = message;
                            performanceStatus.style.visibility = 'visible';
                            performanceStatus.style.opacity = '0.9';
                            if (performanceStatus._hideTimer) {
                                clearTimeout(performanceStatus._hideTimer);
                            }
                            performanceStatus._hideTimer = setTimeout(() => {
                                performanceStatus.textContent = '';
                                performanceStatus.style.opacity = '0';
                                performanceStatus.style.visibility = 'hidden';
                            }, 5000);
                        } catch (error) {
                            console.warn('Slow query client hook failed:', error);
                        }
                    });
                }
            } catch (e) {
                console.warn('Failed to initialize slow query client hook:', e);
            }
        }

        // Add event listener for search with debouncing
        const searchInput = document.getElementById('planet-search');
        if (searchInput) {
            let searchTimeout;
            searchInput.addEventListener('input', (e) => {
                this.searchTerm = e.target.value.toLowerCase();

                // Show autocomplete suggestions
                this.showAutocompleteSuggestions(e.target.value);

                // Debounce search to avoid excessive filtering
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => {
                    this.applyFilters();
                }, 300); // Wait 300ms after user stops typing
            });

            // Hide suggestions when clicking outside
            document.addEventListener('click', (e) => {
                if (!e.target.closest('.search-box-wrapper')) {
                    const suggestions = document.getElementById('search-suggestions');
                    if (suggestions) {
                        suggestions.style.display = 'none';
                    }
                }
            });
        }

        this.initializeQuickFilters();
    }

    initializeQuickFilters() {
        try {
            const buttons = document.querySelectorAll('.quick-filter-btn[data-quick-filter]');
            if (!buttons || buttons.length === 0) {
                return;
            }

            const filterStatus = document.getElementById('filter-status');
            const filterType = document.getElementById('filter-type');
            const filterAvailability = document.getElementById('filter-availability');
            const radiusMinInput = document.getElementById('filter-radius-min');
            const radiusMaxInput = document.getElementById('filter-radius-max');
            const distanceMinInput = document.getElementById('filter-distance-min');
            const distanceMaxInput = document.getElementById('filter-distance-max');
            const yearMinInput = document.getElementById('filter-year-min');
            const yearMaxInput = document.getElementById('filter-year-max');

            const ensureRangeFilters = () => {
                if (!this.rangeFilters) {
                    this.rangeFilters = {
                        radiusMin: null,
                        radiusMax: null,
                        distanceMin: null,
                        distanceMax: null,
                        yearMin: null,
                        yearMax: null
                    };
                }
            };

            const clearRanges = () => {
                ensureRangeFilters();
                this.rangeFilters.radiusMin = null;
                this.rangeFilters.radiusMax = null;
                this.rangeFilters.distanceMin = null;
                this.rangeFilters.distanceMax = null;
                this.rangeFilters.yearMin = null;
                this.rangeFilters.yearMax = null;

                if (radiusMinInput) radiusMinInput.value = '';
                if (radiusMaxInput) radiusMaxInput.value = '';
                if (distanceMinInput) distanceMinInput.value = '';
                if (distanceMaxInput) distanceMaxInput.value = '';
                if (yearMinInput) yearMinInput.value = '';
                if (yearMaxInput) yearMaxInput.value = '';
            };

            const applyPresetAndFilters = () => {
                this.searchTerm = '';
                const searchInputEl = document.getElementById('planet-search');
                if (searchInputEl) searchInputEl.value = '';

                if (filterStatus) filterStatus.value = this.activeFilters.status;
                if (filterType) filterType.value = this.activeFilters.type;
                if (filterAvailability) filterAvailability.value = this.activeFilters.availability;

                this.currentPage = 1;
                this.applyFilters();
            };

            buttons.forEach((btn) => {
                const preset = btn.getAttribute('data-quick-filter');
                btn.addEventListener('click', () => {
                    if (!preset) {
                        return;
                    }

                    if (preset === 'reset') {
                        const resetBtn = document.getElementById('reset-filters');
                        if (resetBtn) {
                            resetBtn.click();
                        }
                        return;
                    }

                    if (preset === 'random') {
                        try {
                            const source = Array.isArray(this.filteredData) && this.filteredData.length > 0
                                ? this.filteredData
                                : (Array.isArray(this.allData) ? this.allData : []);
                            if (!source || source.length === 0) {
                                alert('Planet data is still loading. Please try again in a moment.');
                                return;
                            }
                            const index = Math.floor(Math.random() * source.length);
                            const planet = source[index];
                            if (planet && typeof window.showPlanetDetails === 'function') {
                                window.showPlanetDetails(this.recordKey(planet));
                            }
                        } catch (error) {
                            console.warn('Failed to open random planet details from quick filter:', error);
                        }
                        return;
                    }

                    clearRanges();

                    if (preset === 'habitable') {
                        this.activeFilters.status = 'CONFIRMED';
                        this.activeFilters.type = 'Earth-like';
                        this.activeFilters.availability = 'all';
                    } else if (preset === 'super-earths') {
                        this.activeFilters.status = 'all';
                        this.activeFilters.type = 'Super-Earth';
                        this.activeFilters.availability = 'all';
                    } else if (preset === 'gas-giants') {
                        this.activeFilters.status = 'all';
                        this.activeFilters.type = 'Gas Giant';
                        this.activeFilters.availability = 'all';
                    } else if (preset === 'available') {
                        this.activeFilters.status = 'all';
                        this.activeFilters.type = 'all';
                        this.activeFilters.availability = 'available';
                    }

                    applyPresetAndFilters();
                });
            });
        } catch (error) {
            console.warn('Failed to initialize quick filters:', error);
        }
    }

    /**
     * Create filter buttons for status, type, and availability
     * 
     * Creates dropdown filters with current statistics counts.
     * Sets up event listeners for filter changes.
     * 
     * @private
     * @returns {void}
     */
    createFilterButtons() {
        const container = document.getElementById('filter-buttons');
        if (!container) return;

        const needsRender = !container.querySelector('#filter-status') ||
            !container.querySelector('#filter-type') ||
            !container.querySelector('#filter-availability');

        if (needsRender) {
            container.innerHTML = `
            <div class="filter-group" style="display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.5rem;">
                <div class="filter-section" style="flex: 1; min-width: 200px;">
                    <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Status:</label>
                    <select id="filter-status" class="filter-select" aria-label="Filter planets by catalogue status" style="width: 100%; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        <option value="all">All (${this.stats.total})</option>
                        <option value="CONFIRMED">Confirmed in snapshot (${this.stats.confirmed})</option>
                        <option value="CANDIDATE">Candidates (${this.stats.candidates})</option>
                    </select>
                </div>
                
                <div class="filter-section" style="flex: 1; min-width: 200px;">
                    <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Type:</label>
                    <select id="filter-type" class="filter-select" aria-label="Filter planets by size class" style="width: 100%; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        <option value="all">All Types</option>
                        <option value="Earth-like">Earth-sized (${this.stats.earthLike})</option>
                        <option value="Super-Earth">Super-Earths (${this.stats.superEarths})</option>
                        <option value="Gas Giant">Gas Giants (${this.stats.gasGiants})</option>
                        <option value="Mini-Neptune">Mini-Neptunes (${this.stats.miniNeptunes})</option>
                    </select>
                </div>
                
                <div class="filter-section" style="flex: 1; min-width: 200px;">
                    <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Availability:</label>
                    <select id="filter-availability" class="filter-select" aria-label="Filter planets by local claim status" style="width: 100%; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        <option value="all">All</option>
                        <option value="available">Available (${this.stats.available})</option>
                        <option value="claimed">Claimed (${this.stats.claimed})</option>
                    </select>
                </div>
                
                <div class="filter-section" style="flex: 0; min-width: 120px; display: flex; align-items: flex-end;">
                    <button id="reset-filters" class="cta-button" data-hover="lift" style="width: 100%; padding: 0.75rem; background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); border-radius: 10px; color: white; cursor: pointer; font-weight: 600;">
                        Reset
                    </button>
                </div>
            </div>
            <div class="filter-group" style="display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.5rem;">
                <div class="filter-section" style="flex: 1; min-width: 220px;">
                    <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Radius (Earth = 1):</label>
                    <div style="display: flex; gap: 0.5rem;">
                        <input id="filter-radius-min" type="number" step="0.1" placeholder="Min" value="${this.rangeFilters && this.rangeFilters.radiusMin !== null && this.rangeFilters.radiusMin !== undefined ? this.rangeFilters.radiusMin : ''}" style="flex: 1; padding: 0.5rem 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white; font-size: 0.85rem;" />
                        <input id="filter-radius-max" type="number" step="0.1" placeholder="Max" value="${this.rangeFilters && this.rangeFilters.radiusMax !== null && this.rangeFilters.radiusMax !== undefined ? this.rangeFilters.radiusMax : ''}" style="flex: 1; padding: 0.5rem 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white; font-size: 0.85rem;" />
                    </div>
                </div>
                <div class="filter-section" style="flex: 1; min-width: 220px;">
                    <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Distance (light-years):</label>
                    <div style="display: flex; gap: 0.5rem;">
                        <input id="filter-distance-min" type="number" step="1" placeholder="Min" value="${this.rangeFilters && this.rangeFilters.distanceMin !== null && this.rangeFilters.distanceMin !== undefined ? this.rangeFilters.distanceMin : ''}" style="flex: 1; padding: 0.5rem 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white; font-size: 0.85rem;" />
                        <input id="filter-distance-max" type="number" step="1" placeholder="Max" value="${this.rangeFilters && this.rangeFilters.distanceMax !== null && this.rangeFilters.distanceMax !== undefined ? this.rangeFilters.distanceMax : ''}" style="flex: 1; padding: 0.5rem 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white; font-size: 0.85rem;" />
                    </div>
                </div>
                <div class="filter-section" style="flex: 1; min-width: 220px;">
                    <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Discovery year:</label>
                    <div style="display: flex; gap: 0.5rem;">
                        <input id="filter-year-min" type="number" step="1" placeholder="Min" value="${this.rangeFilters && this.rangeFilters.yearMin !== null && this.rangeFilters.yearMin !== undefined ? this.rangeFilters.yearMin : ''}" style="flex: 1; padding: 0.5rem 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white; font-size: 0.85rem;" />
                        <input id="filter-year-max" type="number" step="1" placeholder="Max" value="${this.rangeFilters && this.rangeFilters.yearMax !== null && this.rangeFilters.yearMax !== undefined ? this.rangeFilters.yearMax : ''}" style="flex: 1; padding: 0.5rem 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white; font-size: 0.85rem;" />
                    </div>
                </div>
            </div>
        `;

        }

        const filterStatus = document.getElementById('filter-status');
        const filterType = document.getElementById('filter-type');
        const filterAvailability = document.getElementById('filter-availability');

        const safeStat = (value) => (typeof value === 'number' && !isNaN(value) ? value : 0);
        const totalCount = safeStat(this.stats && this.stats.total);
        const confirmedCount = safeStat(this.stats && this.stats.confirmed);
        const candidateCount = safeStat(this.stats && this.stats.candidates);
        const earthLikeCount = safeStat(this.stats && this.stats.earthLike);
        const superEarthCount = safeStat(this.stats && this.stats.superEarths);
        const gasGiantCount = safeStat(this.stats && this.stats.gasGiants);
        const miniNeptuneCount = safeStat(this.stats && this.stats.miniNeptunes);
        const availableCount = safeStat(this.stats && this.stats.available);
        const claimedCount = safeStat(this.stats && this.stats.claimed);

        if (filterStatus) {
            const allOption = filterStatus.querySelector('option[value="all"]');
            const confirmedOption = filterStatus.querySelector('option[value="CONFIRMED"]');
            const candidateOption = filterStatus.querySelector('option[value="CANDIDATE"]');
            if (allOption) allOption.textContent = `All (${totalCount})`;
            if (confirmedOption) confirmedOption.textContent = `Confirmed in snapshot (${confirmedCount})`;
            if (candidateOption) candidateOption.textContent = `Candidates (${candidateCount})`;
        }

        if (filterType) {
            const earthLikeOption = filterType.querySelector('option[value="Earth-like"]');
            const superEarthOption = filterType.querySelector('option[value="Super-Earth"]');
            const gasGiantOption = filterType.querySelector('option[value="Gas Giant"]');
            const miniNeptuneOption = filterType.querySelector('option[value="Mini-Neptune"]');
            if (earthLikeOption) earthLikeOption.textContent = `Earth-sized (${earthLikeCount})`;
            if (superEarthOption) superEarthOption.textContent = `Super-Earths (${superEarthCount})`;
            if (gasGiantOption) gasGiantOption.textContent = `Gas Giants (${gasGiantCount})`;
            if (miniNeptuneOption) miniNeptuneOption.textContent = `Mini-Neptunes (${miniNeptuneCount})`;
        }

        if (filterAvailability) {
            const availableOption = filterAvailability.querySelector('option[value="available"]');
            const claimedOption = filterAvailability.querySelector('option[value="claimed"]');
            if (availableOption) availableOption.textContent = `Available (${availableCount})`;
            if (claimedOption) claimedOption.textContent = `Claimed (${claimedCount})`;
        }

        if (filterStatus && filterStatus.dataset.filtersBound === 'true') {
            return;
        }

        // Add event listeners with null checks
        if (filterStatus) {
            filterStatus.addEventListener('change', (e) => {
                this.activeFilters.status = e.target.value;
                this.applyFilters();
            });
        }
        if (filterType) {
            filterType.addEventListener('change', (e) => {
                this.activeFilters.type = e.target.value;
                this.applyFilters();
            });
        }
        if (filterAvailability) {
            filterAvailability.addEventListener('change', (e) => {
                this.activeFilters.availability = e.target.value;
                this.applyFilters();
            });
        }

        const resetFiltersBtn = document.getElementById('reset-filters');
        if (resetFiltersBtn) {
            resetFiltersBtn.addEventListener('click', () => {
                this.searchTerm = '';
                this.activeFilters = { status: 'all', type: 'all', availability: 'all' };
                window.ObservatoryCatalogue?.reset(this);
                const searchInput = document.getElementById('planet-search');
                if (searchInput) searchInput.value = '';
                if (filterStatus) filterStatus.value = 'all';
                if (filterType) filterType.value = 'all';
                if (filterAvailability) filterAvailability.value = 'all';
                if (!this.rangeFilters) {
                    this.rangeFilters = {
                        radiusMin: null,
                        radiusMax: null,
                        distanceMin: null,
                        distanceMax: null,
                        yearMin: null,
                        yearMax: null
                    };
                } else {
                    this.rangeFilters.radiusMin = null;
                    this.rangeFilters.radiusMax = null;
                    this.rangeFilters.distanceMin = null;
                    this.rangeFilters.distanceMax = null;
                    this.rangeFilters.yearMin = null;
                    this.rangeFilters.yearMax = null;
                }
                const radiusMinInput = document.getElementById('filter-radius-min');
                const radiusMaxInput = document.getElementById('filter-radius-max');
                const distanceMinInput = document.getElementById('filter-distance-min');
                const distanceMaxInput = document.getElementById('filter-distance-max');
                const yearMinInput = document.getElementById('filter-year-min');
                const yearMaxInput = document.getElementById('filter-year-max');
                if (radiusMinInput) radiusMinInput.value = '';
                if (radiusMaxInput) radiusMaxInput.value = '';
                if (distanceMinInput) distanceMinInput.value = '';
                if (distanceMaxInput) distanceMaxInput.value = '';
                if (yearMinInput) yearMinInput.value = '';
                if (yearMaxInput) yearMaxInput.value = '';
                this.clearReportedMassRange(false);
                this.applyFilters();
            });
        }

        const radiusMinInput = document.getElementById('filter-radius-min');
        const radiusMaxInput = document.getElementById('filter-radius-max');
        const distanceMinInput = document.getElementById('filter-distance-min');
        const distanceMaxInput = document.getElementById('filter-distance-max');
        const yearMinInput = document.getElementById('filter-year-min');
        const yearMaxInput = document.getElementById('filter-year-max');

        const ensureRangeFilters = () => {
            if (!this.rangeFilters) {
                this.rangeFilters = {
                    radiusMin: null,
                    radiusMax: null,
                    distanceMin: null,
                    distanceMax: null,
                    yearMin: null,
                    yearMax: null
                };
            }
        };

        if (radiusMinInput) {
            radiusMinInput.addEventListener('change', (e) => {
                const value = e.target.value.trim();
                const num = value === '' ? null : Number(value);
                ensureRangeFilters();
                this.rangeFilters.radiusMin = num !== null && !isNaN(num) ? num : null;
                this.applyFilters();
            });
        }

        if (radiusMaxInput) {
            radiusMaxInput.addEventListener('change', (e) => {
                const value = e.target.value.trim();
                const num = value === '' ? null : Number(value);
                ensureRangeFilters();
                this.rangeFilters.radiusMax = num !== null && !isNaN(num) ? num : null;
                this.applyFilters();
            });
        }

        if (distanceMinInput) {
            distanceMinInput.addEventListener('change', (e) => {
                const value = e.target.value.trim();
                const num = value === '' ? null : Number(value);
                ensureRangeFilters();
                this.rangeFilters.distanceMin = num !== null && !isNaN(num) ? num : null;
                this.applyFilters();
            });
        }

        if (distanceMaxInput) {
            distanceMaxInput.addEventListener('change', (e) => {
                const value = e.target.value.trim();
                const num = value === '' ? null : Number(value);
                ensureRangeFilters();
                this.rangeFilters.distanceMax = num !== null && !isNaN(num) ? num : null;
                this.applyFilters();
            });
        }

        if (yearMinInput) {
            yearMinInput.addEventListener('change', (e) => {
                const value = e.target.value.trim();
                const num = value === '' ? null : Number(value);
                ensureRangeFilters();
                this.rangeFilters.yearMin = num !== null && !isNaN(num) ? num : null;
                this.applyFilters();
            });
        }

        if (yearMaxInput) {
            yearMaxInput.addEventListener('change', (e) => {
                const value = e.target.value.trim();
                const num = value === '' ? null : Number(value);
                ensureRangeFilters();
                this.rangeFilters.yearMax = num !== null && !isNaN(num) ? num : null;
                this.applyFilters();
            });
        }

        if (filterStatus) filterStatus.dataset.filtersBound = 'true';
        if (filterType) filterType.dataset.filtersBound = 'true';
        if (filterAvailability) filterAvailability.dataset.filtersBound = 'true';
    }

    clearReportedMassRange(updateResults = true) {
        const controls = document.getElementById('catalogue-mass-fields');
        controls?.querySelectorAll('input').forEach(field => {
            field.value = '';
            field.removeAttribute('aria-invalid');
        });
        const status = document.getElementById('catalogue-mass-state');
        if (controls && !controls.hidden && status) status.textContent = 'No mass range applied.';
        if (updateResults) this.setReportedMassRange(null, null);
        else this.reportedMassRange = { min: null, max: null };
    }

    updateReportedMassStatus() {
        const controls = document.getElementById('catalogue-mass-fields');
        const status = document.getElementById('catalogue-mass-state');
        if (!controls || controls.hidden || !status || controls.querySelector('[aria-invalid="true"]')) return;
        const { min, max } = this.reportedMassRange;
        const message = min === null && max === null ? 'No mass range applied.'
            : this.filteredData.length ? 'Mass range active. Rows without reported mass are excluded.'
            : 'No records match this mass range and your other filters.';
        if (status.textContent !== message) status.textContent = message;
    }

    setReportedMassRange(min, max) {
        if (this.reportedMassRange.min === min && this.reportedMassRange.max === max) {
            this.updateReportedMassStatus();
            return;
        }
        this.reportedMassRange = { min, max };
        this.scrollResultsAfterInteraction = false;
        this.applyFilters();
    }

    /**
     * Apply all filters (optimized: single-pass filtering with search index)
     * 
     * Filters planets based on search term, status, type, and availability.
     * Uses search index for fast text search, then applies other filters.
     * Updates pagination and renders results.
     * 
     * @private
     * @returns {void}
     */
    applyFilters(preservePage = false) {
        // Use search index for fast search results
        let dataToFilter = this.allData;

        const hasSearch = this.searchTerm && this.searchTerm.length >= 2;
        if (hasSearch) {
            this.logSearchAnalytics(this.searchTerm);
            // Use indexed search for instant results
            dataToFilter = this.searchUsingIndex(this.searchTerm);
        }

        const ranges = this.rangeFilters || {};
        const radiusMin = typeof ranges.radiusMin === 'number' && !isNaN(ranges.radiusMin) ? ranges.radiusMin : null;
        const radiusMax = typeof ranges.radiusMax === 'number' && !isNaN(ranges.radiusMax) ? ranges.radiusMax : null;
        const distanceMin = typeof ranges.distanceMin === 'number' && !isNaN(ranges.distanceMin) ? ranges.distanceMin : null;
        const distanceMax = typeof ranges.distanceMax === 'number' && !isNaN(ranges.distanceMax) ? ranges.distanceMax : null;
        const yearMin = typeof ranges.yearMin === 'number' && !isNaN(ranges.yearMin) ? ranges.yearMin : null;
        const yearMax = typeof ranges.yearMax === 'number' && !isNaN(ranges.yearMax) ? ranges.yearMax : null;

        const { min: massMin, max: massMax } = this.reportedMassRange;
        this.filteredData = dataToFilter.filter(planet => {
            if (window.ObservatoryCatalogue && !window.ObservatoryCatalogue.matches(this, planet)) return false;
            if (massMin !== null || massMax !== null) {
                const mass = planet.mass;
                if (!Number.isFinite(mass) || (massMin !== null && mass < massMin)
                    || (massMax !== null && mass > massMax)) return false;
            }

            // Status filter - handle 'CONFIRMED', 'Confirmed Planet', 'CANDIDATE', etc.
            if (this.activeFilters.status !== 'all') {
                const planetStatus = planet.status || '';
                const planetStatusUpper = planetStatus.toUpperCase();
                const filterStatusUpper = this.activeFilters.status.toUpperCase();

                let matchesStatus = false;
                if (filterStatusUpper === 'CONFIRMED') {
                    // Match "CONFIRMED", "Confirmed Planet", "CONFIRMED PLANET", etc.
                    matchesStatus = planetStatusUpper.includes('CONFIRMED') ||
                        planetStatusUpper === 'CONFIRMED PLANET' ||
                        planetStatus === 'Confirmed Planet';
                } else if (filterStatusUpper === 'CANDIDATE') {
                    // Match "CANDIDATE" - but exclude confirmed and false positives
                    matchesStatus = (planetStatusUpper.includes('CANDIDATE') || planetStatus === 'CANDIDATE') &&
                        !planetStatusUpper.includes('CONFIRMED') &&
                        !planetStatusUpper.includes('FALSE');
                } else {
                    matchesStatus = planetStatusUpper.includes(filterStatusUpper);
                }

                if (!matchesStatus) {
                    return false; // Doesn't match status filter
                }
            }

            if (this.activeFilters.type !== 'all' && planet.type !== this.activeFilters.type) {
                return false; // Doesn't match type filter
            }

            if (this.activeFilters.availability !== 'all' && planet.availability !== this.activeFilters.availability) {
                return false; // Doesn't match availability filter
            }

            const radius = planet.radius;
            if (radiusMin !== null && (radius === null || radius === undefined || isNaN(radius) || radius < radiusMin)) {
                return false;
            }
            if (radiusMax !== null && (radius === null || radius === undefined || isNaN(radius) || radius > radiusMax)) {
                return false;
            }

            const distance = planet.distance;
            if (distanceMin !== null && (distance === null || distance === undefined || isNaN(distance) || distance < distanceMin)) {
                return false;
            }
            if (distanceMax !== null && (distance === null || distance === undefined || isNaN(distance) || distance > distanceMax)) {
                return false;
            }

            const year = planet.disc_year;
            if (yearMin !== null && (year === null || year === undefined || isNaN(year) || year < yearMin)) {
                return false;
            }
            if (yearMax !== null && (year === null || year === undefined || isNaN(year) || year > yearMax)) {
                return false;
            }

            return true; // Passes all filters
        });
        this.updateReportedMassStatus();

        // Update search count
        const searchCount = document.getElementById('search-count');
        if (searchCount) {
            searchCount.textContent = `${this.filteredData.length} result${this.filteredData.length !== 1 ? 's' : ''}`;
        }
        const radiusNote = document.getElementById('catalogue-radius-coverage-note');
        if (radiusNote) {
            const hasRadiusConstraint = ['Sub-Earth', 'Earth-like', 'Super-Earth', 'Mini-Neptune', 'Neptune-like', 'Gas Giant'].includes(this.activeFilters.type)
                || radiusMin !== null || radiusMax !== null;
            const coverage = this.stats.measurementCoverage?.radius;
            const message = hasRadiusConstraint && coverage && this.stats.total > 0 && !Object.keys(coverage).length
                ? "This snapshot reports no planet radii. Zero size matches reflect missing measurements, not evidence that planets of this size are absent. Clear size and radius filters to search by name or status."
                : '';
            if (radiusNote.textContent !== message) radiusNote.textContent = message;
        }

        if (!preservePage || !this.currentPage || this.currentPage < 1) {
            this.currentPage = 1;
        }

        this.updateURLFromState();
        this.renderPage();
    }

    applyStateFromURL() {
        try {
            if (typeof window === 'undefined' || !window.location) {
                this.applyFilters();
                return;
            }

            const params = new URLSearchParams(window.location.search || '');
            const search = params.get('q') || '';
            const status = params.get('status') || 'all';
            const type = params.get('type') || 'all';
            const availability = params.get('availability') || 'all';
            const radiusMinParam = parseFloat(params.get('rmin'));
            const radiusMaxParam = parseFloat(params.get('rmax'));
            const distanceMinParam = parseFloat(params.get('dmin'));
            const distanceMaxParam = parseFloat(params.get('dmax'));
            const yearMinParam = parseInt(params.get('ymin') || '', 10);
            const yearMaxParam = parseInt(params.get('ymax') || '', 10);
            const planetParamRaw = params.get('planet');
            const pageParam = parseInt(params.get('page') || '', 10);
            const pageFromUrl = !isNaN(pageParam) && pageParam > 0 ? pageParam : 1;

            const radiusMinFromUrl = !isNaN(radiusMinParam) ? radiusMinParam : null;
            const radiusMaxFromUrl = !isNaN(radiusMaxParam) ? radiusMaxParam : null;
            const distanceMinFromUrl = !isNaN(distanceMinParam) ? distanceMinParam : null;
            const distanceMaxFromUrl = !isNaN(distanceMaxParam) ? distanceMaxParam : null;
            const yearMinFromUrl = !isNaN(yearMinParam) ? yearMinParam : null;
            const yearMaxFromUrl = !isNaN(yearMaxParam) ? yearMaxParam : null;
            const planetFromUrl = planetParamRaw && planetParamRaw.trim() ? planetParamRaw.trim() : null;

            this.searchTerm = search ? search.toLowerCase() : '';
            this.activeFilters = {
                status,
                type,
                availability
            };

            this.rangeFilters = {
                radiusMin: radiusMinFromUrl,
                radiusMax: radiusMaxFromUrl,
                distanceMin: distanceMinFromUrl,
                distanceMax: distanceMaxFromUrl,
                yearMin: yearMinFromUrl,
                yearMax: yearMaxFromUrl
            };

            this.selectedPlanetKepid = planetFromUrl;

            const searchInput = document.getElementById('planet-search');
            if (searchInput && search) {
                searchInput.value = search;
            }

            const filterStatus = document.getElementById('filter-status');
            const filterType = document.getElementById('filter-type');
            const filterAvailability = document.getElementById('filter-availability');

            if (filterStatus) filterStatus.value = status;
            if (filterType) filterType.value = type;
            if (filterAvailability) filterAvailability.value = availability;

            const radiusMinInputFromDom = document.getElementById('filter-radius-min');
            const radiusMaxInputFromDom = document.getElementById('filter-radius-max');
            const distanceMinInputFromDom = document.getElementById('filter-distance-min');
            const distanceMaxInputFromDom = document.getElementById('filter-distance-max');
            const yearMinInputFromDom = document.getElementById('filter-year-min');
            const yearMaxInputFromDom = document.getElementById('filter-year-max');

            if (radiusMinInputFromDom && radiusMinFromUrl !== null) radiusMinInputFromDom.value = radiusMinFromUrl;
            if (radiusMaxInputFromDom && radiusMaxFromUrl !== null) radiusMaxInputFromDom.value = radiusMaxFromUrl;
            if (distanceMinInputFromDom && distanceMinFromUrl !== null) distanceMinInputFromDom.value = distanceMinFromUrl;
            if (distanceMaxInputFromDom && distanceMaxFromUrl !== null) distanceMaxInputFromDom.value = distanceMaxFromUrl;
            if (yearMinInputFromDom && yearMinFromUrl !== null) yearMinInputFromDom.value = yearMinFromUrl;
            if (yearMaxInputFromDom && yearMaxFromUrl !== null) yearMaxInputFromDom.value = yearMaxFromUrl;

            this.currentPage = pageFromUrl;
            this.applyFilters(true);

            if (planetFromUrl) {
                // Defer opening details slightly until cards are rendered
                setTimeout(() => {
                    if (typeof this.openPlanetDetailFromState === 'function') {
                        this.openPlanetDetailFromState(planetFromUrl);
                    } else if (typeof showPlanetDetails === 'function') {
                        showPlanetDetails(planetFromUrl);
                    }
                }, 100);
            }
        } catch (error) {
            console.warn('Failed to apply state from URL:', error);
            this.applyFilters();
        }
    }

    updateURLFromState() {
        try {
            if (typeof window === 'undefined' || !window.history || !window.location) {
                return;
            }

            const params = new URLSearchParams(window.location.search || '');
            window.ObservatoryCatalogue?.sync(this, params);
            const rawQuery = this.searchTerm || '';
            const status = this.activeFilters && this.activeFilters.status ? this.activeFilters.status : 'all';
            const type = this.activeFilters && this.activeFilters.type ? this.activeFilters.type : 'all';
            const availability = this.activeFilters && this.activeFilters.availability ? this.activeFilters.availability : 'all';
            const ranges = this.rangeFilters || {};

            if (rawQuery) {
                params.set('q', rawQuery);
            } else {
                params.delete('q');
            }

            if (status && status !== 'all') {
                params.set('status', status);
            } else {
                params.delete('status');
            }

            if (type && type !== 'all') {
                params.set('type', type);
            } else {
                params.delete('type');
            }

            if (availability && availability !== 'all') {
                params.set('availability', availability);
            } else {
                params.delete('availability');
            }

            const hasRadiusMin = typeof ranges.radiusMin === 'number' && !isNaN(ranges.radiusMin);
            const hasRadiusMax = typeof ranges.radiusMax === 'number' && !isNaN(ranges.radiusMax);
            const hasDistanceMin = typeof ranges.distanceMin === 'number' && !isNaN(ranges.distanceMin);
            const hasDistanceMax = typeof ranges.distanceMax === 'number' && !isNaN(ranges.distanceMax);
            const hasYearMin = typeof ranges.yearMin === 'number' && !isNaN(ranges.yearMin);
            const hasYearMax = typeof ranges.yearMax === 'number' && !isNaN(ranges.yearMax);

            if (hasRadiusMin) {
                params.set('rmin', String(ranges.radiusMin));
            } else {
                params.delete('rmin');
            }

            if (hasRadiusMax) {
                params.set('rmax', String(ranges.radiusMax));
            } else {
                params.delete('rmax');
            }

            if (hasDistanceMin) {
                params.set('dmin', String(ranges.distanceMin));
            } else {
                params.delete('dmin');
            }

            if (hasDistanceMax) {
                params.set('dmax', String(ranges.distanceMax));
            } else {
                params.delete('dmax');
            }

            if (hasYearMin) {
                params.set('ymin', String(ranges.yearMin));
            } else {
                params.delete('ymin');
            }

            if (hasYearMax) {
                params.set('ymax', String(ranges.yearMax));
            } else {
                params.delete('ymax');
            }

            if (this.selectedPlanetKepid) {
                params.set('planet', String(this.selectedPlanetKepid));
            } else {
                params.delete('planet');
            }

            if (this.currentPage && this.currentPage > 1) {
                params.set('page', String(this.currentPage));
            } else {
                params.delete('page');
            }

            const queryString = params.toString();
            const newUrl = window.location.pathname + (queryString ? `?${queryString}` : '') + window.location.hash;
            window.history.replaceState({}, '', newUrl);
        } catch (error) {
            console.warn('Failed to update URL state for database filters:', error);
        }
    }

    applyLastSearchFromHistoryIfNeeded() {
        try {
            if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
                return;
            }

            const hasQueryInUrl = !!(window.location && window.location.search && window.location.search.indexOf('q=') !== -1);
            if (hasQueryInUrl) {
                return;
            }

            if (this.searchTerm && this.searchTerm.length >= 2) {
                return;
            }

            const raw = localStorage.getItem('search-history');
            if (!raw) {
                return;
            }

            let history;
            try {
                history = JSON.parse(raw);
            } catch (e) {
                return;
            }

            if (!Array.isArray(history) || history.length === 0) {
                return;
            }

            const last = history[0];
            if (!last || !last.query || typeof last.query !== 'string') {
                return;
            }

            const searchInput = document.getElementById('planet-search');
            if (!searchInput || searchInput.value) {
                return;
            }

            const query = last.query.trim();
            if (!query) {
                return;
            }

            this.searchTerm = query.toLowerCase();
            searchInput.value = query;
            this.applyFilters();
        } catch (error) {
            console.warn('Failed to apply last search from history:', error);
        }
    }

    openPlanetDetailFromState(kepid) {
        try {
            if (!kepid) {
                return;
            }

            if (typeof showPlanetDetails === 'function') {
                showPlanetDetails(kepid);
                return;
            }

            const match = this.allData && this.allData.find(p => this.compareKepid(p.kepid, kepid));
            if (!match) {
                return;
            }

            // Fallback: simple alert with key stats if global helper is not available
            alert(`Planet ${match.kepler_name || match.kepoi_name || match.kepid}\nType: ${match.type || 'Unknown'}\nRadius: ${match.radius || 'N/A'}x Earth\nDistance: ${match.distance || 'N/A'} ly`);
        } catch (error) {
            console.warn('Failed to open planet detail from URL state:', error);
        }
    }

    applyNaturalLanguageFilters(filters, originalQuery) {
        try {
            if (!this.rangeFilters) {
                this.rangeFilters = {
                    radiusMin: null,
                    radiusMax: null,
                    distanceMin: null,
                    distanceMax: null,
                    yearMin: null,
                    yearMax: null
                };
            }

            this.searchTerm = '';

            if (filters && typeof filters === 'object') {
                if (filters.disposition === 'CONFIRMED' || filters.disposition === 'CANDIDATE') {
                    this.activeFilters.status = filters.disposition;
                } else {
                    this.activeFilters.status = 'all';
                }

                if (filters.planet_type === 'Gas Giant') {
                    this.activeFilters.type = 'Gas Giant';
                } else if (filters.planet_type === 'Terrestrial') {
                    this.activeFilters.type = 'Earth-like';
                } else {
                    this.activeFilters.type = 'all';
                }

                const toNumberOrNull = (value) => {
                    if (typeof value === 'number' && !isNaN(value)) {
                        return value;
                    }
                    return null;
                };

                const ranges = this.rangeFilters;
                ranges.radiusMin = toNumberOrNull(filters.radius_min);
                ranges.radiusMax = toNumberOrNull(filters.radius_max);
                ranges.distanceMin = null;
                ranges.distanceMax = toNumberOrNull(filters.distance_max);
                ranges.yearMin = null;
                ranges.yearMax = null;
            }

            const filterStatus = document.getElementById('filter-status');
            const filterType = document.getElementById('filter-type');
            const filterAvailability = document.getElementById('filter-availability');
            if (filterStatus) filterStatus.value = this.activeFilters.status;
            if (filterType) filterType.value = this.activeFilters.type;
            if (filterAvailability) filterAvailability.value = this.activeFilters.availability;

            const radiusMinInput = document.getElementById('filter-radius-min');
            const radiusMaxInput = document.getElementById('filter-radius-max');
            const distanceMinInput = document.getElementById('filter-distance-min');
            const distanceMaxInput = document.getElementById('filter-distance-max');
            const yearMinInput = document.getElementById('filter-year-min');
            const yearMaxInput = document.getElementById('filter-year-max');

            if (radiusMinInput) radiusMinInput.value = this.rangeFilters.radiusMin != null ? this.rangeFilters.radiusMin : '';
            if (radiusMaxInput) radiusMaxInput.value = this.rangeFilters.radiusMax != null ? this.rangeFilters.radiusMax : '';
            if (distanceMinInput) distanceMinInput.value = this.rangeFilters.distanceMin != null ? this.rangeFilters.distanceMin : '';
            if (distanceMaxInput) distanceMaxInput.value = this.rangeFilters.distanceMax != null ? this.rangeFilters.distanceMax : '';
            if (yearMinInput) yearMinInput.value = this.rangeFilters.yearMin != null ? this.rangeFilters.yearMin : '';
            if (yearMaxInput) yearMaxInput.value = this.rangeFilters.yearMax != null ? this.rangeFilters.yearMax : '';

            this.currentPage = 1;
            this.applyFilters();
            this.showNaturalLanguageContext(originalQuery, filters);
        } catch (error) {
            console.warn('Failed to apply natural language filters to database page:', error);
        }
    }

    showNaturalLanguageContext(originalQuery, filters) {
        try {
            const el = document.getElementById('nl-query-context');
            if (!el) {
                return;
            }

            if (!originalQuery) {
                el.textContent = '';
                el.style.opacity = '0';
                el.style.visibility = 'hidden';
                return;
            }

            const parts = [];
            if (this.activeFilters && this.activeFilters.status && this.activeFilters.status !== 'all') {
                parts.push(`Status: ${this.activeFilters.status}`);
            }
            if (this.activeFilters && this.activeFilters.type && this.activeFilters.type !== 'all') {
                parts.push(`Type: ${this.activeFilters.type}`);
            }

            const ranges = this.rangeFilters || {};
            if (typeof ranges.radiusMin === 'number' && !isNaN(ranges.radiusMin)) {
                parts.push(`Radius ≥ ${ranges.radiusMin}`);
            }
            if (typeof ranges.radiusMax === 'number' && !isNaN(ranges.radiusMax)) {
                parts.push(`Radius ≤ ${ranges.radiusMax}`);
            }
            if (typeof ranges.distanceMin === 'number' && !isNaN(ranges.distanceMin)) {
                parts.push(`Distance ≥ ${Math.round(ranges.distanceMin)}`);
            }
            if (typeof ranges.distanceMax === 'number' && !isNaN(ranges.distanceMax)) {
                parts.push(`Distance ≤ ${Math.round(ranges.distanceMax)}`);
            }

            if (typeof ranges.yearMin === 'number' && !isNaN(ranges.yearMin)) {
                parts.push(`Year ≥ ${ranges.yearMin}`);
            }
            if (typeof ranges.yearMax === 'number' && !isNaN(ranges.yearMax)) {
                parts.push(`Year ≤ ${ranges.yearMax}`);
            }

            if (parts.length === 0) {
                el.textContent = `AI understood: ${originalQuery}`;
            } else {
                el.textContent = `AI understood: ${originalQuery} → ${parts.join(' · ')}`;
            }
            el.style.visibility = 'visible';
            el.style.opacity = '0.95';
        } catch (error) {
            console.warn('Failed to show natural language query context:', error);
        }
    }

    logSearchAnalytics(rawQuery) {
        try {
            if (!rawQuery || rawQuery.length < 2) {
                return;
            }

            const now = Date.now();
            if (rawQuery === this.lastSearchLogQuery && typeof this.lastSearchLogTime === 'number') {
                const elapsed = now - this.lastSearchLogTime;
                if (elapsed >= 0 && elapsed < 5000) {
                    return;
                }
            }

            this.lastSearchLogQuery = rawQuery;
            this.lastSearchLogTime = now;

            const computeFairnessSummary = () => {
                if (!window.aiModelBiasDetection || typeof window.aiModelBiasDetection.detectBias !== 'function') {
                    return null;
                }
                try {
                    const modelId = 'planet-search:ui';
                    const testData = [
                        { group: 'A', prediction: 1 },
                        { group: 'A', prediction: 0 },
                        { group: 'B', prediction: 1 },
                        { group: 'B', prediction: 1 }
                    ];
                    const detection = window.aiModelBiasDetection.detectBias(modelId, testData);
                    return {
                        overallBias: detection && detection.overallBias ? detection.overallBias : null,
                        metric: 'demographic-parity',
                        disparity: detection && detection.biases && detection.biases[0] ? detection.biases[0].disparity : null
                    };
                } catch (e) {
                    console.warn('AI fairness detection failed for planet search:', e);
                    return null;
                }
            };

            const baseContext = {
                queryLength: rawQuery.length,
                fairness: computeFairnessSummary()
            };

            const safeLog = (extraContext) => {
                if (!window.aiUsageLogger || typeof window.aiUsageLogger.log !== 'function') {
                    return;
                }
                try {
                    window.aiUsageLogger.log({
                        feature: 'planet-search',
                        model: 'ui',
                        context: Object.assign({}, baseContext, extraContext || {}, {
                            fairness: computeFairnessSummary()
                        })
                    });
                } catch (e) {
                    console.warn('AI usage logging failed for planet search:', e);
                }
            };

            if (window.textClassification && typeof window.textClassification.classify === 'function') {
                Promise.resolve(window.textClassification.classify(rawQuery, { source: 'planet-search' }))
                    .then((result) => {
                        const classificationContext = {
                            textCategory: result && result.category ? result.category : null,
                            textCategoryConfidence: result && typeof result.confidence === 'number' ? result.confidence : null
                        };
                        safeLog(classificationContext);
                    })
                    .catch((error) => {
                        console.warn('Search text classification failed:', error);
                        safeLog({});
                    });
            } else {
                safeLog({});
            }
        } catch (error) {
            console.warn('Search analytics logging failed:', error);
        }
    }

    /**
     * Render the current page of filtered planet results
     * 
     * Creates planet cards with all information and action buttons.
     * Handles pagination and updates UI accordingly.
     * 
     * @method renderPage
     * @returns {void}
     */
    renderPage() {
        const container = document.getElementById('results-container');
        if (!container) return;

        // Calculate page data
        const start = (this.currentPage - 1) * this.itemsPerPage;
        const end = start + this.itemsPerPage;
        const pageData = this.filteredData.slice(start, end);

        // Update render token
        this.renderGeneration = (this.renderGeneration || 0) + 1;
        const renderToken = this.renderGeneration;

        // A pending search can redraw a card just after Details returned focus.
        // Keep that exact action only while no later interaction claims focus.
        const active = document.activeElement;
        const stillOnPage = id => id && pageData.some(planet => this.recordKey(planet) === id);
        const previous = this.detailsFocusAfterRender;
        if (previous && (active !== document.body || !stillOnPage(previous.recordId))) previous.cancel();
        const focusedRecord = active instanceof HTMLButtonElement && active.matches('.details-btn:not(:disabled)')
            && container.contains(active) ? active.closest('article[data-record-id]')?.dataset.recordId : null;
        if (stillOnPage(focusedRecord)) {
            const controller = new AbortController();
            const pending = { recordId: focusedRecord, opener: active, cancel: () => {
                controller.abort();
                if (this.detailsFocusAfterRender === pending) this.detailsFocusAfterRender = null;
            } };
            this.detailsFocusAfterRender = pending;
            const options = { capture: true, passive: true, signal: controller.signal };
            document.addEventListener('focusin', event => {
                if (event.target !== document.body) pending.cancel();
            }, options);
            document.addEventListener('pointerdown', pending.cancel, options);
            document.addEventListener('keydown', pending.cancel, options);
            window.addEventListener('blur', pending.cancel, { signal: controller.signal });
        }
        const detailsFocus = this.detailsFocusAfterRender;

        if (!this.filteredData.length && (this.reportedMassRange.min !== null || this.reportedMassRange.max !== null)) {
            const notice = document.createElement('section');
            notice.className = 'catalogue-mass-empty';
            const heading = document.createElement('h3');
            heading.textContent = 'No worlds match';
            const detail = document.createElement('p');
            detail.textContent = 'No records match this mass range and your other filters.';
            const clear = document.createElement('button');
            clear.type = 'button';
            clear.textContent = 'Clear mass range';
            clear.addEventListener('click', () => {
                this.clearReportedMassRange();
                document.getElementById('toggle-advanced-filters')?.focus();
            });
            notice.append(heading, detail, clear);
            container.replaceChildren(notice);
            this.renderExportTools([]);
            this.updatePaginationControls();
            this.scrollResultsIntoView();
            return;
        }

        container.innerHTML = `
            <div class="planets-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 1.5rem; margin: 2rem 0;"></div>
        `;

        const grid = container.querySelector('.planets-grid');
        if (!grid) {
            if (detailsFocus && this.detailsFocusAfterRender === detailsFocus) detailsFocus.cancel();
            this.renderExportTools(pageData);
            this.updatePaginationControls();
            return;
        }

        const batchSize = 10;
        const total = pageData.length;
        const useRaf = typeof window !== 'undefined' && window && typeof window.requestAnimationFrame === 'function'
            && (typeof document === 'undefined' || !document || document.visibilityState === 'visible');
        let index = 0;

        const renderBatch = () => {
            if (renderToken !== this.renderGeneration) {
                return;
            }

            const sliceEnd = Math.min(index + batchSize, total);
            let htmlChunk = '';

            for (let i = index; i < sliceEnd; i++) {
                const planet = pageData[i];

                const planetStatus = planet.status || '';
                const statusUpper = planetStatus.toUpperCase();
                let displayStatus = planetStatus;

                if (statusUpper.includes('CONFIRMED') || planetStatus === 'Confirmed Planet') {
                    displayStatus = 'CONFIRMED';
                } else if (statusUpper.includes('CANDIDATE') || planetStatus === 'CANDIDATE') {
                    displayStatus = 'CANDIDATE';
                } else if (statusUpper.includes('FALSE')) {
                    displayStatus = 'FALSE POSITIVE';
                }

                const statusClass = displayStatus === 'CONFIRMED'
                    ? 'confirmed'
                    : displayStatus === 'FALSE POSITIVE' ? 'false-positive' : 'candidate';
                const typeClass = String(planet.type || 'unknown')
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '');
                const snapshotCheck = this.hasLaterDispositionCheck(planet);
                const isClaiming = window.databaseInstance && window.databaseInstance.isClaiming === true;
                const isAvailable = planet.availability === 'available';
                const comparisonSelected = window.databaseAdvancedFeatures?.comparisonList.includes(this.recordKey(planet)) ?? false;
                const cardIndex = i;
                const visualKey = `${planet.kepoi_name || ''}|${planet.kepler_name || ''}|${planet.kepid || cardIndex}`;
                let visualSeed = 2166136261;
                for (let seedIndex = 0; seedIndex < visualKey.length; seedIndex++) {
                    visualSeed ^= visualKey.charCodeAt(seedIndex);
                    visualSeed = Math.imul(visualSeed, 16777619) >>> 0;
                }
                const hueShift = (visualSeed % 61) - 30;
                const orbitTilt = (visualSeed % 25) - 12;
                const visualVariant = visualSeed % 6;
                const radiusValue = Math.max(Number(planet.radius) || 1, 0.25);
                const planetScale = Math.min(1.08, Math.max(0.88, 0.88 + Math.log2(radiusValue + 1) * 0.075)).toFixed(3);
                const escaped = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
                const planetName = escaped(planet.kepler_name || planet.kepoi_name);
                const catalogueLabel = planet.observatory ? escaped(window.ObservatoryCatalogue.labels[planet.source] || planet.source) : 'KEPLER';
                const sourceBadges = (planet.sources || ['nasa-koi']).map(source => `<span class="observatory-source-badge">${escaped(window.ObservatoryCatalogue?.labels[source] || source)}</span>`).join('');
                const classificationLabel = planet.type === 'Earth-like' ? 'Earth-sized' : planet.type;
                const evidenceOnly = planet.observatory && !planet.engine_id;
                const formatMeasurement = (value, digits, suffix) => value != null && value !== '' && Number.isFinite(Number(value))
                    ? `${Number(value).toFixed(digits)} ${suffix}`
                    : 'Not reported';
                const radiusText = formatMeasurement(planet.radius, 2, 'R&#8853;');
                const massText = formatMeasurement(planet.mass, 2, 'M&#8853;');
                const distanceText = formatMeasurement(planet.distance, 0, 'ly');
                const discoveryText = planet.disc_year != null && planet.disc_year !== '' && Number.isFinite(Number(planet.disc_year)) ? String(planet.disc_year) : 'Not reported';

                htmlChunk += `
                    <article class="planet-card ita-planet-card" data-entrance="slideUp" data-kepid="${planet.kepid}" data-record-id="${escaped(this.recordKey(planet))}" data-name="${planetName}" data-radius="${planet.radius}" data-mass="${planet.mass}" data-distance="${planet.distance}" data-planet-type="${typeClass}" data-status="${statusClass}" style="--card-index:${cardIndex};--planet-shift:${hueShift}deg;--planet-tilt:${orbitTilt}deg;--planet-scale:${planetScale}">
                        <div class="ita-card-visual">
                            <div class="ita-planet-visual ita-planet--${typeClass} ita-planet-v${visualVariant}" role="img" aria-label="${planetName}: illustrative size-class symbol, not an observed surface">
                                <span class="ita-planet-orbit" aria-hidden="true"></span>
                                <span class="ita-planet-sphere" aria-hidden="true"></span>
                            </div>
                            <div class="ita-card-state">
                                <span class="ita-status ita-status--${statusClass}${snapshotCheck ? ' ita-status--snapshot-check' : ''}">${snapshotCheck ? 'Confirmed in snapshot' : displayStatus}</span>
                                <span class="ita-availability ${isAvailable ? 'is-online' : 'is-claimed'}"><i></i>${isAvailable ? 'Open record' : 'Claimed'}</span>
                            </div>
                        </div>

                        <div class="ita-card-heading">
                            <p class="ita-card-eyebrow">${catalogueLabel}</p>
                            <div class="observatory-card-sources">${sourceBadges}</div>
                            <h3 class="planet-name">${planetName}</h3>
                            <p class="observatory-facility">${escaped(planet.facility || 'Discovery facility not supplied')}</p>
                            ${snapshotCheck ? '<p class="ita-card-later-disposition">Later source check: disagreement</p>' : ''}
                            ${planet.status_conflict ? '<p class="observatory-card-warning">Source dispositions disagree</p>' : ''}
                            ${planet.high_mass_entry ? '<p class="observatory-card-warning">High-mass substellar entry</p>' : ''}
                        </div>

                        <div class="ita-card-metrics" aria-label="Planet telemetry">
                            <div class="ita-metric"><span>Size class</span><strong>${escaped(classificationLabel)}</strong></div>
                            <div class="ita-metric"><span>Radius</span><strong>${radiusText}</strong></div>
                            <div class="ita-metric"><span>${/sin/i.test(planet.mass_kind || '') ? 'Minimum mass' : 'Mass'}</span><strong>${massText}</strong></div>
                            <div class="ita-metric"><span>Range</span><strong>${distanceText}</strong></div>
                        </div>

                        <div class="ita-card-telemetry">
                            <div title="Kepler Robovetter disposition score; this does not measure reconstruction accuracy."><span>Robovetter score</span><strong>${planet.score == null ? 'Not reported' : (planet.score * 100).toFixed(0) + '%'}</strong></div>
                            <div><span>Discovered</span><strong>${discoveryText}</strong></div>
                        </div>

                        <div class="ita-card-actions">
                            <button class="view-3d-btn ita-card-primary" data-kepid="${planet.kepid}" type="button">${evidenceOnly ? 'View evidence' : 'View in 3D'} <span aria-hidden="true">&nearr;</span></button>
                            <button class="details-btn ita-card-action" data-kepid="${planet.kepid}" type="button">Details</button>
                            <button class="habitability-btn ita-card-action" data-kepid="${planet.kepid}" type="button">Habitability</button>
                        </div>
                        <div class="ita-card-utility-actions">
                            <button class="compare-btn ita-card-utility" data-kepid="${planet.kepid}" type="button" aria-pressed="${comparisonSelected}">${comparisonSelected ? 'Selected' : 'Compare'}</button>
                            <button class="bookmark-btn ita-card-utility" data-kepid="${planet.kepid}" type="button">Save</button>
                            <button class="claim-button ita-card-utility ita-card-claim" data-kepid="${planet.kepid}" type="button" ${!isAvailable || isClaiming ? 'disabled' : ''}>${isClaiming ? 'Claiming&hellip;' : isAvailable ? 'Claim world' : 'Claimed'}</button>
                        </div>
                        <div class="ai-description-container" data-kepid="${planet.kepid}"></div>
                    </article>
                `;
            }

            if (htmlChunk) {
                grid.insertAdjacentHTML('beforeend', htmlChunk);
            }

            if (detailsFocus && this.detailsFocusAfterRender === detailsFocus
                && !detailsFocus.opener.isConnected && document.activeElement === document.body) {
                const card = [...grid.querySelectorAll('article[data-record-id]')]
                    .find(item => item.dataset.recordId === detailsFocus.recordId);
                const replacement = card?.querySelector('button.details-btn:not(:disabled)');
                if (replacement?.getClientRects().length && !replacement.closest('[inert], [hidden]')
                    && getComputedStyle(replacement).visibility === 'visible' && document.hasFocus()) {
                    detailsFocus.cancel();
                    replacement.focus({ preventScroll: true });
                }
            }

            index = sliceEnd;

            if (index < total) {
                if (useRaf) {
                    window.requestAnimationFrame(renderBatch);
                } else {
                    setTimeout(renderBatch, 0);
                }
            } else {
                if (detailsFocus && this.detailsFocusAfterRender === detailsFocus) detailsFocus.cancel();
                this.renderExportTools(pageData);

                this.setupLazyLoading();

                document.querySelectorAll('.view-3d-btn').forEach(btn => {
                    if (btn.dataset.database3dBound === 'true') return;
                    btn.dataset.database3dBound = 'true';
                    btn.addEventListener('click', async (e) => {
                        e.stopPropagation();
                        const kepid = e.currentTarget.closest('[data-record-id]')?.dataset.recordId || e.currentTarget.dataset.kepid;
                        if (typeof window.viewPlanet3D === 'function') await window.viewPlanet3D(kepid);
                    });
                });

                this.initializeAIDescriptions(pageData);
                this.updatePaginationControls();
                this.scrollResultsIntoView();
            }
        };

        if (useRaf) {
            window.requestAnimationFrame(renderBatch);
        } else {
            renderBatch();
        }
    }

    setupLazyLoading() {
        try {
            const hasWindow = typeof window !== 'undefined';
            const supportsObserver = hasWindow && 'IntersectionObserver' in window;
            if (!supportsObserver) {
                return;
            }

            const cards = document.querySelectorAll('.planet-card[data-lazy-load="true"]');
            if (!cards || cards.length === 0) {
                return;
            }

            const observer = new IntersectionObserver((entries, obs) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        const card = entry.target;
                        // Avoid layout-affecting transforms/opacity shifts for CLS safety
                        card.style.opacity = '1';
                        card.style.transform = 'none';
                        card.style.transition = 'none';
                        obs.unobserve(card);
                    }
                });
            }, {
                root: null,
                rootMargin: '0px',
                threshold: 0.05
            });

            cards.forEach((card, index) => {
                card.style.willChange = 'transform, opacity';
                if (index > 8) {
                    card.style.opacity = '0';
                    card.style.transform = 'translateY(8px)';
                }
                observer.observe(card);
            });
        } catch (error) {
            console.warn('Failed to setup lazy loading for planet cards:', error);
        }
    }

    renderExportTools(pageData) {
        try {
            const exportContainer = document.getElementById('results-export-container');
            if (!exportContainer) {
                return;
            }

            if (!Array.isArray(pageData) || pageData.length === 0) {
                exportContainer.innerHTML = '';
                return;
            }

            if (window.planetDiscoveryExport && typeof window.planetDiscoveryExport.renderExport === 'function') {
                const discoveries = pageData.map((planet) => ({
                    name: planet.kepler_name || planet.kepoi_name || '',
                    planetName: planet.kepler_name || planet.kepoi_name || '',
                    kepid: planet.kepid,
                    planetId: planet.kepid,
                    discoveryDate: planet.disc_year || '',
                    timestamp: planet.disc_year || '',
                    status: planet.status || 'Unknown',
                    radius: planet.radius,
                    temperature: null
                }));
                window.planetDiscoveryExport.renderExport('results-export-container', discoveries);
            } else {
                exportContainer.innerHTML = `
                    <div style="margin-top: 1rem; font-size: 0.85rem; opacity: 0.8; text-align: center;">
                        Export tools are temporarily unavailable.
                    </div>
                `;
            }
        } catch (error) {
            console.warn('Failed to render export tools for database results:', error);
        }
    }

    initializeAIDescriptions(pageData) {
        try {
            if (!window.aiPlanetDescriptions) {
                return;
            }

            // Handle both factory function and singleton instance
            let helper = window.aiPlanetDescriptions;
            if (typeof window.aiPlanetDescriptions === 'function') {
                helper = window.aiPlanetDescriptions();
            }

            if (!helper || typeof helper.renderDescription !== 'function') {
                return;
            }

            if (!Array.isArray(pageData) || pageData.length === 0) {
                return;
            }

            pageData.forEach((planet) => {
                if (!planet || (!planet.kepid && !planet.kepoi_name)) {
                    return;
                }
                const id = planet.kepid || planet.kepoi_name;
                const descContainer = document.querySelector(`.planet-card[data-kepid="${id}"] .ai-description-container`);
                if (descContainer) {
                    helper.renderDescription(descContainer, planet);
                }
            });
        } catch (error) {
            console.warn('Failed to initialize AI planet descriptions on database page:', error);
        }
    }

    scrollResultsIntoView() {
        if (!this.scrollResultsAfterInteraction) {
            return;
        }
        this.scrollResultsAfterInteraction = false;
        try {
            const container = document.getElementById('results-container');
            if (!container) {
                return;
            }

            const supportsMatchMedia = typeof window !== 'undefined' && window && typeof window.matchMedia === 'function';
            const prefersReducedMotion = supportsMatchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const isEdge = typeof navigator !== 'undefined' && navigator && /Edg\//.test(navigator.userAgent || '');
            const useSmooth = !prefersReducedMotion && !isEdge;

            if (typeof container.scrollIntoView === 'function') {
                if (useSmooth) {
                    container.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } else {
                    container.scrollIntoView({ block: 'start' });
                }
            } else if (typeof window !== 'undefined') {
                const rect = container.getBoundingClientRect();
                const offset = window.pageYOffset || document.documentElement.scrollTop || 0;
                window.scrollTo(0, rect.top + offset - 80);
            }
        } catch (error) {
            console.warn('Failed to scroll results into view:', error);
        }
    }

    /**
     * Create pagination controls
     * 
     * Note: Container is created in renderPage().
     * This method is a placeholder for consistency.
     * 
     * @private
     * @returns {void}
     */
    createPaginationControls() {
        // Container is created in renderPage
    }

    /**
     * Update pagination controls
     * 
     * Creates pagination buttons with smart ellipsis handling.
     * Shows page numbers around current page and handles navigation.
     * 
     * @private
     * @returns {void}
     */
    updatePaginationControls() {
        const container = document.getElementById('pagination-container');
        if (!container) return;

        const totalPages = Math.ceil(this.filteredData.length / this.itemsPerPage);
        const returnToPager = document.getElementById('catalogue-return-to-pager');
        let nav = container.querySelector('.catalogue-pagination');
        const previousFocus = document.activeElement;
        const focusedPager = Boolean(nav?.contains(previousFocus));
        if (totalPages <= 1) {
            if (nav) nav.hidden = true;
            if (returnToPager) returnToPager.hidden = true;
            if (focusedPager || previousFocus === returnToPager) {
                document.getElementById('planet-search')?.focus({ preventScroll: true });
            }
            return;
        }

        if (!nav) {
            container.innerHTML = `
                <nav class="catalogue-pagination" aria-label="Catalogue result pages">
                    <div class="catalogue-page-numbers" role="group" aria-label="Page numbers"></div>
                    <div class="catalogue-page-steps">
                        <button id="prev-page" class="pagination-button" type="button" data-page-step="-1" data-ita-charge data-catalogue-page-charge>
                            <span aria-hidden="true">←</span> Previous
                        </button>
                        <button id="next-page" class="pagination-button" type="button" data-page-step="1" data-ita-charge data-catalogue-page-charge>
                            Next <span aria-hidden="true">→</span>
                        </button>
                    </div>
                    <p class="catalogue-page-status" role="status" aria-atomic="true"></p>
                </nav>`;
            nav = container.firstElementChild;
            nav.addEventListener('click', event => {
                const button = event.target.closest('button[data-page], button[data-page-step]');
                if (!button || !nav.contains(button) || button.disabled) return;
                const max = Math.ceil(this.filteredData.length / this.itemsPerPage);
                const next = button.hasAttribute('data-page')
                    ? Number(button.dataset.page) : this.currentPage + Number(button.dataset.pageStep);
                if (!Number.isInteger(next) || next < 1 || next > max || next === this.currentPage) return;
                this.currentPage = next;
                this.scrollResultsAfterInteraction = false;
                this.updateURLFromState();
                this.updatePaginationControls();
                this.renderPage();
            });
            returnToPager?.addEventListener('click', () => {
                if (nav.hidden) return;
                nav.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
                nav.scrollIntoView({ block: 'start', behavior: 'instant' });
            });
        }
        nav.hidden = false;
        if (returnToPager) returnToPager.hidden = false;
        nav.querySelector('#prev-page').disabled = this.currentPage === 1;
        nav.querySelector('#next-page').disabled = this.currentPage === totalPages;

        const wanted = [];
        if (totalPages <= 7) {
            for (let number = 1; number <= totalPages; number++) wanted.push(number);
        } else {
            // Reserve the same five button tracks and two small gaps on every page.
            const firstInterior = Math.min(totalPages - 3, Math.max(2, this.currentPage - 1));
            wanted.push(1, 'start-gap', firstInterior, firstInterior + 1, firstInterior + 2, 'end-gap', totalPages);
        }

        const numbers = nav.querySelector('.catalogue-page-numbers');
        const nodes = new Map([...numbers.children].map(node => [node.dataset.pageItem, node]));
        const keep = new Set(wanted.map(String));
        for (const [key, node] of nodes) if (!keep.has(key)) node.remove();
        let cursor = numbers.firstElementChild;
        for (const item of wanted) {
            const key = String(item);
            let node = nodes.get(key);
            if (!node) {
                if (typeof item === 'number') {
                    node = document.createElement('button');
                    node.type = 'button';
                    node.className = 'page-button';
                    node.dataset.page = key;
                    node.setAttribute('aria-label', `Page ${key}`);
                    node.setAttribute('data-ita-charge', '');
                    node.setAttribute('data-catalogue-page-charge', '');
                    node.textContent = key;
                } else {
                    node = document.createElement('span');
                    node.className = 'catalogue-page-gap';
                    node.setAttribute('aria-hidden', 'true');
                    node.textContent = '…';
                }
                node.dataset.pageItem = key;
            }
            if (item === this.currentPage) node.setAttribute('aria-current', 'page');
            else node.removeAttribute('aria-current');
            if (item === 'start-gap' || item === 'end-gap') {
                const omitted = item === 'start-gap' ? wanted[2] > 2 : wanted[4] < totalPages - 1;
                node.dataset.omitted = String(omitted);
            }
            if (node !== cursor) numbers.insertBefore(node, cursor);
            cursor = node.nextElementSibling;
        }

        const start = (this.currentPage - 1) * this.itemsPerPage + 1;
        const end = Math.min(this.currentPage * this.itemsPerPage, this.filteredData.length);
        const message = `Page ${this.currentPage} of ${totalPages}. Showing ${start}–${end} of ${this.filteredData.length} planets.`;
        const status = nav.querySelector('.catalogue-page-status');
        if (status.textContent !== message) status.textContent = message;
        if (focusedPager && (!previousFocus.isConnected || previousFocus.disabled || document.activeElement !== previousFocus)) {
            nav.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
        }
    }

    /**
     * Generate pseudo-random number from seed
     * 
     * Creates deterministic "random" values based on kepid seed.
     * Used for consistent planet property estimation.
     * 
     * @private
     * @param {number} seed - Seed value (typically kepid)
     * @returns {number} Pseudo-random number between 0 and 1
     */
    _pseudoRandom(seed) {
        const x = Math.sin(seed) * 10000;
        return x - Math.floor(x);
    }

    /**
     * Estimate planet radius based on kepid and score
     * 
     * Uses deterministic pseudo-random generation for consistency.
     * Returns actual radius if available, otherwise estimates.
     * 
     * @private
     * @param {Object} planet - Planet object with kepid and score
     * @returns {number} Estimated radius in Earth radii (0.5-4.5)
     */
    estimateRadius(planet) {
        if (planet.radius && !isNaN(planet.radius)) return planet.radius;
        const seed = planet.kepid || 1;
        const rand = this._pseudoRandom(seed);
        const score = planet.score || 0.5;
        return 0.5 + rand * (score * 4); // 0.5-4.5 Earth radii
    }

    /**
     * Estimate planet mass based on kepid and score
     * 
     * Uses deterministic pseudo-random generation for consistency.
     * Returns actual mass if available, otherwise estimates.
     * 
     * @private
     * @param {Object} planet - Planet object with kepid and score
     * @returns {number} Estimated mass in Earth masses (0.3-10.3)
     */
    estimateMass(planet) {
        if (planet.mass && !isNaN(planet.mass)) return planet.mass;
        const seed = (planet.kepid || 1) + 1;
        const rand = this._pseudoRandom(seed);
        const score = planet.score || 0.5;
        return 0.3 + rand * (score * 10); // 0.3-10.3 Earth masses
    }

    /**
     * Estimate planet distance based on kepid
     * 
     * Uses deterministic pseudo-random generation for consistency.
     * 
     * @private
     * @param {string|number} kepid - Planet's Kepler ID
     * @returns {number} Estimated distance in light-years (100-2100)
     */
    estimateDistance(kepid) {
        const seed = (kepid || 1) + 2;
        const rand = this._pseudoRandom(seed);
        return 100 + (rand * 2000); // 100-2100 light-years
    }

    /**
     * Estimate discovery year based on kepid
     * 
     * Uses deterministic pseudo-random generation for consistency.
     * Returns actual year if available, otherwise estimates.
     * 
     * @private
     * @param {Object} planet - Planet object with kepid
     * @returns {number} Discovery year (2009-2018)
     */
    estimateDiscoveryYear(planet) {
        if (planet.disc_year) return planet.disc_year;
        const seed = (planet.kepid || 1) + 3;
        const rand = this._pseudoRandom(seed);
        return 2009 + Math.floor(rand * 9); // 2009-2018
    }

    /**
     * Classify planet type based on radius
     * 
     * @private
     * @param {number} radius - Planet radius in Earth radii
     * @returns {string} Planet type: 'Earth-like', 'Super-Earth', 'Mini-Neptune', or 'Gas Giant'
     */
    classifyPlanet(radius) {
        if (radius < 1.25) return 'Earth-like';
        if (radius < 2.0) return 'Super-Earth';
        if (radius < 6.0) return 'Mini-Neptune';
        return 'Gas Giant';
    }

    /**
     * Get emoji icon for planet type
     * 
     * @private
     * @param {string} type - Planet type
     * @returns {string} Emoji icon for the planet type
     */
    getPlanetIcon(type) {
        const icons = {
            'Earth-like': '🌍',
            'Super-Earth': '🌎',
            'Mini-Neptune': '🔵',
            'Gas Giant': '🪐'
        };
        return icons[type] || '🌐';
    }

    /**
     * Generate sample data for fallback/testing
     * 
     * Creates sample planet data when real database is unavailable.
     * 
     * @private
     * @param {number} count - Number of sample planets to generate
     * @returns {Array<Object>} Array of sample planet objects
     */
    generateSampleData(count) {
        // Fallback sample data generator
        return Array.from({ length: count }, (_, i) => ({
            kepid: 10000000 + i,
            kepoi_name: `K${String(i + 1).padStart(5, '0')}.01`,
            kepler_name: i < 30 ? `Kepler-${i + 1} b` : null,
            status: i < 40 ? 'CONFIRMED' : 'CANDIDATE',
            score: 0.5 + Math.random() * 0.5,
            radius: 0.5 + Math.random() * 4,
            mass: 0.3 + Math.random() * 10,
            distance: 100 + Math.random() * 2000,
            disc_year: 2009 + Math.floor(Math.random() * 10),
            type: this.classifyPlanet(0.5 + Math.random() * 4),
            availability: 'available' // All planets start as available
        }));
    }
}

// Global function for claim button
// Claim planet function with login check
async function claimPlanet(kepid) {
    // Prevent race conditions: check if already claiming
    if (window.databaseInstance && window.databaseInstance.isClaiming) {
        console.log('⏳ Already processing a claim, please wait...');
        return;
    }

    // Set claiming flag to prevent double-clicks
    if (window.databaseInstance) {
        window.databaseInstance.isClaiming = true;
    }

    try {
        // Check if user is logged in
        if (typeof authManager === 'undefined' || !authManager.isAuthenticated()) {
            // Store the kepid for after login
            sessionStorage.setItem('pendingClaim', kepid);

            // Show login modal if available
            if (typeof showModal === 'function') {
                // Check if modal exists
                const loginModal = document.getElementById('login-modal');
                if (loginModal) {
                    showModal('login-modal');
                    if (window.databaseInstance) {
                        window.databaseInstance.isClaiming = false;
                    }
                    return;
                }
            }

            // If modal not available, show confirm and redirect
            if (confirm('🚀 You need to be logged in to claim exoplanets!\n\nWould you like to login now?')) {
                // Redirect to members page for login
                window.location.href = 'members.html?redirect=database&claim=' + kepid;
            } else {
                sessionStorage.removeItem('pendingClaim');
            }
            
            if (window.databaseInstance) {
                window.databaseInstance.isClaiming = false;
            }
            return;
        }

        await claimPlanetLocal(kepid);
    } catch (e) {
        console.error('Unexpected error in claimPlanet:', e);
        if (window.databaseInstance) {
            window.databaseInstance.isClaiming = false;
        }
    }
}

// Save a non-legal teaching claim in this browser only.
async function claimPlanetLocal(kepid) {
    console.info('Saving browser-local teaching claim:', kepid);

    try {
        // Normalize kepid to number for comparison (do this first)
        const searchKepid = typeof kepid === 'string' ? parseInt(kepid, 10) : Number(kepid);
        console.log('🔍 Searching for planet with kepid:', searchKepid, '(original:', kepid, ', type:', typeof kepid, ')');

        // Get current user
        const user = authManager.getCurrentUser();
        if (!user) {
            console.error('❌ No user found');
            if (window.databaseInstance) {
                window.databaseInstance.showErrorNotification(
                    'Login Required',
                    'You must be logged in to claim planets. Please log in and try again.',
                    'Go to Login',
                    () => window.location.href = 'index.html#login'
                );
            } else {
                alert('❌ You must be logged in to claim planets.');
            }
            return;
        }
        console.log('✅ User found:', user.email || user.username);

        // Check this profile's browser-local records.
        console.log('🔍 Checking if planet already claimed...');
        const existingClaim = await checkIfPlanetClaimed(kepid, user);
        if (existingClaim) {
            console.log('⚠️ Planet already claimed by this user');
            if (window.databaseInstance) {
                window.databaseInstance.showSuccessNotification(
                    'Already Claimed',
                    'You have already claimed this planet! View it in your dashboard.',
                    'View Dashboard',
                    () => window.location.href = 'dashboard.html'
                );
            } else {
                alert('✅ You have already claimed this planet!');
            }
            updatePlanetAvailability(kepid, 'claimed');
            return;
        }
        console.log('✅ Planet not yet claimed, proceeding...');

        // Find planet data - try multiple sources
        let planetData = null;
        const dbInstance = window.databaseInstance;

        // Try allData first
        if (dbInstance && dbInstance.allData) {
            console.log('📊 Searching in allData (length:', dbInstance.allData.length, ')');
            planetData = dbInstance.allData.find((p) => {
                // Use normalized comparison helper
                return dbInstance.compareKepid(p.kepid, searchKepid);
            });
            if (planetData) {
                console.log('✅ Found planet in allData:', planetData);
            }
        }

        // Try filteredData if not found
        if (!planetData && dbInstance && dbInstance.filteredData) {
            console.log('📊 Searching in filteredData (length:', dbInstance.filteredData.length, ')');
            planetData = dbInstance.filteredData.find((p) => {
                const planetKepid = typeof p.kepid === 'string' ? parseInt(p.kepid, 10) : Number(p.kepid);
                const matches = planetKepid === searchKepid;
                if (matches) {
                    console.log('✅ Found planet in filteredData:', p);
                }
                return matches;
            });
        }

        // Try searching using normalized comparison (handles type mismatches)
        if (!planetData && dbInstance && dbInstance.allData) {
            planetData = dbInstance.allData.find((p) => {
                return dbInstance.compareKepid(p.kepid, kepid);
            });
            if (planetData) {
                console.log('✅ Found planet by string comparison:', planetData);
            }
        }

        // If still not found, try to get from the clicked button's data attributes
        if (!planetData) {
            const claimButton = document.querySelector(`[data-kepid="${kepid}"]`);
            if (claimButton) {
                const planetCard = claimButton.closest('.planet-card');
                if (planetCard) {
                    // Try to extract planet data from the card's data attributes or text
                    const nameElement = planetCard.querySelector('.planet-name') || planetCard.querySelector('h3');
                    const planetName = nameElement ? nameElement.textContent : `Kepler-${kepid}`;
                    const typeElement = planetCard.querySelector('.planet-type');
                    const planetType = typeElement ? typeElement.textContent : 'Unknown';
                    const radiusElement = planetCard.querySelector('.planet-radius');
                    const planetRadius = radiusElement ? radiusElement.textContent : 'Unknown';

                    // Create minimal planet data from available info
                    planetData = {
                        kepid: typeof kepid === 'string' ? parseInt(kepid, 10) : kepid,
                        kepler_name: planetName.includes('Kepler') ? planetName : null,
                        kepoi_name: planetName.includes('K') && planetName.includes('.') ? planetName : null,
                        type: planetType,
                        radius: parseFloat(planetRadius) || 1.0,
                        mass: 1.0,
                        distance: 1000,
                        status: 'CONFIRMED'
                    };
                    console.log('⚠️ Planet data not in database, using extracted data:', planetData);
                }
            }
        }

        if (!planetData) {
            // Get sample kepids for debugging
            let sampleKepids = [];
            if (dbInstance && Array.isArray(dbInstance.allData)) {
                sampleKepids = dbInstance.allData.slice(0, 10).map((p) => {
                    return {
                        kepid: p.kepid,
                        type: typeof p.kepid,
                        kepler_name: p.kepler_name || p.kepoi_name
                    };
                });
            }

            console.warn('⚠️ Planet not found in database, creating fallback data:', {
                searchKepid: searchKepid,
                originalKepid: kepid,
                kepidType: typeof kepid,
                allDataLength: dbInstance && dbInstance.allData ? dbInstance.allData.length : 0,
                filteredDataLength: dbInstance && dbInstance.filteredData ? dbInstance.filteredData.length : 0,
                databaseInstanceExists: !!dbInstance,
                sampleKepids: sampleKepids
            });

            // Always create a minimal claim if we have the kepid - don't fail!
            console.log('📝 Creating claim with minimal data since planet not in database');
            planetData = {
                kepid: searchKepid,
                kepler_name: null,
                kepoi_name: `KOI-${searchKepid}`,
                type: 'Unknown',
                radius: 1.0,
                mass: 1.0,
                distance: 1000,
                status: 'CONFIRMED'
            };
            console.log('✅ Using fallback planet data:', planetData);
        }

        // Create new claim
        const newClaim = {
            id: `claim-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            userId: user.id,
            username: user.username || (user.email ? user.email.split('@')[0] : ''),
            email: user.email,
            kepid: kepid,
            planet: {
                kepler_name: planetData.kepler_name,
                kepoi_name: planetData.kepoi_name,
                type: planetData.type,
                radius: planetData.radius,
                mass: planetData.mass,
                distance: planetData.distance,
                status: planetData.status
            },
            status: 'active',
            claimedAt: new Date().toISOString(),
            certificate: {
                number: `CERT-${Date.now()}`,
                issued: new Date().toISOString()
            }
        };

        // Preserve the legacy key for existing installations and the canonical key
        // used by the refreshed dashboard/analytics pages.
        const existingClaims = JSON.parse(localStorage.getItem('user_claims') || '[]');
        existingClaims.push(newClaim);
        localStorage.setItem('user_claims', JSON.stringify(existingClaims));
        const canonicalClaims = JSON.parse(localStorage.getItem('planet-claims') || '[]');
        canonicalClaims.push({ ...newClaim, planetName: newClaim.planet.kepler_name || newClaim.planet.kepoi_name });
        localStorage.setItem('planet-claims', JSON.stringify(canonicalClaims));

        // Present the record honestly: it is a browser-local learning marker and
        // carries no ownership, financial, blockchain, or certificate authority.
        if (window.databaseInstance && window.databaseInstance.showSuccessNotification) {
            window.databaseInstance.showSuccessNotification(
                'Local teaching claim saved',
                `Planet: ${planetData.kepler_name || planetData.kepoi_name || `Kepler-${kepid}`}\n\nThis record remains in this browser and is not legal ownership.`,
                'View Dashboard',
                () => { window.location.href = 'dashboard.html'; }
            );
        } else {
            alert(`Local teaching claim saved for ${planetData.kepler_name || planetData.kepoi_name || `Kepler-${kepid}`}. This is not legal ownership.`);
        }

        // Update the planet card to show as claimed
        updatePlanetAvailability(kepid, 'claimed');

        // Update database instance
        if (window.databaseInstance) {
            const planet = window.databaseInstance.allData.find(p => window.databaseInstance.compareKepid(p.kepid, kepid));
            if (planet) {
                planet.availability = 'claimed';
            }
        }

        // Refresh the page to update UI
        setTimeout(() => {
            location.reload();
        }, 1000);

    } catch (error) {
        console.error('✗ Error claiming planet locally:', error);
        alert('❌ Error claiming planet. Please try again later.');
    }
}

// Check if this profile already has a browser-local teaching claim.
async function checkIfPlanetClaimed(kepid, user) {
    const existingClaims = [
        ...JSON.parse(localStorage.getItem('user_claims') || '[]'),
        ...JSON.parse(localStorage.getItem('planet-claims') || '[]')
    ];
    const existingClaim = existingClaims.find(c => {
        if (String(c.kepid) !== String(kepid)) return false;
        const matchesUserId = c.userId && user.id && c.userId === user.id;
        const matchesUsername = c.username && user.username && c.username.toLowerCase() === user.username.toLowerCase();
        const matchesEmail = c.email && user.email && c.email.toLowerCase() === user.email.toLowerCase();
        return matchesUserId || matchesUsername || matchesEmail;
    });

    return existingClaim || null;
}

// Save claim to localStorage as backup
function saveClaimToLocalStorage(kepid, planetData) {
    try {
        const user = authManager.getCurrentUser();
        if (!user) return;

        const existingClaims = JSON.parse(localStorage.getItem('user_claims') || '[]');
        const existingClaim = existingClaims.find(c => c.kepid === kepid && c.userId === user.id);

        if (!existingClaim) {
            const newClaim = {
                id: `claim-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                userId: user.id,
                username: user.username || (user.email ? user.email.split('@')[0] : ''),
                kepid: kepid,
                planet: planetData,
                status: 'active',
                claimedAt: new Date().toISOString()
            };

            existingClaims.push(newClaim);
            localStorage.setItem('user_claims', JSON.stringify(existingClaims));
            console.log('💾 Claim saved to localStorage as backup');
        }
    } catch (error) {
        console.error('Error saving claim to localStorage:', error);
    }
}

// Update planet availability in UI
function updatePlanetAvailability(kepid, status) {
    const planetCard = document.querySelector(`[data-kepid="${kepid}"]`);
    if (planetCard) {
        const claimBtn = planetCard.querySelector('.claim-button');
        if (claimBtn) {
            if (status === 'claimed') {
                claimBtn.textContent = '🔒 Already Claimed';
                claimBtn.disabled = true;
                claimBtn.style.background = 'rgba(239, 68, 68, 0.2)';
                claimBtn.style.borderColor = 'rgba(239, 68, 68, 0.5)';
            }
        }
    }
}

// Paint the page shell first, then stream the checked-in JSONL catalogue once.
(function () {
    const initDatabase = () => {
        if (window.databaseInstance) return;
        const instance = new OptimizedDatabase();
        window.databaseInstance = instance;
        window.optimizedDatabase = instance;
    };
    const schedule = () => requestAnimationFrame(() => requestAnimationFrame(initDatabase));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule, { once: true });
    else schedule();
})();

// Start initialization when DOM is ready
// Initializer removed - handled by global wrapper at end of file

// Add pulse animation style
if (!document.querySelector('#pulse-style')) {
    const style = document.createElement('style');
    style.id = 'pulse-style';
    style.textContent = `
        @keyframes pulse {
            0%, 100% { transform: scale(1); opacity: 1; }
            50% { transform: scale(1.1); opacity: 0.8; }
        }
    `;
    document.head.appendChild(style);
}

// Make claimPlanet explicitly global for onclick handlers
window.claimPlanet = claimPlanet;

// View planet in 3D. The renderer is deliberately loaded only after a user asks
// for it so the 9,564-row catalogue remains the sole heavy initial workload.
let database3DOpenRequest = 0;
async function viewPlanet3D(kepid, returnFocusElement = document.activeElement) {
    const catalogueObject = window.databaseInstance?.findPlanet(kepid);
    if (catalogueObject?.observatory && !catalogueObject.engine_id) {
        return window.ObservatoryCatalogue.showDetails(catalogueObject);
    }

    let planet = null;
    if (window.databaseInstance && window.databaseInstance.allData) {
        planet = window.databaseInstance.findPlanet(kepid);
    }
    if (!planet) {
        alert('Planet not found');
        return false;
    }

    const request = ++database3DOpenRequest;
    const dialog = document.createElement('dialog');
    dialog.id = 'database-3d-loading-dialog';
    dialog.setAttribute('aria-labelledby', 'database-3d-loading-title');
    dialog.style.cssText = 'max-width:min(520px,calc(100vw - 32px));padding:24px;border:1px solid #67e8f9;border-radius:16px;background:#071421;color:#e9faff;line-height:1.6;';
    const heading = document.createElement('h2');
    heading.id = 'database-3d-loading-title';
    heading.textContent = `Opening ${planet.kepler_name || planet.kepoi_name}`;
    const status = document.createElement('p');
    status.id = 'database-3d-loading-status';
    status.setAttribute('role', 'status');
    status.textContent = 'Preparing the 3D viewer…';
    const retry = document.createElement('button');
    retry.type = 'button'; retry.textContent = 'Retry 3D viewer'; retry.hidden = true;
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = 'Close';
    let handedOff = false;
    const dismiss = () => { handedOff = true; dialog.close(); dialog.remove(); };
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
        if (!handedOff && request === database3DOpenRequest) database3DOpenRequest += 1;
        dialog.remove();
    });
    retry.addEventListener('click', () => { dismiss(); window.viewPlanet3D(kepid, returnFocusElement); });
    dialog.append(heading, status, retry, close);
    document.body.append(dialog);
    dialog.showModal();
    const progress = event => {
        if (request !== database3DOpenRequest || !dialog.open || event.detail?.state !== 'loading') return;
        const asset = String(event.detail.asset || '');
        const name = asset.startsWith('three') ? '3D engine' : asset.startsWith('OrbitControls') ? 'orbit controls' : 'planet viewer';
        status.textContent = `Loading ${name}…`;
    };
    document.addEventListener('ita:database-3d-progress', progress);

    try {
        if (typeof window.ensureDatabase3D !== 'function') {
            throw new Error('The database 3D loader is unavailable.');
        }

        const Viewer = await window.ensureDatabase3D();
        if (request !== database3DOpenRequest || !dialog.open) return false;
        if (!window.planet3DViewer ||
            (typeof window.planet3DViewer.showPlanet !== 'function' &&
                typeof window.planet3DViewer.visualizePlanet !== 'function')) {
            window.planet3DViewer = new Viewer();
        }

        if (typeof window.planet3DViewer.showPlanet === 'function') {
            window.planet3DViewer.showPlanet(planet);
        } else if (typeof window.planet3DViewer.visualizePlanet === 'function') {
            window.planet3DViewer.visualizePlanet(planet);
        } else {
            throw new Error('The database 3D viewer did not expose a render method.');
        }
        window.planet3DViewer.returnFocusElement = returnFocusElement;
        dismiss();
        document.getElementById('close-3d-btn')?.focus({ preventScroll: true });
        return true;
    } catch (error) {
        if (request !== database3DOpenRequest) return false;
        document.getElementById('planet-3d-modal')?.remove();
        if (!dialog.isConnected) {
            handedOff = false;
            document.body.append(dialog);
            dialog.showModal();
        }
        status.dataset.state = 'error';
        status.setAttribute('role', 'alert');
        status.textContent = `The 3D viewer could not open: ${error.message}. You can retry or close this panel.`;
        retry.hidden = false;
        retry.focus();
        return false;
    } finally {
        document.removeEventListener('ita:database-3d-progress', progress);
    }
}

// Analyze planet habitability
function analyzeHabitability(kepid) {
    let planet = null;
    if (window.databaseInstance && window.databaseInstance.allData) {
        planet = window.databaseInstance.findPlanet(kepid);
    }
    if (!planet) {
        alert('Planet not found');
        return;
    }

    if (window.habitabilityAnalysis && window.habitabilityAnalysis.displayAnalysis) {
        // Create modal for habitability analysis
        const modal = document.createElement('div');
        modal.id = 'habitability-modal';
        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.95);
            z-index: 10001;
            overflow-y: auto;
        `;

        modal.innerHTML = `
            <div style="padding: 2rem; max-width: 1400px; margin: 0 auto;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem;">
                    <h1 style="color: #ba944f; font-family: 'Cormorant Garamond', serif; margin: 0;">Habitability Analysis</h1>
                    <button id="close-habitability-modal" style="background: transparent; border: none; color: #ba944f; font-size: 2rem; cursor: pointer;">×</button>
                </div>
                <div id="habitability-analysis-container"></div>
            </div>
        `;

        document.body.appendChild(modal);

        window.habitabilityAnalysis.displayAnalysis('habitability-analysis-container', planet);

        document.getElementById('close-habitability-modal').addEventListener('click', () => {
            modal.remove();
        });
    } else {
        alert('Habitability analysis not available');
    }
}

// Global helper functions for new features
function showPlanetRarity(planetData) {
    if (window.planetRarityCalculator) {
        const modal = document.createElement('div');
        modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.95); z-index: 10001; display: flex; align-items: center; justify-content: center; overflow-y: auto;';
        modal.innerHTML = `
            <div style="padding: 2rem; max-width: 800px; margin: 0 auto;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem;">
                    <h1 style="color: #ba944f; margin: 0;">Planet Rarity</h1>
                    <button onclick="this.closest('div[style*=\\'position: fixed\\']').remove()" style="background: transparent; border: none; color: #ba944f; font-size: 2rem; cursor: pointer;">×</button>
                </div>
                <div id="rarity-display-container"></div>
            </div>
        `;
        document.body.appendChild(modal);
        window.planetRarityCalculator.renderRarity('rarity-display-container', planetData);
    }
}

function toggleWishlist(kepid, planetData) {
    if (window.planetWishlistSystem) {
        const added = window.planetWishlistSystem.addToWishlist(planetData);
        if (added) {
            alert('Added to wishlist!');
        } else {
            alert('Already in wishlist!');
        }
    }
}

function toggleBookmark(kepid, planetData) {
    if (window.planetBookmarkSystem) {
        if (window.planetBookmarkSystem.isBookmarked(kepid)) {
            window.planetBookmarkSystem.removeBookmark(kepid);
            alert('Removed from bookmarks');
        } else {
            window.planetBookmarkSystem.addBookmark(planetData);
            alert('Bookmarked!');
        }
    }
}

function sharePlanet(planetData) {
    if (window.planetSocialSharing) {
        window.planetSocialSharing.sharePlanet(planetData, 'web');
    }
}

function addToComparison(kepid, planetData) {
    if (window.planetComparisonMatrix) {
        const added = window.planetComparisonMatrix.addPlanet(planetData);
        if (added) {
            alert('Added to comparison!');
            // Show comparison if we have 2+ planets
            if (window.planetComparisonMatrix.selectedPlanets.length >= 2) {
                const container = document.getElementById('comparison-tool-container');
                if (container) {
                    window.planetComparisonMatrix.renderMatrix('comparison-tool-container');
                }
            }
        } else {
            alert('Comparison full (max 5 planets) or already added');
        }
    }
}

const legacyDetailOpeners = new WeakMap();

function showPlanetDetails(kepid) {
    const catalogueObject = window.databaseInstance?.findPlanet(kepid);
    if (catalogueObject?.observatory) return window.ObservatoryCatalogue.showDetails(catalogueObject);

    try {
        const db = window.databaseInstance;
        if (!db || !Array.isArray(db.allData)) {
            alert('Planet data not available yet. Please try again in a moment.');
            return;
        }

        const targetId = kepid;
        const planet = db.findPlanet(targetId);
        if (!planet) {
            alert('Planet not found in database.');
            return;
        }

        db.selectedPlanetKepid = db.recordKey(planet);
        if (typeof db.updateURLFromState === 'function') {
            db.updateURLFromState();
        }

        // Track in User History
        if (window.userHistory) {
            window.userHistory.addVisit(planet);
        }

        const existing = document.getElementById('planet-details-modal');
        const opener = (existing && legacyDetailOpeners.get(existing)) || document.activeElement;
        if (existing) {
            existing.close();
            existing.remove();
        }

        const modal = document.createElement('dialog');
        modal.id = 'planet-details-modal';
        modal.setAttribute('aria-labelledby', 'ita-legacy-details-title');
        legacyDetailOpeners.set(modal, opener);
        const snapshotCheck = db.hasLaterDispositionCheck(planet);

        const status = planet.status || '';
        const statusUpper = status.toUpperCase();
        let displayStatus = status;
        if (statusUpper.includes('CONFIRMED') || status === 'Confirmed Planet') {
            displayStatus = 'CONFIRMED';
        } else if (statusUpper.includes('CANDIDATE') || status === 'CANDIDATE') {
            displayStatus = 'CANDIDATE';
        } else if (statusUpper.includes('FALSE')) {
            displayStatus = 'FALSE POSITIVE';
        }

        const type = planet.type || 'Unknown';
        const radius = typeof planet.radius === 'number' && !isNaN(planet.radius) ? planet.radius.toFixed(2) : 'N/A';
        const mass = typeof planet.mass === 'number' && !isNaN(planet.mass) ? planet.mass.toFixed(2) : 'N/A';
        const distance = typeof planet.distance === 'number' && !isNaN(planet.distance) ? planet.distance.toFixed(0) : 'N/A';
        const year = planet.disc_year || 'Unknown';
        const score = typeof planet.score === 'number' && !isNaN(planet.score) ? Math.round(planet.score * 100) : null;
        const availability = planet.availability || null;
        let availabilityLabel = 'Unknown';
        if (availability === 'available') {
            availabilityLabel = 'Available';
        } else if (availability === 'claimed') {
            availabilityLabel = 'Claimed';
        }

        const name = planet.kepler_name || planet.kepoi_name || `KOI-${planet.kepid}`;

        modal.innerHTML = `
            <div>
                <div class="ita-legacy-details-head">
                    <h2 id="ita-legacy-details-title">${name}</h2>
                    <button type="button" class="ita-legacy-details-close" autofocus>Close</button>
                </div>
                <div class="ita-legacy-details-identity">
                    <p class="ita-legacy-evidence-status">${snapshotCheck ? 'Confirmed in snapshot' : displayStatus || 'UNKNOWN'}</p>
                    <p>KEPID: ${planet.kepid || 'Unknown'}${planet.kepoi_name ? ` · KOI: ${planet.kepoi_name}` : ''}</p>
                    <p>Data source: NASA Exoplanet Archive
                        ${name ? `<a href="https://exoplanetarchive.ipac.caltech.edu/cgi-bin/DisplayOverview/nph-DisplayOverview?objname=${encodeURIComponent(name)}&type=PLANET" target="_blank" rel="noopener" style="color: #93c5fd; text-decoration: underline; margin-left: 0.25rem;">Open overview ↗</a>` : ''}
                    </p>
                </div>

                <div class="ita-legacy-details-grid">
                    <div>
                        <h3 style="color: #ba944f; margin-bottom: 0.75rem; font-size: 1.2rem;">Key stats</h3>
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.9rem; font-size: 0.95rem;">
                            <div style="padding: 0.9rem; border-radius: 0.75rem; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.4);">
                                <div style="opacity: 0.6;">Type</div>
                                <div style="color: #e5e7eb; font-weight: 600;">${type}</div>
                            </div>
                            <div style="padding: 0.9rem; border-radius: 0.75rem; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.4);">
                                <div style="opacity: 0.6;">Radius (Earth)</div>
                                <div style="color: #e5e7eb; font-weight: 600;">${radius}</div>
                            </div>
                            <div style="padding: 0.9rem; border-radius: 0.75rem; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.4);">
                                <div style="opacity: 0.6;">Mass (Earth)</div>
                                <div style="color: #e5e7eb; font-weight: 600;">${mass}</div>
                            </div>
                            <div style="padding: 0.9rem; border-radius: 0.75rem; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.4);">
                                <div style="opacity: 0.6;">Distance (ly)</div>
                                <div style="color: #e5e7eb; font-weight: 600;">${distance}</div>
                            </div>
                            <div style="padding: 0.9rem; border-radius: 0.75rem; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.4);">
                                <div style="opacity: 0.6;">Discovery year</div>
                                <div style="color: #e5e7eb; font-weight: 600;">${year}</div>
                            </div>
                            <div style="padding: 0.9rem; border-radius: 0.75rem; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.4);">
                                <div style="opacity: 0.6;">Score</div>
                                <div style="color: #e5e7eb; font-weight: 600;">${score !== null ? `${score}%` : 'N/A'}</div>
                            </div>
                            <div style="padding: 0.9rem; border-radius: 0.75rem; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.4);">
                                <div style="opacity: 0.6;">Availability</div>
                                <div style="color: #e5e7eb; font-weight: 600;">${availabilityLabel}</div>
                            </div>
                        </div>

                        <div style="margin-top: 1.5rem; display: flex; flex-wrap: wrap; gap: 0.75rem;">
                            <button onclick="viewPlanet3D('${db.recordKey(planet)}')" style="padding: 0.75rem 1.2rem; border-radius: 999px; border: 1px solid rgba(139, 92, 246, 0.7); background: rgba(139, 92, 246, 0.18); color: #c4b5fd; font-weight: 600; font-size: 0.9rem; cursor: pointer;">
                                🪐 View in 3D
                            </button>
                            <button onclick="analyzeHabitability('${db.recordKey(planet)}')" style="padding: 0.75rem 1.2rem; border-radius: 999px; border: 1px solid rgba(56, 189, 248, 0.7); background: rgba(56, 189, 248, 0.16); color: #7dd3fc; font-weight: 600; font-size: 0.9rem; cursor: pointer;">
                                🌍 Habitability analysis
                            </button>
                        </div>
                        
                        <div style="margin-top: 1.5rem;">
                            <div id="planet-weather-container"></div>
                        </div>
                    </div>

                    <div>
                        <h3 style="color: #ba944f; margin-bottom: 0.75rem; font-size: 1.2rem;">AI description</h3>
                        <div id="planet-details-ai-description" style="font-size: 0.95rem; line-height: 1.6; color: rgba(249, 250, 251, 0.9); background: rgba(15, 23, 42, 0.85); border-radius: 0.9rem; border: 1px solid rgba(148, 163, 184, 0.5); padding: 1rem; min-height: 3rem;"></div>
                        
                        <!-- Community Section -->
                        <div id="planet-comments-container" class="comments-section"></div>
                    </div>
                </div>
            </div>
        `;

        if (snapshotCheck) {
            modal.querySelector('.ita-legacy-details-identity').after(db.renderLaterDispositionCheck(planet));
        }
        const close = modal.querySelector('.ita-legacy-details-close');
        close.addEventListener('click', closePlanetDetails);
        modal.addEventListener('cancel', event => {
            event.preventDefault();
            closePlanetDetails();
        });
        modal.addEventListener('keydown', event => {
            if (event.key !== 'Tab' || event.defaultPrevented) return;
            const controls = [...modal.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"]')].filter(
                control => control.tabIndex >= 0 && !control.matches(':disabled') && !control.closest('[hidden],[inert]')
                    && control.getClientRects().length && getComputedStyle(control).visibility === 'visible'
            );
            const first = controls[0], last = controls.at(-1);
            if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
                event.preventDefault();
                (event.shiftKey ? last : first)?.focus();
            }
        });
        document.body.appendChild(modal);
        modal.showModal();
        close.focus({preventScroll:true});

        try {
            if (window.aiPlanetDescriptions && typeof window.aiPlanetDescriptions === 'function') {
                const helper = window.aiPlanetDescriptions();
                if (helper && typeof helper.renderDescription === 'function') {
                    const descContainer = document.getElementById('planet-details-ai-description');
                    if (descContainer) {
                        helper.renderDescription(descContainer, planet);
                    }
                }
            }

            // Initialize Community Features
            if (window.communityUI && document.getElementById('planet-comments-container')) {
                window.communityUI.renderCommentsSection(
                    document.getElementById('planet-comments-container'),
                    planet.kepler_name || planet.kepoi_name || planet.kepid
                );
            }

            // Initialize Weather Simulation
            if (typeof window.planetWeatherSimulation === 'object' && typeof window.planetWeatherSimulation.renderWeatherSimulation === 'function') {
                window.planetWeatherSimulation.renderWeatherSimulation('planet-weather-container', planet);
            }
        } catch (e) {
            console.warn('Failed to render additional features in planet details modal:', e);
        }
    } catch (error) {
        console.warn('Failed to show planet details:', error);
    }
}

function closePlanetDetails() {
    try {
        document.getElementById('observatory-evidence-dialog')?.close();
        const modal = document.getElementById('planet-details-modal');
        const opener = modal && legacyDetailOpeners.get(modal);
        if (modal) {
            modal.close();
            modal.remove();
        }

        const db = window.databaseInstance;
        if (db) {
            db.selectedPlanetKepid = null;
            if (typeof db.updateURLFromState === 'function') {
                db.updateURLFromState();
            }
        }
        if (modal) {
            const target = opener?.isConnected && opener !== document.body
                ? opener : document.getElementById('planet-search');
            target?.focus({preventScroll:true});
        }
    } catch (error) {
        console.warn('Failed to close planet details modal:', error);
    }
}

// Make functions global
window.viewPlanet3D = viewPlanet3D;
window.analyzeHabitability = analyzeHabitability;
window.showPlanetRarity = showPlanetRarity;
window.toggleWishlist = toggleWishlist;
window.toggleBookmark = toggleBookmark;
window.sharePlanet = sharePlanet;
window.addToComparison = addToComparison;
window.showPlanetDetails = showPlanetDetails;
window.closePlanetDetails = closePlanetDetails;




// Expose global init function for backward compatibility
window.initDatabase = function () {
    if (!window.databaseInstance) {
        const instance = new OptimizedDatabase();
        window.databaseInstance = instance;
        window.optimizedDatabase = instance;
    }
    return window.databaseInstance;
};


