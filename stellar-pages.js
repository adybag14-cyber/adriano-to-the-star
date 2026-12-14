/* Split display typography only at editorial boundaries. No markup from data
 * is interpreted as HTML; the title's exact text survives a language change. */
(() => {
  'use strict';
  const key = document.body.dataset.stellarPage;
  if (key === 'stellar-ai') {
    // The native picker elides option text on a phone. Keep the full chosen
    // model size and memory recommendation visible before a download.
    const model = document.getElementById('bonsai-model');
    if (model && !document.getElementById('stellar-model-detail')) {
      const detail = document.createElement('p');
      detail.id = 'stellar-model-detail';
      const update = () => { detail.textContent = model.selectedOptions[0]?.textContent || ''; };
      model.after(detail);
      model.setAttribute('aria-describedby', [model.getAttribute('aria-describedby'), detail.id].filter(Boolean).join(' '));
      model.addEventListener('change', update);
      window.addEventListener('pageshow', update);
      update();
    }
  }
  const accents = {
    about: 'THE PROJECT', 'ai-fairness': 'Fairness',
    'ai-metrics-dashboard': 'Performance Metrics', 'ai-predictions': 'PREDICTIONS',
    'analytics-dashboard': 'DASHBOARD', api: 'API', badges: 'ACHIEVEMENTS',
    'book-online': 'PLANNER', 'business-promise': 'Promise',
    dashboard: 'DASHBOARD', database: 'DATABASE', 'database-analytics': 'Analytics',
    'event-calendar': 'calendar', 'file-storage': 'Vault', games: 'GAMES VAULT',
    'gta-6-videos': 'VIDEOS', loyalty: 'Rewards', marketplace: 'EXCHANGE',
    messaging: 'MESSAGES', monitor: 'MONITOR', privacy: 'a black box.',
    projects: 'the spacecraft.', 'secure-chat': 'Chat', 'space-dashboard': 'ARRAY',
    'stellar-ai': 'AI', 'total-war-2': 'TOTAL WAR',
  };
  const heading = document.querySelector('main h1');
  if (!heading) return;
  // A single-word title still gets the signature full stop without appending
  // punctuation to the translation or changing the accessible heading text.
  if (['blog','events','followers','forum','groups','members','newsletter','shop'].includes(key)) {
    heading.classList.add('atlas-single');
    return;
  }
  if (!accents[key]) return;
  const suffix = accents[key];
  const typeset = () => {
    if (!document.documentElement.lang.startsWith('en') || heading.childElementCount) return;
    const text = heading.textContent;
    const cut = text.lastIndexOf(suffix);
    if (cut <= 0 || text.trimEnd().length !== cut + suffix.length) return;
    const first = document.createElement('span');
    const last = document.createElement('em');
    first.className = 'atlas-first';
    last.className = 'atlas-last';
    first.textContent = text.slice(0, cut);
    last.textContent = text.slice(cut);
    // Retain initialisms and Roman numerals, including when followed by a
    // word or punctuation ("AI Model", "AI &", "MEDIEVAL II:").
    const hasInitialism = /\b(?:AI|API|GTA|II)\b/;
    if (!hasInitialism.test(first.textContent)) first.classList.add('atlas-sentence');
    if (!hasInitialism.test(suffix)) last.classList.add('atlas-sentence');
    if (!suffix.endsWith('.')) last.classList.add('atlas-stop');
    heading.replaceChildren(first, last);
  };
  document.addEventListener('i18n:ready', typeset);
  document.addEventListener('i18n:language-changed', typeset);
  typeset();
})();
