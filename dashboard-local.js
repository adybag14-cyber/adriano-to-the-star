/** Browser-local mission dashboard with no remote telemetry. */
(function () {
  'use strict';
  const keyClaims = 'planet-claims';
  const keysFavourites = ['planet_favorites','favorites','saved-planets'];
  const keyInteractions = 'planet-trends';
  const keysExport = [keyClaims,...keysFavourites,keyInteractions];
  const keysClear = [keyClaims,'user_claims',...keysFavourites,keyInteractions,'ita_newsletter_preferences_v2'];
  const el = id => document.getElementById(id);
  const object = value => value !== null && typeof value === 'object';
  const claimRecord = value => object(value) && !Array.isArray(value);
  const stableWorldId = row => {
    const candidates = claimRecord(row)
      ? [row.recordId, row.planet?.kepoi_name, row.kepoi_name, row.planet?.kepid, row.kepid, row.planet?.id, row.id]
      : [row];
    for (const id of candidates) {
      if (typeof id === 'string' && id.trim()) return id;
      if (typeof id === 'number' && Number.isSafeInteger(id)) return String(id);
    }
    return null;
  };
  const readRaw = key => {
    try { return {available:true,raw:localStorage.getItem(key)}; }
    catch { return {available:false,raw:null}; }
  };
  function readArray(record, valid = () => true) {
    if (!record.available) return {state:'unreadable',rows:[]};
    if (record.raw === null) return {state:'ready',rows:[]};
    try {
      const value = JSON.parse(record.raw);
      if (!Array.isArray(value)) return {state:'malformed',rows:[]};
      const rows = value.filter(valid);
      return {state:rows.length === value.length ? 'ready' : 'partial',rows};
    } catch { return {state:'malformed',rows:[]}; }
  }
  const canReadOther = record => {
    if (!record.available) return false;
    if (record.raw === null) return true;
    try { return object(JSON.parse(record.raw)); }
    catch { return false; }
  };
  const savedProfile = user => user ? {id:user.id,username:user.username,storage:'browser-local'} : null;

  class LocalDashboard {
    init() {
      this.render();
      addEventListener('ita:auth-changed', () => this.render());
      const standby = el('dashboard-standby');
      const onLeave = event => {
        if (standby.contains(event.relatedTarget)) return;
        standby.hidden = true;
        standby.removeEventListener('focusout',onLeave);
      };
      if (standby.contains(document.activeElement)) standby.addEventListener('focusout',onLeave);
      else standby.hidden = true;
      el('stats-grid').hidden = false;
      el('claims-container').hidden = false;
    }
    snapshot() {
      const raw = Object.fromEntries(keysClear.map(key => [key,readRaw(key)]));
      const claims = readArray(raw[keyClaims],claimRecord);
      const sources = keysFavourites.map(key => readArray(raw[key]));
      const favourites = sources.flatMap(source => source.rows);
      const favReady = sources.every(x => x.state === 'ready');
      const favSome = sources.some(x => x.state === 'ready' || x.state === 'partial');
      const savedIds = new Set();
      let countIncomplete = false;
      for (const saved of favourites) {
        const id = stableWorldId(saved);
        if (id === null) countIncomplete = true;
        else savedIds.add(id);
      }
      const interactions = readArray(raw[keyInteractions]);
      const canExport = claims.state === 'ready' && favReady && interactions.state === 'ready';
      const canClear = canExport && ['user_claims','ita_newsletter_preferences_v2'].every(key => canReadOther(raw[key]));
      const data = {
        user:window.authManager?.getCurrentUser?.() || null,
        claims:claims.rows,
        favourites,
        interactions:interactions.rows,
        language:document.documentElement.lang || 'en',
        generatedAt:new Date().toISOString()
      };
      return {
        raw, claims, interactions, favCount:savedIds.size,
        favState:favReady && !countIncomplete ? 'ready' : favSome ? 'partial' : 'unreadable',
        canExport,canClear,data,
        exportsSignature:JSON.stringify([keysExport.map(key => raw[key].raw),savedProfile(data.user),data.language])
      };
    }
    render(view = this.snapshot()) {
      this.view = view;
      const {data,claims,interactions} = view;
      const focused = document.activeElement;
      el('welcome-message').textContent = data.user ? `Welcome, ${data.user.fullName || data.user.username}` : 'Local mission overview';
      el('user-email').textContent = data.user ? `${data.user.email} · browser-local profile` : 'Guest workspace · nothing is synchronized';
      const reading = (state,count) => state === 'ready' ? String(count) : state === 'partial' ? `${count} readable` : 'Unavailable';
      const setCount = (id,state,count) => {
        const node = el(id); node.textContent = reading(state,count); node.dataset.reading = state;
      };
      setCount('stat-total',claims.state,data.claims.length);
      setCount('stat-confirmed',claims.state,data.claims.filter(item => item.status === 'active' || item.confirmed).length);
      const target = el('claims-container');
      if (!this.controls) {
        const controls = document.createElement('section');
        controls.className = 'dashboard-local-controls';
        controls.innerHTML = `<h3>Review or export local activity</h3>
          <p>Unique saved worlds: <strong id="dash-favourites-value"></strong> · Recent interaction records: <strong id="dash-interactions-value"></strong> · Language: <strong id="dash-language-value"></strong></p>
          <p id="dashboard-favourites-note" role="status" hidden></p>
          <p class="dashboard-data-caution" id="dashboard-data-caution" hidden></p>
          <div><button type="button" id="dashboard-refresh" data-ita-charge>Refresh</button><button type="button" id="dashboard-export" data-ita-charge>Export snapshot</button><button type="button" id="dashboard-reset" data-ita-charge>Clear local activity…</button></div>
          <p class="dashboard-export-note">The export includes stored claims, saved worlds, interaction entries and language. An optional local profile summary includes username and identifier. Review these details before sharing.</p>
          <p id="dashboard-status" role="status" aria-live="polite"></p>`;
        target.replaceChildren(controls);
        this.controls = controls;
        el('dashboard-refresh').addEventListener('click',() => this.render());
        el('dashboard-export').addEventListener('click',() => this.export(this.view));
        el('dashboard-reset').addEventListener('click',() => this.reset());
      }
      const savedCount = el('dash-favourites-value');
      savedCount.textContent = view.favState === 'partial' ? `${view.favCount} verified` : reading(view.favState,view.favCount);
      savedCount.dataset.reading = view.favState;
      const savedNote = el('dashboard-favourites-note');
      savedNote.hidden = view.favState === 'ready';
      savedNote.textContent = view.favState === 'partial'
        ? 'Some saved entries could not be matched to a stable identity or read from storage. Only verified unique worlds are counted.'
        : view.favState === 'unreadable'
          ? 'Saved worlds could not be read. This does not mean the list is empty.'
          : '';
      el('dash-interactions-value').textContent = reading(interactions.state,data.interactions.length);
      el('dash-language-value').textContent = data.language.toUpperCase();
      const caution = el('dashboard-data-caution');
      caution.hidden = view.canExport && view.canClear;
      if (!caution.hidden) {
        caution.textContent = view.canExport
          ? 'The displayed snapshot can be exported, but some other stored activity cannot be verified. Clearing is unavailable. Refresh to retry.'
          : 'Some browser activity could not be verified. Any readable records are shown below. Export and clear are unavailable; refresh to retry.';
      }
      const exp = el('dashboard-export'), clear = el('dashboard-reset');
      exp.disabled = !view.canExport;
      clear.disabled = !view.canClear;
      this.status(view.canExport ? `Snapshot generated ${new Date(data.generatedAt).toLocaleString()}.` : 'The full local activity snapshot could not be read.');
      const list = document.createElement('section');
      list.setAttribute('aria-labelledby','dashboard-worlds-title');
      const heading = document.createElement('h3');
      heading.id = 'dashboard-worlds-title';
      heading.textContent = 'Locally claimed worlds';
      list.append(heading);
      if (claims.state !== 'ready' || !data.claims.length) {
        const note = document.createElement('p');
        note.textContent = claims.state === 'ready' ? 'No local planet claims are stored in this browser.'
          : claims.state === 'partial' ? 'Some stored claim records could not be read. Only readable claims are shown.'
          : 'Local planet claims could not be read. This does not mean the list is empty.';
        list.append(note);
      }
      if (data.claims.length) {
        const grid = document.createElement('div');
        grid.className = 'dashboard-claims-grid';
        data.claims.slice(0,100).forEach(claim => {
          const card = document.createElement('article');
          const title = document.createElement('h4');
          title.textContent = claim.planetName || claim.name || claim.planet_data?.pl_name || `KEPID ${claim.kepid || 'unknown'}`;
          const meta = document.createElement('p');
          meta.textContent = `${claim.status || 'local record'}${claim.createdAt || claim.timestamp ? ` · ${new Date(claim.createdAt || claim.timestamp).toLocaleDateString()}` : ''}`;
          card.append(title,meta);
          grid.append(card);
        });
        list.append(grid);
      }
      if (this.claimsList) this.claimsList.replaceWith(list);
      else target.append(list);
      this.claimsList = list;
      if ((focused === exp || focused === clear) && focused.disabled) {
        el('dashboard-refresh').focus({preventScroll:true});
      }
    }
    status(message) { el('dashboard-status').textContent = message; }
    export(rendered) {
      const current = this.snapshot();
      if (!current.canExport || current.exportsSignature !== rendered.exportsSignature) {
        this.render(current);
        this.status(current.canExport
          ? 'Activity changed after the last read. Review the refreshed snapshot, then export again.'
          : 'Snapshot not downloaded: some activity cannot be read. Refresh to retry.');
        return;
      }
      let url;
      try {
        const data = rendered.data;
        const payload = {...data,user:savedProfile(data.user)};
        const blob = new Blob([`${JSON.stringify(payload,null,2)}\n`],{type:'application/json'});
        url = URL.createObjectURL(blob);
        const anchor = Object.assign(document.createElement('a'),{href:url,download:'ita-local-dashboard.json'});
        anchor.click();
        this.status('Dashboard download requested. Check your browser’s downloads.');
      } catch {
        this.status('Could not start the dashboard download. No saved records were changed.');
      } finally {
        if (url) setTimeout(() => URL.revokeObjectURL(url),1000);
      }
    }
    reset() {
      const before = this.snapshot();
      if (!before.canClear) {
        this.render(before);
        this.status('Nothing was cleared. Some stored activity could not be verified.');
        return;
      }
      if (!confirm('Clear local claims, favourites, saved planets, interaction history, and newsletter plan from this browser?')) return;
      const ready = this.snapshot();
      if (!ready.canClear || keysClear.some(key => before.raw[key].raw !== ready.raw[key].raw)) {
        this.render(ready);
        this.status('Nothing was cleared. Stored activity changed or could not be read during confirmation. Review and try again.');
        return;
      }
      const targets = keysClear.filter(key => before.raw[key].raw !== null);
      let removed = 0;
      for (const key of targets) {
        try {
          const actual = readRaw(key);
          if (!actual.available || actual.raw !== before.raw[key].raw) break;
          localStorage.removeItem(key);
          const check = readRaw(key);
          if (!check.available || check.raw !== null) break;
          removed++;
        } catch { break; }
      }
      const after = this.snapshot();
      this.render(after);
      if (removed !== targets.length) {
        this.status(`Clear incomplete: removal verified for ${removed} of ${targets.length} stored activity entries. A later removal failed or could not be verified. The dashboard shows what it can still read.`);
      } else if (!targets.length) {
        this.status('No stored activity needed clearing. Local profiles and encrypted notebooks were preserved.');
      } else if (keysClear.some(key => !after.raw[key].available || after.raw[key].raw !== null)) {
        this.status('The previous removals were verified, but the current storage changed or became unreadable. Review the dashboard before clearing again.');
      } else {
        this.status('Dashboard activity was cleared from this browser. Local profiles and encrypted notebooks were preserved.');
      }
    }
  }
  const init = () => {
    const dashboard = new LocalDashboard();
    dashboard.init();
    window.localDashboard = dashboard;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
