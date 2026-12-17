/** AES-GCM encrypted, browser-local notebook. No transport or remote storage. */
(function () {
  'use strict';
  const ITERATIONS = 600000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const toBase64 = bytes => {
    let binary = '';
    for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  const fromBase64 = value => {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  };

  class LocalEncryptedNotebook {
    constructor() {
      this.user = null;
      this.key = null;
      this.entries = [];
      this.record = null;
      this.raw = null;
      this.availability = 'guest';
      this.epoch = 0;
      this.busy = false;
      this.endIntent = null;
      this.opener = null;
      this.setupModal = document.getElementById('key-setup-modal');
      this.unlockModal = document.getElementById('key-import-modal');
      this.lockModal = document.getElementById('notebook-lock-modal');
      this.panels = [this.setupModal, this.unlockModal, this.lockModal];
      this.input = document.getElementById('message-input');
      this.manageButton = document.getElementById('manage-keys-btn');
    }

    init() {
      this.bind();
      this.syncUser();
      addEventListener('ita:auth-changed', () => this.syncUser());
    }

    bind() {
      this.manageButton.addEventListener('click', event => this.manage(event.currentTarget));
      document.getElementById('notebook-sign-out').addEventListener('click', event => this.requestEnd('sign-out', event.currentTarget));
      this.setupModal.querySelector('form').addEventListener('submit', event => {
        event.preventDefault();
        this.createVault();
      });
      this.unlockModal.querySelector('form').addEventListener('submit', event => {
        event.preventDefault();
        this.unlockVault();
      });
      document.getElementById('notebook-save-and-lock').addEventListener('click', () => this.addEntry(this.endIntent));
      document.getElementById('notebook-discard-and-lock').addEventListener('click', () => {
        if (!this.busy && this.endIntent) this.finishEnd(this.endIntent, true);
      });
      for (const panel of this.panels) {
        panel.querySelector('[data-notebook-cancel]').addEventListener('click', () => {
          if (!this.busy) this.closePanels();
        });
        panel.addEventListener('cancel', event => {
          event.preventDefault();
          if (!this.busy) this.closePanels();
        });
      }
      document.getElementById('refresh-users-btn').addEventListener('click', () => this.refresh());
      document.getElementById('send-btn').addEventListener('click', () => this.addEntry());
      this.input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          this.addEntry();
        }
      });
      document.getElementById('messages-container').addEventListener('click', event => {
        const button = event.target.closest('[data-delete-entry]');
        if (button) this.deleteEntry(button.dataset.deleteEntry);
      });
    }

    storageKey() {
      return 'ita_encrypted_notebook_v2:' + this.user.id;
    }

    associatedData() {
      return encoder.encode('adrianotothestar.com:secure-notebook:v2:' + this.user.id);
    }

    availableMessage() {
      return this.availability === 'invalid'
        ? 'Saved notebook data could not be read. The existing record has not been changed.'
        : 'Browser storage is unavailable. An existing notebook may still be stored here.';
    }

    readRecord() {
      this.record = null;
      this.raw = null;
      if (!this.user) {
        this.availability = 'guest';
        return;
      }
      let raw;
      try {
        raw = localStorage.getItem(this.storageKey());
      } catch {
        this.availability = 'unavailable';
        return;
      }
      this.raw = raw;
      if (raw === null) {
        this.availability = 'missing';
        return;
      }
      try {
        const value = JSON.parse(raw);
        if (!value || value.version !== 2 || value.iterations !== ITERATIONS ||
            !['salt', 'iv', 'ciphertext'].every(field => typeof value[field] === 'string') ||
            fromBase64(value.salt).length !== 16 || fromBase64(value.iv).length !== 12 ||
            fromBase64(value.ciphertext).length < 16) throw new Error('Unreadable record.');
        this.record = value;
        this.availability = 'saved';
      } catch {
        this.availability = 'invalid';
      }
    }

    isUnreadable() {
      return ['unavailable', 'invalid'].includes(this.availability);
    }

    syncUser() {
      const hadDraft = this.input.value.length > 0;
      const next = window.authManager?.getCurrentUser?.() || null;
      this.conceal(false);
      this.user = next;
      this.readRecord();
      this.updateState(hadDraft ? 'The local profile changed. An unsaved draft was cleared, not saved.' : '');
      this.renderDirectory();
    }

    refresh() {
      if (this.busy) return;
      if (this.key) {
        this.updateState('The notebook is unlocked. Lock it before rechecking the saved record.');
        return;
      }
      this.readRecord();
      this.updateState();
      this.renderDirectory();
      // The trigger in the directory is rebuilt; the primary control remains stable.
      this.manageButton.focus();
    }

    manage(opener) {
      if (this.busy) return;
      if (!this.user) {
        window.openNotebookProfileDialog?.('login', opener);
        return;
      }
      if (this.key) {
        this.requestEnd('lock', opener);
        return;
      }
      if (this.isUnreadable()) {
        this.refresh();
        return;
      }
      this.openPanel(this.record ? this.unlockModal : this.setupModal, opener, 'input');
    }

    openPanel(panel, opener, focus) {
      this.closePanels(false);
      this.opener = opener;
      panel.showModal();
      panel.querySelector(focus).focus({ preventScroll: true });
    }

    requestEnd(intent, opener) {
      if (this.busy) return;
      if (!this.key || !this.input.value.length) {
        this.finishEnd(intent);
        return;
      }
      this.openPanel(this.lockModal, opener, '#notebook-cancel-lock');
      this.endIntent = intent;
      const action = intent === 'sign-out' ? 'Sign Out' : 'Lock';
      document.getElementById('notebook-save-and-lock').textContent = 'Save and ' + action;
      document.getElementById('notebook-discard-and-lock').textContent = 'Discard and ' + action;
    }

    finishEnd(intent, discarded = false) {
      this.conceal(false);
      if (intent === 'sign-out') {
        window.authManager.logout();
        this.updateState(discarded ? 'Signed out. The unsaved draft was discarded.' : 'Signed out of the browser-local profile.');
      } else {
        // Clear decrypted content before reading storage or updating the status.
        this.readRecord();
        this.updateState(discarded ? 'Notebook locked. The unsaved draft was discarded.' : 'Notebook locked; decrypted entries are hidden.');
        this.renderDirectory();
      }
      this.manageButton.focus();
    }

    conceal(returnFocus) {
      this.epoch += 1;
      this.setBusy(false);
      this.key = null;
      this.entries = [];
      this.input.value = '';
      document.getElementById('notebook-composer').hidden = true;
      this.renderEntries();
      this.closePanels(returnFocus);
    }

    async derive(password, salt) {
      const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    }

    setBusy(value) {
      this.busy = value;
      // Keep the focused dialog control in the tab order; refuse duplicate activation in handlers.
      for (const button of this.panels.flatMap(panel => [...panel.querySelectorAll('button')])) {
        if (value) button.setAttribute('aria-disabled', 'true');
        else button.removeAttribute('aria-disabled');
      }
    }

    async createVault() {
      if (!this.user || !this.setupModal.open || this.busy || this.availability !== 'missing') return;
      const password = document.getElementById('key-password').value;
      const confirmPassword = document.getElementById('key-password-confirm').value;
      if (password.length < 12) return this.panelStatus('setup-status', 'Use at least 12 characters.', true);
      if (password !== confirmPassword) return this.panelStatus('setup-status', 'Passwords do not match.', true);
      const epoch = this.epoch;
      const keyName = this.storageKey();
      this.setBusy(true);
      try {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const key = await this.derive(password, salt);
        if (epoch !== this.epoch) return;
        const record = { version: 2, iterations: ITERATIONS, salt: toBase64(salt), updatedAt: new Date().toISOString() };
        const saved = await this.persist({ entries: [], key, record, keyName, expected: null, epoch });
        if (!saved || epoch !== this.epoch) return;
        this.key = key;
        this.closePanels(false);
        this.updateState('Encrypted notebook created and unlocked.');
        this.renderDirectory();
        this.manageButton.focus();
      } catch (error) {
        if (epoch !== this.epoch) return;
        if (error.name === 'NotebookChanged' || error.name === 'SecurityError') {
          this.closePanels(false);
          this.readRecord();
          this.updateState('A saved record may already exist or be inaccessible. Nothing was overwritten.');
          this.renderDirectory();
          this.manageButton.focus();
        } else {
          this.panelStatus('setup-status', 'Could not create a notebook. Nothing was saved. Check browser storage and try again.', true);
        }
      } finally {
        if (epoch === this.epoch) this.setBusy(false);
      }
    }

    async unlockVault() {
      if (!this.user || !this.record || !this.unlockModal.open || this.busy) return;
      const password = document.getElementById('import-password').value;
      if (!password) return this.panelStatus('unlock-status', 'Enter the notebook password.', true);
      const { record, epoch } = this;
      this.setBusy(true);
      try {
        const salt = fromBase64(record.salt);
        const key = await this.derive(password, salt);
        if (epoch !== this.epoch) return;
        const plaintext = await crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: fromBase64(record.iv),
            additionalData: this.associatedData(),
            tagLength: 128
          },
          key,
          fromBase64(record.ciphertext)
        );
        if (epoch !== this.epoch) return;
        const entries = JSON.parse(decoder.decode(plaintext));
        if (!Array.isArray(entries)) throw new Error('Invalid notebook payload.');
        this.key = key;
        this.entries = entries;
        this.closePanels(false);
        this.updateState('Encrypted notebook unlocked in this tab.');
        this.renderDirectory();
        this.manageButton.focus();
      } catch {
        if (epoch !== this.epoch) return;
        const input = document.getElementById('import-password');
        input.value = '';
        input.focus();
        this.panelStatus('unlock-status', 'Incorrect password or damaged browser-local notebook.', true);
      } finally {
        if (epoch === this.epoch) this.setBusy(false);
      }
    }

    assertUnchanged(keyName, expected) {
      if (localStorage.getItem(keyName) === expected) return;
      const error = new Error('The saved notebook changed. It was not overwritten.');
      error.name = 'NotebookChanged';
      throw error;
    }

    async persist({ entries, key, record, keyName, expected, epoch }) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: this.associatedData(), tagLength: 128 },
        key,
        encoder.encode(JSON.stringify(entries))
      );
      if (epoch !== this.epoch) return false;
      this.assertUnchanged(keyName, expected);
      const next = {
        ...record,
        iv: toBase64(iv),
        ciphertext: toBase64(ciphertext),
        updatedAt: new Date().toISOString()
      };
      const raw = JSON.stringify(next);
      localStorage.setItem(keyName, raw);
      this.raw = raw;
      this.record = next;
      this.availability = 'saved';
      this.entries = entries;
      return true;
    }

    saveCurrent(entries, epoch) {
      return this.persist({ entries, key: this.key, record: this.record, keyName: this.storageKey(), expected: this.raw, epoch });
    }

    async addEntry(endIntent = null) {
      if (!this.key || this.busy || (endIntent && !this.lockModal.open)) return;
      const originalValue = this.input.value;
      const text = originalValue.trim();
      if (!text) {
        if (endIntent) this.panelStatus('notebook-lock-status', 'This draft contains only spaces. Discard it or cancel to edit it.', true);
        return;
      }
      const epoch = this.epoch;
      this.setBusy(true);
      // Save the exact reviewed draft, not whatever the input may contain after an asynchronous write.
      this.input.readOnly = true;
      try {
        const saved = await this.saveCurrent([...this.entries, { id: crypto.randomUUID(), text, createdAt: new Date().toISOString() }], epoch);
        if (!saved || epoch !== this.epoch) return;
        this.input.value = '';
        if (endIntent) {
          this.finishEnd(endIntent);
          this.updateState(endIntent === 'sign-out' ? 'Entry saved and signed out.' : 'Entry saved and notebook locked.');
        } else {
          this.updateState('Entry encrypted and saved in this browser.');
          this.renderDirectory();
        }
      } catch (error) {
        if (epoch !== this.epoch) return;
        const message = error.name === 'NotebookChanged'
          ? 'The saved notebook changed. It was not overwritten. Your draft is still here.'
          : 'Entry could not be saved. Your draft is still here.';
        if (endIntent) this.panelStatus('notebook-lock-status', message + ' Cancel or choose whether to discard it.', true);
        else this.updateState(message, true);
      } finally {
        if (epoch === this.epoch) {
          this.input.readOnly = false;
          this.setBusy(false);
        }
      }
    }

    async deleteEntry(id) {
      if (!this.key || this.busy) return;
      const entry = this.entries.find(item => item.id === id);
      if (!entry || !confirm('Delete this encrypted notebook entry?')) return;
      const epoch = this.epoch;
      this.setBusy(true);
      try {
        if (await this.saveCurrent(this.entries.filter(item => item.id !== id), epoch)) {
          if (epoch !== this.epoch) return;
          this.updateState('Entry removed and notebook re-encrypted.');
          this.renderDirectory();
          this.input.focus();
        }
      } catch {
        if (epoch === this.epoch) this.updateState('Entry was not removed. The saved notebook was not changed.', true);
      } finally {
        if (epoch === this.epoch) this.setBusy(false);
      }
    }

    removeVault() {
      if (this.busy || !this.user || !this.record || this.isUnreadable()) return;
      if (this.input.value.length) {
        this.updateState('Save or discard the unsaved draft before deleting this notebook.', true);
        return;
      }
      if (!confirm('Permanently delete this encrypted notebook from the browser?')) return;
      try {
        this.assertUnchanged(this.storageKey(), this.raw);
        localStorage.removeItem(this.storageKey());
        this.conceal(false);
        this.readRecord();
        this.updateState('Encrypted notebook deleted from this browser.');
        this.renderDirectory();
        this.manageButton.focus();
      } catch {
        this.updateState('The notebook could not be deleted. No deletion was confirmed.', true);
      }
    }

    renderDirectory() {
      const target = document.getElementById('user-list');
      target.replaceChildren();
      if (!this.user) {
        const message = document.createElement('p');
        message.textContent = 'Open a browser-local profile to create an encrypted notebook.';
        target.append(message);
        return;
      }
      const card = document.createElement('article');
      card.className = 'chat-history-item';
      const heading = document.createElement('strong');
      heading.textContent = this.user.fullName || this.user.username;
      const state = document.createElement('p');
      state.textContent = this.key ? this.entries.length + ' decrypted entries in this tab' :
        this.isUnreadable() ? 'Saved notebook unavailable' : this.record ? 'Encrypted and locked' : 'Not created';
      const manage = document.createElement('button');
      manage.type = 'button';
      manage.className = 'action-btn';
      manage.textContent = this.manageButton.textContent;
      manage.addEventListener('click', event => this.manage(event.currentTarget));
      card.append(heading, state, manage);
      if (this.record && !this.isUnreadable()) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'action-btn';
        remove.textContent = 'Delete notebook';
        remove.addEventListener('click', () => this.removeVault());
        card.append(remove);
      }
      target.append(card);
    }

    renderEntries() {
      const target = document.getElementById('messages-container');
      target.replaceChildren();
      if (!this.key) {
        const message = document.createElement('div');
        message.className = 'welcome-message';
        const title = document.createElement('h2');
        title.textContent = this.isUnreadable() ? 'Notebook not opened' : 'Encrypted local notebook';
        const detail = document.createElement('p');
        detail.textContent = this.isUnreadable()
          ? 'Retry browser storage. No saved record was changed.'
          : 'Create or unlock the notebook to view entries in this browser.';
        message.append(title, detail);
        target.append(message);
        return;
      }
      if (!this.entries.length) {
        const empty = document.createElement('p');
        empty.textContent = 'The notebook is empty. Write an entry below.';
        target.append(empty);
        return;
      }
      for (const entry of this.entries) {
        const article = document.createElement('article');
        article.className = 'message-item sent';
        const body = document.createElement('p');
        body.textContent = entry.text;
        const time = document.createElement('time');
        time.dateTime = entry.createdAt;
        time.textContent = new Date(entry.createdAt).toLocaleString();
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.dataset.deleteEntry = entry.id;
        remove.setAttribute('aria-label', 'Delete entry from ' + time.textContent);
        remove.textContent = 'Delete';
        article.append(body, time, remove);
        target.append(article);
      }
      target.scrollTop = target.scrollHeight;
    }

    updateState(message = '', error = false) {
      const unlocked = Boolean(this.user && this.key);
      document.getElementById('notebook-composer').hidden = !unlocked;
      this.input.disabled = !unlocked;
      if (!unlocked) {
        this.input.value = '';
        this.input.readOnly = false;
      }
      document.getElementById('send-btn').disabled = !unlocked;
      document.getElementById('secure-indicator').style.display = unlocked ? 'inline-flex' : 'none';
      const keyStatus = document.getElementById('key-status');
      keyStatus.textContent = message || (unlocked ? 'Unlocked in this tab' :
        !this.user ? 'Sign in to a browser-local profile.' : this.isUnreadable() ? this.availableMessage() :
        this.record ? 'Encrypted and locked' : 'No notebook on this profile.');
      keyStatus.style.color = error || this.isUnreadable() ? '#fca5a5' : unlocked ? '#4ade80' : '#a5b4fc';
      this.manageButton.textContent = unlocked ? 'Lock notebook' :
        !this.user ? 'Open local notebook' : this.isUnreadable() ? 'Retry browser storage' :
        this.record ? 'Unlock notebook' : 'Create notebook';
      document.querySelectorAll('.user-display,.user-name').forEach(node => {
        node.textContent = this.user ? (this.user.fullName || this.user.username) : 'Guest';
      });
      this.renderEntries();
    }

    panelStatus(id, message, error = false) {
      const target = document.getElementById(id);
      target.textContent = message;
      target.style.color = error ? '#fca5a5' : '#4ade80';
    }

    closePanels(returnFocus = true) {
      const opener = this.opener;
      this.opener = null;
      this.endIntent = null;
      for (const panel of this.panels) {
        if (panel.open) panel.close();
      }
      for (const id of ['key-password', 'key-password-confirm', 'import-password']) {
        document.getElementById(id).value = '';
      }
      for (const id of ['setup-status', 'unlock-status', 'notebook-lock-status']) {
        document.getElementById(id).textContent = '';
      }
      if (returnFocus && opener) (opener.isConnected && opener.getClientRects().length ? opener : this.manageButton).focus();
    }
  }

  const init = () => {
    const notebook = new LocalEncryptedNotebook();
    notebook.init();
    window.secureChat = notebook;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

