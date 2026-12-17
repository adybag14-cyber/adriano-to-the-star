/** Private, browser-local mission vault backed by IndexedDB. */
(function () {
  'use strict';

  const DB_NAME = 'ita-local-mission-vault';
  const STORE_NAME = 'files';
  const DB_VERSION = 1;
  const MAX_FILE_SIZE = 100 * 1024 * 1024;
  const QUOTA_TIMEOUT_MS = 2500;

  const byId = id => document.getElementById(id);
  const formatBytes = value => {
    const bytes = Number(value) || 0;
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / (1024 ** index)).toFixed(index ? 1 : 0)} ${units[index]}`;
  };

  class LocalMissionVault {
    constructor() {
      this.db = null;
      this.files = [];
      this.usage = 0;
      this.readable = false;
      this.refreshGeneration = 0;
      this.removalPending = false;
    }

    async init() {
      this.showReadStatus('Opening the browser-local vault…', true);
      if (!window.indexedDB) {
        this.renderFatal('This browser does not support the private file vault.');
        return;
      }
      this.db = await this.openDatabase();
      this.bindControls();
      await this.refresh();
    }

    openDatabase() {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            store.createIndex('createdAt', 'createdAt');
          }
        };
        let blocked = false;
        request.onblocked = () => {
          blocked = true;
          reject(new Error('Another tab is blocking the local vault. Close the other vault tab, then try again.'));
        };
        request.onsuccess = () => {
          if (blocked) request.result.close();
          else resolve(request.result);
        };
        request.onerror = () => reject(request.error || new Error('Could not open browser storage.'));
      });
    }

    transaction(mode, operation) {
      return new Promise((resolve, reject) => {
        const transaction = this.db.transaction(STORE_NAME, mode);
        const store = transaction.objectStore(STORE_NAME);
        let result;
        try { result = operation(store); } catch (error) { reject(error); return; }
        transaction.oncomplete = () => resolve(result?.result);
        transaction.onerror = () => reject(transaction.error || result?.error || new Error('Browser storage operation failed.'));
        transaction.onabort = () => reject(transaction.error || new Error('Browser storage operation was cancelled.'));
      });
    }

    bindControls() {
      const uploadArea = byId('upload-area');
      const input = byId('file-input');
      const browse = byId('browse-btn');

      browse?.addEventListener('click', event => {
        event.stopPropagation();
        input?.click();
      });
      input?.addEventListener('change', async () => {
        await this.addFiles([...input.files]);
        input.value = '';
      });
      ['dragenter', 'dragover'].forEach(type => uploadArea?.addEventListener(type, event => {
        event.preventDefault();
        if (this.readable) uploadArea.classList.add('drag-over');
      }));
      ['dragleave', 'drop'].forEach(type => uploadArea?.addEventListener(type, event => {
        event.preventDefault();
        uploadArea.classList.remove('drag-over');
      }));
      uploadArea?.addEventListener('drop', event => this.addFiles([...event.dataTransfer.files]));

      byId('search-files')?.addEventListener('input', () => this.renderFiles());
      byId('sort-files')?.addEventListener('change', () => this.renderFiles());
      byId('clear-vault')?.addEventListener('click', event => this.clearVault(event.currentTarget));
      const mutationStatus = document.createElement('div');
      mutationStatus.id = 'vault-removal-status';
      mutationStatus.setAttribute('role', 'status');
      mutationStatus.style.overflowWrap = 'anywhere';
      byId('files-list').before(mutationStatus);
      byId('files-list')?.addEventListener('click', event => this.handleFileAction(event));
    }

    async addFiles(files) {
      if (!this.readable) return;
      const status = byId('upload-progress');
      for (const file of files) {
        if (!file.size || file.size > MAX_FILE_SIZE) {
          status.textContent = `${file.name}: file must be between 1 byte and 100 MiB.`;
          continue;
        }
        const id = crypto.randomUUID();
        status.textContent = `Saving ${file.name} on this device…`;
        try {
          await this.transaction('readwrite', store => store.put({
            id,
            name: file.name,
            type: file.type || 'application/octet-stream',
            size: file.size,
            createdAt: new Date().toISOString(),
            blob: file
          }));
          status.textContent = `${file.name} is stored locally.`;
        } catch (error) {
          status.textContent = `${file.name} could not be saved: ${error.message}`;
        }
      }
      await this.refresh();
    }

    async refresh(mutationOpener = null) {
      const generation = ++this.refreshGeneration;
      if (!this.readable) this.showReadStatus('Reading files stored in this browser…', true);
      let files;
      try {
        files = await this.transaction('readonly', store => store.getAll());
        if (!Array.isArray(files)) throw new Error('Browser storage did not return a file list.');
      } catch (error) {
        if (generation !== this.refreshGeneration) return null;
        const focused = document.activeElement;
        this.renderFatal(error?.message);
        if (mutationOpener) this.restoreRemovalFocus(mutationOpener, focused, false);
        return false;
      }
      if (generation !== this.refreshGeneration) return null;

      const focused = document.activeElement;
      this.files = files;
      this.usage = files.reduce((sum, file) => sum + (file.size || 0), 0);
      this.readable = true;
      byId('storage-used').textContent = formatBytes(this.usage);
      byId('file-count').textContent = String(files.length);
      this.setControls(true);
      this.showReadStatus(files.length ? 'Files on this device are ready.' : 'The local vault is ready. No files are stored here.', false);
      this.renderFiles();
      if (mutationOpener) this.restoreRemovalFocus(mutationOpener, focused, true);
      this.renderQuota('checking');
      void this.refreshQuota(generation);
      return true;
    }

    async refreshQuota(generation) {
      let timer;
      let quota;
      try {
        const estimate = await Promise.race([
          navigator.storage?.estimate?.(),
          new Promise(resolve => { timer = setTimeout(resolve, QUOTA_TIMEOUT_MS); })
        ]);
        if (Number.isFinite(estimate?.quota) && estimate.quota > 0) quota = estimate.quota;
      } catch {
        // An optional site-wide estimate must not block the local vault.
      } finally {
        clearTimeout(timer);
      }
      if (generation === this.refreshGeneration && this.readable) {
        this.renderQuota(quota ? 'ready' : 'unavailable', quota);
      }
    }

    showReadStatus(message, recovery) {
      byId('vault-read-status').textContent = message;
      const retry = byId('vault-retry');
      if (recovery) {
        retry.hidden = false;
      } else if (document.activeElement === retry) {
        retry.addEventListener('blur', () => {
          if (this.readable) retry.hidden = true;
        }, { once: true });
      } else {
        retry.hidden = true;
      }
    }

    setControls(enabled) {
      for (const id of ['browse-btn', 'search-files', 'sort-files']) byId(id).disabled = !enabled;
      byId('clear-vault').disabled = !enabled || this.files.length === 0;
    }

    renderQuota(state, quota) {
      const percentage = quota ? Math.min(100, (this.usage / quota) * 100) : 0;
      byId('storage-limit').textContent = quota ? formatBytes(quota) : state === 'checking' ? 'Checking…' : 'Not available';
      byId('vault-storage-meter').hidden = !quota;
      if (!quota) return;
      byId('storage-percentage').textContent = `${percentage.toFixed(1)}%`;
      byId('progress-text').textContent =
        `${formatBytes(this.usage)} in this vault out of the estimated ${formatBytes(quota)} site limit`;
      byId('progress-fill').style.width = `${percentage}%`;
      const progressbar = document.querySelector('.progress-bar[role="progressbar"]');
      progressbar?.setAttribute('aria-valuenow', percentage.toFixed(1));
      progressbar?.setAttribute('aria-valuetext', byId('progress-text').textContent);
    }

    renderFiles() {
      if (!this.readable) return;
      const target = byId('files-list');
      const query = (byId('search-files')?.value || '').trim().toLocaleLowerCase();
      const sort = byId('sort-files')?.value || 'date-desc';
      const files = this.files.filter(file => file.name.toLocaleLowerCase().includes(query));
      const directions = {
        'date-desc': (a, b) => b.createdAt.localeCompare(a.createdAt),
        'date-asc': (a, b) => a.createdAt.localeCompare(b.createdAt),
        'name-asc': (a, b) => a.name.localeCompare(b.name),
        'name-desc': (a, b) => b.name.localeCompare(a.name),
        'size-desc': (a, b) => b.size - a.size,
        'size-asc': (a, b) => a.size - b.size
      };
      files.sort(directions[sort]);
      if (!files.length) {
        target.innerHTML = `<div class="empty-state"><div class="empty-icon" aria-hidden="true">📁</div><h3>${query ? 'No matching files' : 'Your local vault is empty'}</h3><p>${query ? 'Try a different search.' : 'Add a file to store it privately in this browser.'}</p></div>`;
        return;
      }
      target.replaceChildren(...files.map(file => {
        const card = document.createElement('article');
        card.className = 'file-card';
        const icon = document.createElement('div');
        icon.className = 'file-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = this.iconFor(file.name);
        const info = document.createElement('div');
        info.className = 'file-info';
        const name = document.createElement('div');
        name.className = 'file-name';
        name.title = file.name;
        name.textContent = file.name;
        const meta = document.createElement('div');
        meta.className = 'file-meta';
        meta.textContent = `${formatBytes(file.size)} · ${new Date(file.createdAt).toLocaleString()}`;
        info.append(name, meta);
        const actions = document.createElement('div');
        actions.className = 'file-actions';
        actions.innerHTML = `<button class="action-btn download-btn" type="button" data-file-action="download" data-id="${file.id}" aria-label="Download ${this.attributeText(file.name)}">↓</button><button class="action-btn delete-btn" type="button" data-file-action="delete" data-id="${file.id}" aria-label="Delete ${this.attributeText(file.name)}">×</button>`;
        card.append(icon, info, actions);
        return card;
      }));
    }

    async handleFileAction(event) {
      if (!this.readable) return;
      const button = event.target.closest('[data-file-action]');
      if (!button) return;
      const file = this.files.find(item => item.id === button.dataset.id);
      if (!file) return;
      if (button.dataset.fileAction === 'download') {
        const url = URL.createObjectURL(file.blob);
        const anchor = Object.assign(document.createElement('a'), { href: url, download: file.name });
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      if (button.dataset.fileAction === 'delete' && !this.removalPending &&
          confirm(`Delete “${file.name}” from this browser?`)) {
        await this.removeFiles(button, store => store.delete(file.id),
          `“${file.name}” was deleted from this browser.`,
          `“${file.name}” could not be deleted. Try again.`);
      }
    }

    async clearVault(button) {
      if (!this.readable || !this.files.length || this.removalPending ||
          !confirm('Permanently delete every file from this browser-local vault?')) return;
      await this.removeFiles(button, store => store.clear(),
        'The local vault has been cleared.',
        'The local vault could not be cleared. Try again.');
    }

    async removeFiles(opener, operation, complete, failed) {
      const status = byId('vault-removal-status');
      this.removalPending = true;
      byId('files-list').querySelector('[data-vault-removal-note]')?.remove();
      status.textContent = 'Updating files stored in this browser…';
      try {
        try {
          await this.transaction('readwrite', operation);
        } catch {
          status.textContent = failed;
          const fileInfo = opener.closest('.file-card')?.querySelector('.file-info');
          if (fileInfo) {
            const note = document.createElement('div');
            note.dataset.vaultRemovalNote = '';
            note.className = 'file-meta';
            note.setAttribute('aria-hidden', 'true'); // The live status already announces the same outcome.
            note.textContent = 'Not deleted. Try again.';
            fileInfo.append(note);
          }
          return;
        }
        const readable = await this.refresh(opener);
        status.textContent = readable === false
          ? `${complete} The updated file list could not be read. Retry opening the vault.`
          : complete;
      } finally {
        this.removalPending = false;
      }
    }

    restoreRemovalFocus(opener, focused, readable) {
      const current = document.activeElement;
      if (current !== document.body && !(current === focused && focused?.disabled)) return;
      // Redraw can replace a file action the visitor deliberately moved to.
      if (readable && focused?.dataset.fileAction) {
        const sameAction = [...byId('files-list').querySelectorAll('[data-file-action]')].find(
          candidate => candidate.dataset.id === focused.dataset.id &&
            candidate.dataset.fileAction === focused.dataset.fileAction);
        if (sameAction) {
          sameAction.focus({ preventScroll: true });
          return;
        }
      }
      if (focused !== opener) return;
      const target = byId(readable ? 'search-files' : 'vault-retry');
      if (target && !target.disabled && !target.hidden) target.focus();
    }

    iconFor(fileName) {
      const extension = fileName.split('.').pop().toLowerCase();
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif'].includes(extension)) return '🖼️';
      if (['mp3', 'wav', 'ogg', 'm4a'].includes(extension)) return '🎵';
      if (['mp4', 'webm', 'mov'].includes(extension)) return '🎞️';
      if (['zip', '7z', 'tar', 'gz'].includes(extension)) return '📦';
      if (['txt', 'md', 'pdf', 'doc', 'docx'].includes(extension)) return '📄';
      return '🛰️';
    }

    attributeText(value) {
      return String(value).replace(/["'<>]/g, '');
    }

    renderFatal(message) {
      this.readable = false;
      this.setControls(false);
      byId('storage-used').textContent = '—';
      byId('file-count').textContent = '—';
      this.renderQuota('unavailable');
      this.showReadStatus('Files could not be read from this browser.', true);
      const error = document.createElement('div');
      error.className = 'error-state';
      const title = document.createElement('h2');
      title.textContent = 'Local vault unavailable';
      const detail = document.createElement('p');
      detail.textContent = message || 'This browser could not open the local storage.';
      error.append(title, detail);
      byId('files-list').replaceChildren(error);
      byId('upload-progress').textContent = 'Local vault unavailable. No files can be added here.';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const vault = new LocalMissionVault();
    window.localMissionVault = vault;
    vault.init().catch(error => vault.renderFatal(error.message));
  }, { once: true });
})();
