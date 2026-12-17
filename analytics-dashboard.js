/** Honest browser-local analytics for the static GitLab Pages site. */
(function () {
  'use strict';

  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const readList = key => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return [];
      const rows = JSON.parse(raw);
      return Array.isArray(rows) ? rows : null;
    } catch { return null; }
  };
  const stableWorldId = row => {
    const candidates = isRecord(row)
      ? [row.recordId, row.planet?.kepoi_name, row.kepoi_name, row.planet?.kepid, row.kepid, row.planet?.id, row.id]
      : [row];
    for (const id of candidates) {
      if (typeof id === 'string' && id.trim()) return id;
      if (typeof id === 'number' && Number.isSafeInteger(id)) return String(id);
    }
    return null;
  };
  function readWorlds() {
    const ids = new Set();
    let available = 0, incomplete = false;
    for (const key of ['planet_favorites', 'favorites', 'saved-planets']) {
      const rows = readList(key);
      if (!rows) { incomplete = true; continue; }
      available++;
      for (const row of rows) {
        const id = stableWorldId(row);
        if (id === null) incomplete = true;
        else ids.add(id);
      }
    }
    return { rows: [...ids], status: !available ? 'unavailable' : incomplete ? 'partial' : 'known' };
  }
  function readClaims() {
    const rows = readList('planet-claims');
    if (!rows) return { rows: [], status: 'unavailable' };
    const verified = rows.filter(isRecord);
    return { rows: verified, status: verified.length === rows.length ? 'known' : 'partial' };
  }
  function timestampOf(row) {
    const raw = [row.timestamp, row.createdAt, row.date].find(value => value != null &&
      (typeof value !== 'string' || value.trim() !== ''));
    if (raw === undefined) return null;
    if (typeof raw === 'number' || (typeof raw === 'string' && /^[+-]?\d{11,15}$/.test(raw.trim()))) {
      const epoch = Number(raw);
      return Number.isSafeInteger(epoch) && Number.isFinite(new Date(epoch).getTime()) ? epoch : NaN;
    }
    if (typeof raw !== 'string') return NaN;
    const s = raw.trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:[Zz]|[+-]\d{2}:\d{2}))?$/.exec(s);
    if (!m) return NaN;
    const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
    const parsedDay = new Date(0);
    parsedDay.setUTCFullYear(year, month - 1, day);
    if (year !== parsedDay.getUTCFullYear() || month - 1 !== parsedDay.getUTCMonth() ||
        day !== parsedDay.getUTCDate() || Number(m[4]) >= 24 ||
        Number(m[5]) >= 60 || Number(m[6]) >= 60) return NaN;
    return Date.parse(s);
  }
  function readInteractions(now, since) {
    const source = readList('planet-trends');
    const rows = [];
    let undated = 0, invalidDates = 0, future = 0, incomplete = false;
    if (!source) return { rows, undated, invalidDates, future, status: 'unavailable' };
    for (const row of source) {
      if (!isRecord(row)) { incomplete = true; continue; }
      const at = timestampOf(row);
      if (at === null) undated++;
      else if (!Number.isFinite(at)) invalidDates++;
      else if (at > now) future++;
      else if (at >= since) rows.push(row);
    }
    return { rows, undated, invalidDates, future, status: incomplete ? 'partial' : 'known' };
  }
  const countText = (snapshot, total) => snapshot.status === 'unavailable' ? 'Unavailable' :
    snapshot.status === 'partial' ? `${total} verified` : String(total);
  const checkWebGpu = () => {
    try { return typeof navigator.gpu?.requestAdapter === 'function' ? 'WebGPU' : 'Not detected'; }
    catch { return 'Unavailable'; }
  };

  class AnalyticsDashboard {
    constructor(container) {
      this.container = container;
      this.range = '30';
      this.render();
    }

    snapshot() {
      const now = Date.now();
      const since = this.range === 'all' ? -Infinity : now - Number(this.range) * 86400000;
      return {
        claims: readClaims(),
        favourites: readWorlds(),
        interactions: readInteractions(now, since),
        graphics: checkWebGpu(),
        language: (document.documentElement.lang || 'en').toUpperCase(),
        generatedAt: new Date(now)
      };
    }

    render(restoreControl = null) {
      const data = this.snapshot();
      const activeClaims = data.claims.rows.filter(claim => claim.status === 'active').length;
      const limited = [data.claims, data.favourites, data.interactions].some(metric => metric.status !== 'known');
      const extraDates = [
        data.interactions.undated ? `${data.interactions.undated} valid undated` : '',
        data.interactions.invalidDates ? `${data.interactions.invalidDates} invalid timestamp${data.interactions.invalidDates === 1 ? '' : 's'}` : '',
        data.interactions.future ? `${data.interactions.future} future-dated` : ''
      ].filter(Boolean);

      const activeLabel = data.claims.status === 'unavailable' ? 'Local claims could not be read' :
        data.claims.status === 'partial' ? `${activeClaims} verified active in this browser` : `${activeClaims} active in this browser`;
      this.container.innerHTML = `
        <section class="analytics-overview" aria-labelledby="analytics-overview-title">
          <div class="analytics-overview-header">
            <div>
              <p class="analytics-eyebrow">BROWSER TELEMETRY</p>
              <h2 id="analytics-overview-title">Your private activity snapshot</h2>
              <p>This panel reads activity saved in this browser. It does not send the snapshot.</p>
            </div>
            <span class="analytics-source-badge" id="analytics-account-status">Local browser data only</span>
          </div>
          <p id="analytics-range-note" class="analytics-range-note">Date range applies only to dated interactions. Future dates are excluded.</p>
          <div class="analytics-controls" role="group" aria-label="Analytics time range" aria-describedby="analytics-range-note">
            ${[['7','7 days'],['30','30 days'],['90','90 days'],['all','All time']].map(([value,label]) => `<button type="button" data-range="${value}" aria-pressed="${this.range === value}">${label}</button>`).join('')}
            <button type="button" id="analytics-refresh">Refresh snapshot</button>
          </div>
          <div class="analytics-metric-grid">
            <article class="analytics-metric-card"><span class="analytics-metric-label">Saved worlds</span><strong>${countText(data.favourites, data.favourites.rows.length)}</strong><small>Unique local favourites and saved planets</small></article>
            <article class="analytics-metric-card"><span class="analytics-metric-label">Planet claims</span><strong>${countText(data.claims, data.claims.rows.length)}</strong><small>${activeLabel}</small></article>
            <article class="analytics-metric-card"><span class="analytics-metric-label">Interactions</span><strong>${countText(data.interactions, data.interactions.rows.length)}</strong><small>Dated records in the selected range</small></article>
            <article class="analytics-metric-card"><span class="analytics-metric-label">Graphics API exposed</span><strong style="font-size:clamp(1rem,2vw,1.5rem);white-space:nowrap;">${data.graphics}</strong><small>Browser API only; no device check. Language <span id="analytics-language"></span></small></article>
          </div>
          <div class="analytics-data-note" role="note">
            <strong>No sample numbers.</strong> ${limited ? 'Some local records could not be read. Verified numbers do not include unreadable records.' : 'Readable sources with no matching activity show zero.'}
            ${extraDates.length ? `<p class="analytics-timestamp-note">Outside the dated total: ${extraDates.join(' · ')}.</p>` : ''}
            Last checked <time datetime="${data.generatedAt.toISOString()}">${data.generatedAt.toLocaleString()}</time>.
          </div>
          <div class="analytics-privacy-grid">
            <article><h3>What stays local</h3><p>This snapshot includes readable local favourites, claims and interaction records.</p></article>
            <article><h3>What is not measured</h3><p>This page does not claim site-wide visitors, revenue, global model usage, server uptime, or account activity.</p></article>
            <article><h3>Reset control</h3><p>Use browser site-data settings to remove local information. The website cannot recover it after removal.</p></article>
          </div>
        </section>`;

      this.container.querySelector('#analytics-language').textContent = data.language;
      const rangeButtons = [...this.container.querySelectorAll('[data-range]')];
      const refresh = this.container.querySelector('#analytics-refresh');
      rangeButtons.forEach(button => {
        button.addEventListener('click', () => {
          const preserveFocus = document.activeElement === button;
          this.range = button.dataset.range;
          this.render(preserveFocus ? this.range : null);
        });
      });
      refresh?.addEventListener('click', () => this.render(document.activeElement === refresh ? 'refresh' : null));

      // Keep keyboard focus on the initiating control, not the document body.
      if (restoreControl) {
        const next = restoreControl === 'refresh' ? refresh : rangeButtons.find(button => button.dataset.range === restoreControl);
        next?.focus({ preventScroll: true });
      }
    }
  }

  const init = () => {
    const container = document.getElementById('analytics-container');
    if (!container || container.dataset.localAnalyticsReady) return;
    container.dataset.localAnalyticsReady = 'true';
    window.analyticsDashboard = new AnalyticsDashboard(container);
    const standby = document.getElementById('analytics-standby');
    if (!standby) return;
    if (!standby.contains(document.activeElement)) { standby.hidden = true; return; }
    standby.querySelector('p').textContent = 'The local snapshot controls are ready below.';
    const leave = () => setTimeout(() => {
      if (standby.contains(document.activeElement)) return;
      standby.hidden = true;
      standby.removeEventListener('focusout', leave);
    }, 0);
    standby.addEventListener('focusout', leave);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
