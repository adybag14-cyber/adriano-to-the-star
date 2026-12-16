/** Browser-local draft desk. Saves are not messages and do not leave this browser. */
(function () {
  'use strict';
  const el = id => document.getElementById(id);
  const keyFor = user => 'ita_message_drafts_v2:' + user.id;
  const text = x => typeof x === 'string';
  function validThreads(items) {
    if (!Array.isArray(items)) return false;
    const ids = new Set();
    return items.every(t => {
      if (!t || !text(t.id) || !t.id || ids.has(t.id) || !text(t.contact) || !text(t.createdAt) ||
          (t.updatedAt != null && !text(t.updatedAt)) || !Array.isArray(t.drafts) ||
          !t.drafts.every(v => v && text(v.id) && text(v.text) && text(v.createdAt))) return false;
      ids.add(t.id);
      return true;
    });
  }

  class LocalMessaging {
    constructor() {
      this.user = null;
      this.threads = [];
      this.activeId = null;
      this.raw = null;
      this.issue = '';
      this.hasRead = false;
      this.pending = new Map();
      this.recoveryId = 0;
      this.opener = null;
      this.removeId = null;
      this.authSubmitting = false;
      this.input = el('message-input');
      this.panels = ['login-modal', 'register-modal', 'draft-thread-modal', 'draft-delete-modal', 'draft-signout-modal'].map(el);
    }

    init() {
      this.bind();
      this.refreshSession();
      el('draft-login').hidden = false;
      addEventListener('ita:auth-changed', () => this.refreshSession(true));
    }

    bind() {
      el('draft-login').addEventListener('click', () => this.open('login-modal', el('draft-login'), '#login-username'));
      el('draft-show-registration').addEventListener('click', () => this.open('register-modal', this.opener, '#register-username'));
      el('draft-show-login').addEventListener('click', () => this.open('login-modal', this.opener, '#login-username'));
      el('draft-sign-out').addEventListener('click', () => this.requestSignOut());
      el('new-message-btn').addEventListener('click', () => {
        if (!this.user || this.issue) return;
        this.open('draft-thread-modal', el('new-message-btn'), '#new-thread-contact');
      });
      el('draft-retry-storage').addEventListener('click', () => this.retry());
      el('close-conversation-btn').addEventListener('click', () => {
        const previous = this.activeId;
        this.selectThread(null);
        if (!this.focusThread(previous)) el('draft-thread-list-title').focus();
      });
      el('draft-compose').addEventListener('submit', event => {
        event.preventDefault();
        this.saveDraft();
      });
      this.input.addEventListener('input', () => this.rememberDraft());
      this.input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          this.saveDraft();
        }
      });
      el('conversations-list').addEventListener('click', event => {
        const select = event.target.closest('[data-thread-id]');
        const remove = event.target.closest('[data-remove-thread]');
        if (remove) this.requestDelete(remove.dataset.removeThread, remove);
        else if (select && this.selectThread(select.dataset.threadId)) el('chat-user-name').focus();
      });
      for (const panel of this.panels) {
        panel.querySelector('[data-draft-cancel]').addEventListener('click', () => {
          if (!this.authSubmitting) this.close(panel);
        });
        panel.addEventListener('cancel', event => {
          event.preventDefault();
          if (!this.authSubmitting) this.close(panel);
        });
        panel.querySelector('form').addEventListener('submit', event => {
          event.preventDefault();
          if (panel.id === 'login-modal') this.authenticate(false);
          else if (panel.id === 'register-modal') this.authenticate(true);
          else if (panel.id === 'draft-thread-modal') this.createThread();
          else if (panel.id === 'draft-delete-modal') this.removeThread();
          else if (panel.id === 'draft-signout-modal') this.signOut(true);
        });
      }
    }

    open(id, opener, selector) {
      for (const panel of this.panels) {
        if (panel.open) this.close(panel, false);
      }
      this.opener = opener;
      const panel = el(id);
      panel.querySelectorAll('.draft-dialog-status').forEach(info => { info.textContent = ''; });
      panel.showModal();
      panel.querySelector(selector).focus();
    }

    close(panel, returnFocus = true) {
      const opener = this.opener;
      this.opener = null;
      if (panel.open) panel.close();
      panel.querySelectorAll('input[type="password"]').forEach(input => { input.value = ''; });
      if (panel.id === 'draft-delete-modal') this.removeId = null;
      if (returnFocus && opener?.isConnected && opener.getClientRects().length) opener.focus();
    }

    async authenticate(register) {
      if (this.authSubmitting) return;
      const auth = window.authManager;
      const view = register ? 'register' : 'login';
      const panel = el(view + '-modal');
      if (!panel.open) return;
      const status = el('draft-' + view + '-status');
      if (!auth?.isLocalPlatform) {
        status.textContent = 'Browser-local profiles are unavailable.';
        return;
      }
      const user = el(view + '-username').value;
      const password = el(view + '-password').value;
      this.authSubmitting = true;
      try {
        const result = register
          ? await auth.register(user, el('register-email').value, password)
          : await auth.login(user, password);
        if (result.success) {
          this.close(panel, false);
          this.focusWorkspace();
        } else {
          status.textContent = result.error || 'The local profile could not be opened.';
          el(view + '-password').value = '';
          el(view + '-password').focus();
        }
      } catch {
        status.textContent = 'The local profile could not be opened.';
      } finally {
        this.authSubmitting = false;
      }
    }

    refreshSession(announce = false) {
      const next = window.authManager?.getCurrentUser?.() || null;
      if (this.user?.id === next?.id && (this.hasRead || this.issue)) return;
      const unsaved = this.pending.size > 0;
      // Purge the previous profile's plain text before exposing any new profile state.
      this.pending.clear();
      this.threads = [];
      this.input.value = '';
      this.announceSave('');
      el('messages-container').replaceChildren();
      el('conversations-list').replaceChildren();
      el('draft-recovery-list').replaceChildren();
      el('draft-recovery').hidden = true;
      el('chat-user-name').textContent = '';
      for (const id of ['draft-thread-modal', 'draft-delete-modal', 'draft-signout-modal']) {
        const panel = el(id);
        this.close(panel, false);
        // Never leave a previous profile's thread label in hidden markup.
        panel.querySelectorAll('input').forEach(input => { input.value = ''; });
        panel.querySelectorAll('.draft-dialog-status').forEach(info => { info.textContent = ''; });
      }
      el('draft-delete-detail').textContent = '';
      this.activeId = null;
      this.raw = null;
      this.issue = '';
      this.hasRead = false;
      this.user = next;
      el('not-logged-in').hidden = Boolean(this.user);
      el('messaging-interface').hidden = !this.user;
      el('draft-local-profile').textContent = this.user
        ? 'Local profile: ' + (this.user.fullName || this.user.username)
        : '';
      if (this.user) {
        this.readStore();
        this.activeId = this.threads[0]?.id || null;
      }
      this.render();
      if (announce) this.announce(unsaved
        ? 'The local profile changed. Unsaved text was cleared, not saved.'
        : this.user ? 'Local profile opened.' : 'Signed out of the local profile.');
    }

    requestSignOut() {
      this.rememberDraft();
      if (!this.pending.size) this.signOut(false);
      else this.open('draft-signout-modal', el('draft-sign-out'), '[data-draft-cancel]');
    }

    signOut(discard) {
      if (!discard && this.pending.size) return;
      if (el('draft-signout-modal').open) this.close(el('draft-signout-modal'), false);
      window.authManager.logout();
      this.announce(discard ? 'Signed out. Unsaved text was discarded.' : 'Signed out of the local profile.');
      el('draft-login').focus();
    }

    readStore() {
      if (!this.user) return false;
      let raw;
      try {
        raw = localStorage.getItem(keyFor(this.user));
      } catch {
        this.issue = 'read';
        return false;
      }
      let read;
      try {
        read = raw === null ? [] : JSON.parse(raw);
        if (!validThreads(read)) throw new Error('Unsupported draft structure');
      } catch {
        this.issue = 'invalid';
        return false;
      }
      this.threads = read;
      this.raw = raw;
      this.hasRead = true;
      this.issue = '';
      return true;
    }

    retry() {
      this.rememberDraft();
      const ok = this.readStore();
      if (ok && !this.thread(this.activeId)) this.activeId = this.threads[0]?.id || null;
      if (ok) this.announceSave('');
      this.render();
      if (ok) {
        this.announce('Browser storage reopened. Unsaved text stays in this tab until you save it.');
        this.focusWorkspace();
      } else {
        el('draft-retry-storage').focus();
      }
    }

    focusWorkspace() {
      (this.issue ? el('draft-retry-storage') : el('new-message-btn')).focus();
    }

    thread(id) {
      return id ? this.threads.find(t => t.id === id) : null;
    }

    rememberDraft() {
      const t = this.thread(this.activeId);
      if (!t) return;
      if (this.input.value.length) this.pending.set(t.id, { label: t.contact, text: this.input.value });
      else this.pending.delete(t.id);
    }

    persist(next) {
      if (!this.user || this.issue || !this.hasRead) return { ok: false, message: 'Storage is unavailable. Nothing was changed.' };
      try {
        if (localStorage.getItem(keyFor(this.user)) !== this.raw) {
          this.issue = 'changed';
          this.renderStorage();
          return { ok: false, message: 'The stored drafts changed in another tab. Nothing was overwritten. Use Retry to reopen storage.' };
        }
      } catch {
        this.issue = 'read';
        this.renderStorage();
        return { ok: false, message: 'The stored drafts could not be read. Nothing was changed.' };
      }
      try {
        const raw = JSON.stringify(next);
        localStorage.setItem(keyFor(this.user), raw);
        this.threads = next;
        this.raw = raw;
        return { ok: true };
      } catch {
        return { ok: false, message: 'Browser storage refused the change. Nothing was saved.' };
      }
    }

    createThread() {
      const panel = el('draft-thread-modal');
      if (!this.user || !panel.open) return;
      const name = el('new-thread-contact').value.trim();
      const status = el('new-thread-error');
      if (!name) {
        status.textContent = 'Enter a thread label.';
        el('new-thread-contact').focus();
        return;
      }
      if (this.issue) {
        status.textContent = 'Close this dialog and retry browser storage. Your label is still here.';
        return;
      }
      const existing = this.threads.find(t => t.contact.toLocaleLowerCase() === name.toLocaleLowerCase());
      if (existing) {
        this.close(panel, false);
        el('new-thread-contact').value = '';
        this.selectThread(existing.id);
        el('chat-user-name').focus();
        this.announce('Opened the existing thread with that label.');
        return;
      }
      const thread = { id: crypto.randomUUID(), contact: name, createdAt: new Date().toISOString(), drafts: [] };
      const write = this.persist([thread, ...this.threads]);
      if (!write.ok) {
        status.textContent = write.message + ' Your label is still here.';
        el('new-thread-contact').focus();
        return;
      }
      this.close(panel, false);
      el('new-thread-contact').value = '';
      this.selectThread(thread.id);
      this.renderThreads();
      el('chat-user-name').focus();
      this.announce('Thread created in this browser.');
    }

    selectThread(id) {
      this.rememberDraft();
      this.announceSave('');
      this.activeId = this.thread(id)?.id || null;
      this.renderActive();
      this.syncSelection();
      return Boolean(this.activeId);
    }

    focusThread(id, remove = false) {
      if (!id) return false;
      const property = remove ? 'data-remove-thread' : 'data-thread-id';
      const control = el('conversations-list').querySelector('[' + property + '="' + CSS.escape(id) + '"]');
      if (!control) return false;
      control.focus();
      return true;
    }

    saveDraft() {
      const thread = this.thread(this.activeId);
      if (!thread || !this.user) return;
      this.rememberDraft();
      const body = this.input.value.trim();
      if (!body) {
        this.announceSave('Write something before saving a draft.', true);
        this.input.focus();
        return;
      }
      const draft = { id: crypto.randomUUID(), text: body, createdAt: new Date().toISOString() };
      const next = this.threads.map(t => t.id === thread.id
        ? { ...t, drafts: [...t.drafts, draft], updatedAt: draft.createdAt }
        : t);
      const write = this.persist(next);
      if (!write.ok) {
        this.announceSave(write.message + ' Your unsaved text is still here.', true);
        this.input.focus();
        return;
      }
      this.pending.delete(thread.id);
      this.input.value = '';
      this.renderActive();
      this.renderThreads();
      this.announceSave('Draft saved in this browser. Nothing was sent.');
      this.input.focus();
    }

    requestDelete(id, control) {
      if (!this.user || this.issue) return;
      const thread = this.thread(id);
      if (!thread) return;
      this.rememberDraft();
      el('draft-delete-detail').textContent = 'This will remove “' + thread.contact + '” and its saved drafts from this browser.' +
        (this.pending.has(id) ? ' Unsaved text in this thread will also be discarded only if deletion succeeds.' : '');
      this.open('draft-delete-modal', control, '[data-draft-cancel]');
      this.removeId = id;
    }

    removeThread() {
      const panel = el('draft-delete-modal');
      const id = this.removeId;
      if (!panel.open || !this.thread(id)) return;
      const next = this.threads.filter(t => t.id !== id);
      const write = this.persist(next);
      if (!write.ok) {
        el('draft-delete-status').textContent = write.message.replace('Nothing was saved.', 'The thread was not deleted.');
        return;
      }
      this.close(panel, false);
      this.pending.delete(id);
      if (this.activeId === id) {
        this.announceSave('');
        this.activeId = this.threads[0]?.id || null;
      }
      this.render();
      if (!this.focusThread(this.activeId)) el('new-message-btn').focus();
      this.announce('Thread deleted in this browser.');
    }

    announce(message, error = false) {
      const info = el('draft-status');
      info.textContent = message;
      info.dataset.kind = error ? 'error' : 'neutral';
    }

    announceSave(message, error = false) {
      const status = el('draft-save-status');
      status.textContent = message;
      status.dataset.kind = error ? 'error' : 'neutral';
    }

    render() {
      this.renderStorage();
      this.renderThreads();
      this.renderActive();
      this.renderRecovery();
    }

    renderStorage() {
      const blocked = Boolean(this.user && this.issue);
      el('draft-storage-notice').hidden = !blocked;
      const noThreads = blocked && !this.threads.length;
      el('draft-empty-title').textContent = noThreads ? 'Saved drafts not opened' : 'Select a draft thread';
      el('draft-empty-detail').textContent = noThreads ? 'Use Retry browser storage to check again.' : 'Use a label to keep related drafts together.';
      if (blocked) el('draft-storage-detail').textContent =
        (this.issue === 'invalid' ? 'Stored data could not be read.' : this.issue === 'changed'
          ? 'The stored drafts changed. Reopen them before making another change.' : 'Browser storage could not be read.') +
        (this.hasRead ? ' You can still read the last loaded threads.' : ' No saved threads were opened.') +
        ' Nothing was overwritten.';
      el('new-message-btn').disabled = blocked;
      el('send-message-btn').disabled = blocked;
      this.input.readOnly = blocked;
      el('conversations-list').querySelectorAll('[data-remove-thread]').forEach(button => { button.disabled = blocked; });
    }

    renderRecovery() {
      const panel = el('draft-recovery');
      const target = el('draft-recovery-list');
      target.replaceChildren();
      const orphaned = [...this.pending.entries()].filter(([id]) => !this.thread(id));
      panel.hidden = !orphaned.length;
      for (const [, draft] of orphaned) {
        const label = document.createElement('label');
        const value = document.createElement('textarea');
        value.id = 'draft-recovered-' + (++this.recoveryId);
        value.readOnly = true;
        value.value = draft.text;
        label.htmlFor = value.id;
        label.textContent = draft.label;
        target.append(label, value);
      }
    }

    sorted() {
      return [...this.threads].sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
    }

    syncSelection() {
      el('conversations-list').querySelectorAll('[data-thread-id]').forEach(button => {
        if (button.dataset.threadId === this.activeId) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
      });
    }

    renderThreads() {
      const target = el('conversations-list');
      target.replaceChildren();
      if (!this.user) return;
      if (!this.threads.length) {
        const empty = document.createElement('p');
        empty.textContent = this.issue ? 'Saved threads unavailable.' : 'No local threads yet.';
        target.append(empty);
      }
      for (const thread of this.sorted()) {
        const item = document.createElement('div');
        item.className = 'conversation-item';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'draft-button';
        button.dataset.threadId = thread.id;
        const title = document.createElement('span');
        title.textContent = thread.contact;
        const summary = document.createElement('span');
        summary.className = 'thread-summary';
        const count = thread.drafts.length;
        summary.textContent = count === 1 ? '1 saved draft' : count + ' saved drafts';
        button.append(title, summary);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'draft-button';
        remove.dataset.removeThread = thread.id;
        remove.setAttribute('aria-label', 'Delete ' + thread.contact + ' thread');
        remove.textContent = '×';
        remove.disabled = Boolean(this.issue);
        item.append(button, remove);
        target.append(item);
      }
      this.syncSelection();
    }

    renderActive() {
      const thread = this.thread(this.activeId);
      el('no-conversation-selected').hidden = Boolean(thread);
      el('active-conversation').hidden = !thread;
      this.input.value = thread ? this.pending.get(thread.id)?.text || '' : '';
      const target = el('messages-container');
      target.replaceChildren();
      el('chat-user-name').textContent = thread?.contact || '';
      if (!thread) return;
      if (!thread.drafts.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No saved drafts yet.';
        target.append(empty);
      }
      for (const draft of thread.drafts) {
        const article = document.createElement('article');
        article.className = 'message sent';
        const body = document.createElement('p');
        body.textContent = draft.text;
        const time = document.createElement('time');
        time.dateTime = draft.createdAt;
        time.textContent = new Date(draft.createdAt).toLocaleString();
        article.append(body, time);
        target.append(article);
      }
      target.scrollTop = target.scrollHeight;
    }
  }

  const init = () => {
    const manager = new LocalMessaging();
    manager.init();
    window.messagingManager = manager;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

