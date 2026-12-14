/* Split display typography only at editorial boundaries. No markup from data
 * is interpreted as HTML; the title's exact text survives a language change. */
(() => {
  'use strict';
  const key = document.body.dataset.stellarPage;
  const accents = {
    about: 'THE PROJECT', 'ai-fairness': 'Fairness',
    'ai-metrics-dashboard': 'Performance Metrics', 'ai-predictions': 'PREDICTIONS',
    'analytics-dashboard': 'DASHBOARD', api: 'API', badges: 'ACHIEVEMENTS',
    'book-online': 'PLANNER', 'business-promise': 'Promise',
    dashboard: 'DASHBOARD', database: 'DATABASE', 'database-analytics': 'Analytics',
    'event-calendar': 'ARRAY', 'file-storage': 'Vault', games: 'GAMES VAULT',
    'gta-6-videos': 'VIDEOS', loyalty: 'Rewards', marketplace: 'EXCHANGE',
    messaging: 'MESSAGES', monitor: 'MONITOR', privacy: 'a black box.',
    projects: 'the spacecraft.', 'secure-chat': 'Chat', 'space-dashboard': 'ARRAY',
    'stellar-ai': 'AI', 'total-war-2': 'TOTAL WAR',
  };
  const heading = document.querySelector('main h1');
  if (!heading || !accents[key]) return;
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
