/**
 * Optional, page-local keyboard help. Native dialogs, inputs and menus retain
 * ownership of their keys. Nothing is written to browser storage.
 */
class KeyboardShortcuts {
    constructor() {
        this.shortcuts = new Map();
        this.enabled = true;
        this.dialog = null;
        this.trigger = null;
        this.opener = null;

        this.register('?', () => this.toggleHelp(), { description: 'Open keyboard shortcuts' });
        this.register('/', () => this.focusSearch(), {
            description: 'Focus the page search',
            available: () => Boolean(this.searchInput())
        });
        this.register('ctrl+k', () => this.focusSearch(), {
            description: 'Focus the page search',
            available: () => Boolean(this.searchInput())
        });
        this.register('t', () => {
            const button = this.themeButton();
            if (!button) return false;
            button.focus({ preventScroll: true });
            button.click();
            return true;
        }, { description: 'Open theme choices', available: () => Boolean(this.themeButton()) });
        this.register('j', () => this.scrollBy(100), { description: 'Scroll down', repeat: true });
        this.register('k', () => this.scrollBy(-100), { description: 'Scroll up', repeat: true });

        this.createHelp();
        document.addEventListener('keydown', (event) => this.handleKey(event));
    }

    register(key, handler, options = {}) {
        if (typeof handler !== 'function' || typeof key !== 'string') return;
        this.shortcuts.set(key, {
            handler,
            description: options.description || '',
            available: typeof options.available === 'function' ? options.available : () => true,
            repeat: options.repeat === true,
            preventDefault: options.preventDefault !== false
        });
    }

    isVisible(target) {
        if (!(target instanceof HTMLElement) || !target.isConnected || target.matches(':disabled')) return false;
        if (target.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
        for (let parent = target.parentElement; parent; parent = parent.parentElement) {
            if (parent.matches('details:not([open])') &&
                !parent.querySelector(':scope > summary')?.contains(target)) return false;
        }
        const style = getComputedStyle(target);
        return style.visibility === 'visible' && target.getClientRects().length > 0;
    }

    editable(event) {
        return event.composedPath().some((target) => target instanceof HTMLElement &&
            (target.isContentEditable || target.matches(
                'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"]'
            )));
    }

    anotherPanelOpen() {
        if (document.body.classList.contains('ita-atlas-open') ||
            [...document.querySelectorAll('dialog[open]')].some((dialog) => dialog !== this.dialog)) return true;

        return [...document.querySelectorAll(
            '[role="dialog"][aria-modal="true"]:not(#keyboard-shortcuts-help), ' +
            '#theme-toggle-btn[aria-expanded="true"], ' +
            '[aria-haspopup="menu"][aria-expanded="true"], ' +
            '[aria-haspopup="listbox"][aria-expanded="true"], header .mobile-menu[open] > summary'
        )].some((element) => this.isVisible(element));
    }

    handleKey(event) {
        // Native cancel/Escape and the active page-specific handler own dialogs.
        // Keep letters unbound inside typing, native controls, menus and IMEs.
        if (!this.enabled || event.defaultPrevented || event.isComposing ||
            event.key === 'Process' || event.key === 'Dead' || this.dialog?.open ||
            event.altKey || event.getModifierState('AltGraph')) return;

        let key = event.key;
        if (event.ctrlKey || event.metaKey) {
            if (event.shiftKey || (event.ctrlKey && event.metaKey) || key.toLowerCase() !== 'k') return;
            key = 'ctrl+k';
        } else if (key !== '?' && event.shiftKey) {
            return;
        }

        const shortcut = this.shortcuts.get(key);
        if (!shortcut || (event.repeat && !shortcut.repeat) || this.editable(event) ||
            this.anotherPanelOpen() || !shortcut.available()) return;
        if (shortcut.handler(event) !== false && shortcut.preventDefault) event.preventDefault();
    }

    searchInput() {
        const pick = (selector) => [...document.querySelectorAll(selector)]
            .find((input) => this.isVisible(input) && !input.readOnly);
        // The World Database has a separate collapsed atmosphere filter.
        // Route-level shortcuts should enter the primary catalogue search.
        return pick('main input#planet-search, main input#search-input') ||
            pick('main input[type="search"], main input[placeholder*="search" i], main input.search-input');
    }

    focusSearch() {
        const input = this.searchInput();
        if (!input) return false;
        input.focus();
        if (document.activeElement !== input) return false;
        input.select();
        return true;
    }

    themeButton() {
        return [...document.querySelectorAll(
            'button#theme-toggle-btn, button#theme-toggle, button.theme-toggle, button[aria-label*="theme" i]'
        )].find((button) => this.isVisible(button));
    }

    scrollBy(distance) {
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollBy({ top: distance, behavior: reduce ? 'instant' : 'smooth' });
        return true;
    }

    toggleHelp(fromButton) {
        if (!this.dialog) return false;
        if (this.dialog.open) {
            this.dialog.close();
            return true;
        }
        if (this.anotherPanelOpen()) return false;

        const previous = fromButton || document.activeElement;
        this.opener = this.isVisible(previous) && previous !== document.body ? previous : this.trigger;
        this.renderHelp();
        this.dialog.showModal();
        this.scrollRegion.scrollTo({ top: 0, behavior: 'instant' });
        this.closeButton.focus({ preventScroll: true });
        return true;
    }

    createHelp() {
        if (typeof HTMLDialogElement === 'undefined' ||
            typeof HTMLDialogElement.prototype.showModal !== 'function') {
            this.shortcuts.delete('?');
            return;
        }

        const make = (tag, className, text) => {
            const element = document.createElement(tag);
            if (className) element.className = className;
            if (text) element.textContent = text;
            return element;
        };

        const wrapper = make('p', 'ita-shortcuts-entry');
        const trigger = make('button', 'ita-shortcuts-trigger', 'Keyboard shortcuts');
        trigger.type = 'button';
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.setAttribute('aria-controls', 'keyboard-shortcuts-help');
        trigger.addEventListener('click', () => this.toggleHelp(trigger));
        wrapper.append(trigger);
        (document.querySelector('footer.site-footer') || document.body).append(wrapper);
        this.trigger = trigger;

        const dialog = make('dialog', '');
        dialog.id = 'keyboard-shortcuts-help';
        dialog.setAttribute('aria-labelledby', 'shortcuts-title');

        const heading = make('div', 'ita-shortcuts-heading');
        const title = make('h2', '', 'Keyboard shortcuts');
        title.id = 'shortcuts-title';
        const close = make('button', 'ita-shortcuts-dismiss', 'Close');
        close.type = 'button';
        close.autofocus = true;
        close.addEventListener('click', () => dialog.close());
        heading.append(title, close);

        const body = make('div', 'ita-shortcuts-scroll');
        body.tabIndex = 0;
        body.setAttribute('role', 'region');
        body.setAttribute('aria-label', 'Shortcut list');
        const layoutNote = make('p', 'ita-shortcuts-note',
            'Use the question mark as typed on your keyboard. Shortcuts do not run while you type or use a menu or dialog.');
        const list = make('ul', 'ita-shortcuts-actions');
        body.append(layoutNote, list);
        dialog.append(heading, body);
        document.body.append(dialog);
        this.dialog = dialog;
        this.closeButton = close;
        this.list = list;
        this.scrollRegion = body;

        dialog.addEventListener('keydown', (event) => {
            if (event.key !== 'Tab' || event.defaultPrevented) return;
            // Keep focus inside even when wrapping past the last focusable
            // control would otherwise hand focus to the browser chrome.
            if (event.shiftKey && document.activeElement === close) {
                event.preventDefault();
                body.focus();
            } else if (!event.shiftKey && document.activeElement === body) {
                event.preventDefault();
                close.focus();
            }
        });
        dialog.addEventListener('close', () => {
            if (dialog.open) return;
            const fallback = this.trigger;
            const target = this.isVisible(this.opener) ? this.opener : fallback;
            this.opener = null;
            const active = document.activeElement;
            if (this.isVisible(target) &&
                (!active || active === document.body || dialog.contains(active))) target.focus({ preventScroll: true });
        });

        const css = make('style', '');
        css.id = 'keyboard-shortcuts-css';
        css.textContent = [
            '.ita-shortcuts-entry { margin: .9rem 0 0; }',
            '.ita-shortcuts-trigger, #keyboard-shortcuts-help .ita-shortcuts-dismiss {',
            '  box-sizing:border-box; background:rgba(3,7,14,.9); color:#f7f7fb;',
            '  border:1px solid #7d90a9; border-radius:.5rem; font:inherit; line-height:1.2;',
            '  padding:.55rem .82rem; min-width:44px; min-height:44px; cursor:pointer; }',
            '.ita-shortcuts-trigger { width:auto !important; inline-size:auto !important; }',
            '#keyboard-shortcuts-help .ita-shortcuts-dismiss { flex:0 0 auto; width:auto !important; inline-size:auto !important;',
            '  min-inline-size:4.5rem; max-inline-size:100%; font-size:.95rem !important; text-align:center; white-space:nowrap; }',
            '.ita-shortcuts-trigger:hover, #keyboard-shortcuts-help .ita-shortcuts-dismiss:hover { border-color:#fff; }',
            '.ita-shortcuts-trigger:focus-visible, #keyboard-shortcuts-help :focus-visible {',
            '  outline:2px solid #fff; outline-offset:3px; }',
            '#keyboard-shortcuts-help { box-sizing:border-box; color:#f7f7fb; background:#080e19;',
            '  border:1px solid #697c94; border-radius:.8rem; padding:0; width:min(34rem,calc(100% - 1rem));',
            '  max-width:calc(100% - 1rem); max-height:calc(100vh - 1rem); margin:auto; overflow:hidden; }',
            '#keyboard-shortcuts-help[open] { display:grid; grid-template-rows:auto minmax(0,1fr); }',
            '#keyboard-shortcuts-help::backdrop { background:rgba(0,3,9,.7); }',
            '#keyboard-shortcuts-help .ita-shortcuts-heading { display:flex; flex-wrap:wrap;',
            '  align-items:center; justify-content:space-between; gap:.5rem 1rem;',
            '  padding:.75rem 1rem; border-bottom:1px solid #3c4b5f; }',
            '#keyboard-shortcuts-help h2 { color:inherit; font-size:clamp(1.12rem,5vw,1.58rem); margin:0; }',
            '#keyboard-shortcuts-help .ita-shortcuts-scroll { overflow:auto; overscroll-behavior:contain;',
            '  padding:.75rem 1rem 1rem; min-height:0; outline-offset:-3px; color:#d6e4f4; }',
            '#keyboard-shortcuts-help .ita-shortcuts-note { margin:0 0 .75rem; line-height:1.4; }',
            '#keyboard-shortcuts-help .ita-shortcuts-actions { padding:0; margin:0; list-style:none; }',
            '#keyboard-shortcuts-help li { display:grid; grid-template-columns:minmax(4.6rem, .5fr) minmax(0,1.2fr);',
            '  align-items:start; gap:.6rem; padding:.48rem .15rem; border-top:1px solid #3c4b5f; }',
            '#keyboard-shortcuts-help kbd { color:#e2f5ff; font-size:.96em; white-space:normal; }',
            '@supports(height:100dvh) { #keyboard-shortcuts-help { max-height:calc(100dvh - 1rem); } }',
            '@media(forced-colors:active) {',
            '  #keyboard-shortcuts-help { background:Canvas; color:CanvasText; border-color:CanvasText; }',
            '  #keyboard-shortcuts-help .ita-shortcuts-scroll, #keyboard-shortcuts-help kbd { color:CanvasText; }',
            '  .ita-shortcuts-trigger, #keyboard-shortcuts-help .ita-shortcuts-dismiss {',
            '    background:ButtonFace; color:ButtonText; border-color:ButtonText; }',
            '  .ita-shortcuts-trigger:focus-visible, #keyboard-shortcuts-help :focus-visible { outline-color:Highlight; }',
            '}'
        ].join('\n');
        document.head.append(css);
    }

    renderHelp() {
        const fragment = document.createDocumentFragment();
        for (const [key, action] of this.shortcuts) {
            if (!action.description || !action.available()) continue;
            const li = document.createElement('li');
            const mark = document.createElement('kbd');
            const label = document.createElement('span');
            mark.textContent = key === 'ctrl+k' ? 'Ctrl / Cmd + K' : key;
            label.textContent = action.description;
            li.append(mark, label);
            fragment.append(li);
        }
        this.list.replaceChildren(fragment);
    }

    enable() { this.enabled = true; }
    disable() { this.enabled = false; }
}

function initializeKeyboardShortcuts() {
    if (!window.keyboardShortcuts) window.keyboardShortcuts = new KeyboardShortcuts();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeKeyboardShortcuts, { once: true });
else initializeKeyboardShortcuts();
