/**
 * Space Events Calendar
 * Displays the same-origin, build-cached launch and space-news snapshot.
 */
/* global SpaceAPIIntegrations */
const ARCHIVE_DAYLINE_ART = "<svg class=\"calendar-dayline-optic\" viewBox=\"0 0 236 144\" xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" focusable=\"false\">\n  <defs>\n    <linearGradient id=\"cdl-chamfer\" x1=\"0%\" y1=\"0%\" x2=\"100%\" y2=\"100%\"><stop stop-color=\"#819ba9\"/><stop offset=\".48\" stop-color=\"#203949\"/><stop offset=\".77\" stop-color=\"#b68872\"/><stop offset=\"1\" stop-color=\"#263744\"/></linearGradient>\n    <radialGradient id=\"cdl-well\" cx=\"73%\" cy=\"11%\" r=\"89%\"><stop stop-color=\"#334e64\" stop-opacity=\".75\"/><stop offset=\".46\" stop-color=\"#132a3c\" stop-opacity=\".63\"/><stop offset=\"1\" stop-color=\"#0b1220\" stop-opacity=\".9\"/></radialGradient>\n  </defs>\n  <path d=\"m34 71 44-50 75-9 56 26 14 41-39 38-86 12-41-18Z\" fill=\"url(#cdl-well)\" stroke=\"#435a6c\" stroke-opacity=\".65\"/>\n  <circle cx=\"127\" cy=\"71\" r=\"45\" fill=\"none\" stroke=\"url(#cdl-chamfer)\" stroke-width=\"1.5\"/>\n  <path d=\"M114 28A45 45 0 0 1 167 52M169 86a45 45 0 0 1-46 29\" fill=\"none\" stroke=\"#92b4be\" stroke-opacity=\".38\"/>\n  <path d=\"M121.6 19.3L121.1 15.3M131.5 19.2L131.9 15.2M150.6 24.7L152.4 21.1M159 30L161.5 26.9M172 45L175.5 43M176.2 54.1L179.9 52.8M178.9 73.7L182.9 73.9M177.5 83.6L181.3 84.5M169.1 101.6L172.3 103.9M162.5 109L165.2 112M145.6 119.5L147.1 123.3M136 122.2L136.7 126.1\" fill=\"none\" stroke=\"#93acb9\" stroke-width=\".6\" stroke-opacity=\".36\"/><path d=\"M112.4 23.2L110.3 16.5M140.8 22.9L142.7 16.2M164.7 38.2L170 33.6M176.5 64L183.4 63.1M172.3 92.1L178.7 95.1M153.5 113.4L157.2 119.3M126.1 121L126 128\" fill=\"none\" stroke=\"#b8ced0\" stroke-opacity=\".62\"/>\n  <path d=\"M44 83h42l20-13h40l19-12h47m-144 37h37l18-11h25l25-15h39\" fill=\"none\" stroke=\"url(#cdl-chamfer)\" stroke-width=\"1.05\" stroke-linecap=\"round\"/>\n  <path d=\"M127 62v18m-9-9h18\" fill=\"none\" stroke=\"#748f9b\" stroke-opacity=\".35\"/>\n  <path d=\"m146 67 3.5 3.5-3.5 3.5-3.5-3.5Z\" fill=\"#e1b394\"/><path d=\"M184 104h20\" stroke=\"#879daf\" stroke-opacity=\".35\"/>\n</svg>";

function readArchivePanel({ phase, eventCount, generatedAt }) {
    if (phase === 'loading') return { message: 'Reading the release snapshot…', date: null };
    if (phase !== 'ready') return { message: 'The local release snapshot could not be read.', date: null };
    const date = typeof generatedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(generatedAt)
        ? new Date(generatedAt)
        : null;
    return {
        message: eventCount
            ? 'Times are local. A listed launch time does not confirm a launch took place.'
            : 'This release snapshot has no dated launch or news entries.',
        date: date && Number.isFinite(date.getTime()) ? date : null
    };
}

class EventCalendar {
    constructor() {
        this.spaceAPI = null;
        this.events = [];
        this.loading = true;
        this.archiveState = 'loading';
        this.archiveGeneratedAt = null;
        this.pendingArchive = null;
        this.currentDate = new Date();
        this.selectedDate = new Date();
        this.viewMode = 'month'; // month, week, day, list
        this.init();
    }

    async init() {
        const container = document.getElementById('event-calendar-container');
        if (!container) {
            console.error('Event calendar container not found');
            return;
        }

        // Initialize Space API
        if (window.SpaceAPIIntegrations) {
            const nasaApiKey = window.NASA_API_KEY || null;
            this.spaceAPI = new SpaceAPIIntegrations({ nasaApiKey });
        }

        this.render();
        this.detailTouchMode = window.matchMedia?.('(forced-colors: active) and (pointer: coarse) and (any-hover: none)');
        const clearDetailPresses = () => container.querySelectorAll('[data-calendar-touch-pressed]')
            .forEach(control => delete control.dataset.calendarTouchPressed);
        this.detailTouchMode?.addEventListener?.('change', clearDetailPresses);
        window.addEventListener('blur', clearDetailPresses);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) clearDetailPresses();
        });
        await this.loadEvents();
        this.trackEvent('event_calendar_initialized');
    }

    trackEvent(eventName, data = {}) {
        try {
            if (window.performanceMonitoring) {
                window.performanceMonitoring.recordMetric(`event_calendar_${eventName}`, 1, data);
            }
        } catch (e) { /* Silent fail */ }
    }

    /**
     * Render calendar UI
     */
    render() {
        const container = document.getElementById('event-calendar-container');
        if (!container) return;

        container.innerHTML = `
            <div class="event-calendar">
                <div class="calendar-header">
                    <div class="archive-dayline-title"><p class="archive-dayline-kicker" aria-hidden="true">RELEASE CHRONOGRAPH</p><h2>Space Events Calendar</h2></div>
                    ${ARCHIVE_DAYLINE_ART}
                    <div class="calendar-controls" role="group" aria-label="Calendar view and period">
                        <button type="button" class="view-btn active" id="view-month" data-view="month" aria-pressed="true">Month</button>
                        <button type="button" class="view-btn" id="view-week" data-view="week" aria-pressed="false">Week</button>
                        <button type="button" class="view-btn" id="view-day" data-view="day" aria-pressed="false">Day</button>
                        <button type="button" class="view-btn" id="view-list" data-view="list" aria-pressed="false">List</button>
                        <button type="button" class="nav-btn" id="prev-month" aria-label="Previous calendar period">←</button>
                        <button type="button" class="nav-btn" id="today-btn">Today</button>
                        <button type="button" class="nav-btn" id="next-month" aria-label="Next calendar period">→</button>
                    </div>
                </div>

                <div id="calendar-source">
                    <div class="archive-dayline-source-copy">
                        <span id="calendar-source-status" role="status" tabindex="-1" aria-atomic="true"></span>
                        <p class="archive-dayline-date" hidden></p>
                    </div>
                </div>
                <p class="event-source-note calendar-time-zone-note" id="calendar-time-zone-note">
                    Dates and times use your browser’s timezone: ${this.escapeHtml(this.localTimeZone())}. Source timestamps are UTC.
                </p>
                <div class="calendar-view" id="calendar-view">
                    <!-- Calendar will be rendered here -->
                </div>

                <dialog class="event-details" id="event-details" aria-labelledby="event-details-title" style="display: none;">
                    <!-- Event details will be shown here -->
                </dialog>
            </div>
        `;

        this.setupEventListeners();
        this.renderCalendar();
    }

    /**
     * Setup event listeners
     */
    setupEventListeners() {
        // View mode buttons
        const views = document.querySelectorAll('#event-calendar-container .view-btn');
        views.forEach(btn => {
            btn.addEventListener('click', () => {
                this.viewMode = btn.dataset.view;
                views.forEach(b => b.classList.remove('active'));
                views.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
                btn.classList.add('active');
                this.renderCalendar();
            });
        });

        // Navigation buttons
        document.getElementById('prev-month').addEventListener('click', () => this.stepPeriod(-1));
        document.getElementById('next-month').addEventListener('click', () => this.stepPeriod(1));
        document.getElementById('today-btn').addEventListener('click', () => this.selectDate(new Date()));
    }

    stepPeriod(direction) {
        if (this.viewMode === 'list') return;
        const date = new Date(this.currentDate);
        if (this.viewMode === 'month') {
            // Setting the month on January 31 otherwise skips February.
            const day = date.getDate();
            date.setMonth(date.getMonth() + direction, 1);
            const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
            date.setDate(Math.min(day, end.getDate()));
        } else {
            // Move by local calendar days, never by multiples of 86400s.
            date.setDate(date.getDate() + direction * (this.viewMode === 'week' ? 7 : 1));
        }
        this.selectDate(date);
    }

    /**
     * Load events from APIs
     */
    loadEvents(retry = false) {
        if (this.pendingArchive) return this.pendingArchive;
        if (retry) {
            this.loading = true;
            this.archiveState = 'loading';
            this.archiveGeneratedAt = null;
            if (this.spaceAPI) this.spaceAPI.staticFeedPromise = null;
            this.renderCalendar();
            document.getElementById('calendar-source-status')?.focus({ preventScroll: true });
        }
        this.pendingArchive = this.readArchive().finally(() => { this.pendingArchive = null; });
        return this.pendingArchive;
    }

    async readArchive() {
        if (!this.spaceAPI || typeof this.spaceAPI.getBuildCachedUpdates !== 'function') {
            this.events = [];
            this.loading = false;
            this.archiveState = 'unavailable';
            this.renderCalendar();
            return;
        }

        try {
            const snapshot = await this.spaceAPI.getBuildCachedUpdates();
            if (snapshot?.snapshotState === 'unavailable') {
                this.events = [];
                this.archiveState = 'unavailable';
                this.archiveGeneratedAt = null;
                return;
            }
            this.archiveState = 'ready';
            this.archiveGeneratedAt = snapshot.snapshotGeneratedAt || null;
            const launches = { status: 'fulfilled', value: snapshot.launches || [] };
            const news = { status: 'fulfilled', value: snapshot.news || [] };

            this.events = [];

            // Keep scheduled dates from the release snapshot accessible after
            // their date passes; a snapshot cannot verify that a launch flew.
            if (launches.status === 'fulfilled' && launches.value && launches.value.length > 0) {
                launches.value.forEach(launch => {
                    const launchDate = new Date(launch.date || launch.date_local);
                    if (Number.isFinite(launchDate.getTime())) {
                        this.events.push({
                            id: `launch-${launch.id}`,
                            title: launch.name || 'Scheduled launch',
                            date: launchDate,
                            type: 'launch',
                            description: `${launch.details || ''} Scheduled date from the published snapshot; consult the source for current launch status.`,
                            source: launch.source || 'Launch schedule snapshot',
                            link: launch.link || launch.id,
                            data: launch
                        });
                    }
                });
            }

            // Add news events (use publication date)
            if (news.status === 'fulfilled' && news.value) {
                news.value.forEach(item => {
                    if (item.pubDate && Number.isFinite(Date.parse(item.pubDate))) {
                        this.events.push({
                            id: `news-${item.link || item.title}`,
                            title: item.title || 'Space News',
                            date: new Date(item.pubDate),
                            type: 'news',
                            description: item.description || '',
                            source: item.source || 'unknown',
                            link: item.link,
                            data: item
                        });
                    }
                });
            }

            // Sort by date
            this.events.sort((a, b) => a.date - b.date);
        } catch (error) {
            this.events = [];
            this.archiveState = 'unavailable';
            this.archiveGeneratedAt = null;
            console.error('Error loading events:', error);
        } finally {
            this.loading = false;
            this.renderCalendar();
        }
    }

    /**
     * Render calendar based on view mode
     */
    renderCalendar() {
        const view = document.getElementById('calendar-view');
        if (!view) return;
        const hadDateFocus = view.contains(document.activeElement) &&
            document.activeElement.hasAttribute('data-calendar-date');
        const source = document.getElementById('calendar-source');
        const latest = this.events.at(-1)?.date;
        const reading = readArchivePanel({ phase: this.archiveState, eventCount: this.events.length, generatedAt: this.archiveGeneratedAt });
        const status = source.querySelector('[role="status"]');
        if (status.textContent !== reading.message) status.textContent = reading.message;
        const stamp = source.querySelector('.archive-dayline-date');
        const previous = stamp.querySelector('time');
        if (reading.date) {
            const iso = reading.date.toISOString();
            if (previous?.dateTime !== iso) {
                const time = document.createElement('time');
                time.dateTime = iso;
                time.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(reading.date) + ' UTC';
                stamp.replaceChildren(document.createTextNode('Snapshot generated '), time);
            }
            stamp.hidden = false;
        } else {
            stamp.hidden = true;
            stamp.replaceChildren();
        }
        source.dataset.archiveState = this.archiveState;
        source.querySelector('[data-calendar-source-action]')?.remove();
        if (this.archiveState === 'unavailable') {
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.dataset.calendarSourceAction = 'retry';
            retry.textContent = 'Retry snapshot';
            retry.addEventListener('click', () => this.loadEvents(true));
            source.appendChild(retry);
        } else if (latest && this.viewMode !== 'list') {
            const jump = document.createElement('button');
            jump.type = 'button';
            jump.dataset.calendarSourceAction = 'jump';
            jump.textContent = 'Jump to ' + latest.toLocaleDateString('en-US', { dateStyle: 'medium' });
            jump.addEventListener('click', () => {
                this.selectDate(latest);
                const target = view.querySelector('[data-calendar-date][aria-pressed=true]') ||
                    document.getElementById('view-' + this.viewMode);
                target.focus();
            });
            source.appendChild(jump);
        }
        document.querySelectorAll('#event-calendar-container .nav-btn').forEach(control => {
            control.hidden = this.viewMode === 'list';
        });

        switch (this.viewMode) {
            case 'month':
                this.renderMonthView(view);
                break;
            case 'week':
                this.renderWeekView(view);
                break;
            case 'day':
                this.renderDayView(view);
                break;
            case 'list':
                this.renderListView(view);
                break;
        }
        this.setupRenderedInteractions(view);
        this.renderEventList();
        if (hadDateFocus) view.querySelector('[data-calendar-date][aria-pressed=true]')?.focus();
    }

    setupRenderedInteractions(root) {
        root.querySelectorAll('[data-calendar-date]').forEach(control => {
            control.addEventListener('click', () => this.selectDate(new Date(control.dataset.calendarDate)));
            control.addEventListener('keydown', event => {
                if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
                const date = new Date(control.dataset.calendarDate);
                const oldGrid = control.closest('.calendar-grid');
                const previousLeft = oldGrid?.scrollLeft;
                const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
                    Home: -date.getDay(), End: 6 - date.getDay() };
                if (event.key === 'PageUp' || event.key === 'PageDown') {
                    event.preventDefault();
                    this.stepPeriod(event.key === 'PageUp' ? -1 : 1);
                } else if (Object.hasOwn(offsets, event.key)) {
                    event.preventDefault();
                    date.setDate(date.getDate() + offsets[event.key]);
                    this.selectDate(date);
                } else {
                    return;
                }
                const focusedDay = document.activeElement;
                const grid = focusedDay?.closest('.calendar-grid');
                if (oldGrid && grid && root.contains(focusedDay) && focusedDay.matches('.calendar-day[aria-pressed="true"]')) {
                    this.revealFocusedMonthDay(focusedDay, grid, previousLeft);
                }
            });
        });
        root.querySelectorAll('[data-event-id]').forEach(control => {
            this.bindDetailTouchPress(control);
            control.addEventListener('click', () => {
                delete control.dataset.calendarTouchPressed;
                this.showEventDetails(control.dataset.eventId, control);
            });
        });
    }

    revealFocusedMonthDay(day, grid, previousLeft) {
        if (grid.scrollWidth <= grid.clientWidth) return;
        // Redrawing the month replaces the scroll container. Keep the reader's
        // horizontal position first, then reveal only the clipped focused day.
        if (Math.abs(grid.scrollLeft - previousLeft) > .5) {
            grid.scrollTo({ left: previousLeft, behavior: 'instant' });
        }
        // These newly focused month buttons normally transition every property.
        // Keep the colour fades, but measure and draw the focus-ring geometry
        // immediately so it never extends past a clamped edge during the fade.
        day.style.transitionProperty = 'background-color, border-color';
        day.addEventListener('blur', () => {
            day.style.removeProperty('transition-property');
            day.style.removeProperty('outline-offset');
        }, { once: true });
        const style = getComputedStyle(day);
        const outline = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth) || 0;
        const halo = Math.max(0, outline + (parseFloat(style.outlineOffset) || 0));
        const gridLeft = grid.getBoundingClientRect().left + grid.clientLeft;
        const gridRight = gridLeft + grid.clientWidth;
        const cell = day.getBoundingClientRect();
        const left = cell.left - halo - gridLeft;
        const right = cell.right + halo - gridRight;
        const correction = left < -.25 ? left : Math.max(0, right);
        if (Math.abs(correction) > .25) {
            grid.scrollBy({ left: correction, behavior: 'instant' });
            const settled = day.getBoundingClientRect();
            // The outside ring cannot extend past the scrollable first or
            // last column. Keep it visible within that button at an edge.
            if (outline && (settled.left - halo < gridLeft - .75 || settled.right + halo > gridRight + .75)) {
                day.style.setProperty('outline-offset', `-${outline}px`, 'important');
            }
        }
    }

    // Keep the native touch click and the scroll/cancel sequence independent of this visual state.
    bindDetailTouchPress(control) {
        const clear = event => {
            if (control.dataset.calendarTouchPressed === String(event.pointerId)) {
                delete control.dataset.calendarTouchPressed;
            }
        };
        control.addEventListener('pointerdown', event => {
            if (!this.detailTouchMode?.matches || event.pointerType !== 'touch' || !event.isPrimary || event.button !== 0) return;
            control.dataset.calendarTouchPressed = String(event.pointerId);
        }, { passive: true });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
            control.addEventListener(type, clear, { passive: true });
        }
        control.addEventListener('blur', () => { delete control.dataset.calendarTouchPressed; });
    }

    /**
     * Render month view
     */
    renderMonthView(container) {
        const year = this.currentDate.getFullYear();
        const month = this.currentDate.getMonth();
        const firstDay = new Date(year, month, 1);
        const startDate = new Date(firstDay);
        startDate.setDate(startDate.getDate() - startDate.getDay());

        const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'];
        const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

        let html = `
            <div class="month-view">
                <div class="month-header">
                    <h3 id="month-heading">${monthNames[month]} ${year}</h3>
                </div>
                <div class="calendar-grid" role="group" aria-labelledby="month-heading" aria-describedby="calendar-keys">
                    <div class="calendar-weekdays">
                        ${dayNames.map(day => `<div class="weekday">${day}</div>`).join('')}
                    </div>
                    <div class="calendar-days">
        `;

        const currentDate = new Date(startDate);
        for (let week = 0; week < 6; week++) {
            for (let day = 0; day < 7; day++) {
                const dayEvents = this.getEventsForDate(currentDate);
                const isCurrentMonth = currentDate.getMonth() === month;
                const isToday = this.isToday(currentDate);
                const isSelected = this.isSameDate(currentDate, this.selectedDate);
                const dateText = currentDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
                const summary = this.events.length ? ', ' + dayEvents.length + (dayEvents.length === 1 ? ' event' : ' events') + ' in snapshot' : '';

                html += `
                    <button type="button" class="calendar-day ${!isCurrentMonth ? 'other-month' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}"
                         tabindex="${isSelected ? 0 : -1}" aria-pressed="${isSelected}" ${isToday ? 'aria-current="date"' : ''}
                         data-calendar-date="${currentDate.toISOString()}" aria-label="${dateText + summary}">
                        <div class="day-number">${currentDate.getDate()}</div>
                        <div class="day-events">
                            ${dayEvents.slice(0, 3).map(event => `
                                <div class="event-dot ${event.type}" title="${this.escapeHtml(event.title)}"></div>
                            `).join('')}
                            ${dayEvents.length > 3 ? `<div class="more-events">+${dayEvents.length - 3}</div>` : ''}
                        </div>
                    </button>
                `;

                currentDate.setDate(currentDate.getDate() + 1);
            }
        }

        html += `
                    </div>
                </div>
            </div>
        `;

        const count = this.getEventsForDate(this.selectedDate).length;
        const day = this.selectedDate.toLocaleDateString('en-US', { dateStyle: 'full' });
        container.innerHTML = html + `
            <div class="calendar-readout">
                <span role="status">${day}${this.events.length ? ' · ' + count + (count === 1 ? ' event' : ' events') + ' in this snapshot' : ''}</span>
                <button type="button" class="show-date">Open day view</button>
            </div>
            <p id="calendar-keys">Use the arrow keys to change dates and Page Up or Page Down to change months.</p>`;
        container.querySelector('.show-date').addEventListener('click', () => {
            const dayButton = document.getElementById('view-day');
            dayButton.click();
            dayButton.focus();
        });
    }

    /**
     * Render week view
     */
    renderWeekView(container) {
        const startOfWeek = new Date(this.currentDate);
        startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6);
        const formatDate = date => date.toLocaleDateString('en-US', { dateStyle: 'medium' });

        const html = `
            <div class="week-view">
                <h3>${formatDate(startOfWeek)} – ${formatDate(endOfWeek)}</h3>
                <div class="week-header">
                    ${Array.from({ length: 7 }, (_, i) => {
            const date = new Date(startOfWeek);
            date.setDate(date.getDate() + i);
            const dayEvents = this.getEventsForDate(date);
            return `
                            <div class="week-day ${this.isToday(date) ? 'today' : ''}">
                                <div class="week-day-name">${date.toLocaleDateString('en-US', { weekday: 'short' })}</div>
                                <div class="week-day-number">${date.getDate()}</div>
                                <div class="week-day-events">
                                    ${dayEvents.map(event => `
                                        <button type="button" class="week-event ${event.type}" data-event-id="${this.escapeHtml(event.id)}">
                                            <div class="event-time">${this.formatTime(event.date)}</div>
                                            <div class="event-title">${this.escapeHtml(event.title)}</div>
                                        </button>
                                    `).join('')}
                                </div>
                            </div>
                        `;
        }).join('')}
                </div>
            </div>
        `;

        container.innerHTML = html;
    }

    /**
     * Render day view
     */
    renderDayView(container) {
        const dayEvents = this.getEventsForDate(this.currentDate);
        const dateStr = this.currentDate.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });

        const html = `
            <div class="day-view">
                <div class="day-header">
                    <h3>${dateStr}</h3>
                </div>
                <div class="day-events-list">
                    ${dayEvents.length > 0 ? dayEvents.map(event => `
                        <button type="button" class="day-event-card ${event.type}" data-event-id="${this.escapeHtml(event.id)}">
                            <div class="event-time">${this.formatTime(event.date)}</div>
                            <div class="event-content">
                                <h4>${this.escapeHtml(event.title)}</h4>
                                <p>${this.escapeHtml(event.description || '')}</p>
                                ${event.link ? '<span class="event-source-note">Source link available in details</span>' : ''}
                            </div>
                        </button>
                    `).join('') : '<p class="no-events">' + this.archiveEmptyMessage('day') + '</p>'}
                </div>
            </div>
        `;

        container.innerHTML = html;
    }

    /**
     * Render list view
     */
    renderListView(container) {
        const listedEvents = [...this.events]
            .sort((a, b) => {
                const now = Date.now();
                const aFuture = a.date.getTime() >= now;
                const bFuture = b.date.getTime() >= now;
                if (aFuture !== bFuture) return aFuture ? -1 : 1;
                return aFuture ? a.date - b.date : b.date - a.date;
            })
            .slice(0, 50);

        const html = `
            <div class="list-view">
                <h3>Mission Snapshot</h3>
                <div class="events-list">
                    ${listedEvents.length > 0 ? listedEvents.map(event => `
                        <button type="button" class="list-event-item ${event.type}" data-event-id="${this.escapeHtml(event.id)}">
                            <div class="event-date">
                                <div class="event-month">${event.date.toLocaleDateString('en-US', { month: 'short' })}</div>
                                <div class="event-day">${event.date.getDate()}</div>
                                <div class="event-year">${event.date.getFullYear()}</div>
                            </div>
                            <div class="event-info">
                                <h4>${this.escapeHtml(event.title)}</h4>
                                <p>${this.escapeHtml(event.description || '')}</p>
                                <div class="event-meta">
                                    <span class="event-type">${event.type}</span>
                                    <time class="event-time" datetime="${event.date.toISOString()}">${this.formatLocalEventTime(event.date)}</time>
                                </div>
                            </div>
                        </button>
                    `).join('') : '<p class="no-events">' + this.archiveEmptyMessage('list') + '</p>'}
                </div>
            </div>
        `;

        container.innerHTML = html;
    }

    archiveEmptyMessage(view) {
        if (this.archiveState === 'loading') return 'Reading the release snapshot…';
        if (this.archiveState === 'unavailable') return 'Calendar records are unavailable until the release snapshot can be read.';
        return view === 'day'
            ? 'No records for this day in the available snapshot.'
            : 'No dated launch or news entries in this release snapshot.';
    }

    /**
     * Render event list sidebar
     */
    renderEventList() {
        const todayEvents = this.getEventsForDate(new Date());
        const futureEvents = this.events.filter(e => e.date >= new Date()).slice(0, 5);
        const upcomingEvents = futureEvents.length
            ? futureEvents
            : [...this.events].sort((a, b) => b.date - a.date).slice(0, 5);

        document.querySelector('.event-list-sidebar')?.remove();
        if (!this.events.length) return;
        {
            const calendar = document.querySelector('.event-calendar');
            if (calendar) {
                const sidebar = document.createElement('div');
                sidebar.className = 'event-list-sidebar';
                sidebar.innerHTML = `
                    <h4>Today's Events</h4>
                    <div class="today-events">
                        ${todayEvents.length > 0 ? todayEvents.map(event => `
                            <button type="button" class="sidebar-event ${event.type}" data-event-id="${this.escapeHtml(event.id)}">
                                <div class="event-time-small">${this.formatTime(event.date)}</div>
                                <div class="event-title-small">${this.escapeHtml(event.title)}</div>
                            </button>
                        `).join('') : '<p class="no-events-small">No records for today in this snapshot.</p>'}
                    </div>
                    <h4>${futureEvents.length ? 'Scheduled in this snapshot' : 'Latest snapshot'}</h4>
                    <div class="upcoming-events">
                        ${upcomingEvents.map(event => `
                            <button type="button" class="sidebar-event ${event.type}" data-event-id="${this.escapeHtml(event.id)}">
                                <div class="event-date-small">${event.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
                                <div class="event-title-small">${this.escapeHtml(event.title)}</div>
                            </button>
                        `).join('')}
                    </div>
                `;
                calendar.appendChild(sidebar);
                this.setupRenderedInteractions(sidebar);
            }
        }
    }

    /**
     * Get events for a specific date
     */
    getEventsForDate(date) {
        return this.events.filter(event => {
            return this.isSameDate(new Date(event.date), date);
        });
    }

    /**
     * Check if two dates are the same day
     */
    isSameDate(date1, date2) {
        return date1.getFullYear() === date2.getFullYear() &&
            date1.getMonth() === date2.getMonth() &&
            date1.getDate() === date2.getDate();
    }

    /**
     * Check if date is today
     */
    isToday(date) {
        return this.isSameDate(date, new Date());
    }

    /**
     * Format time
     */
    formatTime(date) {
        return date.toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    }

    localTimeZone() {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'browser local time';
    }

    eventUtcOffset(date) {
        const minutes = -date.getTimezoneOffset();
        const sign = minutes < 0 ? '-' : '+';
        const absolute = Math.abs(minutes);
        const two = number => String(number).padStart(2, '0');
        return 'UTC' + sign + two(Math.floor(absolute / 60)) + ':' + two(absolute % 60);
    }

    formatLocalEventTime(date) {
        return this.formatTime(date) + ' (' + this.eventUtcOffset(date) + ')';
    }

    formatArchiveUtc(date) {
        return new Intl.DateTimeFormat('en-US', {
            month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric',
            minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short'
        }).format(date);
    }

    /**
     * Select a date
     */
    selectDate(date) {
        this.selectedDate = new Date(date);
        this.currentDate = new Date(date);
        this.renderCalendar();
    }

    /**
     * Show event details
     */
    showEventDetails(eventId, opener) {
        const event = this.events.find(e => e.id === eventId);
        if (!event) return;

        const details = document.getElementById('event-details');
        if (!details) return;
        const safeLink = this.safeExternalUrl(event.link);

        details.style.display = 'block';
        details.innerHTML = `
            <div class="event-details-content">
                <button type="button" class="close-details" aria-label="Close event details">&times;</button>
                <h3 id="event-details-title">${this.escapeHtml(event.title)}</h3>
                <div class="event-details-meta">
                    <span class="event-type-badge ${event.type}">${event.type}</span>
                    <time class="event-date-full" datetime="${event.date.toISOString()}">${event.date.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        })}, ${this.formatLocalEventTime(event.date)} local time</time>
                    <span class="event-source-note event-archived-utc">Source UTC:
                        <time datetime="${event.date.toISOString()}">${this.formatArchiveUtc(event.date)}</time>
                    </span>
                </div>
                <div class="event-description">
                    ${this.escapeHtml(event.description || 'No description available.')}
                </div>
                ${safeLink ? `
                    <a href="${safeLink}" target="_blank" rel="noopener noreferrer" class="event-link">
                        Open source →
                    </a>
                ` : ''}
            </div>
        `;
        const finish = () => {
            details.style.display = 'none';
            if (opener?.isConnected) opener.focus();
        };
        const modal = typeof details.showModal === 'function';
        if (modal) {
            details.addEventListener('close', finish, { once: true });
            details.showModal();
        }
        details.querySelector('.close-details')?.addEventListener('click', () => {
            if (modal) details.close();
            else finish();
        });
        details.querySelector('.close-details')?.focus();
    }

    escapeHtml(value) {
        const element = document.createElement('span');
        element.textContent = String(value ?? '');
        return element.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
    }

    safeExternalUrl(value) {
        try {
            const url = new URL(value);
            return url.protocol === 'https:' ? this.escapeHtml(url.href) : '';
        } catch { return ''; }
    }
}

// Initialize calendar when DOM is ready
let eventCalendarInstance = null;

function initEventCalendar() {
    if (!eventCalendarInstance) {
        eventCalendarInstance = new EventCalendar();
        window.eventCalendar = eventCalendarInstance;
    }
    return eventCalendarInstance;
}

function startEventCalendar() {
    const container = document.getElementById('event-calendar-container');
    if (container?.mountCalendarWhenIdle) container.mountCalendarWhenIdle(initEventCalendar);
    else initEventCalendar();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startEventCalendar, { once: true });
} else {
    startEventCalendar();
}

// Make available globally
window.EventCalendar = EventCalendar;
window.eventCalendar = eventCalendarInstance;
