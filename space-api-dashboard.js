/**
 * Space API Dashboard UI
 * Displays the same-origin release snapshot prepared from authoritative space sources.
 */

const MISSION_VIEWS = Object.freeze({all:'All Updates',exoplanets:'Exoplanets',apod:'APOD',neo:'NEO',launches:'Launches',telescopes:'Telescopes',news:'News',esa:'ESA'});

class SpaceAPIDashboard {
    constructor(apiIntegrations) {
        this.api = apiIntegrations;
        this.container = null;
        this.updateInterval = null;
        this.isVisible = false;
        this.snapshot = null;
        this.activeView = 'all';
        this.pendingSnapshot = null;
    }
    
    /**
     * Initialize the dashboard
     * @param {HTMLElement} container - Container element for the dashboard
     */
    init(container) {
        this.container = container;
        if (!this.container) {
            console.error('Space API Dashboard: Container not found');
            return;
        }
        
        return this.render();
    }
    
    /**
     * Render the dashboard
     */
    async render() {
        if (!this.container) return;
        
        const entries = Object.entries(MISSION_VIEWS);
        const tabs = entries.map(([view, label], i) => '<button id="mission-tab-' + view + '" type="button" class="tab-btn' + (i === 0 ? ' active' : '') + '" data-tab="' + view + '" role="tab" aria-selected="' + (i === 0) + '" aria-controls="mission-panel-' + view + '" tabindex="' + (i === 0 ? 0 : -1) + '">' + label + '</button>').join('');
        const panels = entries.map(([view], i) => '<div id="mission-panel-' + view + '" role="tabpanel" aria-labelledby="mission-tab-' + view + '" tabindex="0"' + (i === 0 ? '' : ' hidden') + '>' + (i === 0 ? '<div id="space-data-content" class="data-content" hidden></div>' : '') + '</div>').join('');
        this.container.innerHTML = `
            <div class="space-api-dashboard">
                <div class="dashboard-header">
                    <div class="mission-relay-title"><span class="snapshot-kicker">RELEASE SNAPSHOT</span><h2>Mission Data Array</h2><p id="mission-build-time" class="mission-build-time">Build time unavailable</p></div>
                    <svg viewBox="0 0 152 70" class="mission-relay-mark" aria-hidden="true" focusable="false">
  <g fill="none" stroke-width=".9" stroke-linecap="round">
    <path d="M9 33.5H32L47 21H64L84 43H103L122 27H143" stroke="#667e94" opacity=".5"/>
    <path d="M9 43.5H28L48 29H67L82 52H106L124 36H143" stroke="#ac694e" opacity=".75"/>
    <path d="M9 23.5H34L49 12H65L85 33H103L121 17H143" stroke="#b1c5d1" opacity=".62"/>
    <path d="M56 6v57m39-57v57M17 55h119" stroke="#77889a" opacity=".28"/>
    <path d="m57 34 7-4 7 4-7 4Z" fill="#d69a74" stroke="#f0b890"/>
    <path d="M136 52v6m-3-3h6M17 52v6m-3-3h6" stroke="#a7bcc9"/>
  </g>
</svg>
                    <button type="button" class="refresh-btn" id="refresh-space-data">Reload snapshot</button>
                </div>
                
                <div class="dashboard-tabs" role="tablist" aria-label="Mission data views">${tabs}</div>
                
                <div class="dashboard-content">
                    <div id="space-data-loading" class="loading-state" role="status">
                        <div class="spinner"></div>
                        <p>Loading space data...</p>
                    </div>
                    
                    ${panels}
                    
                    <div id="space-data-error" class="error-state" role="status" hidden><p>The local release snapshot could not be read. Use Reload snapshot to try again.</p></div>
                </div>
            </div>
        `;
        
        this.setupEventListeners();
        await this.loadData();
    }
    
    /**
     * Setup event listeners
     */
    setupEventListeners() {
        const strip = this.container.querySelector('.dashboard-tabs');
        const tabs = [...strip.querySelectorAll('.tab-btn')];
        for (const tab of tabs) {
            tab.addEventListener('click', () => this.showTab(tab.dataset.tab));
        }
        strip.addEventListener('keydown', event => {
            if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const current = tabs.indexOf(event.target.closest('.tab-btn'));
            if (current < 0) return;
            let next;
            if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
            else if (event.key === 'ArrowLeft') next = (current + tabs.length - 1) % tabs.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabs.length - 1;
            else return;
            event.preventDefault();
            this.focusTab(tabs[next].dataset.tab, true);
        });
        strip.addEventListener('focusout', event => {
            if (!strip.contains(event.relatedTarget)) this.focusTab(this.activeView, false);
        });
        this.container.querySelector('#refresh-space-data')?.addEventListener('click', () => {
            if (!this.pendingSnapshot) this.loadData(true);
        });
    }

    focusTab(view, move) {
        for (const tab of this.container.querySelectorAll('.dashboard-tabs .tab-btn')) {
            const focused = tab.dataset.tab === view;
            tab.tabIndex = focused ? 0 : -1;
            if (focused && move) {
                tab.focus({preventScroll:true});
                tab.scrollIntoView({block:'nearest',inline:'nearest'});
            }
        }
    }

    showPanel(view) {
        const target = this.container.querySelector('#mission-panel-' + view);
        const content = this.container.querySelector('#space-data-content');
        if (!target || !content) return;
        if (content.parentElement !== target) target.append(content);
        for (const panel of this.container.querySelectorAll('[role="tabpanel"]')) panel.hidden = panel !== target;
    }

    async showTab(view) {
        if (!Object.hasOwn(MISSION_VIEWS, view)) return;
        this.activeView = view;
        for (const tab of this.container.querySelectorAll('.dashboard-tabs .tab-btn')) {
            const selected = tab.dataset.tab === view;
            tab.classList.toggle('active', selected);
            tab.setAttribute('aria-selected', String(selected));
        }
        this.focusTab(view, false);
        this.showPanel(view);
        if (!this.pendingSnapshot && this.snapshot) this.drawActiveView();
    }

    drawActiveView() {
        const data = this.snapshot;
        if (!data) return;
        const tab = this.activeView;
        if (tab === 'all') this.renderAllData(data);
        else if (tab === 'exoplanets') this.renderExoplanets(data.exoplanets || []);
        else if (tab === 'launches') this.renderLaunches({upcoming:data.launches || [],latest:[]});
        else if (tab === 'news') this.renderNews(data.news || []);
        else this.renderSnapshotBoundary(tab);
    }

    updateSnapshotDate(iso) {
        const marker = this.container.querySelector('#mission-build-time');
        if (!marker) return;
        const parsed = typeof iso === 'string' ? new Date(iso) : null;
        if (!parsed || !Number.isFinite(parsed.getTime())) {
            marker.textContent = 'Build time unavailable';
            return;
        }
        const time = document.createElement('time');
        time.dateTime = parsed.toISOString();
        time.textContent = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(parsed) + ' UTC';
        marker.replaceChildren(document.createTextNode('Snapshot generated '), time);
    }

    setSnapshotPhase(phase) {
        const nodes = [
            ['space-data-loading', phase === 'loading'],
            ['space-data-content', phase === 'ready'],
            ['space-data-error', phase === 'unavailable']
        ];
        for (const [id, show] of nodes) {
            const el = this.container.querySelector('#' + id);
            if (el) { el.hidden = !show; el.style.display = show ? 'block' : 'none'; }
        }
    }

    loadData(forceRefresh = false) {
        if (this.pendingSnapshot) return this.pendingSnapshot;
        const reload = this.container.querySelector('#refresh-space-data');
        this.pendingSnapshot = Promise.resolve().then(() => {
            if (forceRefresh) this.api.staticFeedPromise = null;
            if (typeof this.api.getBuildCachedUpdates !== 'function') throw new Error('Build-cached feed adapter is unavailable');
            return this.api.getBuildCachedUpdates({requireSnapshot:true});
        }).then(data => {
            this.snapshot = data;
            this.updateSnapshotDate(data.snapshotGeneratedAt);
            this.setSnapshotPhase('ready');
            this.drawActiveView();
        }).catch(err => {
            console.info('Build-cached space data is unavailable.', err?.message || err);
            this.snapshot = null;
            this.updateSnapshotDate(null);
            this.setSnapshotPhase('unavailable');
        }).finally(() => {
            this.pendingSnapshot = null;
            reload?.removeAttribute('aria-disabled');
        });
        reload?.setAttribute('aria-disabled','true');
        this.setSnapshotPhase('loading');
        return this.pendingSnapshot;
    }

    renderSnapshotBoundary(tab) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        const labels = { apod: 'Astronomy Picture of the Day', neo: 'Near-Earth Objects', telescopes: 'Telescope updates', esa: 'ESA updates' };
        content.innerHTML = `<section class="snapshot-boundary" role="status"><span aria-hidden="true">◎</span><h3>${labels[tab] || 'Data view'}</h3><p>This release snapshot does not contain that feed. The dashboard will not bypass CORS or call a live third-party API from your browser.</p></section>`;
    }
    
    /**
     * Load data for specific tab
     */
    async loadTabData(tab) {
        return this.showTab(tab);
    }
    
    /**
     * Render all data
     */
    renderAllData(data) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        // Get telescope data if available
        const telescopeData = data.telescopes || {};
        const hubbleCount = telescopeData.hubble ? telescopeData.hubble.length : 0;
        const jwstCount = telescopeData.jwst ? telescopeData.jwst.length : 0;
        
        content.innerHTML = `
            <div class="data-grid">
                <div class="data-section">
                    <h3>🪐 Exoplanets in this snapshot (${data.exoplanets.length})</h3>
                    <div class="exoplanets-list">
                        ${this.renderExoplanetsList(data.exoplanets.slice(0, 5))}
                    </div>
                    ${data.exoplanets.length > 5 ? `<button class="view-more-btn" data-tab="exoplanets">View All →</button>` : ''}
                </div>
                
                <div class="data-section">
                    <h3>🚀 Launches in this snapshot (${data.launches.length})</h3>
                    <div class="launches-list">
                        ${this.renderLaunchesList(data.launches)}
                    </div>
                    ${data.launches.length > 0 ? `<button class="view-more-btn" data-tab="launches">View All →</button>` : ''}
                </div>
                
                <div class="data-section">
                    <h3>📰 Space News (${data.news.length})</h3>
                    <div class="news-list">
                        ${this.renderNewsList(data.news.slice(0, 5))}
                    </div>
                    ${data.news.length > 5 ? `<button class="view-more-btn" data-tab="news">View All →</button>` : ''}
                </div>
                
                ${hubbleCount > 0 || jwstCount > 0 ? `
                <div class="data-section">
                    <h3>🔭 Telescope Updates</h3>
                    <div class="telescopes-preview">
                        ${hubbleCount > 0 ? `<div class="telescope-item">Hubble: ${hubbleCount} updates</div>` : ''}
                        ${jwstCount > 0 ? `<div class="telescope-item">JWST: ${jwstCount} updates</div>` : ''}
                    </div>
                    <button class="view-more-btn" data-tab="telescopes">View All →</button>
                </div>
                ` : ''}
            </div>
            

        `;
        
        // Add click handlers for "View All" buttons
        content.querySelectorAll('.view-more-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.tab;
                const tabBtn = this.container.querySelector('.dashboard-tabs [data-tab="' + tab + '"]');
                if (tabBtn) { tabBtn.click(); this.focusTab(tab,true); }
            });
        });
    }
    
    /**
     * Render exoplanets list
     */
    renderExoplanetsList(exoplanets) {
        if (!exoplanets || exoplanets.length === 0) {
            return '<p class="no-data">No exoplanet data available</p>';
        }
        
        return exoplanets.map(planet => {
            const distance = Number(planet.distance);
            const distanceLabel = Number.isFinite(distance) ? `${distance.toFixed(2)} ly` : '';
            return `
            <div class="exoplanet-item">
                <div class="planet-name">${planet.name || 'Unknown'}</div>
                <div class="planet-details">
                    ${planet.discoveryYear ? `<span>Discovered: ${planet.discoveryYear}</span>` : ''}
                    ${distanceLabel ? `<span>Distance: ${distanceLabel}</span>` : ''}
                    ${planet.method ? `<span>Method: ${planet.method}</span>` : ''}
                </div>
            </div>
        `;
        }).join('');
    }
    
    /**
     * Render exoplanets tab
     */
    renderExoplanets(exoplanets) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        content.innerHTML = `
            <div class="exoplanets-full">
                <h3>Exoplanets in this snapshot</h3>
                <div class="exoplanets-grid">
                    ${this.renderExoplanetsList(exoplanets)}
                </div>
            </div>
        `;
    }
    
    /**
     * Render launches list
     */
    renderLaunchesList(launches) {
        if (!launches || launches.length === 0) {
            return '<p class="no-data">No launch data available</p>';
        }
        
        return launches.map(launch => `
            <div class="launch-item ${launch.upcoming ? 'upcoming' : ''}">
                <div class="launch-name">${launch.name || 'Unknown Mission'}</div>
                <div class="launch-date">${launch.date ? new Date(launch.date).toLocaleDateString() : 'TBD'}</div>
                ${launch.details ? `<div class="launch-details">${launch.details.substring(0, 100)}...</div>` : ''}
            </div>
        `).join('');
    }
    
    /**
     * Render launches tab
     */
    renderLaunches(data) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        content.innerHTML = `
            <div class="launches-full">
                <div class="launches-section">
                    <h3>🚀 Launches in this snapshot</h3>
                    <div class="launches-list">
                        ${this.renderLaunchesList(data.upcoming || [])}
                    </div>
                </div>
                
                <div class="launches-section">
                    <h3>📅 Recent Launches</h3>
                    <div class="launches-list">
                        ${this.renderLaunchesList(data.latest || [])}
                    </div>
                </div>
            </div>
        `;
    }
    
    /**
     * Render news list
     */
    renderNewsList(news) {
        if (!news || news.length === 0) {
            return '<p class="no-data">No news available</p>';
        }
        
        return news.map(item => `
            <div class="news-item">
                <div class="news-source">${item.source || 'Unknown'}</div>
                <div class="news-title">
                    <a href="${item.link || '#'}" target="_blank" rel="noopener">
                        ${item.title || 'No title'}
                    </a>
                </div>
                ${item.pubDate ? `<div class="news-date">${new Date(item.pubDate).toLocaleDateString()}</div>` : ''}
            </div>
        `).join('');
    }
    
    /**
     * Render news tab
     */
    renderNews(news) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        content.innerHTML = `
            <div class="news-full">
                <h3>News in this snapshot</h3>
                <div class="news-list">
                    ${this.renderNewsList(news)}
                </div>
            </div>
        `;
    }
    
    /**
     * Render NASA APOD (Astronomy Picture of the Day)
     */
    renderAPOD(apod) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        content.innerHTML = `
            <div class="apod-full">
                <h3>🌌 Astronomy Picture of the Day</h3>
                <div class="apod-card">
                    <div class="apod-date">${apod.date ? new Date(apod.date).toLocaleDateString() : 'Today'}</div>
                    <h4 class="apod-title">${apod.title || 'NASA APOD'}</h4>
                    ${apod.url ? `
                        <div class="apod-image">
                            ${apod.media_type === 'video' ? 
                                `<iframe src="${apod.url}" frameborder="0" allowfullscreen></iframe>` :
                                `<img src="${apod.url}" alt="${apod.title || 'APOD'}" loading="lazy">`
                            }
                        </div>
                    ` : ''}
                    <div class="apod-explanation">${apod.explanation || 'No explanation available.'}</div>
                    ${apod.copyright ? `<div class="apod-copyright">© ${apod.copyright}</div>` : ''}
                    ${apod.hdurl ? `<a href="${apod.hdurl}" target="_blank" rel="noopener" class="apod-hd-link">View HD Version →</a>` : ''}
                </div>
            </div>
        `;
    }
    
    /**
     * Render NASA NEO (Near Earth Objects)
     */
    renderNEO(neo) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        const today = new Date().toISOString().split('T')[0];
        const neoData = neo.near_earth_objects && neo.near_earth_objects[today] ? neo.near_earth_objects[today] : [];
        const elementCount = neo.element_count || 0;
        
        content.innerHTML = `
            <div class="neo-full">
                <h3>🌍 Near Earth Objects - ${today}</h3>
                <div class="neo-stats">
                    <div class="stat-item">Total NEOs Today: <strong>${elementCount}</strong></div>
                </div>
                <div class="neo-list">
                    ${neoData.length > 0 ? neoData.map(obj => `
                        <div class="neo-item ${obj.is_potentially_hazardous_asteroid ? 'hazardous' : ''}">
                            <div class="neo-name">${obj.name || 'Unknown'}</div>
                            <div class="neo-details">
                                ${obj.is_potentially_hazardous_asteroid ? '<span class="hazard-badge">⚠️ Potentially Hazardous</span>' : ''}
                                ${obj.estimated_diameter ? `
                                    <span>Diameter: ${obj.estimated_diameter.kilometers.estimated_diameter_min.toFixed(2)} - ${obj.estimated_diameter.kilometers.estimated_diameter_max.toFixed(2)} km</span>
                                ` : ''}
                                ${obj.close_approach_data && obj.close_approach_data[0] ? `
                                    <span>Miss Distance: ${parseFloat(obj.close_approach_data[0].miss_distance.kilometers).toLocaleString()} km</span>
                                    <span>Velocity: ${parseFloat(obj.close_approach_data[0].relative_velocity.kilometers_per_hour).toLocaleString()} km/h</span>
                                ` : ''}
                            </div>
                        </div>
                    `).join('') : '<p class="no-data">No near Earth objects for today</p>'}
                </div>
            </div>
        `;
    }
    
    /**
     * Render Telescope data (Hubble & JWST)
     */
    renderTelescopes(telescopeData) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        const hubble = telescopeData.hubble || [];
        const jwst = telescopeData.jwst || [];
        
        content.innerHTML = `
            <div class="telescopes-full">
                <div class="telescope-section">
                    <h3>🔭 Hubble Space Telescope</h3>
                    <div class="telescope-list">
                        ${hubble.length > 0 ? hubble.map(item => `
                            <div class="telescope-item">
                                <div class="telescope-title">${item.title || 'Hubble Update'}</div>
                                ${item.image ? `<img src="${item.image}" alt="${item.title}" class="telescope-image" loading="lazy">` : ''}
                                <div class="telescope-description">${item.description || ''}</div>
                                ${item.link ? `<a href="${item.link}" target="_blank" rel="noopener" class="telescope-link">Read More →</a>` : ''}
                                ${item.date ? `<div class="telescope-date">${new Date(item.date).toLocaleDateString()}</div>` : ''}
                            </div>
                        `).join('') : '<p class="no-data">No Hubble updates available</p>'}
                    </div>
                </div>
                
                <div class="telescope-section">
                    <h3>🛰️ James Webb Space Telescope</h3>
                    <div class="telescope-list">
                        ${jwst.length > 0 ? jwst.map(item => `
                            <div class="telescope-item">
                                <div class="telescope-title">${item.title || 'JWST Update'}</div>
                                <div class="telescope-description">${item.description || ''}</div>
                                ${item.link ? `<a href="${item.link}" target="_blank" rel="noopener" class="telescope-link">Read More →</a>` : ''}
                                ${item.pubDate ? `<div class="telescope-date">${new Date(item.pubDate).toLocaleDateString()}</div>` : ''}
                            </div>
                        `).join('') : '<p class="no-data">No JWST updates available</p>'}
                    </div>
                </div>
            </div>
        `;
    }
    
    /**
     * Render ESA news and missions
     */
    renderESA(esaData) {
        const content = this.container.querySelector('#space-data-content');
        if (!content) return;
        
        const news = esaData.news || [];
        const missions = esaData.missions || [];
        
        content.innerHTML = `
            <div class="esa-full">
                <div class="esa-section">
                    <h3>🇪🇺 ESA News</h3>
                    <div class="news-list">
                        ${news.length > 0 ? news.map(item => `
                            <div class="news-item">
                                <div class="news-source">ESA</div>
                                <div class="news-title">
                                    <a href="${item.link || '#'}" target="_blank" rel="noopener">
                                        ${item.title || 'No title'}
                                    </a>
                                </div>
                                ${item.pubDate ? `<div class="news-date">${new Date(item.pubDate).toLocaleDateString()}</div>` : ''}
                            </div>
                        `).join('') : '<p class="no-data">No ESA news available</p>'}
                    </div>
                </div>
                
                <div class="esa-section">
                    <h3>🚀 ESA Missions</h3>
                    <div class="news-list">
                        ${missions.length > 0 ? missions.map(item => `
                            <div class="news-item">
                                <div class="news-source">ESA Missions</div>
                                <div class="news-title">
                                    <a href="${item.link || '#'}" target="_blank" rel="noopener">
                                        ${item.title || 'No title'}
                                    </a>
                                </div>
                                ${item.pubDate ? `<div class="news-date">${new Date(item.pubDate).toLocaleDateString()}</div>` : ''}
                            </div>
                        `).join('') : '<p class="no-data">No ESA mission updates available</p>'}
                    </div>
                </div>
            </div>
        `;
    }
    
    /**
     * Start auto-update
     */
    startAutoUpdate() {
        // Update every 5 minutes
        this.updateInterval = setInterval(() => {
            if (this.isVisible) {
                this.loadData();
            }
        }, 5 * 60 * 1000);
    }
    
    /**
     * Stop auto-update
     */
    stopAutoUpdate() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
        }
    }
    
    /**
     * Show dashboard
     */
    show() {
        this.isVisible = true;
        if (this.container) {
            this.container.style.display = 'block';
        }
    }
    
    /**
     * Hide dashboard
     */
    hide() {
        this.isVisible = false;
        if (this.container) {
            this.container.style.display = 'none';
        }
    }
    
    /**
     * Cleanup
     */
    destroy() {
        this.stopAutoUpdate();
        if (this.container) {
            this.container.innerHTML = '';
        }
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SpaceAPIDashboard;
}
