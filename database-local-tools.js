/** Explicit export/import/share controls for browser-local catalogue preferences. */
(function () {
  'use strict';
  const allowedKeys = [
    'planet-claims', 'user_claims', 'planet_favorites', 'favorites', 'saved-planets',
    'language-preference', 'theme-preference', 'theme', 'cosmicPlayerVolume', 'cosmicPlayerLoop', 'cosmicPlayerMinimized'
  ];
  const status = message => {
    const target = document.getElementById('database-tools-status');
    if (target) target.textContent = message;
  };
  const readArray = key => {
    try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  };
  const label = planet => planet.kepler_name || planet.kepoi_name || `KEPID ${planet.kepid}`;
  const recordKey = planet => window.databaseInstance.recordKey(planet);

  function openReport(title, paragraphs, rows = []) {
    document.getElementById('database-action-dialog')?.close();
    const opener = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.id = 'database-action-dialog';
    dialog.setAttribute('aria-labelledby', 'database-action-title');
    dialog.style.cssText = 'max-width: min(620px,calc(100vw - 32px));max-height:80dvh;overflow:auto;background:#09121e;color:#e6f8ff;border:1px solid #4f8997;border-radius:18px;padding:24px;line-height:1.6;';
    const heading = document.createElement('h2');
    heading.id = 'database-action-title';
    heading.textContent = title;
    dialog.append(heading);
    for (const text of paragraphs) { const p = document.createElement('p'); p.textContent = text; dialog.append(p); }
    const list = document.createElement('dl');
    for (const [name, value] of rows) {
      const term = document.createElement('dt'); term.textContent = name;
      const description = document.createElement('dd'); description.textContent = value;
      list.append(term, description);
    }
    dialog.append(list);
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = 'Close';
    close.addEventListener('click', () => dialog.close());
    dialog.append(close);
    dialog.addEventListener('close', () => { dialog.remove(); opener?.focus?.({ preventScroll: true }); });
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  }

  function assessHabitability(reference) {
    const planet = window.databaseInstance?.findPlanet(reference);
    if (!planet) { status('This catalogue object could not be found.'); return; }
    const format = (value, unit) => value != null && Number.isFinite(Number(value)) ? `${value} ${unit}` : 'Not reported in this snapshot';
    openReport(`Habitability evidence: ${label(planet)}`, [
      'This assessment reports the available evidence for this exact catalogue object.',
      planet.status === 'FALSE POSITIVE'
        ? 'This object is classified as a false positive. It must not be interpreted as a confirmed habitable planet.'
        : 'Habitability cannot be determined from a detection score or a planet name. The snapshot does not establish surface pressure, atmospheric composition, liquid water, or a surface temperature.',
      'No habitability percentage is assigned when those measurements are unavailable.'
    ], [
      ['Catalogue object', planet.kepoi_name], ['Detection status', planet.status],
      ['Radius', format(planet.radius, 'Earth radii')], ['Mass', format(planet.mass, 'Earth masses')],
      ['Orbital period', format(planet.period, 'days')], ['Atmosphere and liquid water', 'Not established']
    ]);
  }

  const favouritesKey = 'planet_favorites';
  const favouritesLock = 'ita-catalogue-favourites';
  const busyFavourites = new WeakSet();

  function readFavourites() {
    return window.databaseInstance?.readSavedFavourites() || { ok: false, reason: 'unavailable' };
  }

  function matchesFavourite(planet) {
    const db = window.databaseInstance;
    const target = db.recordKey(planet);
    const aliases = [target, planet.kepoi_name, planet.kepler_name, planet.kepid]
      .filter(value => {
        if (value == null || value === '') return false;
        const found = db.findPlanet(value);
        return found && db.recordKey(found) === target;
      })
      .map(String);
    const keys = new Set([target, ...aliases]);
    return value => keys.has(String(db.favouriteReference(value)));
  }

  function displayFavourites(snapshot) {
    const feature = window.databaseAdvancedFeatures;
    if (typeof feature?.acceptFavouritesSnapshot === 'function') {
      feature.acceptFavouritesSnapshot(snapshot);
      return;
    }
    if (!snapshot.ok) return;
    const saved = new Set(snapshot.values.map(value => window.databaseInstance?.favouriteRecord(value)).filter(Boolean));
    for (const button of document.querySelectorAll('.planet-card[data-record-id] .bookmark-btn')) {
      const planet = window.databaseInstance?.findPlanet(button.closest('[data-record-id]')?.dataset.recordId);
      const selected = saved.has(planet);
      button.dataset.i18n = selected ? 'common.saved' : 'common.save';
      button.textContent = window.i18n?.()?.t(button.dataset.i18n) || (selected ? 'Saved' : 'Save');
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  function editFavourites(key, matches, desired) {
    const initial = readFavourites();
    if (!initial.ok) return initial;
    const present = initial.values.some(matches);
    if (present === desired) return { ...initial, changed: false };

    const values = desired ? initial.values.concat(key) : initial.values.filter(value => !matches(value));
    const next = JSON.stringify(values);
    try {
      if (localStorage.getItem(favouritesKey) !== initial.raw) return { ok: false, reason: 'conflict' };
      localStorage.setItem(favouritesKey, next);
    } catch { return { ok: false, reason: 'not-written' }; }

    const observed = readFavourites();
    if (!observed.ok || observed.raw !== next) return { ok: false, reason: 'unverified' };
    return { ...observed, changed: true };
  }

  async function savePlanet(reference, suppliedPlanet, opener) {
    const planet = suppliedPlanet || window.databaseInstance?.findPlanet(reference);
    if (!planet) return;
    const target = recordKey(planet);
    const control = opener?.matches?.('.bookmark-btn,.favorite-btn') ? opener
      : Array.from(document.querySelectorAll('.planet-card[data-record-id]'))
        .find(card => card.dataset.recordId === target)?.querySelector('.bookmark-btn');
    if (control && busyFavourites.has(control)) return;
    const matches = matchesFavourite(planet);
    const pressed = control?.getAttribute('aria-pressed');
    const local = pressed == null ? readFavourites() : null;
    // Capture the intent shown by this control before waiting for any other tab.
    const desired = pressed == null ? !(local?.ok && local.values.some(matches)) : pressed !== 'true';
    if (control) {
      busyFavourites.add(control);
      control.setAttribute('aria-busy', 'true');
    }
    let timer;
    try {
      const manager = navigator.locks;
      if (typeof manager?.request !== 'function') {
        window.databaseInstance.reportFavouriteNotice(control, target, 'This browser cannot coordinate favourites across tabs. The list is read-only here.');
        return;
      }
      const deadline = new AbortController();
      timer = setTimeout(() => deadline.abort(), 2500);
      const result = await manager.request(favouritesLock, { mode: 'exclusive', signal: deadline.signal }, () => editFavourites(target, matches, desired));
      if (result.ok) {
        const latest = readFavourites();
        displayFavourites(latest.ok ? latest : result);
        const name = label(planet);
        window.databaseInstance.reportFavouriteNotice(control, target, result.changed
          ? `${name} ${desired ? 'saved in' : 'removed from'} browser-local favourites.`
          : `${name} is already ${desired ? 'saved in' : 'absent from'} browser-local favourites.`);
      } else {
        const reasons = {
          unavailable: 'Browser-local favourites could not be read. No changes were made. Check browser storage and try again.',
          unreadable: 'The existing favourites list is unreadable. It was left unchanged.',
          partial: 'Some favourites could not be read. No changes were made. The original list was left unchanged.',
          conflict: 'Favourites changed in another tab. No changes were made by this action. Try again.',
          'not-written': desired
            ? 'This favourite could not be saved to browser storage. Try again.'
            : 'This favourite could not be removed from browser storage. Try again.',
          unverified: 'The requested update could not be confirmed. Check the list before trying again.'
        };
        window.databaseInstance.reportFavouriteNotice(control, target, reasons[result.reason]);
      }
    } catch (error) {
      window.databaseInstance.reportFavouriteNotice(control, target, error.name === 'AbortError'
        ? 'Another tab is updating favourites. Try again.'
        : 'This browser could not coordinate the favourites update. No change was confirmed.');
    } finally {
      clearTimeout(timer);
      if (control) {
        busyFavourites.delete(control);
        control.removeAttribute('aria-busy');
      }
    }
  }

  function comparePlanet(reference, _planet, opener) {
    const feature = window.databaseAdvancedFeatures;
    const planet = window.databaseInstance?.findPlanet(reference);
    if (!planet || !feature) { status('Comparison is still loading. Please try again.'); return; }
    feature.toggleComparison(recordKey(planet));
    const names = feature.comparisonList.map(key => window.databaseInstance.findPlanet(key)).filter(Boolean).map(label);
    status(names.length ? `Comparison selection: ${names.join(', ')}. Open Compare to view the table.` : 'Comparison selection cleared.');
    if (names.length >= 2) feature.showComparison(opener);
  }

  function claimPlanet(reference) {
    const db = window.databaseInstance;
    const planet = db?.findPlanet(reference);
    if (!planet) { status('The selected catalogue object is unavailable. No claim was saved.'); return; }
    const user = window.authManager?.getCurrentUser();
    if (!user) {
      const dialog = openReport('Create a local profile', ['A local profile is required to attach this teaching claim to your browser. No ownership or purchase is involved.']);
      const link = document.createElement('a');
      link.href = `members.html?redirect=database&claim=${encodeURIComponent(recordKey(planet))}`;
      link.textContent = 'Open local profiles';
      dialog.insertBefore(link, dialog.lastElementChild);
      return;
    }
    const key = recordKey(planet);
    const claims = readArray('planet-claims');
    if (!claims.some(claim => claim.userId === user.id && (claim.recordId || claim.planet?.kepoi_name) === key)) {
      const now = new Date().toISOString();
      claims.push({ id: crypto.randomUUID(), recordId: key, kepid: planet.kepid, userId: user.id, username: user.username,
        planetName: label(planet), planet: { ...planet }, status: 'active', createdAt: now, claimedAt: now, storage: 'browser-local' });
      localStorage.setItem('planet-claims', JSON.stringify(claims));
    }
    planet.availability = 'claimed';
    db.renderPage();
    status(`Local teaching claim saved for ${label(planet)}. Open the dashboard to review it. This record carries no ownership rights.`);
    openReport(`Claim saved: ${label(planet)}`, ['Your teaching claim is stored in this browser. It carries no legal ownership, certificate authority, or financial value.']);
  }

  function exportData() {
    const values = {};
    let url;
    try {
      for (const key of allowedKeys) {
        const value = localStorage.getItem(key);
        if (value != null) values[key] = value;
      }
      const payload = { schema: 'ita-database-local-export', version: 1, exportedAt: new Date().toISOString(), values };
      const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
      url = URL.createObjectURL(blob);
      const anchor = Object.assign(document.createElement('a'), { href: url, download: 'ita-database-local-data.json' });
      anchor.click();
      status(`Download started for ${Object.keys(values).length} browser-local entries. Claim entries may include your local username and catalogue object details. Full profiles, passwords, encrypted notebooks, and files are not included.`);
    } catch {
      status('Could not start the download. No partial export was created. Check that browser storage and downloads are available, then try again.');
    } finally {
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  const settingLabels = {
    'planet-claims': 'teaching claims',
    user_claims: 'legacy claims',
    planet_favorites: 'favourites',
    favorites: 'legacy favourites',
    'saved-planets': 'saved worlds',
    'language-preference': 'language',
    'theme-preference': 'theme preference',
    theme: 'legacy theme',
    cosmicPlayerVolume: 'player volume',
    cosmicPlayerLoop: 'player repeat',
    cosmicPlayerMinimized: 'player layout'
  };

  function restoreImport(attempted) {
    const unresolved = [];
    for (const item of [...attempted].reverse()) {
      try {
        const latest = localStorage.getItem(item.key);
        if (latest === item.before) continue;
        // Do not replace a new value written by another tab or preference control.
        if (latest === item.incoming) {
          if (item.before === null) localStorage.removeItem(item.key);
          else localStorage.setItem(item.key, item.before);
          if (localStorage.getItem(item.key) === item.before) continue;
        }
      } catch {
        // A rollback can also fail. Continue restoring the other entries.
      }
      unresolved.push(settingLabels[item.key] || item.key);
    }
    return unresolved.reverse();
  }

  function confirmImportSettings(count) {
    const dialog = openReport('Import local data?', [
      `This will import ${count} settings and replace matching values in this browser. Nothing is sent to a server.`
    ]);
    const cancel = dialog.lastElementChild;
    cancel.textContent = 'Cancel import';
    const accept = document.createElement('button');
    accept.type = 'button';
    accept.textContent = 'Import settings';
    accept.style.marginInlineStart = '0.65rem';
    accept.addEventListener('click', () => dialog.close('import'));
    dialog.append(accept);
    return new Promise(resolve => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'import'), { once: true });
    });
  }

  async function importData(file) {
    if (!file || file.size > 1024 * 1024) throw new Error('Choose an I.T.A JSON export smaller than 1 MB.');
    let payload;
    try { payload = JSON.parse(await file.text()); }
    catch { throw new Error('This is not a supported I.T.A database export.'); }
    if (payload?.schema !== 'ita-database-local-export' || payload.version !== 1 || !payload.values || typeof payload.values !== 'object') {
      throw new Error('This is not a supported I.T.A database export.');
    }
    const entries = Object.entries(payload.values).filter(([key, value]) => allowedKeys.includes(key) && typeof value === 'string');
    if (!entries.length) throw new Error('The export contains no supported settings.');
    let settings;
    try {
      settings = entries.map(([key, incoming]) => ({ key, incoming, before: localStorage.getItem(key) }));
    } catch {
      status('Import could not start because existing settings could not be read. No settings were written. Check browser storage and try again.');
      return;
    }
    if (!await confirmImportSettings(settings.length)) {
      status('Import cancelled. No settings were written.');
      return;
    }
    const attempted = [];
    try {
      if (settings.some(item => localStorage.getItem(item.key) !== item.before)) {
        status('A local setting changed while import was open. No settings were written. Review the change and try again.');
        return;
      }
      for (const item of settings) {
        if (localStorage.getItem(item.key) !== item.before) throw new Error('Setting changed before write.');
        if (item.incoming === item.before) continue;
        attempted.push(item);
        localStorage.setItem(item.key, item.incoming);
      }
      if (settings.some(item => localStorage.getItem(item.key) !== item.incoming)) throw new Error('Setting changed before verification.');
    } catch {
      const unresolved = restoreImport(attempted);
      if (unresolved.length) {
        status(`Import stopped. The original values could not be verified or restored for: ${unresolved.join(', ')}. Review those settings before trying again. The page has not been reloaded.`);
      } else {
        status(attempted.length
          ? 'Import stopped. The settings touched by this import were returned to their previous values. You can try again.'
          : 'Import stopped before any settings were written. Review your browser storage and try again.');
      }
      return;
    }
    status(`Imported ${settings.length} browser-local settings. Refreshing the catalogue…`);
    setTimeout(() => location.reload(), 350);
  }

  async function share() {
    const data = { title: 'Adriano To The Star Exoplanet Database', text: 'Explore the browser-based Kepler catalogue.', url: location.href.split('#')[0] };
    if (navigator.share) {
      try { await navigator.share(data); status('Share sheet opened.'); }
      catch (error) { if (error.name !== 'AbortError') status(`Share was unavailable: ${error.message}`); }
      return;
    }
    try {
      await navigator.clipboard.writeText(data.url);
      status('Database link copied to the clipboard.');
    } catch {
      status('Copy is unavailable. Use the address bar to copy this page URL.');
    }
  }

  window.itaCatalogueFavourites = Object.freeze({ read: readFavourites, toggle: savePlanet });

  const init = () => {
    window.analyzeHabitability = assessHabitability;
    window.toggleBookmark = savePlanet;
    window.addToComparison = comparePlanet;
    window.claimPlanet = claimPlanet;
    const completePendingClaim = () => {
      const url = new URL(location.href);
      const pending = url.searchParams.get('claim');
      if (!pending || !window.authManager?.getCurrentUser() || !window.databaseInstance?.allData?.length) return;
      url.searchParams.delete('claim');
      history.replaceState(history.state, '', url);
      claimPlanet(pending);
    };
    document.addEventListener('ita:database-ready', completePendingClaim, { once: true });
    completePendingClaim();
    const input = document.getElementById('database-import-file');
    document.querySelector('[data-export-user-data]')?.addEventListener('click', exportData);
    document.querySelector('[data-import-user-data]')?.addEventListener('click', () => input?.click());
    document.querySelector('[data-share-database]')?.addEventListener('click', share);
    input?.addEventListener('change', async () => {
      try { await importData(input.files?.[0]); }
      catch (error) { status(error.message); }
      finally { input.value = ''; }
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
