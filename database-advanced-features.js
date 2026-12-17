// Advanced Database Features
// Includes: Advanced filters, favorites, export, comparison, notifications

class DatabaseAdvancedFeatures {
    constructor(databaseInstance) {
        this.db = databaseInstance;
        this.favorites = this.loadFavorites();
        this.comparisonList = [];
        this.notifications = [];
        this.init();
    }

    init() {
        this.createAdvancedFilters();
        this.createFavoritesButton();
        this.createExportButton();
        this.createComparisonButton();
        this.createNotificationSystem();
        this.setupEventListeners();
        const shared = new URLSearchParams(location.search).get('comparison');
        if (shared) {
            let restored = false;
            const restoreComparison = () => {
                if (restored || !this.db.allData.length) return;
                restored = true;
                this.comparisonList = [...new Set(shared.split(',').map(key => this.db.findPlanet(key)).filter(Boolean).map(planet => this.db.recordKey(planet)))].slice(0, 5);
                this.updateComparisonButton();
                if (this.comparisonList.length) this.showComparison();
            };
            if (this.db.allData.length) restoreComparison();
            else document.addEventListener('ita:database-ready', restoreComparison, { once: true });
        }
        this.trackEvent('db_adv_features_initialized');
    }

    trackEvent(eventName, data = {}) {
        try {
            if (window.performanceMonitoring) {
                window.performanceMonitoring.recordMetric(`db_adv_features_${eventName}`, 1, data);
            }
        } catch (e) { /* Silent fail */ }
    }

    // Load favourites from browser-local storage.
    loadFavorites() {
        try {
            const favorites = JSON.parse(localStorage.getItem('planet_favorites') || '[]');
            return Array.isArray(favorites) ? favorites : [];
        } catch { return []; }
    }

    normalizeFavorites() {
        this.favorites = [...new Set(this.favorites.map(reference => {
            const planet = this.db.findPlanet(reference);
            return planet ? this.db.recordKey(planet) : reference;
        }))];
        return this.favorites;
    }

    // Save favourite to browser-local storage.
    toggleFavorite(kepid) {
        this.normalizeFavorites();
        const planet = this.db.findPlanet(kepid);
        const key = planet ? this.db.recordKey(planet) : kepid;
        const index = this.favorites.indexOf(key);

        if (index > -1) {
            // Remove favorite
            this.favorites.splice(index, 1);
            this.showNotification('Planet removed from favorites', 'info');
        } else {
            // Add favorite
            this.favorites.push(key);
            this.showNotification('Planet added to favorites', 'success');
        }

        // Save to localStorage
        localStorage.setItem('planet_favorites', JSON.stringify(this.favorites));

        // Update UI
        this.updateFavoriteButtons();
    }

    // Create advanced filter controls
    createAdvancedFilters() {
        const filterContainer = document.getElementById('filter-buttons');
        if (!filterContainer) return;
        if (document.getElementById('advanced-filters')) return;

        const advancedFiltersHTML = `
            <div id="advanced-filters" style="margin-top: 1.5rem; padding: 1.5rem; background: rgba(0, 0, 0, 0.4); border-radius: 15px; border: 2px solid rgba(186, 148, 79, 0.2);">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
                    <h3 style="color: #ba944f; margin: 0;">🔍 Advanced Filters</h3>
                    <button id="toggle-advanced-filters" style="background: transparent; border: 1px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.5rem 1rem; border-radius: 8px; cursor: pointer;">
                        <span id="advanced-filters-toggle-text">Show</span>
                    </button>
                </div>
                
                <div id="advanced-filters-content" style="display: none; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem;">
                    <div class="filter-section">
                        <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Distance (ly):</label>
                        <div style="display: flex; gap: 0.5rem;">
                            <input type="number" id="filter-distance-min" placeholder="Min" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                            <input type="number" id="filter-distance-max" placeholder="Max" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        </div>
                    </div>
                    
                    <div class="filter-section">
                        <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Radius (Earth):</label>
                        <div style="display: flex; gap: 0.5rem;">
                            <input type="number" id="filter-radius-min" placeholder="Min" step="0.1" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                            <input type="number" id="filter-radius-max" placeholder="Max" step="0.1" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        </div>
                    </div>
                    
                    <div class="filter-section">
                        <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Mass (Earth):</label>
                        <div style="display: flex; gap: 0.5rem;">
                            <input type="number" id="filter-mass-min" placeholder="Min" step="0.1" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                            <input type="number" id="filter-mass-max" placeholder="Max" step="0.1" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        </div>
                    </div>
                    
                    <div class="filter-section">
                        <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Orbital Period (days):</label>
                        <div style="display: flex; gap: 0.5rem;">
                            <input type="number" id="filter-period-min" placeholder="Min" step="0.1" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                            <input type="number" id="filter-period-max" placeholder="Max" step="0.1" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        </div>
                    </div>
                    
                    <div class="filter-section">
                        <label style="display: block; margin-bottom: 0.5rem; color: #ba944f; font-weight: 600;">Discovery Year:</label>
                        <div style="display: flex; gap: 0.5rem;">
                            <input type="number" id="filter-year-min" placeholder="Min" min="1990" max="2025" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                            <input type="number" id="filter-year-max" placeholder="Max" min="1990" max="2025" style="flex: 1; padding: 0.75rem; background: rgba(0, 0, 0, 0.7); border: 2px solid rgba(186, 148, 79, 0.3); border-radius: 10px; color: white;">
                        </div>
                    </div>
                </div>
            </div>
        `;

        filterContainer.insertAdjacentHTML('afterend', advancedFiltersHTML);

        // Toggle advanced filters
        const toggleBtn = document.getElementById('toggle-advanced-filters');
        const filtersContent = document.getElementById('advanced-filters-content');
        const toggleText = document.getElementById('advanced-filters-toggle-text');

        if (toggleBtn && filtersContent && toggleText) {
            toggleBtn.addEventListener('click', () => {
                const isVisible = filtersContent.style.display !== 'none';
                filtersContent.style.display = isVisible ? 'none' : 'grid';
                toggleText.textContent = isVisible ? 'Show' : 'Hide';
            });
        }

        // Add filter event listeners
        this.setupAdvancedFilterListeners();
    }

    setupAdvancedFilterListeners() {
        const filterInputs = [
            'filter-distance-min', 'filter-distance-max',
            'filter-radius-min', 'filter-radius-max',
            'filter-mass-min', 'filter-mass-max',
            'filter-period-min', 'filter-period-max',
            'filter-year-min', 'filter-year-max'
        ];

        filterInputs.forEach(id => {
            const input = document.getElementById(id);
            if (input) {
                let timeout;
                input.addEventListener('input', () => {
                    clearTimeout(timeout);
                    timeout = setTimeout(() => {
                        this.applyAdvancedFilters();
                    }, 500);
                });
            }
        });
    }

    applyAdvancedFilters() {
        if (!this.db || !this.db.allData) return;

        const distanceMinInput = document.getElementById('filter-distance-min');
        const distanceMaxInput = document.getElementById('filter-distance-max');
        const radiusMinInput = document.getElementById('filter-radius-min');
        const radiusMaxInput = document.getElementById('filter-radius-max');
        const massMinInput = document.getElementById('filter-mass-min');
        const massMaxInput = document.getElementById('filter-mass-max');
        const periodMinInput = document.getElementById('filter-period-min');
        const periodMaxInput = document.getElementById('filter-period-max');
        const yearMinInput = document.getElementById('filter-year-min');
        const yearMaxInput = document.getElementById('filter-year-max');

        const filters = {
            distanceMin: parseFloat(distanceMinInput && distanceMinInput.value) || null,
            distanceMax: parseFloat(distanceMaxInput && distanceMaxInput.value) || null,
            radiusMin: parseFloat(radiusMinInput && radiusMinInput.value) || null,
            radiusMax: parseFloat(radiusMaxInput && radiusMaxInput.value) || null,
            massMin: parseFloat(massMinInput && massMinInput.value) || null,
            massMax: parseFloat(massMaxInput && massMaxInput.value) || null,
            periodMin: parseFloat(periodMinInput && periodMinInput.value) || null,
            periodMax: parseFloat(periodMaxInput && periodMaxInput.value) || null,
            yearMin: parseInt(yearMinInput && yearMinInput.value, 10) || null,
            yearMax: parseInt(yearMaxInput && yearMaxInput.value, 10) || null
        };

        // Apply filters to db.filteredData
        this.db.filteredData = this.db.filteredData.filter(planet => {
            if (filters.distanceMin !== null && (planet.distance || 0) < filters.distanceMin) return false;
            if (filters.distanceMax !== null && (planet.distance || 0) > filters.distanceMax) return false;
            if (filters.radiusMin !== null && (planet.radius || 0) < filters.radiusMin) return false;
            if (filters.radiusMax !== null && (planet.radius || 0) > filters.radiusMax) return false;
            if (filters.massMin !== null && (planet.mass || 0) < filters.massMin) return false;
            if (filters.massMax !== null && (planet.mass || 0) > filters.massMax) return false;
            if (filters.periodMin !== null && (planet.orbital_period || 0) < filters.periodMin) return false;
            if (filters.periodMax !== null && (planet.orbital_period || 0) > filters.periodMax) return false;
            if (filters.yearMin !== null && (planet.disc_year || 0) < filters.yearMin) return false;
            if (filters.yearMax !== null && (planet.disc_year || 0) > filters.yearMax) return false;
            return true;
        });

        // Re-render page
        this.db.currentPage = 1;
        this.db.renderPage();
    }

    // Create favorites button
    createFavoritesButton() {
        const container = document.getElementById('nasa-data-container');
        if (!container) return;

        const favoritesHTML = `
            <div style="margin-bottom: 1rem; text-align: right;">
                <button id="view-favorites-btn" style="background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.75rem 1.5rem; border-radius: 10px; cursor: pointer; font-weight: 600;">
                    ⭐ Favorites (${this.favorites.length})
                </button>
            </div>
        `;

        const searchContainer = container.querySelector('.search-container');
        if (searchContainer) {
            searchContainer.insertAdjacentHTML('afterend', favoritesHTML);
        }

        const viewFavoritesBtn = document.getElementById('view-favorites-btn');
        if (viewFavoritesBtn) {
            viewFavoritesBtn.addEventListener('click', () => {
                this.showFavorites();
            });
        }
    }

    showFavorites() {
        if (this.favorites.length === 0) {
            this.showNotification('No favorites yet. Click the ⭐ button on any planet to add it!', 'info');
            return;
        }

        // Filter to show only favorites
        const saved = new Set(this.favorites.map(key => this.db.findPlanet(key)).filter(Boolean));
        this.db.filteredData = this.db.allData.filter(p => saved.has(p));
        this.db.currentPage = 1;
        this.db.renderPage();
        this.showNotification(`Showing ${this.favorites.length} favorite planet(s)`, 'success');
    }

    updateFavoriteButtons() {
        const saved = new Set(this.favorites.map(key => this.db.findPlanet(key)).filter(Boolean));
        document.querySelectorAll('.favorite-btn,.bookmark-btn').forEach(btn => {
            const key = btn.closest('[data-record-id]')?.dataset.recordId || btn.dataset.kepid;
            const selected = saved.has(this.db.findPlanet(key));
            const isBookmark = btn.classList.contains('bookmark-btn');
            if (isBookmark) btn.dataset.i18n = selected ? 'common.saved' : 'common.save';
            const text = isBookmark ? (window.i18n?.()?.t(btn.dataset.i18n) || (selected ? 'Saved' : 'Save')) : (selected ? '⭐' : '☆');
            // This runs inside the card observer; only mutate changed labels.
            if (btn.textContent !== text) btn.textContent = text;
            btn.title = selected ? 'Remove from favorites' : 'Add to favorites';
            btn.setAttribute('aria-pressed', String(selected));
        });
    }

    // Create export button
    createExportButton() {
        const container = document.getElementById('nasa-data-container');
        if (!container) return;

        const exportHTML = `
            <div style="margin-bottom: 1rem; text-align: right;">
                <button id="export-data-btn" style="background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.75rem 1.5rem; border-radius: 10px; cursor: pointer; font-weight: 600; margin-left: 0.5rem;">
                    📥 Export Data
                </button>
            </div>
        `;

        const viewFavoritesBtn = document.getElementById('view-favorites-btn');
        if (viewFavoritesBtn) {
            viewFavoritesBtn.insertAdjacentHTML('afterend', exportHTML);
        }

        const exportBtn = document.getElementById('export-data-btn');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => {
                this.showExportMenu();
            });
        }
    }

    showExportMenu() {
        const menu = document.createElement('div');
        menu.id = 'export-menu';
        menu.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(0, 0, 0, 0.95); border: 2px solid #ba944f; border-radius: 15px; padding: 2rem; z-index: 10000; min-width: 300px;';
        menu.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
                <h3 style="color: #ba944f; margin: 0;">📥 Export Data</h3>
                <button onclick="this.closest('#export-menu').remove()" style="background: transparent; border: none; color: white; font-size: 1.5rem; cursor: pointer;">×</button>
            </div>
            <div style="display: flex; flex-direction: column; gap: 1rem;">
                <button onclick="window.databaseAdvancedFeatures.exportData('csv', 'all')" style="padding: 1rem; background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: white; border-radius: 10px; cursor: pointer;">
                    📄 Export All (CSV)
                </button>
                <button onclick="window.databaseAdvancedFeatures.exportData('csv', 'filtered')" style="padding: 1rem; background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: white; border-radius: 10px; cursor: pointer;">
                    📄 Export Filtered (CSV)
                </button>
                <button onclick="window.databaseAdvancedFeatures.exportData('json', 'all')" style="padding: 1rem; background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: white; border-radius: 10px; cursor: pointer;">
                    📋 Export All (JSON)
                </button>
                <button onclick="window.databaseAdvancedFeatures.exportData('json', 'filtered')" style="padding: 1rem; background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: white; border-radius: 10px; cursor: pointer;">
                    📋 Export Filtered (JSON)
                </button>
            </div>
        `;
        document.body.appendChild(menu);
    }

    exportData(format, scope) {
        const data = scope === 'all' ? this.db.allData : this.db.filteredData;

        if (format === 'csv') {
            this.exportToCSV(data);
        } else {
            this.exportToJSON(data);
        }

        const exportMenu = document.getElementById('export-menu');
        if (exportMenu) {
            exportMenu.remove();
        }
    }

    exportToCSV(data) {
        if (data.length === 0) {
            this.showNotification('No data to export', 'error');
            return;
        }

        const headers = ['KEPID', 'Name', 'Kepler Name', 'Status', 'Type', 'Radius (Earth)', 'Mass (Earth)', 'Distance (ly)', 'Discovery Year', 'Availability'];
        const rows = data.map(planet => [
            planet.kepid || '',
            planet.kepoi_name || '',
            planet.kepler_name || '',
            planet.status || '',
            planet.type || '',
            planet.radius || '',
            planet.mass || '',
            planet.distance || '',
            planet.disc_year || '',
            planet.availability || ''
        ]);

        const csvContent = [
            headers.join(','),
            ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `exoplanets_${new Date().toISOString().split('T')[0]}.csv`;
        link.click();

        this.showNotification(`Exported ${data.length} planets to CSV`, 'success');
    }

    exportToJSON(data) {
        if (data.length === 0) {
            this.showNotification('No data to export', 'error');
            return;
        }

        const jsonContent = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `exoplanets_${new Date().toISOString().split('T')[0]}.json`;
        link.click();

        this.showNotification(`Exported ${data.length} planets to JSON`, 'success');
    }

    // Keep comparison independent of the retired catalogue export controls.
    createComparisonButton() {
        const anchor = document.getElementById('search-performance-status');
        if (!anchor || document.getElementById('compare-planets-btn')) return;
        const rail = document.createElement('div');
        rail.className = 'comparison-entry';
        const button = document.createElement('button');
        button.type = 'button';
        button.id = 'compare-planets-btn';
        button.textContent = 'Compare selected (0)';
        button.setAttribute('aria-haspopup', 'dialog');
        button.addEventListener('click', event => this.showComparison(event.currentTarget));
        rail.append(button);
        anchor.before(rail);
    }

    toggleComparison(kepid) {
        const index = this.comparisonList.indexOf(kepid);
        if (index > -1) {
            this.comparisonList.splice(index, 1);
            this.showNotification('Planet removed from comparison', 'info');
        } else {
            if (this.comparisonList.length >= 5) {
                this.showNotification('Maximum 5 planets can be compared', 'error');
                return;
            }
            this.comparisonList.push(kepid);
            this.showNotification('Planet added to comparison', 'success');
        }
        this.updateComparisonButton();
    }

    updateComparisonButton() {
        const btn = document.getElementById('compare-planets-btn');
        if (btn) {
            btn.textContent = `Compare selected (${this.comparisonList.length})`;
        }
        document.querySelectorAll('.planet-card[data-record-id] .compare-btn').forEach(button => {
            const selected = this.comparisonList.includes(button.closest('[data-record-id]').dataset.recordId);
            button.textContent = selected ? 'Selected' : 'Compare';
            button.setAttribute('aria-pressed', String(selected));
        });
        const viewer = document.getElementById('view-3d-btn');
        if (viewer && viewer.getAttribute('aria-busy') !== 'true') viewer.disabled = this.comparisonList.length === 0;
    }

    comparisonRows(planets) {
        const text = value => value == null || value === '' ? 'Not reported' : String(value);
        const number = (value, digits) => value != null && value !== '' && Number.isFinite(Number(value))
            ? Number(value).toFixed(digits) : 'Not reported';
        const cell = (label, read) => [label, ...planets.map(read)];
        const rows = [
            cell('Kepler host star ID (KEPID)', p => text(p.kepid)),
            cell('Status in catalogue snapshot', p => text(p.status)),
            cell('Type', p => text(p.type)),
            cell('Radius (Earth radii)', p => number(p.radius, 2)),
            cell('Mass (Earth masses)', p => number(p.mass, 2)),
            cell('Distance (light years)', p => number(p.distance, 0)),
            cell('Discovery year', p => text(p.disc_year)),
            cell('Browser-local teaching claim', p => ({
                available: 'Open for a teaching claim',
                claimed: 'Claimed in this browser'
            })[p.availability] || 'Not reported')
        ];
        if (planets.some(p => this.db.hasLaterDispositionCheck(p))) {
            rows.splice(2, 0, cell('Later source check', p => this.db.hasLaterDispositionCheck(p)
                ? 'Sources disagree. See Details.' : 'No later check shown here'));
        }
        return rows;
    }

    comparisonName(planet) {
        return planet.kepler_name || planet.kepoi_name || (planet.kepid == null ? this.db.recordKey(planet) : `KOI-${planet.kepid}`);
    }

    showComparison(opener) {
        if (!this.comparisonList.length) {
            this.showNotification('No planets selected for comparison. Use Compare on a planet card first.', 'info');
            return;
        }
        if (document.getElementById('comparison-modal')?.open) return;
        const planets = this.comparisonList.map(key => this.db.findPlanet(key)).filter(Boolean);
        if (!planets.length) {
            this.showNotification('The selected records are unavailable in this snapshot.', 'info');
            return;
        }
        const openerKey = opener?.closest('[data-record-id]')?.dataset.recordId;
        const modal = document.createElement('dialog');
        modal.id = 'comparison-modal';
        modal.className = 'database-comparison-dialog';
        modal.dataset.selectionSize = String(planets.length);
        modal.setAttribute('aria-labelledby', 'comparison-title');
        modal.setAttribute('aria-describedby', 'comparison-description');
        modal.innerHTML = `
            <header class="comparison-heading">
                <h2 id="comparison-title">Planet comparison</h2>
                <button type="button" class="comparison-dismiss" autofocus>Close</button>
            </header>
            <div class="comparison-content">
                <p id="comparison-description">Status describes the catalogue snapshot, not current consensus. Teaching claims are browser-local labels, not ownership or scientific availability.</p>
                ${planets.length > 2 ? '<p class="comparison-scroll-hint">Scroll the table sideways if some columns are off screen.</p>' : ''}
                <div class="comparison-table-scroll" role="region" aria-label="Scrollable planet comparison table" tabindex="0">
                    <table>
                        <caption>Fields from the selected catalogue records</caption>
                        <thead></thead>
                        <tbody></tbody>
                    </table>
                </div>
                <div class="comparison-actions">
                    <button type="button" id="export-comparison-btn">Export CSV</button>
                    <button type="button" id="share-comparison-btn">Share</button>
                </div>
            </div>`;
        const cell = (row, tag, text, scope) => {
            const element = document.createElement(tag);
            element.textContent = text;
            if (scope) element.scope = scope;
            row.append(element);
        };
        const table = modal.querySelector('table');
        const columnHeader = table.tHead.insertRow();
        for (const name of ['Property', ...planets.map(p => this.comparisonName(p))]) {
            cell(columnHeader, 'th', name, 'col');
        }
        for (const [label, ...values] of this.comparisonRows(planets)) {
            const row = table.tBodies[0].insertRow();
            if (label === 'Status in catalogue snapshot') row.className = 'comparison-snapshot-status';
            cell(row, 'th', label, 'row');
            for (const value of values) cell(row, 'td', value);
        }
        const close = modal.querySelector('.comparison-dismiss');
        close.addEventListener('click', () => modal.close());
        modal.addEventListener('close', () => {
            modal.remove();
            const replacement = openerKey && [...document.querySelectorAll('article[data-record-id]')]
                .find(card => card.dataset.recordId === openerKey)?.querySelector('.compare-btn');
            const target = opener?.isConnected ? opener
                : replacement || document.getElementById(openerKey ? 'planet-search' : 'compare-planets-btn')
                    || document.getElementById('planet-search');
            if (!target) return;
            const rect = target.getBoundingClientRect();
            const inView = rect.top >= 0 && rect.bottom <= window.innerHeight;
            target.focus({ preventScroll: inView });
        }, { once: true });
        modal.querySelector('#export-comparison-btn').addEventListener('click', () => this.exportComparison(planets));
        modal.querySelector('#share-comparison-btn').addEventListener('click', () => this.shareComparison(planets, modal));
        this.addComparisonCharts(modal, planets);
        document.body.append(modal);
        modal.showModal();
    }

    /**
     * Export the same labelled comparison shown in the dialog.
     */
    exportComparison(planets) {
        const headers = ['Property', ...planets.map(p => this.comparisonName(p))];
        const csv = [headers, ...this.comparisonRows(planets)].map(row =>
            row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
        ).join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `planet-comparison-${Date.now()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.showNotification('Comparison exported to CSV!', 'success');
    }

    /**
     * Share comparison via Web Share API or clipboard
     */
    async shareComparison(planets, modal) {
        const planetNames = planets.map(p => p.kepler_name || p.kepoi_name || `KOI-${p.kepid}`).join(', ');
        const shareText = `Planet Comparison: ${planetNames}`;
        const shareUrl = `${window.location.origin}${window.location.pathname}?comparison=${encodeURIComponent(planets.map(p => this.db.recordKey(p)).join(','))}`;

        try {
            if (navigator.share) {
                await navigator.share({ title: 'Planet Comparison', text: shareText, url: shareUrl });
                return;
            }
            await navigator.clipboard.writeText(shareUrl);
            this.showNotification('Comparison link copied to clipboard!', 'success');
        } catch (error) {
            if (error.name === 'AbortError' || !modal?.open) return;
            let input = modal.querySelector('.comparison-share-url');
            if (!input) {
                input = document.createElement('input');
                input.className = 'comparison-share-url';
                input.readOnly = true;
                input.setAttribute('aria-label', 'Comparison URL to copy');
                modal.querySelector('.comparison-actions').after(input);
            }
            input.value = shareUrl;
            input.focus();
            input.select();
        }
    }

    /**
     * Add visual charts/graphs to comparison modal
     */
    addComparisonCharts(modal, planets) {
        const section = document.createElement('section');
        section.className = 'comparison-chart-section';
        const heading = document.createElement('h3');
        heading.textContent = 'Visual comparison';
        const grid = document.createElement('div');
        grid.id = 'comparison-charts';
        grid.append(
            this.createBarChart('Radius (Earth radii)', planets, 'radius', '#4ade80'),
            this.createBarChart('Mass (Earth masses)', planets, 'mass', '#60a5fa'),
            this.createBarChart('Distance (light years)', planets, 'distance', '#f59e0b')
        );
        section.append(heading, grid);
        modal.querySelector('.comparison-content').append(section);
    }

    createBarChart(title, planets, property, color) {
        const chart = document.createElement('div');
        chart.className = 'comparison-chart';
        chart.style.setProperty('--comparison-chart-ink', color);
        const heading = document.createElement('h4');
        heading.textContent = title;
        chart.append(heading);
        const maxValue = Math.max(...planets.map(p => p[property] || 0), 1);
        for (const planet of planets) {
            const value = planet[property];
            const row = document.createElement('div');
            row.className = 'comparison-chart-row';
            const name = document.createElement('span');
            name.textContent = this.comparisonName(planet);
            const track = document.createElement('span');
            track.className = 'comparison-chart-track';
            track.setAttribute('aria-hidden', 'true');
            const fill = document.createElement('span');
            fill.style.width = Math.min(100, Math.max(0, ((value || 0) / maxValue) * 100)) + '%';
            track.append(fill);
            const measure = document.createElement('span');
            measure.className = 'comparison-chart-value';
            measure.textContent = value == null || value === '' || !Number.isFinite(Number(value))
                ? 'Not reported' : Number(value).toFixed(2);
            row.append(name, measure, track);
            chart.append(row);
        }
        return chart;
    }

    // Create notification system
    createNotificationSystem() {
        // Pre-reserve the notification container to avoid layout shifts on first insertion
        if (document.getElementById('notification-container')) return;
        const notificationContainer = document.createElement('div');
        notificationContainer.id = 'notification-container';
        notificationContainer.className = 'notification-container';
        notificationContainer.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 10001;
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
            width: 0;
            height: 0;
            overflow: visible;
            pointer-events: none;
        `;
        document.body.appendChild(notificationContainer);
    }

    showNotification(message, type = 'info') {
        const container = document.getElementById('notification-container');
        if (!container) return;

        const notification = document.createElement('div');
        const colors = {
            success: '#4ade80',
            error: '#f87171',
            info: '#60a5fa',
            warning: '#fbbf24'
        };

        notification.style.cssText = `
            background: rgba(0, 0, 0, 0.9);
            border: 2px solid ${colors[type] || colors.info};
            border-radius: 10px;
            padding: 1rem 1.5rem;
            color: white;
            min-width: 300px;
            max-width: 400px;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
            animation: slideInRight 0.3s ease;
        `;
        notification.textContent = message;

        container.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOutRight 0.3s ease';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    setupEventListeners() {
        // Add favorite and comparison buttons to planet cards when they're rendered
        const originalRender = this.db.renderPage.bind(this.db);
        this.db.renderPage = () => {
            originalRender();
            // Wait a bit for DOM to update, then add buttons
            setTimeout(() => {
                this.addActionButtonsToCards();
                this.updateFavoriteButtons();
            }, 100);
        };

        // Also listen for mutations in case cards are added dynamically
        const observer = new MutationObserver(() => {
            const cards = document.querySelectorAll('.planet-card');
            if (cards.length > 0) {
                this.addActionButtonsToCards();
                this.updateFavoriteButtons();
            }
        });

        const resultsContainer = document.getElementById('results-container');
        if (resultsContainer) {
            observer.observe(resultsContainer, { childList: true, subtree: true });
        }
    }

    addActionButtonsToCards() {
        document.querySelectorAll('.planet-card').forEach(card => {
            if (card.classList.contains('ita-planet-card')) return;
            const kepid = parseInt(card.dataset.kepid);
            if (!kepid || isNaN(kepid)) return;

            // Check if buttons already exist
            const existingActions = card.querySelector('.planet-actions');
            if (existingActions) return;

            const actionsDiv = document.createElement('div');
            actionsDiv.className = 'planet-actions';
            actionsDiv.style.cssText = 'display: flex; gap: 0.5rem; margin-top: 0.5rem;';

            // View 3D button
            const view3DBtn = document.createElement('button');
            view3DBtn.className = 'view-3d-btn';
            view3DBtn.dataset.kepid = kepid;
            view3DBtn.textContent = '🪐';
            view3DBtn.title = 'View in 3D';
            view3DBtn.style.cssText = 'flex: 1; background: rgba(186, 148, 79, 0.2); border: 1px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.5rem; border-radius: 5px; cursor: pointer; font-size: 1rem; font-weight: 600;';
            view3DBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const planet = this.db.allData.find(p => p.kepid === kepid);
                if (planet) {
                    view3DBtn.disabled = true;
                    view3DBtn.setAttribute('aria-busy', 'true');
                    try {
                        if (typeof window.ensureDatabase3D !== 'function' || typeof window.viewPlanet3D !== 'function') {
                            throw new Error('The database 3D runtime is unavailable.');
                        }
                        await window.ensureDatabase3D();
                        await window.viewPlanet3D(kepid);
                    } catch (error) {
                        console.error('Unable to open this planet in 3D:', error);
                        this.showNotification('3D Viewer could not be loaded', 'error');
                    } finally {
                        view3DBtn.disabled = false;
                        view3DBtn.removeAttribute('aria-busy');
                    }
                }
            });

            const favoriteBtn = document.createElement('button');
            favoriteBtn.className = 'favorite-btn';
            favoriteBtn.dataset.kepid = kepid;
            favoriteBtn.textContent = this.favorites.includes(kepid) ? '⭐' : '☆';
            favoriteBtn.title = this.favorites.includes(kepid) ? 'Remove from favorites' : 'Add to favorites';
            favoriteBtn.style.cssText = 'background: transparent; border: 1px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.5rem; border-radius: 5px; cursor: pointer; font-size: 1.2rem;';
            favoriteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleFavorite(kepid);
            });

            const compareBtn = document.createElement('button');
            compareBtn.className = 'compare-btn';
            compareBtn.dataset.kepid = kepid;
            compareBtn.textContent = '⚖️';
            compareBtn.title = 'Add to comparison';
            compareBtn.style.cssText = 'background: transparent; border: 1px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.5rem; border-radius: 5px; cursor: pointer; font-size: 1.2rem;';
            compareBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleComparison(kepid);
            });

            const shareBtn = document.createElement('button');
            shareBtn.className = 'share-btn';
            shareBtn.dataset.kepid = kepid;
            shareBtn.textContent = '🔗';
            shareBtn.title = 'Share planet';
            shareBtn.style.cssText = 'background: transparent; border: 1px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.5rem; border-radius: 5px; cursor: pointer; font-size: 1.2rem;';
            shareBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.sharePlanet(kepid);
            });

            actionsDiv.appendChild(view3DBtn);
            actionsDiv.appendChild(favoriteBtn);
            actionsDiv.appendChild(compareBtn);
            actionsDiv.appendChild(shareBtn);

            const claimBtn = card.querySelector('.claim-button');
            if (claimBtn) {
                claimBtn.parentNode.insertBefore(actionsDiv, claimBtn);
            } else {
                card.appendChild(actionsDiv);
            }
        });
    }

    sharePlanet(kepid) {
        const planet = this.db.allData.find(p => p.kepid === kepid);
        if (!planet) return;

        const planetName = planet.kepler_name || planet.kepoi_name || `KOI-${kepid}`;
        const shareText = `Check out this exoplanet: ${planetName} (KEPID: ${kepid}) - ${planet.type || 'Unknown type'} planet`;
        const shareUrl = `${window.location.origin}${window.location.pathname}?planet=${kepid}`;

        if (navigator.share) {
            navigator.share({
                title: `Exoplanet: ${planetName}`,
                text: shareText,
                url: shareUrl
            }).catch(err => {
                console.log('Share cancelled:', err);
            });
        } else {
            // Fallback: copy to clipboard
            navigator.clipboard.writeText(`${shareText}\n${shareUrl}`).then(() => {
                this.showNotification('Planet link copied to clipboard!', 'success');
            }).catch(() => {
                this.showNotification('Unable to copy link', 'error');
            });
        }
    }
}

// Initialize when database is ready
if (typeof window !== 'undefined') {
    window.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => {
            if (window.databaseInstance) {
                window.databaseAdvancedFeatures = new DatabaseAdvancedFeatures(window.databaseInstance);
            }
        }, 2000);
    });
}
