// Database Visualization Features
// Includes: Planet size comparison, discovery timeline

class DatabaseVisualizationFeatures {
    constructor(databaseInstance) {
        this.db = databaseInstance;
        this.init();
    }

    init() {
        this.createSizeComparisonTool();
        this.createTimelineVisualization();
        this.trackEvent('db_viz_features_initialized');
    }

    trackEvent(eventName, data = {}) {
        try {
            if (window.performanceMonitoring) {
                window.performanceMonitoring.recordMetric(`db_viz_features_${eventName}`, 1, data);
            }
        } catch (e) { /* Silent fail */ }
    }

    // Interactive planet size comparison
    createSizeComparisonTool() {
        const container = document.getElementById('nasa-data-container');
        if (!container) return;
        if (document.getElementById('size-comparison-btn')) return;

        const comparisonHTML = `
            <div style="margin-bottom: 1.5rem; text-align: right;">
                <button id="size-comparison-btn" style="background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.75rem 1.5rem; border-radius: 10px; cursor: pointer; font-weight: 600; margin-left: 0.5rem;">
                    📏 Size Comparison
                </button>
            </div>
        `;

        document.getElementById('catalogue-instruments')?.insertAdjacentHTML('beforeend', comparisonHTML);

        const sizeBtn = document.getElementById('size-comparison-btn');
        if (sizeBtn) {
            sizeBtn.setAttribute('aria-haspopup', 'dialog');
            sizeBtn.addEventListener('click', event => this.showSizeComparison(event.currentTarget));
        }
    }

    showSizeComparison(opener = document.getElementById('size-comparison-btn')) {
        if (document.getElementById('size-comparison-modal')) return;
        const selections = window.databaseAdvancedFeatures?.comparisonList || [];
        const records = selections.map(key => ({ key, planet: this.db.findPlanet(key) }));
        const measuredRadius = planet => Number.isFinite(planet?.radius) && planet.radius > 0 ? planet.radius : null;
        const radii = records.map(entry => measuredRadius(entry.planet)).filter(radius => radius !== null);
        // Earth is part of the scale. Every row uses the same ratio, including when
        // all selected worlds are smaller than Earth or when one is much larger.
        const peak = Math.max(1, ...radii);
        const pixelsPerEarthRadius = 39 / peak;
        const number = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 12 });
        const dialog = document.createElement('dialog');
        dialog.id = 'size-comparison-modal';
        dialog.setAttribute('aria-labelledby', 'catalogue-size-title');
        dialog.setAttribute('aria-describedby', 'catalogue-size-description');
        dialog.innerHTML = `
            <div class="catalogue-size-header">
                <div><p class="catalogue-size-kicker" aria-hidden="true">WORLD DATABASE / RADIUS INSTRUMENT</p><h2 id="catalogue-size-title">Planet size comparison</h2></div>
                <button type="button" class="catalogue-size-close" autofocus>Close</button>
            </div>
            <div class="catalogue-size-body" role="region" aria-label="Relative size measurements" tabindex="0">
                <p id="catalogue-size-description">Reported catalogue radii compared with Earth. The circles share one linear scale and depict size only, not observed surfaces.</p>
                <p class="catalogue-size-coverage" data-size-coverage></p>
                <div class="catalogue-size-reference" aria-label="Earth reference: one Earth radius"><span>Reference</span><strong>Earth · 1 Earth radius</strong></div>
                <ul class="catalogue-size-rows" aria-label="Selected records"></ul>
                <p class="catalogue-size-note">A very small circle may be less than a screen pixel at this scale. Its reported value is still shown in full.</p>
            </div>`;
        const list = dialog.querySelector('.catalogue-size-rows');
        const note = dialog.querySelector('.catalogue-size-note');
        if (!records.length) {
            dialog.querySelector('[data-size-coverage]').textContent = 'Select a world with Compare on a catalogue card, then reopen Size Comparison.';
            list.hidden = true;
            note.hidden = true;
        } else {
            dialog.querySelector('[data-size-coverage]').textContent = `${records.length} selected · ${radii.length} with a reported radius`;
            if (!radii.length) note.hidden = true;
        }
        for (const [index, entry] of records.entries()) {
            const { key, planet } = entry;
            const row = document.createElement('li');
            row.dataset.sizeRecord = String(key);
            const title = document.createElement('h3');
            title.textContent = planet ? (planet.kepler_name || planet.kepoi_name || this.db.recordKey(planet)) : 'Unavailable record';
            const figure = document.createElement('div');
            figure.className = 'catalogue-size-figure';
            row.append(title);
            const radius = measuredRadius(planet);
            if (radius === null) {
                const missing = document.createElement('p');
                missing.className = 'catalogue-size-missing';
                missing.textContent = planet ? 'Radius not reported in this snapshot. No circle is drawn.'
                    : 'This selection is not available in the loaded snapshot.';
                row.append(missing);
            } else {
                row.dataset.reportedRadius = String(radius);
                const earthR = pixelsPerEarthRadius;
                const planetR = radius * pixelsPerEarthRadius;
                // The two filled circles have no artificial minimum pixel size.
                figure.innerHTML = `
                    <svg viewBox="0 0 340 104" aria-hidden="true" focusable="false">
                        <defs>
                            <radialGradient id="size-earth-ink-${index}" cx="31%" cy="25%" r="78%">
                                <stop offset="0" stop-color="#b6f4ff"/><stop offset=".38" stop-color="#479ce9"/>
                                <stop offset=".76" stop-color="#16406e"/><stop offset="1" stop-color="#0d213e"/>
                            </radialGradient>
                            <radialGradient id="size-world-ink-${index}" cx="33%" cy="27%" r="78%">
                                <stop offset="0" stop-color="#f2e3ff"/><stop offset=".4" stop-color="#b1a1f3"/>
                                <stop offset=".77" stop-color="#584c97"/><stop offset="1" stop-color="#241e4b"/>
                            </radialGradient>
                        </defs>
                        <path class="catalogue-size-grid" d="M12 23H328 M12 44H328 M12 65H328 M12 84H328 M170 9V98"/>
                        <path class="catalogue-size-baseline" d="M16 90H324"/>
                        <circle data-size-earth cx="94" cy="${90-earthR}" r="${earthR}" fill="url(#size-earth-ink-${index})"/>
                        <circle data-size-world cx="246" cy="${90-planetR}" r="${planetR}" fill="url(#size-world-ink-${index})"/>
                    </svg>
                    <div class="catalogue-size-values"><span>Earth reference</span><strong></strong></div>`;
                figure.querySelector('strong').textContent = `${number.format(radius)} Earth ${radius === 1 ? 'radius' : 'radii'}`;
                row.append(figure);
            }
            list.append(row);
        }
        const close = dialog.querySelector('.catalogue-size-close');
        const scroller = dialog.querySelector('.catalogue-size-body');
        close.addEventListener('click', () => dialog.close());
        dialog.addEventListener('keydown', event => {
            if (event.key !== 'Tab') return;
            if (event.shiftKey && document.activeElement === close) {
                event.preventDefault();
                scroller.focus();
            } else if (!event.shiftKey && document.activeElement === scroller) {
                event.preventDefault();
                close.focus();
            }
        });
        dialog.addEventListener('close', () => {
            dialog.remove();
            const returnTarget = opener?.isConnected ? opener : document.getElementById('size-comparison-btn');
            if (!returnTarget) return;
            const rect = returnTarget.getBoundingClientRect();
            const header = document.querySelector('.site-header')?.getBoundingClientRect();
            if (rect.top < (header?.bottom || 0) || rect.bottom > innerHeight) {
                returnTarget.scrollIntoView({ block: 'center', behavior: 'instant' });
            }
            returnTarget.focus({ preventScroll: true });
        }, { once: true });
        document.body.append(dialog);
        dialog.showModal();
    }

    // Planet discovery timeline visualization
    createTimelineVisualization() {
        const container = document.getElementById('nasa-data-container');
        if (!container) return;
        if (document.getElementById('timeline-btn')) return;

        const timelineHTML = `
            <div style="margin-bottom: 1.5rem; text-align: right;">
                <button id="timeline-btn" style="background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.75rem 1.5rem; border-radius: 10px; cursor: pointer; font-weight: 600; margin-left: 0.5rem;">
                    📅 Discovery Timeline
                </button>
                <button id="view-3d-btn" disabled title="Select a planet with its Compare button first" style="background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: #ba944f; padding: 0.75rem 1.5rem; border-radius: 10px; cursor: pointer; font-weight: 600; margin-left: 0.5rem;">
                    View selected planet in 3D
                </button>
            </div>
            `;

        const sizeBtn = document.getElementById('size-comparison-btn');
        if (sizeBtn) {
            sizeBtn.insertAdjacentHTML('afterend', timelineHTML);
        }

        const timelineBtn = document.getElementById('timeline-btn');
        if (timelineBtn) {
            timelineBtn.setAttribute('aria-haspopup', 'dialog');
            timelineBtn.addEventListener('click', event => this.showTimeline(event.currentTarget));
        }

        const view3dBtn = document.getElementById('view-3d-btn');
        if (view3dBtn) {
            view3dBtn.disabled = !window.databaseAdvancedFeatures?.comparisonList.length;
            view3dBtn.addEventListener('click', async () => {
                view3dBtn.disabled = true;
                view3dBtn.setAttribute('aria-busy', 'true');
                try {
                    await this.show3DViewer();
                } finally {
                    view3dBtn.disabled = !window.databaseAdvancedFeatures?.comparisonList.length;
                    view3dBtn.removeAttribute('aria-busy');
                }
            });
        }
    }

    async show3DViewer() {
        if (!window.databaseAdvancedFeatures || window.databaseAdvancedFeatures.comparisonList.length === 0) {
            alert('Please select a planet first (click ⚖️ on a planet)');
            return;
        }

        // Get the last selected planet
        const kepid = window.databaseAdvancedFeatures.comparisonList[window.databaseAdvancedFeatures.comparisonList.length - 1];
        const planet = this.db.findPlanet(kepid);

        if (!planet) {
            alert('Planet data not found');
            return;
        }

        try {
            if (typeof window.ensureDatabase3D !== 'function' || typeof window.viewPlanet3D !== 'function') {
                throw new Error('The database 3D runtime is unavailable.');
            }
            return await window.viewPlanet3D(kepid, document.getElementById('view-3d-btn'));
        } catch (error) {
            console.error('Unable to open the selected planet in 3D:', error);
            alert('The 3D viewer could not be loaded. Please try again.');
            return false;
        }
    }

    showTimeline(opener = document.getElementById('timeline-btn')) {
        const records = this.db?.allData;
        if (!records?.length || document.getElementById('timeline-modal')) return;
        const byYear = new Map();
        const undated = { total: 0, confirmed: 0 };
        let confirmed = 0;
        for (const record of records) {
            const snapshotConfirmed = String(record.status ?? '').toUpperCase().includes('CONFIRMED');
            if (snapshotConfirmed) confirmed++;
            const year = Number(record.disc_year);
            const validYear = Number.isInteger(year) && year > 0;
            if (validYear && !byYear.has(year)) byYear.set(year, { total: 0, confirmed: 0 });
            const bucket = validYear ? byYear.get(year) : undated;
            bucket.total++;
            if (snapshotConfirmed) bucket.confirmed++;
        }
        const format = new Intl.NumberFormat('en-GB');
        const main = records.some(record => record.observatory === true);
        const releaseDate = document.documentElement.dataset.catalogueRelease?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
        const date = main && releaseDate
            ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
                .format(new Date(releaseDate + 'T00:00:00Z'))
            : '';
        const dialog = document.createElement('dialog');
        dialog.id = 'timeline-modal';
        dialog.setAttribute('aria-labelledby', 'timeline-title');
        dialog.setAttribute('aria-describedby', 'timeline-snapshot');
        dialog.innerHTML = `
            <header class="catalogue-timeline-header">
                <div><p class="catalogue-timeline-kicker" aria-hidden="true">WORLD DATABASE / CATALOGUE CHRONOLOGY</p><h2 id="timeline-title">Discovery timeline</h2></div>
                <button type="button" class="catalogue-timeline-close" autofocus>Close</button>
            </header>
            <div class="catalogue-timeline-body" role="region" aria-label="Timeline details" tabindex="0">
                <p id="timeline-snapshot"></p>
                <dl class="catalogue-timeline-totals">
                    <div><dt>Catalogue records</dt><dd data-timeline-total></dd></div>
                    <div><dt>Confirmed in snapshot</dt><dd data-timeline-confirmed></dd></div>
                    <div><dt>With a reported year</dt><dd data-timeline-dated></dd></div>
                </dl>
                <p class="catalogue-timeline-legend">Counts cover the entire loaded snapshot, not the current search. Confirmed is the archived catalogue disposition, not a check of current scientific consensus.</p>
                <section class="catalogue-timeline-undated" aria-labelledby="timeline-undated-title">
                    <h3 id="timeline-undated-title">No reported year</h3>
                    <p data-timeline-undated></p>
                </section>
                <section class="catalogue-timeline-dated" aria-labelledby="timeline-dated-title">
                    <h3 id="timeline-dated-title">Reported discovery years</h3>
                    <p data-timeline-axis></p>
                    <ol class="catalogue-timeline-years" aria-label="Dated catalogue records by year"></ol>
                </section>
            </div>`;
        const set = (selector, value) => { dialog.querySelector(selector).textContent = value; };
        set('#timeline-snapshot', main
            ? `Multi-institution snapshot${date ? ' dated ' + date : ''}. It combines NASA and Paris catalogue records and does not update live.`
            : 'Older Kepler snapshot only. The multi-institution release is unavailable; no discovery years are reported in this fallback.');
        set('[data-timeline-total]', format.format(records.length));
        set('[data-timeline-confirmed]', format.format(confirmed));
        set('[data-timeline-dated]', format.format(records.length - undated.total));
        set('[data-timeline-undated]', `${format.format(undated.total)} records, including ${format.format(undated.confirmed)} confirmed in the snapshot. These are not plotted against a year.`);
        const years = dialog.querySelector('.catalogue-timeline-years');
        if (!byYear.size) {
            years.hidden = true;
            set('[data-timeline-axis]', 'There are no dated rows to plot for this snapshot.');
        } else {
            set('[data-timeline-axis]', 'The bar shows the share confirmed within each reported year, not the number of records.');
            const entries = document.createDocumentFragment();
            for (const [year, stats] of [...byYear].sort(([a], [b]) => a - b)) {
                const row = document.createElement('li');
                row.dataset.timelineYear = String(year);
                row.dataset.records = String(stats.total);
                row.dataset.confirmed = String(stats.confirmed);
                const share = 100 * stats.confirmed / stats.total;
                row.innerHTML = '<h4></h4><div class="catalogue-timeline-year-values"><p></p><span class="catalogue-timeline-track" aria-hidden="true"><span></span></span></div>';
                row.querySelector('h4').textContent = String(year);
                row.querySelector('p').textContent = `${format.format(stats.total)} ${stats.total === 1 ? 'record' : 'records'} · ${format.format(stats.confirmed)} confirmed in snapshot (${share.toFixed(1)}%)`;
                row.querySelector('.catalogue-timeline-track > span').style.inlineSize = share + '%';
                entries.append(row);
            }
            years.append(entries);
        }
        const close = dialog.querySelector('.catalogue-timeline-close');
        const scroller = dialog.querySelector('.catalogue-timeline-body');
        close.addEventListener('click', () => dialog.close());
        dialog.addEventListener('keydown', event => {
            if (event.key !== 'Tab') return;
            if (event.shiftKey && document.activeElement === close) {
                event.preventDefault();
                scroller.focus();
            } else if (!event.shiftKey && document.activeElement === scroller) {
                event.preventDefault();
                close.focus();
            }
        });
        dialog.addEventListener('close', () => {
            dialog.remove();
            const returnTarget = opener?.isConnected ? opener : document.getElementById('timeline-btn');
            if (!returnTarget) return;
            const rect = returnTarget.getBoundingClientRect();
            const header = document.querySelector('.site-header')?.getBoundingClientRect();
            if (rect.top < (header?.bottom || 0) || rect.bottom > innerHeight) {
                returnTarget.scrollIntoView({ block: 'center', behavior: 'instant' });
            }
            returnTarget.focus({ preventScroll: true });
        }, { once: true });
        document.body.append(dialog);
        dialog.showModal();
    }
}

// Initialize when database is ready
if (typeof window !== 'undefined') {
    console.log('📜 Database Visualization Features script loaded');

    const initVis = () => {
        const container = document.getElementById('nasa-data-container');
        if (window.databaseInstance && container) {
            console.log('🚀 Initializing Database Visualization Features...');
            window.databaseVisualizationFeatures = new DatabaseVisualizationFeatures(window.databaseInstance);

            // Initial creation of buttons
            window.databaseVisualizationFeatures.createSizeComparisonTool();
            window.databaseVisualizationFeatures.createTimelineVisualization();

            // Initialize WebGPU Renderer
            try {
                if (typeof window.WebGPURenderer !== 'undefined') {
                    // Create main overlay canvas if needed
                    const canvasId = 'webgpu-canvas';
                    const container = document.getElementById('3d-container'); // Try to find 3D container

                    if (container) {
                        // Check if canvas exists
                        let canvas = document.getElementById(canvasId);
                        if (!canvas) {
                            canvas = document.createElement('canvas');
                            canvas.id = canvasId;
                            canvas.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 5; pointer-events: none;';
                            container.appendChild(canvas);
                        }

                        window.webgpuRenderer = new window.WebGPURenderer();
                        window.webgpuRenderer.init(canvasId);
                    }
                }
            } catch (e) { console.warn('WebGPU Renderer init failed:', e); }

            // Initialize SETI Citizen Science Worker
            try {
                if (window.Worker) {
                    this.setiWorker = new Worker('citizen-science-worker.js');
                    this.setiWorker.onmessage = (e) => {
                        if (e.data.type === 'ANALYSIS_COMPLETE') {
                            const { data, stats } = e.data;
                            // Update UI if exists, or log
                            if (data.success) {
                                console.log(`📡 SETI: ${data.message} (+${data.scienceValue} Science)`);
                                // Could trigger a toast here
                                if (window.showNotification) window.showNotification(`📡 Signal Detected! +${data.scienceValue} Science`);
                            }

                            // Validating "Science" accumulation
                            // Store in a global for economy usage later
                            if (!window.playerScience) window.playerScience = 0;
                            window.playerScience = stats.totalScience;
                        }
                    };

                    this.setiWorker.postMessage({ type: 'START_SETI' });
                    console.log('📡 Main: Project SETI Worker launched');
                }
            } catch (e) {
                console.warn('Failed to start SETI Worker:', e);
            }

            // Initialize Systems (Gracefully)
            try {
                if (typeof window.GalacticEventsManager === 'function' && !window.galacticEventsManager) {
                    window.galacticEventsManager = new window.GalacticEventsManager();
                }

                // Placeholder initializations - only if classes exist
                const safeInit = (name, className) => {
                    if (typeof window[className] === 'function' && !window[name]) {
                        try {
                            window[name] = new window[className]();
                        } catch (e) {
                            console.warn(`Failed to initialize ${className}:`, e);
                        }
                    }
                };

                safeInit('anomalyResearchSystem', 'AnomalyResearchSystem');
                safeInit('colonyGovernanceSystem', 'ColonyGovernanceSystem');
                safeInit('economySystem', 'EconomySystem');
                safeInit('tacticalCombatSystem', 'TacticalCombatSystem');
                safeInit('groundWarfareSystem', 'GroundWarfareSystem');
                safeInit('diplomacySystem', 'DiplomacySystem');
                safeInit('megastructuresSystem', 'MegastructuresSystem');
                safeInit('ascensionSystem', 'AscensionSystem');
                safeInit('galacticCouncilSystem', 'GalacticCouncilSystem');

            } catch (error) {
                console.warn('Visualization feature initialization partial failure:', error);
            }

            // Game Loop for updates
            setInterval(() => {
                if (window.galacticEventsManager && typeof window.galacticEventsManager.simulateStep === 'function') {
                    // It handles its own loop, but we can hook visuals here if needed
                }

                ['colonyGovernanceSystem', 'economySystem', 'tacticalCombatSystem', 'groundWarfareSystem', 'megastructuresSystem']
                    .forEach(sys => {
                        if (window[sys] && typeof window[sys].update === 'function') {
                            window[sys].update();
                        }
                    });
            }, 1000 / 60);

            // Use MutationObserver to ensure buttons persist after re-renders
            const observer = new MutationObserver((mutations) => {
                const tools = document.getElementById('catalogue-instruments');
                // Keep the tools in their own mount, below result pagination.
                if (tools && (!document.getElementById('size-comparison-btn') || !document.getElementById('timeline-btn'))) {
                    console.log('🔄 Re-adding visualization buttons...');
                    window.databaseVisualizationFeatures.createSizeComparisonTool();
                    window.databaseVisualizationFeatures.createTimelineVisualization();
                }
            });

            observer.observe(container, { childList: true, subtree: true });
        } else {
            console.log('⏳ Waiting for database and UI... (db:', !!window.databaseInstance, ', container:', !!container, ')');
            setTimeout(initVis, 1000);
        }
    };

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', initVis);
    } else {
        // DOM is already ready
        initVis();
    }
}
