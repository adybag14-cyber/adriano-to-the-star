/* Adriano To The Star: free browser-local mission session planner. */
(function () {
    'use strict';
    const key = 'ita_mission_plan_v1';
    const experiences = {
        tracker: {name:'Stellar Neighbourhood Tracker',url:'tracker.html',task:'Map the nearest systems and compare parsec/light-year distances.'},
        maps: {name:'Interactive Star Maps',url:'star-maps.html',task:'Change projections and derive physical context from the selected system.'},
        education: {name:'Galactic Education',url:'education.html',task:'Inspect high-resolution planetary surfaces and compare atmospheric context.'},
        database: {name:'Kepler Database',url:'database.html',task:'Filter the catalogue and record how selection criteria change the sample.'},
        pioneer: {name:'Exoplanet Pioneer',url:'exoplanet-pioneer.html',task:'Run a resource and mission-design scenario, then reflect on model limitations.'}
    };
    const focusTasks = {
        astrometry:'Explain the reference frame, parallax proxy, and uncertainty boundary.',
        exoplanets:'Compare transit, radial-velocity, and survey selection effects.',
        planetary:'Compare radius, temperature, surface, and atmospheric assumptions.',
        missions:'Identify constraints, trade-offs, failure modes, and evidence sources.'
    };
    const durations = [30,60,90,120];
    const el = id => document.getElementById(id);
    const offsetLabel = date => {
        const minutes = -date.getTimezoneOffset();
        const digits = number => String(number).padStart(2,'0');
        return `UTC${minutes < 0 ? '−' : '+'}${digits(Math.floor(Math.abs(minutes)/60))}:${digits(Math.abs(minutes)%60)}`;
    };
    const localField = date => new Date(date.getTime() - date.getTimezoneOffset()*60000)
        .toISOString().slice(0,-1).replace(/\.000$/,'').replace(/:00$/,'');
    function localOccurrences(value) {
        if (!value) return [];
        const wall = Date.parse(value + 'Z');
        if (!Number.isFinite(wall)) return [];
        // Read the browser's offsets on both sides of the day, then round-trip
        // each possible instant. This handles skipped slots and offsets that
        // change by less than an hour, without assuming which zone is active.
        const offsets = new Set();
        for (let hour = -36; hour <= 36; hour += 6) {
            const offset = new Date(wall + hour*3600000).getTimezoneOffset();
            if (Number.isFinite(offset)) offsets.add(offset);
        }
        return Array.from(offsets, offset => new Date(wall + offset*60000))
            .filter(date => Number.isFinite(date.getTime()) && date.getTime() - date.getTimezoneOffset()*60000 === wall)
            .sort((a,b) => a-b);
    }
    class Planner {
        constructor() {
            this.plan = null;
            this.generatedFrom = null;
            this.stale = false;
            this.lastStart = null;
            this.choices = [];
        }
        init() {
            const form = el('mission-plan-form');
            // Native backward tabbing can scroll a segmented date field under the fixed header.
            form.addEventListener('focusin', ({target}) => {
                if (!target.matches('input, select, button')) return;
                requestAnimationFrame(() => {
                    if (document.activeElement !== target) return;
                    const header = document.querySelector('header.site-header');
                    if (!header || !['fixed','sticky'].includes(getComputedStyle(header).position)) return;
                    const field = target.getBoundingClientRect(), bar = header.getBoundingClientRect();
                    if (bar.bottom <= 0 || bar.top > Math.max(0, field.bottom) || bar.bottom + 8 <= field.top ||
                        field.left >= bar.right || field.right <= bar.left) return;
                    window.scrollBy({top: field.top - bar.bottom - 8, behavior: 'instant'});
                });
            });
            el('mission-time-zone').textContent = `Browser time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'}.`;
            form.addEventListener('submit', event => { event.preventDefault(); this.generate(); });
            const edited = event => {
                if (event.target === el('mission-start')) {
                    event.target.removeAttribute('aria-invalid');
                    this.syncStart();
                }
                this.flagChanges();
            };
            form.addEventListener('input', edited);
            form.addEventListener('change', edited);
            el('save-mission-plan').addEventListener('click', () => this.save());
            el('export-mission-plan').addEventListener('click', () => this.exportCalendar());
            el('clear-mission-plan').addEventListener('click', () => this.clear());
            let saved = null;
            try { saved = localStorage.getItem(key); }
            catch { /* Storage may be disabled. Drafting still works. */ }
            if (saved) {
                try {
                    const plan = JSON.parse(saved);
                    if (!plan || plan.version !== 1 || !Object.hasOwn(experiences,plan.experience) ||
                            !Object.hasOwn(focusTasks,plan.focus) || !durations.includes(plan.duration) ||
                            (plan.start !== null && !Number.isFinite(Date.parse(plan.start)))) {
                        throw new Error('Invalid saved plan');
                    }
                    this.plan = plan;
                    this.restoreControls();
                    this.render();
                    this.status('Loaded the plan saved in this browser.');
                } catch {
                    this.plan = null;
                    this.generatedFrom = null;
                    this.status('This browser’s saved plan could not be read. You can generate a new one.');
                }
            }
            this.syncStart();
            const standby = el('mission-plan-standby');
            if (standby.contains(document.activeElement)) {
                standby.addEventListener('focusout', event => {
                    if (!standby.contains(event.relatedTarget)) standby.hidden = true;
                });
            } else standby.hidden = true;
            form.hidden = false;
            el('mission-plan-output').hidden = false;
            this.watchFocusCaption();
        }

        watchFocusCaption() {
            const select = el('mission-focus');
            const caption = el('mission-focus-caption');
            if (!caption) return;
            const measure = document.createElement('div');
            measure.inert = true;
            measure.setAttribute('aria-hidden', 'true');
            Object.assign(measure.style, {
                position: 'fixed', inset: '0 auto auto 0', width: '0', height: '0',
                visibility: 'hidden', overflow: 'hidden', contain: 'strict', pointerEvents: 'none'
            });
            const probe = document.createElement('select');
            probe.tabIndex = -1;
            const option = new Option();
            probe.append(option);
            measure.append(probe);
            const metricProperties = ['font-family', 'font-size', 'font-style', 'font-weight', 'font-stretch',
                'line-height', 'letter-spacing', 'text-transform', 'text-indent', 'direction', 'writing-mode', 'appearance',
                'padding-inline-start', 'padding-inline-end', 'border-inline-start-width', 'border-inline-end-width',
                'border-inline-start-style', 'border-inline-end-style', 'box-sizing'];
            const sizing = {
                position: 'fixed', top: '0', left: '0', width: 'max-content', 'inline-size': 'max-content',
                'min-width': '0', 'min-inline-size': '0', 'max-width': 'none', 'max-inline-size': 'none',
                display: 'inline-block', margin: '0'
            };
            Object.entries(sizing).forEach(([property, value]) => probe.style.setProperty(property, value, 'important'));
            let lastMetrics = '';
            const update = () => {
                const name = select.selectedOptions[0]?.label || '';
                const available = select.getBoundingClientRect().width;
                if (!name || !available) {
                    caption.hidden = true;
                    lastMetrics = '';
                    return;
                }
                const style = getComputedStyle(select);
                const metrics = metricProperties.map(property => style.getPropertyValue(property));
                const key = JSON.stringify([name, available, ...metrics]);
                if (lastMetrics === key) return;
                lastMetrics = key;
                // Compare with the browser's native single-option width so the
                // indicator is measured, not estimated from a font-size ratio.
                // The probe is inert, never participates in the form and is
                // removed after layout before the document can paint.
                metricProperties.forEach((property, n) => probe.style.setProperty(property, metrics[n], 'important'));
                option.text = name;
                document.body.append(measure);
                const needed = probe.getBoundingClientRect().width;
                measure.remove();
                const needsCaption = needed > available + .5;
                if (needsCaption && caption.textContent !== name) caption.textContent = name;
                caption.hidden = !needsCaption;
            };
            select.addEventListener('input', update);
            select.addEventListener('change', update);
            select.addEventListener('focus', update);
            if (typeof ResizeObserver === 'function') new ResizeObserver(update).observe(select);
            window.addEventListener('resize', update, { passive:true });
            document.fonts?.ready.then(() => {
                lastMetrics = '';
                update();
            });
            update();
        }
        readFields() {
            return ['experience','focus','duration','start','occurrence'].map(field => el('mission-' + field).value);
        }
        syncStart(savedStart = null) {
            const value = el('mission-start').value;
            const select = el('mission-occurrence');
            if (value !== this.lastStart) {
                this.lastStart = value;
                this.choices = localOccurrences(value);
                const repeat = this.choices.length > 1;
                select.replaceChildren();
                el('mission-time-choices').hidden = !repeat;
                select.required = repeat;
                if (repeat) {
                    select.add(new Option('Choose an occurrence',''));
                    this.choices.forEach((date,index) => {
                        select.add(new Option(`${index === 0 ? 'Earlier' : 'Later'} · ${offsetLabel(date)}`,date.toISOString()));
                    });
                }
            }
            if (savedStart && this.choices.length > 1) {
                const exact = new Date(savedStart).toISOString();
                if (Array.from(select.options).some(option => option.value === exact)) select.value = exact;
            }
        }
        restoreControls() {
            const plan = this.plan;
            for (const [name,value] of [['experience',plan.experience],['focus',plan.focus],['duration',String(plan.duration)]]) {
                el('mission-' + name).value = value;
            }
            el('mission-start').value = plan.start ? localField(new Date(plan.start)) : '';
            this.syncStart(plan.start);
        }
        flagChanges() {
            if (!this.generatedFrom || this.stale || this.readFields().every((value,index) => value === this.generatedFrom[index])) return;
            this.stale = true;
            const target = el('mission-plan-output');
            target.dataset.stale = '';
            target.querySelector('.planner-stage').textContent = '02 / PREVIOUS READOUT';
            const cue = document.createElement('p');
            cue.className = 'planner-revision';
            cue.textContent = 'These results are from before your changes. Generate a fresh route to save or download it.';
            target.querySelector('h3').after(cue);
            this.setActions(false);
            this.status('Route inputs changed. Generate again before saving or downloading.');
        }
        generate() {
            this.syncStart();
            this.flagChanges();
            const [experience,focus,durationValue,start,occurrence] = this.readFields();
            const duration = Number(durationValue);
            if (!Object.hasOwn(experiences,experience) || !Object.hasOwn(focusTasks,focus) || !durations.includes(duration)) return;
            if (start && !this.choices.length) {
                el('mission-start').setAttribute('aria-invalid','true');
                this.status('This local time does not occur on that date in your browser’s time zone. Choose another time.');
                el('mission-start').focus();
                return;
            }
            if (this.choices.length > 1 && !this.choices.some(date => date.toISOString() === occurrence)) {
                this.status('Choose the earlier or later occurrence to generate this route.');
                el('mission-occurrence').focus();
                return;
            }
            el('mission-start').removeAttribute('aria-invalid');
            const iso = this.choices.length > 1 ? occurrence : this.choices[0]?.toISOString() || null;
            this.plan = {version:1,experience,focus,duration,start:iso,createdAt:new Date().toISOString()};
            this.render();
            this.status('Route generated. It has not been booked or sent anywhere.');
        }
        render() {
            if (!this.plan) return;
            this.generatedFrom = this.readFields();
            this.stale = false;
            const x = experiences[this.plan.experience];
            const steps = [
                "Briefing (5 min): review the page's source and limitation notes.",
                x.task,
                focusTasks[this.plan.focus],
                `Synthesis: record two findings and one uncertainty before the ${this.plan.duration}-minute session ends.`
            ];
            const target = el('mission-plan-output');
            target.replaceChildren();
            target.dataset.generated = 'true';
            delete target.dataset.stale;
            const plate = document.createElement('p');
            plate.className = 'planner-stage';
            plate.textContent = '02 / ROUTE READOUT';
            const heading = document.createElement('h3');
            heading.textContent = `${x.name} · ${this.plan.duration} minutes`;
            const when = document.createElement('p');
            const start = this.plan.start ? new Date(this.plan.start) : null;
            when.textContent = start ? `Planned start: ${start.toLocaleString()} (${offsetLabel(start)})` :
                'No start time selected. A calendar download will use one hour from the time you download it.';
            const list = document.createElement('ol');
            steps.forEach(text => {
                const item = document.createElement('li');
                const line = document.createElement('span');
                line.textContent = text;
                item.append(line);
                list.append(item);
            });
            const link = document.createElement('a');
            link.href = x.url;
            link.textContent = `Open ${x.name}`;
            target.append(plate,heading,when,list,link);
            this.setActions(true);
        }
        setActions(enabled) {
            el('save-mission-plan').disabled = !enabled;
            el('export-mission-plan').disabled = !enabled;
        }
        current() {
            this.flagChanges();
            return this.plan && !this.stale;
        }
        save() {
            if (!this.current()) return;
            try {
                localStorage.setItem(key,JSON.stringify(this.plan));
                this.status('Plan saved in this browser only. No reservation was created.');
            } catch {
                this.status('This browser did not allow saving. Your current route is still available here.');
            }
        }
        exportCalendar() {
            if (!this.current()) return;
            let url;
            try {
                const x = experiences[this.plan.experience];
                const start = this.plan.start ? new Date(this.plan.start) : new Date(Date.now()+3600000);
                const end = new Date(start.getTime()+this.plan.duration*60000);
                const stamp = date => date.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
                const escape = value => String(value).replace(/[\\,;]/g, char => `\\${char}`).replace(/\n/g,'\\n');
                const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Adriano To The Star//Mission Planner//EN','BEGIN:VEVENT',
                    `UID:${crypto.randomUUID()}@adrianotothestar.com`,`DTSTAMP:${stamp(new Date())}`,
                    `DTSTART:${stamp(start)}`,`DTEND:${stamp(end)}`,`SUMMARY:${escape(`I.T.A: ${x.name}`)}`,
                    `DESCRIPTION:${escape(`${x.task} Open https://adrianotothestar.com/${x.url}`)}`,
                    `URL:https://adrianotothestar.com/${x.url}`,'END:VEVENT','END:VCALENDAR',''].join('\r\n');
                const file = new Blob([ics],{type:'text/calendar'});
                url = URL.createObjectURL(file);
                const link = Object.assign(document.createElement('a'),{href:url,download:'ita-mission-session.ics'});
                link.click();
                this.status('Calendar download requested. Check your browser’s downloads.');
            } catch {
                this.status('Could not start the calendar download. Your current route is still available here.');
            } finally {
                if (url) setTimeout(() => URL.revokeObjectURL(url),1000);
            }
        }
        clear() {
            let removed = true;
            try { localStorage.removeItem(key); }
            catch { removed = false; }
            this.plan = null;
            this.generatedFrom = null;
            this.stale = false;
            const output = el('mission-plan-output');
            delete output.dataset.generated;
            delete output.dataset.stale;
            output.innerHTML = '<p class="planner-stage">02 / ROUTE READOUT</p><h3>Your route will appear here</h3><p>Choose the controls above and generate a self-guided session.</p>';
            this.setActions(false);
            this.status(removed ? 'Local plan cleared.' : 'Current route cleared. This browser did not allow access to saved plans.');
        }
        status(message) { el('mission-plan-status').textContent = message; }
    }
    const init = () => { const planner = new Planner(); planner.init(); window.missionPlanner = planner; };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
    else init();
})();
