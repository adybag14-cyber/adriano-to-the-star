(() => {
    const header = document.querySelector('[data-shared-site-header], [data-instrument-header], [data-instrument-rail], .sky-utilities');
    if (!header) return;
    const current = location.pathname === '/' ? '/index.html' : location.pathname;
    header.querySelectorAll('.desktop-nav a, .mobile-menu a').forEach((link) => {
        const target = new URL(link.href, location.href);
        if (!target.hash && target.pathname === current) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    let frame = 0;
    const update = () => {
        header.classList.toggle('is-scrolled', scrollY > 24);
        frame = 0;
    };
    addEventListener(
        'scroll',
        () => {
            if (!frame) frame = requestAnimationFrame(update);
        },
        { passive: true }
    );
    update();
    const menu = header.querySelector('.mobile-menu');
    const summary = menu?.querySelector('summary');
    menu?.addEventListener('toggle', () => {
        summary?.setAttribute('aria-label', menu.open ? 'Close navigation' : 'Open navigation');
    });
    const isPlayingPanel = () => header.querySelector('#minimize-player[aria-expanded="true"]');
    document.addEventListener('pointerdown', event => {
        if (menu?.open && !menu.contains(event.target)) menu.open = false;
    }, { passive: true });
    const adjacentUtility = '.ita-language-toggle,#theme-toggle-btn,#minimize-player,[data-atlas-trigger]';
    const closeMenuForUtility = utility => {
        if (menu?.open && utility && !menu.contains(utility)) menu.open = false;
    };
    let coordinating = false;
    header.addEventListener('click', event => {
        if (coordinating) return;
        if (event.target.closest('.mobile-menu nav a') && menu) menu.open = false;
        closeMenuForUtility(event.target.closest(adjacentUtility));
        // Three independent, native controls share this edge of the viewport.
        // Keep at most one panel there without changing sound playback.
        coordinating = true;
        try {
            if (event.target.closest('.mobile-menu summary,.ita-language-toggle,#theme-toggle-btn,[data-atlas-trigger]')) {
                isPlayingPanel()?.click();
            }
            if (event.target.closest('.mobile-menu summary,.ita-language-toggle,#minimize-player,[data-atlas-trigger]')) {
                header.querySelector('#theme-toggle-btn[aria-expanded="true"]')?.click();
            }
            if (event.target.closest('.mobile-menu summary,#theme-toggle-btn,#minimize-player,[data-atlas-trigger]')) {
                header.querySelector('.ita-language-toggle[aria-expanded="true"]')?.click();
            }
        } finally {
            coordinating = false;
        }
    }, true);
    header.addEventListener('keydown', (event) => {
        // The language chooser handles Enter and Space itself, without a click.
        if (event.key === 'Enter' || event.key === ' ') {
            closeMenuForUtility(event.target.closest('.ita-language-toggle[aria-expanded="true"]'));
        }
        if (event.key !== 'Escape') return;
        if (menu?.open) {
            menu.open = false;
            summary?.focus();
        }
        if (event.target.closest('#cosmic-music-player')) {
            const toggle = isPlayingPanel();
            toggle?.click();
            toggle?.focus();
        }
    });

    // Some translated link labels are much wider than their English forms.
    // Measure after text/font changes, not on each animation frame.
    const shell = header.querySelector('.nav-shell');
    const fit = () => {
        if (!shell) return;
        header.removeAttribute('data-crowded');
        if (shell.scrollWidth > shell.clientWidth + 1) header.setAttribute('data-crowded', '');
    };
    fit();
    document.fonts?.ready.then(fit);
    document.addEventListener('i18n:ready', fit);
    document.addEventListener('i18n:language-changed', fit);
    if (shell && 'ResizeObserver' in window) new ResizeObserver(fit).observe(shell);
})();
