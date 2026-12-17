(function () {
  'use strict';
  const source = document.currentScript?.src || new URL('database-3d-loader.js', location.href).href;
  const base = new URL('.', source);
  const revision = new URL(source).searchParams.get('v');
  const evidenceEngine = document.currentScript?.dataset.evidenceEngine === '1';
  // Assemble lazy asset names so the production build's static-string versioner
  // does not add a query twice; this loader propagates its own revision below.
  const assets = {
    three: ['three', 'min', 'js'].join('.'),
    controls: ['OrbitControls-r128', 'js'].join('.'),
    viewer: ['planet-3d-viewer', 'js'].join('.'),
  };
  const scriptTimeoutMs = 15000;
  const attempts = new Map();
  let loading = null;

  const progress = (asset, state, message) => document.dispatchEvent(new CustomEvent('ita:database-3d-progress', {
    detail: { asset, state, message }
  }));

  const findScript = name => [...document.scripts].find(script => {
    const src = script.getAttribute('src');
    return src && new URL(src, document.baseURI).pathname.endsWith(`/${name}`);
  });

  const load = (name, isReady) => new Promise((resolve, reject) => {
    if (isReady()) { resolve(); return; }

    const existing = findScript(name);
    const script = existing || document.createElement('script');
    let settled = false;
    let timer = null;
    const cleanup = () => {
      clearTimeout(timer);
      script.removeEventListener('load', finish);
      script.removeEventListener('error', onError);
    };
    const fail = message => {
      if (settled) return;
      settled = true;
      cleanup();
      // An errored script will never emit another load event. Remove it so a
      // later request can retry instead of waiting on the spent element.
      script.remove();
      progress(name, 'error', message);
      reject(new Error(message));
    };
    const onError = () => fail(`Unable to load ${name}. Please try again.`);
    const finish = () => {
      if (settled) return;
      if (!isReady()) {
        fail(`${name} loaded without initializing its expected browser API. Please try again.`);
        return;
      }
      settled = true;
      cleanup();
      script.dataset.loaded = 'true';
      progress(name, 'loaded', `${name} is ready.`);
      resolve();
    };

    // Register listeners before appending a new dynamic script. A cached resource
    // can complete synchronously enough to otherwise leave this promise pending.
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', onError, { once: true });
    timer = setTimeout(() => fail(`Loading ${name} timed out after 15 seconds. Please try again.`), scriptTimeoutMs);
    progress(name, 'loading', `Loading ${name}…`);

    if (!existing) {
      const url = new URL(name, base);
      if (revision) url.searchParams.set('v', revision);
      const attempt = attempts.get(name) || 0;
      // Browsers may coalesce identical URLs with a still-stalled request.
      // Give retries a fresh request while preserving the release revision.
      if (attempt) url.searchParams.set('retry', String(attempt));
      attempts.set(name, attempt + 1);
      script.src = url.href;
      // The awaits below enforce dependency order. An ordered dynamic script
      // can keep blocking retries even after its timed-out element is removed.
      script.async = true;
      script.dataset.cfasync = 'false';
      document.head.append(script);
    } else if (isReady()) {
      // Close the small race between the first readiness check and listener setup.
      finish();
    }
  });

  // Retain the released view and its PNG/JSON encoder. The live page owns
  // browser downloads, not any frame that the archived viewer returns late.
  const withCaptureOwnership = Viewer => class extends Viewer {
    #captureJob = null;

    #captureStatus(modal, message, pending = false) {
      const description = modal?.querySelector('#engine-disclosure-text');
      if (!description) return;
      let note = modal.querySelector('[data-ita-capture-status]');
      if (!note) {
        if (!message) return;
        const lines = document.createElement('div');
        lines.style.minInlineSize = '0';
        description.before(lines);
        lines.append(description);
        note = document.createElement('p');
        note.setAttribute('data-ita-capture-status', '');
        lines.append(note);
      }
      // Announce pending work without resizing the canvas being captured.
      if (pending) note.style.cssText = 'position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
      else note.removeAttribute('style');
      note.textContent = message;
    }

    #releaseCapture(job, clear = false) {
      if (this.#captureJob !== job) return;
      this.#captureJob = null;
      for (const [name, before] of job.buttonState) {
        if (before === null) job.button?.removeAttribute(name);
        else job.button?.setAttribute(name, before);
      }
      if (job.cursor) job.button?.style.setProperty('cursor', job.cursor, job.cursorPriority);
      else job.button?.style.removeProperty('cursor');
      if (clear) this.#captureStatus(job.modal, '');
    }

    #cancelCapture() {
      if (this.#captureJob) this.#releaseCapture(this.#captureJob, true);
    }

    loadObject(...args) {
      this.#cancelCapture();
      this.#captureStatus(this.modal, '');
      return super.loadObject(...args);
    }

    selectScenario(...args) {
      this.#cancelCapture();
      this.#captureStatus(this.modal, '');
      return super.selectScenario(...args);
    }

    rendererFailure(...args) {
      this.#cancelCapture();
      return super.rendererFailure(...args);
    }

    applyView(...args) {
      if (this.#captureJob && this.#captureJob.view !== this.viewSettings?.view) this.#cancelCapture();
      return super.applyView(...args);
    }

    close() {
      this.#cancelCapture();
      return super.close();
    }

    async capture() {
      if (this.#captureJob || !this.isOpen || !this.modal?.isConnected) return;
      const context = this.context;
      if (!context?.evidence?.object?.id) {
        this.#captureStatus(this.modal, 'Wait for verified evidence before exporting a scene.');
        return;
      }

      const button = this.modal.querySelector('#engine-capture');
      const viewSettings = { ...this.viewSettings };
      const job = this.#captureJob = {
        button,
        buttonState: ['aria-busy', 'aria-disabled'].map(name => [name, button?.getAttribute(name) ?? null]),
        cursor: button?.style.getPropertyValue('cursor'),
        cursorPriority: button?.style.getPropertyPriority('cursor'),
        context,
        modal: this.modal,
        session: this.loadSerial,
        scenario: this.scenarioSerial,
        renderer: this.renderer,
        recipe: this.recipe,
        view: viewSettings.view,
      };
      const owns = () =>
        this.#captureJob === job && this.isOpen && this.modal === job.modal && job.modal.isConnected &&
        this.loadSerial === job.session && this.scenarioSerial === job.scenario && this.context === job.context &&
        this.renderer === job.renderer && this.recipe === job.recipe && this.viewSettings?.view === job.view;
      const canvasForJob = canvas => {
        if (!owns()) throw new Error('This capture no longer belongs to the current view.');
        if (!(canvas?.width > 0 && canvas?.height > 0)) throw new Error('No complete scene image is available.');
        return canvas;
      };
      button?.setAttribute('aria-busy', 'true');
      button?.setAttribute('aria-disabled', 'true');
      button?.style.setProperty('cursor', 'progress');
      this.#captureStatus(job.modal, 'Preparing the scene and evidence files…', true);
      let requested = 0;
      const files = [];
      const id = context.evidence.object.id;

      try {
        // Give the existing encoder frozen ownership and buffer both requests
        // until the pair is complete. Nothing in the release files is rewritten.
        const sourceRenderer = job.renderer;
        const encoderView = {
          context,
          recipe: job.recipe,
          viewSettings,
          renderer: sourceRenderer ? {
            captureCanvas: async () => canvasForJob(await sourceRenderer.captureCanvas()),
            viewState: () => sourceRenderer.viewState?.() || viewSettings,
          } : null,
          $: selector => canvasForJob(job.modal.querySelector(selector)),
          shareURL: () => this.shareURL(),
          download: (href, name) => files.push({ href, name }),
        };
        await super.capture.call(encoderView);
        if (!owns()) return;
        if (files.length !== 2 ||
            files[0].name !== `${id}-labelled.png` || !files[0].href.startsWith('data:image/png;base64,') ||
            files[1].name !== `${id}-evidence.json` || !files[1].href.startsWith('blob:')) {
          throw new Error('The image and evidence pair was incomplete.');
        }
        for (const { href, name } of files) {
          if (!owns()) return;
          this.download(href, name);
          requested++;
        }
        if (owns()) this.#captureStatus(job.modal, 'PNG and evidence JSON downloads requested. Check your browser downloads.');
      } catch {
        if (owns()) this.#captureStatus(job.modal, requested === 1
          ? 'PNG download requested, but the evidence JSON could not start. Retry to request both.'
          : 'The export could not start. No downloads were requested. Try Capture again.');
      } finally {
        this.#releaseCapture(job, !owns());
      }
    }
  };

  window.ensureDatabase3D = function () {
    if (evidenceEngine) {
      if (!loading) {
        const moduleURL = new URL(['exoplanet-engine/entry', 'js'].join('.'), base);
        if (revision) moduleURL.searchParams.set('v', revision);
        const attempt = attempts.get('evidence-viewer') || 0;
        if (attempt) moduleURL.searchParams.set('retry', String(attempt));
        attempts.set('evidence-viewer', attempt + 1);
        progress('exoplanet-viewer', 'loading', 'Loading the evidence viewer…');
        loading = import(moduleURL.href).then(async module => {
          const Viewer = withCaptureOwnership(await module.resolveViewer());
          window.Planet3DViewer = Viewer;
          progress('exoplanet-viewer', 'loaded', 'Evidence viewer ready.');
          return Viewer;
        }).catch(error => { loading = null; throw error; });
      }
      return loading;
    }
    if (window.THREE?.OrbitControls && window.Planet3DViewer) return Promise.resolve(window.Planet3DViewer);
    if (!loading) {
      loading = (async () => {
        await load(assets.three, () => Boolean(window.THREE));
        await load(assets.controls, () => Boolean(window.THREE?.OrbitControls));
        await load(assets.viewer, () => Boolean(window.Planet3DViewer));
        if (!window.Planet3DViewer) throw new Error('3D viewer loaded without registering its public class.');
        return window.Planet3DViewer;
      })().catch(error => { loading = null; throw error; });
    }
    return loading;
  };
})();
