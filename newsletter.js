/** Browser-local newsletter preference planner for the static Pages site. */
(function () {
  'use strict';
  const STORAGE_KEY = 'ita_newsletter_preferences_v2';
  const categories = [
    ['features', 'New features and releases'],
    ['discoveries', 'Space discoveries'],
    ['launches', 'Rocket launches'],
    ['marketplace', 'Marketplace experiments'],
    ['community', 'Community news']
  ];
  const read = () => {
    try {
      const plan = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return plan && Array.isArray(plan.categories) ? plan : null;
    } catch { return null; }
  };
  const save = value => localStorage.setItem(STORAGE_KEY, JSON.stringify(value));

  class NewsletterManager {
    constructor() {
      this.container = document.getElementById('newsletter-container');
      this.preference = read();
    }

    init() {
      if (!this.container) return;
      this.render();
      this.bind();
    }

    render() {
      const selected = new Set(this.preference?.categories || ['features', 'discoveries']);
      const email = this.preference?.email || '';
      this.container.innerHTML = `
        <div class="newsletter-manager dispatch-board">
          <header class="newsletter-header dispatch-banner">
            <div>
              <p class="dispatch-kicker">FIELD DISPATCH / LOCAL ONLY</p>
              <h2>Plan your updates</h2>
              <p class="dispatch-intro">Choose what you want to follow. This browser keeps the plan; there is no mailing list and no email is sent.</p>
            </div>
            <svg aria-hidden="true" focusable="false" viewBox="0 0 170 89" fill="none">
              <path d="M9 76H160M9 62H160M9 48H160M9 34H160M9 20H160M22 12V78M54 12V78M86 12V78M118 12V78M150 12V78" stroke="currentColor" stroke-opacity=".25" stroke-width=".75"/>
              <ellipse cx="106" cy="46" rx="41" ry="20" transform="rotate(-22 106 46)" stroke="currentColor" stroke-opacity=".63"/>
              <ellipse cx="106" cy="46" rx="26" ry="12" transform="rotate(-22 106 46)" stroke="currentColor" stroke-opacity=".44"/>
              <path d="M13 67 53 56 86 58 106 46 154 23" stroke="#d8b58a" stroke-width="1.1"/>
              <circle cx="106" cy="46" r="4.5" stroke="#d8b58a"/><circle cx="154" cy="23" r="2.2" fill="#d8b58a"/>
            </svg>
          </header>
          <section class="subscription-form" aria-label="Local reading plan">
            <form id="newsletter-form">
              <fieldset class="dispatch-field"><legend>Topics</legend><div class="checkbox-group dispatch-topics">
                ${categories.map(([value, label]) => `<label class="checkbox-label dispatch-topic"><input type="checkbox" name="categories" value="${value}" data-ita-charge ${selected.has(value) ? 'checked' : ''}><span>${label}</span></label>`).join('')}
              </div></fieldset>
              <div class="dispatch-inputs">
                <div class="form-group"><label for="newsletter-frequency">Preferred frequency</label><select id="newsletter-frequency"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="important">Important releases only</option></select></div>
                <div class="form-group"><label for="newsletter-email">Email label (optional)</label><input type="email" id="newsletter-email" autocomplete="off" aria-describedby="newsletter-email-note" value="${this.escape(email)}"><small id="newsletter-email-note">Not taken from your account. A download leaves it out unless you opt in.</small></div>
              </div>
              <div class="newsletter-actions dispatch-actions"><button type="submit" class="subscribe-btn" id="save-newsletter-plan" data-ita-charge>Save in this browser</button><button type="button" class="subscribe-btn" id="export-newsletter-plan" disabled data-ita-charge>Download saved plan</button><button type="button" class="unsubscribe-btn" id="remove-newsletter-plan" disabled data-ita-charge>Remove saved plan</button></div>
              <label class="dispatch-export-option" id="newsletter-address-option" hidden><input type="checkbox" id="newsletter-export-email"> Include the saved email label in this download</label>
              <p id="newsletter-status" role="status" aria-live="polite"></p>
            </form>
          </section>
          <section class="subscriptions-list" aria-labelledby="saved-plan-title"><h3 id="saved-plan-title">Saved plan</h3><div id="newsletter-saved-plan"></div></section>
        </div>`;
      const frequency = document.getElementById('newsletter-frequency');
      if (this.preference?.frequency) frequency.value = this.preference.frequency;
      this.renderSaved();
    }

    bind() {
      document.getElementById('newsletter-form')?.addEventListener('submit', event => {
        event.preventDefault();
        this.subscribe();
      });
      document.getElementById('remove-newsletter-plan')?.addEventListener('click', () => this.unsubscribe());
      document.getElementById('export-newsletter-plan')?.addEventListener('click', () => this.exportPlan());
    }

    subscribe() {
      const email = document.getElementById('newsletter-email').value.trim().toLowerCase();
      const chosen = [...document.querySelectorAll('input[name="categories"]:checked')].map(input => input.value);
      if (email && !/^\S+@\S+\.\S+$/.test(email)) return this.status('Enter a valid email label or leave it blank.', true);
      if (!chosen.length) {
        this.status('Choose at least one topic.', true);
        document.querySelector('input[name="categories"]')?.focus();
        return;
      }
      const next = {
        schemaVersion: 2,
        email,
        categories: chosen,
        frequency: document.getElementById('newsletter-frequency').value,
        savedAt: new Date().toISOString(),
        delivery: 'disabled-browser-local-plan'
      };
      try {
        save(next);
        this.preference = next;
        this.status('Plan saved in this browser. No subscription was created.');
        this.renderSaved();
      } catch {
        this.status('Browser storage refused the save. Your edits are still here; the saved plan is unchanged.', true);
      }
    }

    unsubscribe() {
      if (!this.preference) return this.status('There is no local plan to remove.');
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        this.status('Browser storage refused removal. The saved plan is still here.', true);
        return;
      }
      const focusSave = document.activeElement?.id === 'remove-newsletter-plan';
      this.preference = null;
      this.status('Saved plan removed from this browser.');
      this.renderSaved();
      if (focusSave) document.getElementById('save-newsletter-plan')?.focus({ preventScroll: true });
    }

    exportPlan() {
      if (!this.preference) return this.status('Save a local plan before exporting.', true);
      const option = document.getElementById('newsletter-export-email');
      const { email, ...plan } = this.preference;
      const includeEmail = Boolean(email && option.checked && !option.disabled);
      if (includeEmail) plan.email = email;
      option.checked = false;
      const blob = new Blob([`${JSON.stringify(plan, null, 2)}\n`], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = Object.assign(document.createElement('a'), { href: url, download: 'ita-newsletter-plan.json' });
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.status(includeEmail ? 'Downloaded the saved plan with its email label.' : 'Downloaded the saved plan without an email label.');
    }

    renderSaved() {
      const target = document.getElementById('newsletter-saved-plan');
      target.replaceChildren();
      document.getElementById('export-newsletter-plan').disabled = !this.preference;
      document.getElementById('remove-newsletter-plan').disabled = !this.preference;
      const emailOption = document.getElementById('newsletter-export-email');
      emailOption.checked = false;
      emailOption.disabled = !this.preference?.email;
      document.getElementById('newsletter-address-option').hidden = emailOption.disabled;
      if (!this.preference) {
        target.textContent = 'No browser-local plan is saved.';
        return;
      }
      const card = document.createElement('article');
      card.className = 'subscription-card';
      const title = document.createElement('h4');
      title.textContent = this.preference.email || 'Local reading plan';
      const details = document.createElement('p');
      const labels = this.preference.categories.map(value => categories.find(item => item[0] === value)?.[1] || value);
      details.textContent = `${this.preference.frequency} · ${labels.join(', ')} · saved ${new Date(this.preference.savedAt).toLocaleString()}`;
      const disclosure = document.createElement('p');
      disclosure.textContent = 'This is a local preference record, not a mailing-list subscription.';
      card.append(title, details, disclosure);
      target.append(card);
    }

    status(message, error = false) {
      const target = document.getElementById('newsletter-status');
      target.textContent = message;
      target.classList.toggle('error', error);
    }

    escape(value) {
      return String(value || '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    }
  }

  const init = () => {
    const manager = new NewsletterManager();
    manager.init();
    window.newsletterManager = manager;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.NewsletterManager = NewsletterManager;
})();
