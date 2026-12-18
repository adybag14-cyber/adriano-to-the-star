/**
 * Theme Toggle System
 * Dark/Light theme switcher with persistence
 */

(function () {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    if (window.__themeToggleJsLoaded) {
        return;
    }

    window.__themeToggleJsLoaded = true;

const THEME_PREFERENCE = 'theme-preference';
const TEMPORARY_THEME = 'ita-theme-tab-choice';

class ThemeToggle {
    constructor() {
        this.currentTheme = 'cosmic'; // Production defaults to the deep-space identity.
        this.themes = {
            cosmic: {
                name: 'Cosmic',
                class: 'theme-cosmic',
                description: 'Deep space theme with warm starlight and cool blue details'
            },
            dark: {
                name: 'Deep contrast',
                class: 'theme-dark',
                description: 'Higher-contrast version of the deep-space theme'
            }
        };

        this.init();
    }

    init() {
        // Load saved theme preference
        this.loadTheme();

        // Apply theme immediately
        this.applyTheme(this.currentTheme, false);

        // Create toggle button
        this.createToggleButton();

        // Listen for system theme changes
        this.watchSystemTheme();
    }

    /**
     * Restore a valid saved theme, or keep the default for this page.
     */
    loadTheme() {
        const read = (area, key) => {
            try { return window[area].getItem(key); }
            catch { return null; }
        };
        const temporary = read('sessionStorage', TEMPORARY_THEME);
        const saved = Object.prototype.hasOwnProperty.call(this.themes, temporary)
            ? temporary : read('localStorage', THEME_PREFERENCE);
        this.currentTheme = Object.prototype.hasOwnProperty.call(this.themes, saved) ? saved : 'cosmic';
    }

    /**
     * Apply theme to document
     */
    applyTheme(theme, persist = true) {
        if (!Object.prototype.hasOwnProperty.call(this.themes, theme)) return;

        const root = document.documentElement;
        const body = document.body;

        // Remove all theme classes
        Object.values(this.themes).forEach(t => {
            root.classList.remove(t.class);
            body.classList.remove(t.class);
        });

        // Add current theme class
        root.classList.add(this.themes[theme].class);
        body.classList.add(this.themes[theme].class);

        // Set data attribute for CSS
        root.setAttribute('data-theme', theme);

        // Commit the live selection even when preference storage fails.
        this.currentTheme = theme;
        if (persist) {
            let saved = false;
            try {
                localStorage.setItem(THEME_PREFERENCE, theme);
                saved = true;
            } catch { /* A tab-only preference can still be enough. */ }
            try {
                if (saved) sessionStorage.removeItem(TEMPORARY_THEME);
                else sessionStorage.setItem(TEMPORARY_THEME, theme);
            } catch { /* When both stores are unavailable, the live theme still works. */ }
        }

        // Dispatch event for other components
        window.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));
    }

    /**
     * Toggle between dark and light themes (quick toggle)
     */
    toggle() {
        const newTheme = this.currentTheme === 'cosmic' ? 'dark' : 'cosmic';
        this.applyTheme(newTheme);
        this.updateToggleButton();
        this.updateThemeSelector();
    }

    /**
     * Update theme selector menu
     */
    updateThemeSelector() {
        const selector = document.getElementById('theme-selector-menu');
        if (!selector) return;

        selector.querySelectorAll('.theme-option').forEach(option => {
            const theme = option.dataset.theme;
            option.setAttribute('aria-checked', String(theme === this.currentTheme));
            if (theme === this.currentTheme) {
                option.classList.add('active');
                if (!option.querySelector('.checkmark')) {
                    const checkmark = document.createElement('span');
                    checkmark.className = 'checkmark';
                    checkmark.setAttribute('aria-hidden', 'true');
                    option.appendChild(checkmark);
                }
            } else {
                option.classList.remove('active');
                const checkmark = option.querySelector('.checkmark');
                if (checkmark) checkmark.remove();
            }
        });
    }

    /**
     * Create toggle button with theme selector
     */
    createToggleButton() {
        // Check if button already exists
        if (document.getElementById('theme-toggle-btn')) return;

        const container = document.createElement('div');
        container.id = 'theme-toggle-container';
        container.className = 'theme-toggle-container';

        const button = document.createElement('button');
        button.id = 'theme-toggle-btn';
        button.className = 'theme-toggle-btn';
        button.setAttribute('aria-label', 'Toggle theme');
        button.setAttribute('title', 'Change theme');
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-controls', 'theme-selector-menu');

        this.updateToggleButton(button);

        button.addEventListener('click', (e) => {
            e.stopPropagation();
            const selector = document.getElementById('theme-selector-menu');
            if (selector && !selector.hidden) this.hideThemeSelector();
            else this.showThemeSelector();
        });

        // Click outside to close selector
        document.addEventListener('click', (e) => {
            if (!container.contains(e.target)) {
                this.hideThemeSelector();
            }
        });

        button.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                this.hideThemeSelector();
                button.focus();
            }
        });

        container.appendChild(button);
        (document.querySelector('[data-berth="theme"]') || document.body).appendChild(container);
    }

    /**
     * Show theme selector menu
     */
    showThemeSelector() {
        let selector = document.getElementById('theme-selector-menu');
        if (!selector) {
            selector = document.createElement('div');
            selector.id = 'theme-selector-menu';
            selector.className = 'theme-selector-menu';
            selector.setAttribute('role', 'menu');
            selector.setAttribute('aria-label', 'Theme Selection');
            selector.hidden = true;

            selector.innerHTML = `
            <div class="theme-selector-header">
                <h3>Choose Theme</h3>
            </div>
            <div class="theme-options" role="group">
                ${Object.entries(this.themes).map(([key, theme]) => `
                    <button class="theme-option ${this.currentTheme === key ? 'active' : ''}" 
                            data-theme="${key}"
                            role="menuitemradio"
                            aria-checked="${this.currentTheme === key ? 'true' : 'false'}"
                            title="${theme.description}">
                        <span class="theme-icon theme-icon--${key}" aria-hidden="true"></span>
                        <span class="theme-name">${theme.name}</span>
                        ${this.currentTheme === key ? '<span class="checkmark" aria-hidden="true"></span>' : ''}
                    </button>
                `).join('')}
            </div>
        `;

            // Add event listeners
            const options = selector.querySelectorAll('.theme-option');
            options.forEach((option, index) => {
            // Click handler
            option.addEventListener('click', () => {
                const theme = option.dataset.theme;
                this.setTheme(theme);
                this.hideThemeSelector();
                // Return focus to toggle button
                const toggle = document.getElementById('theme-toggle-btn');
                if (toggle) toggle.focus();
            });

            // Keyboard navigation
            option.addEventListener('keydown', (e) => {
                if (e.key.startsWith('Arrow') && (e.defaultPrevented || e.isComposing ||
                    e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)) return;
                let targetIndex = index;
                if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
                    e.preventDefault();
                    targetIndex = (index + 1) % options.length;
                    options[targetIndex].focus();
                } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    targetIndex = (index - 1 + options.length) % options.length;
                    options[targetIndex].focus();
                } else if (e.key === 'Escape') {
                    this.hideThemeSelector();
                    const toggle = document.getElementById('theme-toggle-btn');
                    if (toggle) toggle.focus();
                }
            });
            });

            const container = document.getElementById('theme-toggle-container');
            if (container) container.appendChild(selector);
        }

        selector.hidden = false;
        document.getElementById('theme-toggle-btn')?.setAttribute('aria-expanded', 'true');
        // Only this opening may autofocus, and only until the visitor changes focus.
        const focusAtOpening = document.activeElement;
        this.pendingThemeFocus?.abort();
        const pendingFocus = new AbortController();
        this.pendingThemeFocus = pendingFocus;
        document.addEventListener('focusin', (event) => {
            if (event.target !== focusAtOpening) pendingFocus.abort();
        }, { capture: true, signal: pendingFocus.signal });
        requestAnimationFrame(() => {
            const shouldFocus = this.pendingThemeFocus === pendingFocus && !pendingFocus.signal.aborted &&
                selector.isConnected && !selector.hidden && document.activeElement === focusAtOpening;
            pendingFocus.abort();
            if (this.pendingThemeFocus === pendingFocus) this.pendingThemeFocus = null;
            if (shouldFocus) selector.querySelector('.theme-option.active')?.focus({ preventScroll: true });
        });
    }

    /**
     * Hide theme selector menu
     */
    hideThemeSelector() {
        const selector = document.getElementById('theme-selector-menu');
        if (selector) {
            selector.hidden = true;
        }
        document.getElementById('theme-toggle-btn')?.setAttribute('aria-expanded', 'false');
    }

    /**
     * Update toggle button appearance
     */
    updateToggleButton(button = null) {
        const btn = button || document.getElementById('theme-toggle-btn');
        if (!btn) return;

        const theme = this.themes[this.currentTheme];

        btn.replaceChildren();
        const glyph = document.createElement('span');
        glyph.className = `theme-toggle-glyph theme-toggle-glyph--${this.currentTheme}`;
        glyph.setAttribute('aria-hidden', 'true');
        btn.appendChild(glyph);
        btn.dataset.theme = this.currentTheme;
        btn.setAttribute('title', 'Choose theme');
        btn.setAttribute('aria-label', `Current theme: ${theme.name}. Choose theme`);
    }

    /**
     * Watch for system theme changes
     */
    watchSystemTheme() {
        // Keep the site's deep-space identity independent of operating-system
        // light/dark changes. Visitors can choose the higher-contrast deep
        // variant from the selector.
    }

    /**
     * Get current theme
     */
    getCurrentTheme() {
        return this.currentTheme;
    }

    /**
     * Set specific theme
     */
    setTheme(theme) {
        if (Object.prototype.hasOwnProperty.call(this.themes, theme)) {
            this.applyTheme(theme);
            this.updateToggleButton();
            this.updateThemeSelector();
        }
    }
}

// Initialize theme toggle
let themeToggleInstance = null;

function initThemeToggle() {
    if (!themeToggleInstance) {
        themeToggleInstance = new ThemeToggle();
    }
    return themeToggleInstance;
}

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initThemeToggle);
} else {
    initThemeToggle();
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ThemeToggle;
}

// Make available globally
window.ThemeToggle = ThemeToggle;
window.themeToggle = () => themeToggleInstance;

})();
