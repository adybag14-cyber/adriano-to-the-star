/** Kepler snapshot analytics plus honest browser-local activity. */
(function () {
  'use strict';
  const ART = "<svg class=\"analytics-prism\" viewBox=\"0 0 240 132\" xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" focusable=\"false\">\n  <defs>\n    <linearGradient id=\"ka-face\" x1=\"8%\" y1=\"4%\" x2=\"95%\" y2=\"100%\">\n      <stop stop-color=\"#253e53\"/><stop offset=\".48\" stop-color=\"#0d1c2e\"/><stop offset=\"1\" stop-color=\"#17202e\"/>\n    </linearGradient>\n    <linearGradient id=\"ka-shear\" x1=\"0%\" y1=\"10%\" x2=\"100%\" y2=\"82%\">\n      <stop stop-color=\"#12314a\" stop-opacity=\".16\"/><stop offset=\".44\" stop-color=\"#76b1c7\" stop-opacity=\".44\"/><stop offset=\".72\" stop-color=\"#d69c7d\" stop-opacity=\".38\"/><stop offset=\"1\" stop-color=\"#111c2c\" stop-opacity=\".04\"/>\n    </linearGradient>\n    <linearGradient id=\"ka-edge\" x2=\"100%\" y2=\"72%\">\n      <stop stop-color=\"#89b3c4\"/><stop offset=\".38\" stop-color=\"#4f697a\"/><stop offset=\".73\" stop-color=\"#b48571\"/><stop offset=\"1\" stop-color=\"#273646\"/>\n    </linearGradient>\n  </defs>\n  <path d=\"M13 99H49l41-76h74l44 24 19 51-28 21H65Z\" fill=\"#080f1b\" fill-opacity=\".42\" stroke=\"#456076\" stroke-opacity=\".43\"/>\n  <path d=\"m37 88 51-63 73-9 48 39-27 52-74 10Z\" fill=\"url(#ka-face)\" stroke=\"url(#ka-edge)\" stroke-width=\"1.15\"/>\n  <path d=\"m88 25 21 49 52-58m-52 58 73 33m-73-33-72 14m72-14 100-19\" fill=\"none\" stroke=\"#82a4b5\" stroke-opacity=\".43\"/>\n  <path d=\"m88 25 21 49 100-19-48-39Z\" fill=\"url(#ka-shear)\"/>\n  <path d=\"M24 68h38l45-34h45l18 12h34m-186 36h40l49-37h44l16 13h45m-175 33h24l50-35h36l20 15h42\" fill=\"none\" stroke=\"url(#ka-edge)\" stroke-linecap=\"round\" stroke-width=\".9\"/>\n  <path d=\"M72 106h78m-66 5h48m29-76 18 10\" fill=\"none\" stroke=\"#809aaf\" stroke-opacity=\".34\"/>\n  <path d=\"m164 49 4 4-4 4-4-4Z\" fill=\"#eed4b7\"/><path d=\"M52 29v9m-4.5-4.5h9m159 45v9m-4.5-4.5h9\" fill=\"none\" stroke=\"#7d9dc0\" stroke-opacity=\".38\"/>\n</svg>";
  const localClaimsUnavailable = () => ({ status: 'unavailable', claims: null, activeClaims: null });
  const readClaims = () => {
    try {
      const value = JSON.parse(localStorage.getItem('planet-claims') || '[]');
      if (!Array.isArray(value) || value.some(claim => !claim || typeof claim !== 'object' || Array.isArray(claim))) {
        return localClaimsUnavailable();
      }
      return {
        status: 'available',
        claims: value.length,
        activeClaims: value.filter(claim => claim.status === 'active' || claim.confirmed).length
      };
    } catch { return localClaimsUnavailable(); }
  };

  // A concise coverage readout, not a new calculation of disposition confidence.
  function renderScoreCoverage(stats) {
    const scored = stats.scoreBins.reduce((total, value) => total + value, 0);
    const missing = stats.missingScores;
    const invalid = stats.invalidScores;
    const complete = stats.rows > 0 && scored + missing + invalid === stats.rows;
    const first = complete ? 100 * scored / stats.rows : 0;
    const second = complete ? 100 * (scored + missing) / stats.rows : 0;
    return `
      <div class="analytics-score-ledger">
        <p id="analytics-score-meaning">The NASA archive score is the share of Robovetter runs that classified a signal as a candidate. It is not the probability that a planet exists.</p>
        ${complete ? `<div class="analytics-score-strip" aria-hidden="true" style="--valid-end:${first}%;--missing-end:${second}%"></div>` : ''}
        <dl class="analytics-score-breakdown" aria-label="Coverage of disposition scores">
          <div><dt>Valid scores</dt><dd>${scored.toLocaleString()}</dd></div>
          <div><dt>Missing</dt><dd>${missing.toLocaleString()}</dd></div>
          <div><dt>Invalid or outside 0–1</dt><dd>${invalid.toLocaleString()}</dd></div>
        </dl>
        <p class="analytics-score-boundary">Missing and invalid scores are kept in the catalogue counts, but not plotted as zero.</p>
      </div>`;
  }

  function trackDelayedMountLinkUse(areas) {
    const links = areas.filter(Boolean);
    if (!links.length) return { show(render) { render(); }, cancel() {} };
    const presses = new Map();
    let pending, frame = 0;
    const asLink = target => {
      const link = target?.closest?.('a[href]');
      return links.some(area => area.contains(link)) ? link : null;
    };
    const inUse = () => presses.size > 0 || asLink(document.activeElement);
    function schedule() {
      if (!pending || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!pending || inUse()) return;
        const render = pending;
        pending = null;
        render();
      });
    }
    const release = id => {
      clearTimeout(presses.get(id)?.timer);
      presses.delete(id);
      schedule();
    };
    for (const area of links) {
      area.addEventListener('focusout', schedule);
      area.addEventListener('pointerdown', event => {
        const link = event.isTrusted && event.button === 0 && asLink(event.target);
        if (!link) return;
        release(event.pointerId);
        presses.set(event.pointerId, { link, timer: 0 });
      }, { passive: true });
      area.addEventListener('click', event => {
        if (!event.isTrusted) return;
        for (const [id, press] of presses) if (asLink(event.target) === press.link) release(id);
      }, { passive: true });
    }
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, event => {
      const press = presses.get(event.pointerId);
      if (!event.isTrusted || !press) return;
      if (type === 'pointercancel' || asLink(event.target) !== press.link) {
        release(event.pointerId);
        return;
      }
      // Leave the original link under the pointer through native activation.
      press.timer = setTimeout(() => release(event.pointerId), event.pointerType === 'touch' ? 400 : 0);
    }, { capture: true, passive: true });
    window.addEventListener('blur', () => { for (const id of presses.keys()) release(id); });
    return {
      show(render, announce) {
        if (!inUse()) { render(); return; }
        pending = render;
        announce();
      },
      cancel() {
        pending = null;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
      }
    };
  }

  class PlanetStatisticsDashboard {
    constructor() {
      this.container = document.getElementById('planet-statistics-dashboard');
      this.stats = null;
      this.worker = null;
      this.stopCurrentWorker = null;
      const related = document.querySelector('.stellar-field-relay[data-stellar-field-relay]');
      const footer = related?.nextElementSibling;
      this.relatedLinkUse = trackDelayedMountLinkUse([
        related?.querySelector('nav'),
        footer?.matches('footer.site-footer') ? footer : null
      ]);
    }

    init() {
      if (this.container) this.restart(this.container.contains(document.activeElement));
    }

    restart(moveFocus) {
      this.relatedLinkUse.cancel();
      this.renderLoading();
      const loadingTitle = this.container.querySelector('#analytics-loading-title');
      if (moveFocus) loadingTitle?.focus({ preventScroll: true });
      this.load(moveFocus ? loadingTitle : null);
    }

    load(focusOwner = null) {
      const stopPrevious = this.stopCurrentWorker;
      this.stopCurrentWorker = null;
      this.worker = null;
      stopPrevious?.();
      const ownsFocus = () => focusOwner !== null && focusOwner === document.activeElement;
      const fail = (message, restore = ownsFocus()) => this.renderError(message, restore);
      if (!('Worker' in window)) {
        fail('This browser cannot run the catalogue analyser. You can still search the local catalogue.');
        return;
      }
      const workerUrl = new URL('data-analytics-worker.js', document.currentScript?.src || location.href);
      const dataUrl = new URL('data/exoplanets.jsonl', document.currentScript?.src || location.href);
      let worker;
      try {
        worker = new Worker(workerUrl);
      } catch {
        fail('The catalogue analyser did not start. Try again or search the local catalogue.');
        return;
      }
      this.worker = worker;
      let timeout;
      const close = () => {
        clearTimeout(timeout);
        worker.terminate();
      };
      this.stopCurrentWorker = close;
      const finish = () => {
        if (this.worker !== worker) return false;
        this.worker = null;
        this.stopCurrentWorker = null;
        close();
        return true;
      };
      try {
        worker.addEventListener('message', event => {
          const type = event.data?.type;
          if ((type !== 'result' && type !== 'error') || !finish()) return;
          if (type === 'error') {
            fail('The local catalogue snapshot could not be read.');
            return;
          }
          this.relatedLinkUse.show(() => {
            this.stats = event.data.stats;
            const restoreFocus = ownsFocus();
            try {
              this.render();
              if (restoreFocus) this.container.querySelector('#analytics-reload')?.focus({ preventScroll: true });
            } catch {
              fail('The catalogue analysis could not be displayed.', restoreFocus);
            }
          }, () => {
            const notice = this.container.querySelector('#analytics-display-status');
            if (notice) notice.textContent = 'The Kepler analysis is ready. Results will appear after you leave the exploration and footer links.';
          });
        });
        worker.addEventListener('error', () => {
          if (finish()) fail('The catalogue analyser stopped before completing.');
        });
        timeout = setTimeout(() => {
          if (finish()) fail('The catalogue analysis took too long. The searchable catalogue is still available.');
        }, 18000);
        worker.postMessage({ type: 'analyse', url: dataUrl.href });
      } catch {
        if (finish()) fail('The catalogue analyser did not start. Try again or search the local catalogue.');
      }
    }

    renderLoading() {
      this.container.innerHTML = '<section class="database-analytics-panel" aria-busy="true"><p class="analytics-kicker">SAME-ORIGIN DATA PIPELINE</p><h2 id="analytics-loading-title" tabindex="-1">Preparing the Kepler analysis…</h2><p>The 9,500+ JSONL records are parsed in a dedicated worker so scrolling and controls stay responsive.</p></section><p id="analytics-display-status" class="sr-only" role="status"></p>';
    }

    renderError(message, restoreFocus = false) {
      this.container.replaceChildren();
      const panel = document.createElement('section');
      panel.className = 'database-analytics-panel analytics-error';
      const title = document.createElement('h2');
      title.textContent = 'Catalogue analytics unavailable';
      const details = document.createElement('p');
      details.setAttribute('role', 'status');
      details.textContent = message;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Retry analysis';
      retry.addEventListener('click', () => this.restart(document.activeElement === retry));
      const catalogue = document.createElement('a');
      catalogue.href = 'database.html';
      catalogue.textContent = 'Search the local catalogue';
      panel.append(title, details, retry, catalogue);
      this.container.append(panel);
      if (restoreFocus) retry.focus();
    }

    render() {
      const stats = this.stats;
      const browserLocal = readClaims();
      const localCount = browserLocal.status === 'available' ? browserLocal.claims.toLocaleString() : 'Unavailable';
      const localDetail = browserLocal.status === 'available' ? `${browserLocal.activeClaims} active in this browser` : 'Data on this device could not be read';
      const fraction = stats.rows ? (stats.confirmed / stats.rows * 100).toFixed(1) + '% of rows' : 'No rows';
      this.container.innerHTML = `
        <section class="database-analytics-panel">
          <header class="database-analytics-heading">
            <div>
              <p class="analytics-kicker">KEPLER CATALOGUE SNAPSHOT</p>
              <h2>Catalogue signal overview</h2>
              <p>Counts come from the Kepler release <code>data/exoplanets.jsonl</code>. Claim counts refer only to this browser.</p>
            </div>
            ${ART}
            <div class="database-analytics-actions">
              <button id="analytics-reload" type="button">Reanalyse</button>
              <button id="analytics-export" type="button" aria-describedby="analytics-export-scope">Export summary</button>
            </div>
          </header>
          <div class="database-stat-grid">
            <article><span>Catalogue rows</span><strong>${stats.rows.toLocaleString()}</strong><small>${stats.uniqueSystems.toLocaleString()} unique KEPIDs</small></article>
            <article><span>Confirmed in snapshot</span><strong>${stats.confirmed.toLocaleString()}</strong><small>${fraction} · historical classifications</small></article>
            <article><span>Candidate rows</span><strong>${stats.candidates.toLocaleString()}</strong><small>Catalogue classification</small></article>
            <article><span>Rows with Kepler names</span><strong>${stats.named.toLocaleString()}</strong><small>Not a distinct-world count</small></article>
            <article class="database-stat-local"><span>Local claims</span><strong${browserLocal.status === 'unavailable' ? ' data-claims-unavailable' : ''}>${localCount}</strong><small>${localDetail}</small></article>
          </div>
          <div class="database-chart-grid">
            <section aria-labelledby="classification-title">
              <h3 id="classification-title">Catalogue classification</h3>
              <p>All ${stats.rows.toLocaleString()} rows, grouped by their historical classification in this snapshot. These are not current catalogue dispositions.</p>
              <p class="analytics-relative-scale">Bars use the largest category in this chart as full length.</p>
              <canvas id="classification-chart" width="720" height="340" role="img" aria-label="Bar chart of confirmed, candidate, false-positive, and other catalogue rows"></canvas>
            </section>
            <section aria-labelledby="score-title">
              <h3 id="score-title">Disposition score distribution</h3>
              ${renderScoreCoverage(stats)}
              <p class="analytics-relative-scale">Bars use the largest score bin in this chart as full length.</p>
              <canvas id="score-chart" width="720" height="340" role="img" aria-label="Bar chart of catalogue score bins from zero to one" aria-describedby="analytics-score-meaning"></canvas>
            </section>
          </div>
          <footer class="database-analytics-source">
            <p><strong>Source boundary:</strong> this page makes no runtime request to a database backend and reports no global users, revenue, or transactions.</p>
            <a href="database.html">Search the full local catalogue</a>
          </footer>
          <p id="analytics-export-scope">The JSON summary contains catalogue statistics, browser-local claim totals when available, and the time of the export. It contains no individual claim records.</p>
          <p id="database-analytics-status" role="status" aria-live="polite">Analysis complete.</p>
        </section>`;
      this.drawChart('classification-chart', ['Confirmed', 'Candidate', 'False positive', 'Other'], [stats.confirmed, stats.candidates, stats.falsePositives, stats.other]);
      this.drawChart('score-chart', ['0 to <0.2', '0.2 to <0.4', '0.4 to <0.6', '0.6 to <0.8', '0.8 to 1'], stats.scoreBins);
      const reload = document.getElementById('analytics-reload');
      reload.addEventListener('click', () => this.restart(document.activeElement === reload));
      document.getElementById('analytics-export').addEventListener('click', () => this.export({ catalogue: stats, browserLocal, generatedAt: new Date().toISOString() }));
    }

    drawChart(id, labels, values) {
      const canvas = document.getElementById(id);
      // The table is the same series as the canvas, not a second independently
      // rounded calculation. It stays available at high zoom and without 2D.
      const table = document.createElement('table');
      table.className = 'catalogue-series';
      table.setAttribute('aria-labelledby', canvas.parentElement.querySelector('h3').id);
      const head = table.createTHead().insertRow();
      const rows = table.createTBody();
      for (const text of [id === 'score-chart' ? 'Score' : 'Classification', 'Rows']) {
        const header = document.createElement('th');
        header.scope = 'col';
        header.textContent = text;
        head.appendChild(header);
      }
      const max = Math.max(1, ...values);
      values.forEach((value, index) => {
        const row = rows.insertRow();
        const label = document.createElement('th');
        label.scope = 'row';
        label.textContent = labels[index];
        row.appendChild(label);
        row.insertCell().textContent = value.toLocaleString();
        row.style.setProperty('--series-fill', (100 * value / max) + '%');
      });
      canvas.after(table);
      const context = canvas.getContext('2d');
      if (!context) { canvas.hidden = true; return; }
      const width = canvas.width;
      const height = canvas.height;
      const margin = { top: 32, right: 24, bottom: 70, left: 76 };
      context.clearRect(0, 0, width, height);
      context.strokeStyle = 'rgba(148, 163, 184, .45)';
      context.fillStyle = '#cbd5e1';
      context.font = '16px system-ui';
      context.textAlign = 'right';
      for (let step = 0; step <= 4; step += 1) {
        const y = margin.top + (height - margin.top - margin.bottom) * (1 - step / 4);
        context.beginPath();
        context.moveTo(margin.left, y);
        context.lineTo(width - margin.right, y);
        context.stroke();
        context.fillText(Math.round(max * step / 4).toLocaleString(), margin.left - 10, y + 5);
      }
      const plotWidth = width - margin.left - margin.right;
      const slot = plotWidth / values.length;
      values.forEach((value, index) => {
        const barHeight = (height - margin.top - margin.bottom) * value / max;
        const x = margin.left + index * slot + slot * .16;
        const y = height - margin.bottom - barHeight;
        const gradient = context.createLinearGradient(0, y, 0, height - margin.bottom);
        gradient.addColorStop(0, '#c5e6ed');
        gradient.addColorStop(.29, '#5d9daf');
        gradient.addColorStop(1, '#34506c');
        context.fillStyle = gradient;
        context.fillRect(x, y, slot * .68, barHeight);
        if (barHeight > 0) {
          const cap = Math.min(barHeight, 2);
          context.fillStyle = '#f1dccc';
          context.fillRect(x, y, slot * .68, cap);
        }
        context.fillStyle = '#f8fafc';
        context.textAlign = 'center';
        context.fillText(value.toLocaleString(), x + slot * .34, Math.max(20, y - 9));
        context.fillStyle = '#cbd5e1';
        context.fillText(labels[index], x + slot * .34, height - margin.bottom + 28, slot * .9);
      });
    }

    export(payload) {
      const status = document.getElementById('database-analytics-status');
      let url;
      try {
        const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
        url = URL.createObjectURL(blob);
        const anchor = Object.assign(document.createElement('a'), { href: url, download: 'kepler-analytics-summary.json' });
        anchor.click();
        status.textContent = 'Summary download requested.';
      } catch {
        status.textContent = 'The summary download could not be started. You can try again.';
      } finally {
        if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  }

  const init = () => {
    const dashboard = new PlanetStatisticsDashboard();
    dashboard.init();
    window.planetStatisticsDashboard = dashboard;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
