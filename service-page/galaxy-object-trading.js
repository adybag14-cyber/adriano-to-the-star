(() => {
    'use strict';
    const KEY = 'ita_galaxy_exchange_sim_v1';
    const LOCK = KEY + ':mutations';
    const EXAMPLES = [
        ['Kepler-186 f', '8120608', 142],
        ['Kepler-452 b', '8311864', 310],
        ['Kepler-62 f', '9002278', 85],
        ['TOI-700 d', 'TOI-700', 205],
        ['TRAPPIST-1 e', 'TRAPPIST-1', 175],
        ['Proxima Centauri b', 'Proxima Cen', 240]
    ];
    const list = document.getElementById('trading-container');
    const source = document.querySelector('.exchange-status');
    const note = document.getElementById('exchange-status-text');
    const retry = document.getElementById('exchange-retry');
    const reset = document.getElementById('exchange-reset');
    if (!list || !source || !note || !retry || !reset) return;
    const cards = [];
    let record = null;
    let phase = 'standby';
    let busy = false;
    let refreshNeeded = false;
    let retryFocus = null;

    const words = new Intl.NumberFormat();
    const displayed = amount => words.format(amount);
    const validCredits = value => Number.isSafeInteger(value) && value >= 0;
    const amountOf = (row, entry) => row && Object.hasOwn(row, entry.id) ? row[entry.id] : entry.initial;
    const newNode = (tag, className, message) => {
        const n = document.createElement(tag);
        if (className) n.className = className;
        if (message) n.textContent = message;
        return n;
    };
    function lockManager() {
        try {
            const manager = navigator.locks;
            return typeof manager?.request === 'function' ? manager : null;
        } catch {
            return null;
        }
    }
    function readLedger() {
        let raw;
        try {
            raw = localStorage.getItem(KEY);
        } catch {
            return { kind: 'access' };
        }
        if (raw === null) return { kind: 'ok', record: {} };
        try {
            const value = JSON.parse(raw);
            if (!value || typeof value !== 'object' || Array.isArray(value)) return { kind: 'unreadable' };
            for (const [, id] of EXAMPLES) {
                if (Object.hasOwn(value, id) && !validCredits(value[id])) return { kind: 'unreadable' };
            }
            return { kind: 'ok', record: value };
        } catch {
            return { kind: 'unreadable' };
        }
    }
    function announce(message) {
        if (note.textContent !== message) note.textContent = message;
    }
    function setView(mode) {
        phase = mode;
        source.dataset.ledgerState = mode;
        const canEdit = mode === 'ready' && !busy;
        retry.hidden = mode === 'ready' || mode === 'standby';
        retry.setAttribute('aria-disabled', String(busy));
        reset.hidden = false;
        reset.setAttribute('aria-disabled', String(!canEdit));
        for (const entry of cards) {
            const amount = amountOf(record, entry);
            const label = record && Object.hasOwn(record, entry.id) ? 'Recorded fictional bid' : 'Fictional starting amount';
            entry.label.textContent = !record ? 'Example starting amount'
                : mode === 'unavailable' && Object.hasOwn(record, entry.id) ? 'Last readable fictional bid'
                : label;
            entry.amount.textContent = displayed(amount) + ' credits';
            entry.input.min = amount < Number.MAX_SAFE_INTEGER ? String(amount + 1) : String(amount);
            entry.input.readOnly = !canEdit;
            entry.submit.setAttribute('aria-disabled', String(!canEdit));
            if (!entry.dirty) {
                entry.input.value = amount <= Number.MAX_SAFE_INTEGER - 10 ? String(amount + 10) : '';
            }
        }
    }
    function readOnly(why, trigger) {
        if (trigger?.isConnected) retryFocus = trigger;
        setView('unavailable');
        announce(why);
    }
    function unavailableMessage(kind) {
        return kind === 'unreadable'
            ? 'The stored bids could not be read. The browser record was left unchanged. The catalogue is read-only until you retry.'
            : 'Browser storage could not be read. Your saved bids may still be there. The catalogue is read-only until you retry.';
    }
    function refresh(options = {}) {
        const result = readLedger();
        if (result.kind !== 'ok') {
            readOnly(unavailableMessage(result.kind), options.trigger);
            return false;
        }
        record = result.record;
        if (!lockManager()) {
            readOnly('Bids can be read, but this browser cannot coordinate saving across tabs. The ledger is read-only.', options.trigger);
            return false;
        }
        setView('ready');
        announce(options.message || 'Browser ledger ready. All credits shown here are fictional.');
        return true;
    }
    async function mutate(apply, trigger) {
        if (busy || phase !== 'ready') return;
        const manager = lockManager();
        if (!manager) {
            readOnly('This browser cannot coordinate saving across tabs. No action was taken.', trigger);
            return;
        }
        busy = true;
        setView('ready');
        let result;
        try {
            result = await manager.request(LOCK, { mode: 'exclusive' }, () => {
                const latest = readLedger();
                if (latest.kind !== 'ok') return { kind: latest.kind };
                const change = apply(latest.record);
                if (change.kind !== 'write' && change.kind !== 'reset') return change;
                const serialized = change.kind === 'reset' ? null : JSON.stringify(change.record);
                try {
                    if (serialized === null) localStorage.removeItem(KEY);
                    else localStorage.setItem(KEY, serialized);
                } catch {
                    return { kind: change.kind === 'reset' ? 'removeFailed' : 'writeFailed' };
                }
                try {
                    if (localStorage.getItem(KEY) !== serialized) return { kind: 'unconfirmed' };
                } catch {
                    return { kind: 'unconfirmed' };
                }
                return { ...change, kind: 'confirmed' };
            });
        } catch {
            result = { kind: 'lockFailed' };
        } finally {
            busy = false;
        }
        if (result.kind === 'confirmed') {
            record = result.record;
            if (result.entry && result.entry.revision === result.revision) result.entry.dirty = false;
            setView('ready');
            announce(result.message);
        } else if (result.kind === 'higherRequired') {
            record = result.record;
            setView('ready');
            announce(result.message);
            if (document.activeElement === trigger) result.entry.input.focus({ preventScroll: true });
        } else {
            const message = result.kind === 'writeFailed'
                ? 'The bid could not be saved. Your typed amount is still here. Retry browser storage before trying again.'
                : result.kind === 'removeFailed'
                    ? 'The ledger could not be reset. No reset was confirmed. Retry browser storage before trying again.'
                    : result.kind === 'unconfirmed'
                        ? 'The browser did not confirm the change. Retry storage to check what was recorded before repeating it.'
                        : result.kind === 'lockFailed'
                            ? 'The browser could not coordinate this update. No change was confirmed. Retry browser storage.'
                            : unavailableMessage(result.kind);
            readOnly(message, trigger);
        }
        if (refreshNeeded) {
            refreshNeeded = false;
            // An unrelated storage change must not wipe a local failure message or draft.
            if (phase === 'ready') refresh({ message: note.textContent });
        }
    }
    function submitBid(event, entry) {
        event.preventDefault();
        if (busy || phase !== 'ready') return;
        const raw = entry.input.value;
        const value = Number(raw);
        if (!/^\d+$/.test(raw) || !validCredits(value)) {
            announce('Enter a whole number of fictional credits. Decimal credits are not recorded.');
            entry.input.focus({ preventScroll: true });
            return;
        }
        const revision = entry.revision;
        const active = document.activeElement;
        const trigger = active === entry.input || active === entry.submit ? active : entry.submit;
        mutate(latest => {
            const current = amountOf(latest, entry);
            if (value <= current) {
                return { kind: 'higherRequired', entry, record: latest,
                    message: 'A bid for ' + entry.name + ' must be higher than ' + displayed(current) + ' fictional credits.' };
            }
            return { kind: 'write', record: { ...latest, [entry.id]: value }, entry, revision,
                message: 'Recorded ' + displayed(value) + ' fictional credits for ' + entry.name + ' in this browser.' };
        }, trigger);
    }

    EXAMPLES.forEach(([name, id, initial], index) => {
        const card = newNode('article', 'object-card');
        const code = newNode('p', 'card-id', 'CATALOGUE / ' + id);
        const title = newNode('h3', '', name);
        const stats = newNode('div', 'card-stats');
        const label = newNode('span', '', 'Example starting amount');
        const amount = newNode('strong', '', displayed(initial) + ' credits');
        stats.append(label, amount);
        const form = newNode('form', 'bid-form');
        form.noValidate = true;
        const tag = newNode('label', '', 'Your fictional-credit bid');
        const input = newNode('input');
        input.id = 'bid-' + index;
        tag.htmlFor = input.id;
        input.type = 'number';
        input.inputMode = 'numeric';
        input.step = '1';
        input.required = true;
        input.max = String(Number.MAX_SAFE_INTEGER);
        const submit = newNode('button', 'bid-button', 'Record simulated bid');
        submit.type = 'submit';
        submit.setAttribute('data-ita-charge', '');
        const entry = { name, id, initial, label, amount, input, submit, dirty: false, revision: 0 };
        input.addEventListener('input', () => { entry.dirty = true; ++entry.revision; });
        form.addEventListener('submit', event => submitBid(event, entry));
        form.append(tag, input, submit);
        card.append(code, title, stats, form);
        list.append(card);
        cards.push(entry);
    });

    retry.addEventListener('click', () => {
        if (busy) return;
        if (refresh({ message: 'Browser storage is ready. Check saved amounts before trying again.' })) {
            const go = retryFocus?.isConnected ? retryFocus : note;
            retryFocus = null;
            go.focus({ preventScroll: true });
        }
    });
    reset.addEventListener('click', () => {
        if (busy || phase !== 'ready') return;
        if (!window.confirm('Reset stored fictional bids in this browser? Unsaved typed amounts will stay.')) return;
        mutate(() => ({ kind: 'reset', record: {}, message: 'Stored fictional bids were reset. Other site data was not changed.' }), reset);
    });
    window.addEventListener('storage', event => {
        let isLocal = false;
        try { isLocal = event.storageArea === localStorage; } catch {/* Restricted storage is handled by Retry. */}
        if (!isLocal || (event.key !== KEY && event.key !== null)) return;
        if (busy) refreshNeeded = true;
        else if (phase === 'ready') refresh({ message: 'Fictional bids were updated in another tab.' });
    });
    refresh();
})();
