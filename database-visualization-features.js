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
            sizeBtn.addEventListener('click', () => {
                this.showSizeComparison();
            });
        }
    }

    showSizeComparison() {
        if (!window.databaseAdvancedFeatures || window.databaseAdvancedFeatures.comparisonList.length === 0) {
            alert('Please select planets for comparison first (click ⚖️ on planets)');
            return;
        }

        const planets = window.databaseAdvancedFeatures.comparisonList.map(kepid =>
            this.db.findPlanet(kepid)
        ).filter(p => p && p.radius);

        if (planets.length === 0) {
            alert('No planets with radius data selected');
            return;
        }

        // Find max radius for scaling
        const maxRadius = Math.max(...planets.map(p => p.radius || 1));
        const earthRadius = 1; // Earth = 1

        const modal = document.createElement('div');
        modal.id = 'size-comparison-modal';
        modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.95); z-index: 10000; overflow-y: auto; padding: 2rem;';

        const planetsHTML = planets.map(planet => {
            const radius = planet.radius || 1;
            const scale = (radius / maxRadius) * 300; // Max 300px
            const earthScale = (earthRadius / maxRadius) * 300;

            return `
                <div style="text-align: center; margin: 2rem 0;">
                    <h3 style="color: #ba944f; margin-bottom: 1rem;">${planet.kepler_name || planet.kepoi_name || `KOI-${planet.kepid}`}</h3>
                    <div style="display: flex; align-items: flex-end; justify-content: center; gap: 2rem; margin: 2rem 0;">
                        <div style="text-align: center;">
                            <div style="width: ${earthScale}px; height: ${earthScale}px; background: linear-gradient(135deg, #4a90e2, #2e5c8a); border-radius: 50%; margin: 0 auto; box-shadow: 0 0 20px rgba(74, 144, 226, 0.5);"></div>
                            <div style="margin-top: 0.5rem; color: rgba(255, 255, 255, 0.8); font-size: 0.9rem;">Earth (1x)</div>
                        </div>
                        <div style="text-align: center;">
                            <div style="width: ${scale}px; height: ${scale}px; background: linear-gradient(135deg, #ba944f, #8b6f3d); border-radius: 50%; margin: 0 auto; box-shadow: 0 0 30px rgba(186, 148, 79, 0.6);"></div>
                            <div style="margin-top: 0.5rem; color: #ba944f; font-weight: 600;">${radius.toFixed(2)}x Earth</div>
                        </div>
                    </div>
                    <div style="color: rgba(255, 255, 255, 0.7); font-size: 0.9rem;">
                        ${planet.type || 'Unknown'} • ${planet.radius ? planet.radius.toFixed(2) : 'N/A'}x Earth radius
                    </div>
                </div>
            `;
        }).join('');

        modal.innerHTML = `
            <div style="max-width: 1200px; margin: 0 auto; background: rgba(0, 0, 0, 0.8); border: 2px solid #ba944f; border-radius: 15px; padding: 2rem;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem;">
                    <h2 style="color: #ba944f; margin: 0;">📏 Planet Size Comparison</h2>
                    <button onclick="document.getElementById('size-comparison-modal').remove()" style="background: transparent; border: none; color: white; font-size: 2rem; cursor: pointer;">×</button>
                </div>
                <div style="text-align: center; margin-bottom: 2rem; color: rgba(255, 255, 255, 0.8);">
                    <p>Visual comparison of planet sizes relative to Earth</p>
                </div>
                ${planetsHTML}
                <div style="margin-top: 2rem; text-align: center;">
                    <button onclick="document.getElementById('size-comparison-modal').remove()" style="padding: 0.75rem 2rem; background: rgba(186, 148, 79, 0.2); border: 2px solid rgba(186, 148, 79, 0.5); color: white; border-radius: 10px; cursor: pointer;">
                        Close
                    </button>
                </div>
            </div>
            `;
        document.body.appendChild(modal);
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
