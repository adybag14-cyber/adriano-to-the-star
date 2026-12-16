/** Page controller for the isolated, bounded Brotli2 research experiment. */
(function () {
  'use strict';

  const RUN_LIMIT_MS = 8000;
  const SAMPLE_LIMIT_MS = 600;
  const INPUTS = new Set([4096, 8192, 16384]);
  const FIXTURES = [1024, 4096, 8192, 16384];
  const UNMEASURED = Object.freeze({ source: 'unavailable', bytes: null, deviceMemoryGiB: null });
  const scriptUrl = document.currentScript?.src || location.href;

  class Brotli2MemoryProfiler {
    constructor() {
      this.activeRun = null;
      this.results = [];
      this.runButton = document.getElementById('run-memory-profile');
      this.cancelButton = document.getElementById('cancel-memory-profile');
      this.exportButton = document.getElementById('export-memory-profile');
      this.size = document.getElementById('profile-size');
      this.progress = document.getElementById('profile-progress');
      this.progressRow = document.getElementById('lab-progress');
    }

    get worker() { return this.activeRun?.worker || null; }

    init() {
      this.runButton.addEventListener('click', () => { void this.run(); });
      this.cancelButton.addEventListener('click', () => this.cancel());
      this.exportButton.addEventListener('click', () => this.export());
      window.addEventListener('pagehide', () => {
        if (this.activeRun) this.finish(this.activeRun, 'Run stopped when leaving the page.', 'warning');
      });
      this.setRunning(false);
      this.setStatus('Ready. Only a fixed synthetic pattern will be used.');
    }

    async memorySnapshot() {
      const hint = Number(navigator.deviceMemory) || null;
      if (typeof performance.measureUserAgentSpecificMemory === 'function' && globalThis.crossOriginIsolated === true) {
        try {
          const result = await performance.measureUserAgentSpecificMemory();
          if (Number.isFinite(result.bytes)) return { source: 'measureUserAgentSpecificMemory', bytes: result.bytes, deviceMemoryGiB: hint };
        } catch {}
      }
      try {
        if (Number.isFinite(performance.memory?.usedJSHeapSize)) {
          return { source: 'performance.memory', bytes: performance.memory.usedJSHeapSize, deviceMemoryGiB: hint };
        }
      } catch {}
      return { ...UNMEASURED, deviceMemoryGiB: hint };
    }

    sampleWithinBudget(run) {
      const signal = run.controller.signal;
      if (signal.aborted) return Promise.resolve(UNMEASURED);
      return new Promise(resolve => {
        let timer, finished = false;
        const finish = value => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          signal.removeEventListener('abort', abort);
          resolve(value || UNMEASURED);
        };
        const abort = () => finish(UNMEASURED);
        signal.addEventListener('abort', abort, {once:true});
        timer = setTimeout(abort, SAMPLE_LIMIT_MS);
        Promise.resolve().then(() => signal.aborted ? UNMEASURED : this.memorySnapshot()).then(finish, abort);
      });
    }

    isCurrent(run) { return this.activeRun === run && !run.controller.signal.aborted; }

    async run() {
      if (this.activeRun) return;
      const maximum = Number(this.size.value);
      if (!INPUTS.has(maximum)) {
        this.setStatus('Choose one of the listed input limits.', 'error');
        return;
      }
      const run = {
        worker: null, timer: null, phase: 'preparing',
        deadline: performance.now() + RUN_LIMIT_MS,
        verifiedResults: null,
        expected: FIXTURES.filter(size => size <= maximum),
        before: UNMEASURED,
        controller: new AbortController()
      };
      const moveFocus = document.activeElement === this.runButton;
      this.activeRun = run;
      this.results = [];
      this.render([], UNMEASURED, UNMEASURED, 'Results will appear after this run completes.');
      this.progress.max = run.expected.length;
      this.progress.value = 0;
      this.progressRow.hidden = false;
      this.setRunning(true);
      if (moveFocus) this.cancelButton.focus({preventScroll:true});
      this.setStatus('Preparing the isolated worker…', 'running');
      run.timer = setTimeout(() => this.finishAtDeadline(run), Math.max(0, run.deadline - performance.now()));

      run.before = await this.sampleWithinBudget(run);
      if (!this.isCurrent(run)) return;
      if (performance.now() >= run.deadline) { this.finishAtDeadline(run); return; }

      try {
        const workerUrl = new URL('brotli2-memory-worker.js', scriptUrl);
        const worker = new Worker(workerUrl);
        run.worker = worker;
        run.phase = 'worker';
        worker.addEventListener('message', event => { void this.receive(run, worker, event.data); }, {signal:run.controller.signal});
        worker.addEventListener('error', event => {
          if (!this.isCurrent(run) || run.worker !== worker) return;
          event.preventDefault();
          this.finish(run, 'The local worker failed to load or run. No result was kept; you can retry.', 'error');
        }, {signal:run.controller.signal});
        worker.addEventListener('messageerror', () => {
          if (this.isCurrent(run) && run.worker === worker) this.finish(run, 'The worker response could not be read. No result was kept.', 'error');
        }, {signal:run.controller.signal});
        this.setStatus('Running the fixed pattern in a disposable worker…', 'running');
        worker.postMessage({type:'run', maximum});
      } catch {
        this.finish(run, 'This browser could not start the isolated worker. No result was kept; you can retry.', 'error');
      }
    }

    async receive(run, worker, message) {
      if (!this.isCurrent(run) || run.worker !== worker || run.phase !== 'worker' || !message) return;
      if (performance.now() >= run.deadline) { this.finishAtDeadline(run); return; }
      if (message.type === 'progress') {
        if (message.total !== run.expected.length || !Number.isInteger(message.completed) ||
            message.completed < 1 || message.completed > message.total || message.completed < this.progress.value) return;
        this.progress.value = message.completed;
        this.setStatus('Checked ' + message.completed + ' of ' + message.total + ' cases…', 'running');
        return;
      }
      if (message.type === 'error') {
        this.finish(run, 'The worker could not complete this run. No result was kept.', 'error');
        return;
      }
      if (message.type !== 'result') return;

      run.phase = 'finishing';
      this.terminateWorker(run);
      const results = message.results;
      if (!this.validateResults(results, run.expected)) {
        this.finish(run, 'The worker result did not verify. No result is available for download.', 'error');
        return;
      }
      // The codec has finished in time. The optional sampler must not make that verified result late.
      run.verifiedResults = results;
      this.setStatus('Finishing optional memory diagnostics…', 'running');
      const after = await this.sampleWithinBudget(run);
      if (!this.isCurrent(run)) return;
      this.finish(run, results.length + ' byte-for-byte round trips verified.', 'complete', results, run.before, after);
    }

    finishAtDeadline(run) {
      if (!this.isCurrent(run)) return;
      const results = run.verifiedResults;
      if (results) {
        this.finish(run, results.length + ' byte-for-byte round trips verified.', 'complete', results, run.before, UNMEASURED);
        return;
      }
      this.finish(run, 'Run stopped at the eight-second deadline. No result was kept.', 'warning');
    }

    validateResults(results, expected) {
      return Array.isArray(results) && results.length === expected.length && results.every((row, index) =>
        row && typeof row.name === 'string' && row.inputBytes === expected[index] &&
        Number.isSafeInteger(row.outputBytes) && row.outputBytes > 0 && Number.isFinite(row.ratio) && row.ratio > 0 &&
        Math.abs(row.ratio - row.inputBytes / row.outputBytes) < 1e-9 &&
        Number.isFinite(row.compressionMs) && row.compressionMs >= 0 &&
        Number.isFinite(row.decompressionMs) && row.decompressionMs >= 0 &&
        row.estimatedLiveBufferBytes === 2 * row.inputBytes + row.outputBytes &&
        row.verified === true
      );
    }

    terminateWorker(run) {
      const worker = run.worker;
      run.worker = null;
      worker?.terminate();
    }

    finish(run, message, state, results = [], before = UNMEASURED, after = UNMEASURED) {
      if (!this.isCurrent(run)) return;
      const returnFocus = document.activeElement === this.cancelButton;
      this.activeRun = null;
      clearTimeout(run.timer);
      run.controller.abort();
      this.terminateWorker(run);
      this.results = results;
      this.progressRow.hidden = true;
      this.render(results, before, after, 'No completed result was kept.');
      this.setRunning(false);
      this.setStatus(message, state);
      if (returnFocus) this.runButton.focus({preventScroll:true});
    }

    cancel() {
      if (this.activeRun) this.finish(this.activeRun, 'Run cancelled. No result was kept.', 'warning');
    }

    setRunning(running) {
      this.runButton.disabled = running;
      this.cancelButton.disabled = !running;
      this.size.disabled = running;
      this.exportButton.disabled = running || !this.results.length;
    }

    setStatus(message, state = '') {
      const target = document.getElementById('status');
      target.textContent = message;
      target.className = 'status ' + state;
    }

    render(results, before, after, emptyMessage) {
      const target = document.getElementById('profile-results');
      target.replaceChildren();
      const summary = document.getElementById('profile-summary');
      if (!results.length) {
        const row = document.createElement('tr'), cell = document.createElement('td');
        cell.colSpan = 7;
        cell.textContent = emptyMessage;
        row.append(cell);
        target.append(row);
        summary.textContent = 'No result';
        document.getElementById('profile-diagnostics').textContent = 'No diagnostics available for this run.';
        return;
      }
      for (const result of results) {
        const row = document.createElement('tr');
        const label = document.createElement('th');
        label.scope = 'row'; label.textContent = 'Pattern ' + this.bytes(result.inputBytes, false);
        row.appendChild(label);
        [this.bytes(result.inputBytes), this.bytes(result.outputBytes), result.ratio.toFixed(2) + '×',
         result.compressionMs.toFixed(1) + ' ms', result.decompressionMs.toFixed(1) + ' ms', 'Verified'].forEach(value => {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.appendChild(cell);
        });
        target.appendChild(row);
      }
      summary.textContent = results.length + ' verified';
      const comparable = before.source !== 'unavailable' && before.source === after.source &&
        Number.isFinite(before.bytes) && Number.isFinite(after.bytes);
      const largest = Math.max(...results.map(result => result.estimatedLiveBufferBytes));
      document.getElementById('profile-diagnostics').textContent = [
        'Measured heap change: ' + (comparable ? this.bytes(after.bytes - before.bytes) + ' (' + after.source + ')' : 'unavailable; no comparable samples'),
        'Largest explicit live-buffer estimate: ' + this.bytes(largest),
        'Device memory hint: ' + (after.deviceMemoryGiB ? after.deviceMemoryGiB + ' GiB' : 'unavailable'),
        'The buffer estimate is not peak RAM or total process memory.'
      ].join('\n');
    }

    bytes(value, decimal = true) {
      const sign = value < 0 ? '−' : '';
      let bytes = Math.abs(Number(value) || 0), index = 0;
      const units = ['B', 'KiB', 'MiB', 'GiB'];
      while (bytes >= 1024 && index < units.length - 1) { bytes /= 1024; index += 1; }
      const shown = (index && decimal ? bytes.toFixed(1) : String(bytes));
      return sign + shown + ' ' + units[index];
    }

    export() {
      if (this.activeRun || !this.results.length) return;
      let url;
      try {
        const payload = {schema:'ita-brotli2-bounded-profile', generatedAt:new Date().toISOString(), results:this.results};
        const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {type:'application/json'});
        url = URL.createObjectURL(blob);
        const anchor = Object.assign(document.createElement('a'), {href:url, download:'brotli2-bounded-profile.json'});
        anchor.click();
        this.setStatus('JSON download requested. Check your browser’s Downloads.', 'complete');
      } catch {
        this.setStatus('The browser could not request the JSON download.', 'error');
      } finally {
        if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  }

  const init = () => {
    const profiler = new Brotli2MemoryProfiler();
    profiler.init();
    window.brotli2MemoryProfiler = profiler;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
