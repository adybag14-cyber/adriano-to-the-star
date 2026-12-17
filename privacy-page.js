(function privacyCentre() {
  'use strict';

  let newestInspection = 0;
  const optionalLimit = 2600;
  const checkedCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const countStorage = read => {
    try { return checkedCount(read().length); } catch { return null; }
  };

  function updateYear() {
    const year = String(new Date().getFullYear());
    document.querySelectorAll('[data-current-year]').forEach(node => { node.textContent = year; });
  }

  function checkOptional(read, apply) {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(limit);
      apply(value);
    };
    const limit = setTimeout(() => finish('not reported in time'), optionalLimit);
    Promise.resolve().then(read).then(
      value => finish(value ?? 'unavailable'),
      () => finish('unavailable')
    );
  }

  function inspectStorage() {
    const output = document.getElementById('storage-check-result');
    if (!output) return;
    const request = ++newestInspection;
    output.dataset.inspected = '';
    const localItems = countStorage(() => window.localStorage);
    const sessionItems = countStorage(() => window.sessionStorage);
    let cacheCount = 'checking…';
    let quotaEstimate = 'checking…';

    const show = () => {
      if (request !== newestInspection) return;
      output.textContent = [
        `Local storage entries: ${localItems ?? 'unavailable'}`,
        `Session storage entries: ${sessionItems ?? 'unavailable'}`,
        `Named caches: ${cacheCount}`,
        `Site storage estimate: ${quotaEstimate}`
      ].join('\n') + '\n\nNo stored values were read or transmitted.';
    };
    show();

    checkOptional(async () => {
      if (typeof window.caches?.keys !== 'function') return null;
      const named = await window.caches.keys();
      return Array.isArray(named) ? checkedCount(named.length) : null;
    }, result => {
      if (request !== newestInspection) return;
      cacheCount = result;
      show();
    });

    checkOptional(async () => {
      if (typeof navigator.storage?.estimate !== 'function') return null;
      const { usage, quota } = await navigator.storage.estimate() ?? {};
      const bytes = value => Number.isFinite(value) && value >= 0;
      if (!bytes(usage) || !bytes(quota)) return null;
      const mib = value => (value / 1_048_576).toFixed(value >= 10_485_760 ? 1 : 2);
      return `${mib(usage)} MiB used of ${mib(quota)} MiB total estimated site quota`;
    }, result => {
      if (request !== newestInspection) return;
      quotaEstimate = result;
      show();
    });
  }

  function init() {
    updateYear();
    const tools = document.getElementById('privacy-browser-tools');
    const guidance = document.getElementById('privacy-browser-guidance');
    const output = document.getElementById('storage-check-result');
    const print = document.getElementById('privacy-print');
    const inspect = document.getElementById('privacy-storage-check');
    if (!tools || !guidance || !output || !print || !inspect) return;
    print.addEventListener('click', () => window.print());
    inspect.addEventListener('click', inspectStorage);
    guidance.hidden = true;
    tools.hidden = false;
    output.hidden = false;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
