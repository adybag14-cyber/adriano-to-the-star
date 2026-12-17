/**
 * Cosmic Playlist
 *
 * A small, dependency-free audio controller shared by the static GitLab Pages
 * site. It intentionally exposes the legacy `window.cosmicMusicPlayer()` API so
 * existing landing, database, Android WebView, and keyboard integrations keep
 * working while using one race-free source of player state.
 */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__cosmicMusicPlayerJsLoaded) return;
  window.__cosmicMusicPlayerJsLoaded = true;
  const playlistSource = document.currentScript?.src;

  const STORAGE = {
    volume: 'cosmicPlayerVolume',
    loop: 'cosmicPlayerLoop',
    minimized: 'cosmicPlayerMinimized',
    session: 'cosmicPlayerState'
  };

  const FALLBACK_TRACKS = [
    ['Track 1: Cosmic Journey', 'cosmic-journey.mp3', 'Deep space ambience'],
    ['Track 2: Stellar Voyage', 'stellar-voyage.mp3', 'Gliding across the stars'],
    ['Track 3: Galactic Odyssey', 'galactic-odyssey.mp3', 'Epic sci-fi score'],
    ['Track 4: Celestial Harmony', 'track-4.mp3', 'Soft harmonic waves'],
    ['Track 5: Stellar Dreams', 'track-5.mp3', 'Dreamy synth pads'],
    ['Track 6: Cosmic Resonance', 'track-6.mp3', 'Vibrant cosmic pulses'],
    ['Track 7: Nebula Waves', 'track-7.mp3', 'Slow-moving nebula swells'],
    ['Track 8: Interstellar Echo', 'track-8.mp3', 'Echoes from distant systems'],
    ['Track 9: Galactic Pulse', 'track-9.mp3', 'Energetic pulse progression'],
    ['Track 10: Cosmic Drift', 'track-10.mp3', 'Floating through quiet space'],
    ['Track 11: Stellar Winds', 'track-11.mp3', 'Gentle winds over synth fields'],
    ['Track 12: Nebula Dreams', 'track-12.mp3', 'Dreaming inside a nebula'],
    ['Track 13: Galactic Currents', 'track-13.mp3', 'Flowing arpeggiated lines'],
    ['Track 14: Cosmic Tides', 'track-14.mp3', 'Oceanic cosmic ambience'],
    ['Track 15: Stellar Flow', 'track-15.mp3', 'Flowing melodic textures'],
    ['Track 16: Nebula Stream', 'track-16.mp3', 'Gentle electronic stream'],
    ['Track 17: Galactic Waves', 'track-17.mp3', 'Layered waveforms and pads'],
    ['Track 18: Cosmic Horizon', 'track-18.mp3', 'Closing credits among the stars'],
    ['Track 19: Was Ist Dein Lieblingsfach', 'was-ist-dein-lieblingsfach.mp3', 'German educational track']
  ];

  const DEFAULT_VOLUME = 0.7;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  // Both the storage getter and an individual access can fail in private or
  // restricted contexts. Persistence never gates the live player.
  const readPreference = (area, key) => {
    try { return window[area].getItem(key); } catch { return null; }
  };
  const writePreference = (area, key, value) => {
    try { window[area].setItem(key, value); } catch { /* Live playback is unchanged. */ }
  };
  const escapeHtml = value => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
  const ICONS = {
    previous: '<svg class="ita-player-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 5v14M18 6l-9 6 9 6z"/></svg>',
    playPause: '<svg class="ita-player-icon ita-icon-play" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="ita-icon-fill" d="M8 5l11 7-11 7z"/></svg><svg class="ita-player-icon ita-icon-pause" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="ita-icon-fill" d="M7 5h4v14H7zM14 5h4v14h-4z"/></svg>',
    next: '<svg class="ita-player-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 5v14M6 6l9 6-9 6z"/></svg>',
    volume: '<svg class="ita-player-icon ita-player-icon--volume" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 10v4h4l5 4V6l-5 4H5zM17 9c1.6 1.6 1.6 4.4 0 6M19 6.5c3 3 3 8 0 11"/></svg>',
    download: '<svg class="ita-player-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4v11M8 11l4 4 4-4M5 19h14"/></svg>'
  };

  class CosmicMusicPlayer {
    constructor() {
      this.scriptUrl = document.currentScript?.src || new URL('cosmic-music-player.js', location.href).href;
      this.assetBase = new URL('.', this.scriptUrl);
      this.audioBase = new URL('audio/', this.assetBase);
      this.manifestUrl = new URL('audio/manifest.json', this.assetBase);
      this.tracks = FALLBACK_TRACKS.map(track => this.createTrack(...track));
      this.hasLoadedManifest = false;
      this.currentTrackIndex = 0;
      this.audio = new Audio();
      this.audio.preload = 'metadata';
      this.playbackRevision = 0;
      this.playInFlight = 0;
      this.explicitlyPaused = false;
      this.loop = readPreference('localStorage', STORAGE.loop) === 'true';
      this.restoreTime = 0;
      this.pendingAutoplay = false;
      this.lastSavedSecond = -1;

      const savedMinimized = readPreference('localStorage', STORAGE.minimized);
      // Start compact so a first-time visitor sees the world, not an expanded
      // playlist over it. An explicitly saved preference always wins.
      this.isMinimized = savedMinimized == null ? true : savedMinimized === 'true';

      this.restoreSession();
      this.ensureStylesheet();
      this.injectPlayer();
      this.bindControls();
      this.bindAudio();
      this.renderPlaylist();
      this.updateTrackUi();
      this.updateMinimizedUi();
      this.loadManifest();

      addEventListener('pagehide', () => this.saveSession());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.saveSession();
      });
    }

    createTrack(name, filename, description = '') {
      return {
        name: String(name || 'Untitled track'),
        filename: String(filename || ''),
        description: String(description || ''),
        url: new URL(String(filename || ''), this.audioBase).href
      };
    }

    ensureStylesheet() {
      if (document.querySelector('link[href*="ita-music-player.css"]')) return;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('ita-music-player.css', this.assetBase).href;
      document.head.appendChild(link);
    }

    restoreSession() {
      // Volume is a local preference, not a condition on a tab playback state.
      // Use a quiet, deterministic default if no valid preference is accessible.
      const savedVolume = readPreference('localStorage', STORAGE.volume);
      const volume = /^[0-9]{1,3}(?:\.[0-9]+)?$/.test(savedVolume?.trim() ?? '') ? Number(savedVolume) : NaN;
      this.audio.volume = Number.isFinite(volume) && volume >= 0 && volume <= 100 ? volume / 100 : DEFAULT_VOLUME;

      const stored = readPreference('sessionStorage', STORAGE.session);
      if (stored == null) return;
      try {
        const state = JSON.parse(stored);
        if (!state || typeof state !== 'object') return;
        if (Number.isInteger(state.trackIndex)) this.currentTrackIndex = Math.max(0, state.trackIndex);
        if (Number.isFinite(state.currentTime)) this.restoreTime = Math.max(0, state.currentTime);
        this.pendingAutoplay = state.playing === true;
      } catch { /* Ignore an unreadable snapshot; do not erase it during startup. */ }
    }

    saveSession() {
      writePreference('sessionStorage', STORAGE.session, JSON.stringify({
        trackIndex: this.currentTrackIndex,
        currentTime: Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0,
        playing: !this.audio.paused && !this.audio.ended
      }));
    }

    injectPlayer() {
      document.getElementById('cosmic-music-player')?.remove();
      const player = document.createElement('aside');
      player.id = 'cosmic-music-player';
      player.setAttribute('aria-label', 'Cosmic Playlist audio player');
      player.style.width = this.isMinimized ? '180px' : '320px';
      player.innerHTML = `
        <div class="ita-player-header">
          <div class="ita-player-brand"><span class="ita-player-signal" aria-hidden="true"><i></i><i></i><i></i></span><span class="ita-player-title">Cosmic Playlist</span></div>
          <button id="minimize-player" type="button" aria-controls="player-content"></button>
        </div>
        <div id="player-content">
          <div id="current-track" aria-live="polite"></div>
          <div id="track-info"></div>
          <div id="playback-status" role="status" aria-live="polite">Ready</div>
          <div class="ita-player-progress-row">
            <span id="current-time">0:00</span>
            <input id="track-progress" type="range" min="0" max="1000" value="0" aria-label="Track position" aria-valuetext="Track duration not loaded" disabled>
            <span id="duration">0:00</span>
          </div>
          <div class="ita-player-transport">
            <button id="prev-track" type="button" aria-label="Previous track">${ICONS.previous}</button>
            <button id="play-pause" data-ita-charge type="button" aria-label="Play">${ICONS.playPause}</button>
            <button id="next-track" type="button" aria-label="Next track">${ICONS.next}</button>
          </div>
          <div class="ita-player-volume-row">
            ${ICONS.volume}
            <label class="sr-only" for="volume-control">Playlist volume</label>
            <input id="volume-control" type="range" min="0" max="100" value="${Math.round(this.audio.volume * 100)}" aria-label="Playlist volume">
            <span id="volume-display">${Math.round(this.audio.volume * 100)}%</span>
          </div>
          <label class="ita-player-loop"><input type="checkbox" id="loop-toggle" data-ita-charge ${this.loop ? 'checked' : ''}> Loop playlist</label>
          <button id="download-track" type="button" aria-label="Download current track">${ICONS.download}<span>Download track</span></button>
          <div id="playlist-source-status" role="status" aria-label="Playlist source" aria-live="polite" aria-atomic="true" style="font-size:0.78rem;line-height:1.4"></div>
          <div id="playlist-container" role="group" aria-label="Cosmic Playlist tracks"></div>
        </div>`;
      // Apply the initial compact state before insertion so a mobile visitor
      // never sees (or has Lighthouse measure) an expanded player collapsing
      // after its first paint.
      const initialContent = player.querySelector('#player-content');
      const initialToggle = player.querySelector('#minimize-player');
      if (initialContent) {
        initialContent.hidden = this.isMinimized;
        initialContent.style.display = this.isMinimized ? 'none' : 'block';
      }
      if (initialToggle) {
        initialToggle.classList.toggle('is-minimized', this.isMinimized);
        initialToggle.setAttribute('aria-expanded', String(!this.isMinimized));
        initialToggle.setAttribute('aria-label', this.isMinimized ? 'Expand Cosmic Playlist' : 'Collapse Cosmic Playlist');
      }
      (document.querySelector('[data-berth="audio"]') || document.body).appendChild(player);
    }

    bindControls() {
      this.$('play-pause')?.addEventListener('click', () => {
        this.togglePlay()?.catch(() => { /* The transport already reports the failure. */ });
      });
      this.$('prev-track')?.addEventListener('click', () => this.previousTrack());
      this.$('next-track')?.addEventListener('click', () => this.nextTrack());
      this.$('minimize-player')?.addEventListener('click', () => this.toggleMinimize());
      this.$('volume-control')?.addEventListener('input', event => this.setVolume(event.target.value));
      this.$('track-progress')?.addEventListener('input', event => this.seekTo(Number(event.target.value) / 1000));
      this.$('loop-toggle')?.addEventListener('change', event => {
        this.loop = event.target.checked;
        writePreference('localStorage', STORAGE.loop, String(this.loop));
      });
      this.$('download-track')?.addEventListener('click', () => this.downloadTrack());
    }

    bindAudio() {
      this.audio.addEventListener('loadstart', () => {
        if (!this.explicitlyPaused) this.setStatus('Loading audio…');
        this.updateDuration();
      });
      this.audio.addEventListener('emptied', () => this.updateDuration());
      this.audio.addEventListener('progress', () => this.updateProgress());
      this.audio.addEventListener('loadedmetadata', () => {
        if (this.restoreTime > 0 && Number.isFinite(this.audio.duration)) {
          this.audio.currentTime = clamp(this.restoreTime, 0, Math.max(0, this.audio.duration - 0.25));
          this.restoreTime = 0;
        }
        this.updateDuration();
      });
      this.audio.addEventListener('canplay', async () => {
        if (this.audio.currentSrc !== this.audio.src || this.audio.readyState < 2) return;
        this.updateProgress();
        if (this.pendingAutoplay) {
          try { await this.play(); } catch { /* play() already presents status */ }
        } else if (!this.explicitlyPaused && !this.isPlaying) {
          this.setStatus('Ready');
        }
      });
      this.audio.addEventListener('waiting', () => {
        if (this.isPlaying) this.setStatus('Buffering…');
      });
      this.audio.addEventListener('stalled', () => {
        if (this.isPlaying) this.setStatus('Network stalled; retrying…');
      });
      this.audio.addEventListener('play', () => this.refreshPlaybackUi());
      this.audio.addEventListener('pause', () => this.refreshPlaybackUi());
      this.audio.addEventListener('ended', () => {
        if (!this.audio.ended) return;
        if (this.loop || this.currentTrackIndex < this.tracks.length - 1) this.nextTrack(true);
        else {
          this.pause();
          this.setStatus('Stopped');
        }
      });
      this.audio.addEventListener('timeupdate', () => {
        this.updateProgress();
        const second = Math.floor(this.audio.currentTime || 0);
        if (second !== this.lastSavedSecond && second % 2 === 0) {
          this.lastSavedSecond = second;
          this.saveSession();
        }
      });
      this.audio.addEventListener('durationchange', () => this.updateDuration());
      this.audio.addEventListener('error', () => {
        if (!this.audio.error) return;
        const message = this.audio.error.message || 'This track could not be decoded.';
        this.invalidatePlaybackRequest();
        this.explicitlyPaused = true;
        this.setStatus(`Audio unavailable: ${message}`, true);
        this.updateDuration();
        this.refreshPlaybackUi();
        this.updatePlayButton();
      });
    }

    async loadManifest() {
      try {
        const response = await fetch(this.manifestUrl, { cache: 'no-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (!Array.isArray(payload.tracks) || !payload.tracks.length) throw new Error('No tracks in manifest');
        const tracks = payload.tracks
          .filter(track => track && track.filename)
          .map(track => this.createTrack(track.name, track.filename, track.description));
        if (!tracks.length) throw new Error('No usable tracks in manifest');
        // The bundled and served playlists normally match. Keep the live controls
        // intact in that case, including focus and an in-progress pointer gesture.
        const changed = tracks.length !== this.tracks.length || tracks.some((track, index) => {
          const previous = this.tracks[index];
          return track.filename !== previous.filename || track.name !== previous.name ||
            track.description !== previous.description;
        });
        const selected = this.tracks[this.currentTrackIndex];
        const loaded = Boolean(selected && this.audio.src === selected.url);
        let nextIndex = clamp(this.currentTrackIndex, 0, tracks.length - 1);
        if (changed && loaded) {
          // A late manifest may reorder a file without changing the audio
          // that already owns playback. Never relabel it by its old position.
          const matches = tracks.map((track, index) => track.filename === selected.filename ? index : -1)
            .filter(index => index >= 0);
          if (matches.length !== 1) return;
          [nextIndex] = matches;
        }
        this.tracks = tracks;
        this.hasLoadedManifest = true;
        this.setPlaylistNotice('');
        this.currentTrackIndex = nextIndex;
        if (changed) this.renderPlaylist();
        this.updateTrackUi();
        // A request that already owns this source should finish on its own,
        // including a pending Play or seek restoration.
        if (!loaded && (this.restoreTime > 0 || this.pendingAutoplay)) {
          this.loadTrack({ autoplay: this.pendingAutoplay, restoreTime: this.restoreTime });
        }
      } catch {
        this.setPlaylistNotice(this.hasLoadedManifest
          ? 'Playlist update unavailable. Keeping the last loaded list.'
          : 'Playlist update unavailable. Using the built-in list.');
      }
    }

    renderPlaylist() {
      const container = this.$('playlist-container');
      if (!container) return;
      const active = document.activeElement;
      const focusedFilename = container.contains(active) && active.matches('.playlist-item')
        ? active.dataset.trackFile : null;
      container.innerHTML = this.tracks.map((track, index) => `
        <button class="playlist-item" type="button" data-ita-charge data-index="${index}" data-track-file="${escapeHtml(track.filename)}"
                aria-pressed="${index === this.currentTrackIndex}"
                aria-label="Play ${escapeHtml(track.name)}. ${escapeHtml(track.description)}">
          <span class="playlist-item__title">${escapeHtml(track.name)}</span>
          <span class="playlist-item__meta">${escapeHtml(track.description || 'Audio track')}</span>
        </button>`).join('');
      container.querySelectorAll('.playlist-item').forEach(button => {
        button.addEventListener('click', () => this.selectTrack(Number(button.dataset.index), true));
      });
      this.highlightActiveTrack();
      if (focusedFilename && !active.isConnected && document.activeElement === document.body && !this.isMinimized) {
        const matches = [...container.querySelectorAll('.playlist-item')]
          .filter(button => button.dataset.trackFile === focusedFilename);
        // A removed or ambiguous file must not focus a different Play button.
        (matches.length === 1 ? matches[0] : this.$('minimize-player'))?.focus({ preventScroll: true });
      }
    }

    selectTrack(index, autoplay = false) {
      if (!Number.isInteger(index) || index < 0 || index >= this.tracks.length) return;
      this.currentTrackIndex = index;
      this.restoreTime = 0;
      this.loadTrack({ autoplay });
    }

    loadTrack({ autoplay = false, restoreTime = 0 } = {}) {
      const track = this.tracks[this.currentTrackIndex];
      if (!track) return;
      this.invalidatePlaybackRequest();
      this.pendingAutoplay = Boolean(autoplay);
      this.explicitlyPaused = false;
      this.restoreTime = Number.isFinite(restoreTime) ? Math.max(0, restoreTime) : 0;
      this.audio.pause();
      this.audio.src = track.url;
      this.audio.load();
      this.updateDuration();
      this.updateTrackUi();
      this.setStatus('Loading audio…');
      this.refreshPlaybackUi();
      this.saveSession();
    }

    isActuallyPlaying() {
      return !this.audio.paused && !this.audio.ended && !this.playInFlight;
    }

    // A native pause during load() is temporary, not a user request to stop.
    get isPlaying() {
      return Boolean(this.pendingAutoplay || this.playInFlight || this.isActuallyPlaying());
    }

    invalidatePlaybackRequest() {
      this.playbackRevision++;
      this.pendingAutoplay = false;
      this.playInFlight = 0;
    }

    async play() {
      if (!this.audio.src) this.loadTrack({ autoplay: false, restoreTime: this.restoreTime });
      const revision = ++this.playbackRevision;
      this.playInFlight = revision;
      this.pendingAutoplay = false;
      this.explicitlyPaused = false;
      this.setStatus('Starting audio…');
      this.refreshPlaybackUi();
      try {
        await this.audio.play();
        if (revision === this.playbackRevision) this.setStatus('Playing');
      } catch (error) {
        if (revision !== this.playbackRevision) return;
        // Metadata may still arrive after the browser denies a play request.
        // Ready must not overwrite the instruction to explicitly try again.
        this.explicitlyPaused = true;
        if (error?.name === 'AbortError') {
          this.setStatus('Playback stopped');
          return;
        }
        if (error?.name === 'NotAllowedError') this.setStatus('Press Play to start audio');
        else this.setStatus('Audio could not start', true);
        throw error;
      } finally {
        if (revision === this.playbackRevision) {
          this.playInFlight = 0;
          this.refreshPlaybackUi();
        }
      }
    }

    pause() {
      this.invalidatePlaybackRequest();
      this.explicitlyPaused = true;
      this.audio.pause();
      this.setStatus('Paused');
      this.refreshPlaybackUi();
      this.saveSession();
    }

    togglePlay() {
      return this.isPlaying ? this.pause() : this.play();
    }

    previousTrack() {
      this.selectTrack((this.currentTrackIndex - 1 + this.tracks.length) % this.tracks.length, this.isPlaying);
    }

    nextTrack(forcePlay = false) {
      this.selectTrack((this.currentTrackIndex + 1) % this.tracks.length, forcePlay || this.isPlaying);
    }

    setVolume(value) {
      const volume = clamp(Number(value) || 0, 0, 100);
      this.audio.volume = volume / 100;
      if (this.$('volume-display')) this.$('volume-display').textContent = `${Math.round(volume)}%`;
      writePreference('localStorage', STORAGE.volume, String(Math.round(volume)));
    }

    seekRanges() {
      const { duration, readyState, error, seekable } = this.audio;
      if (error || readyState < 1 || !Number.isFinite(duration) || duration <= 0) return [];
      const ranges = [];
      for (let i = 0; i < seekable.length; i++) {
        const start = Math.max(0, seekable.start(i));
        const end = Math.min(duration, seekable.end(i));
        if (Number.isFinite(start) && Number.isFinite(end) && end > start) ranges.push([start, end]);
      }
      return ranges;
    }

    seekTo(ratio) {
      const ranges = this.seekRanges();
      if (ranges.length && Number.isFinite(ratio)) {
        const requested = clamp(ratio, 0, 1) * this.audio.duration;
        // If only part of the track is currently seekable, use the closest available point.
        const closest = ranges.map(([start, end]) => clamp(requested, start, end))
          .reduce((best, point) => Math.abs(point - requested) < Math.abs(best - requested) ? point : best);
        this.audio.currentTime = closest;
      }
      this.updateProgress();
    }

    toggleMinimize() {
      this.isMinimized = !this.isMinimized;
      this.updateMinimizedUi();
      writePreference('localStorage', STORAGE.minimized, String(this.isMinimized));
    }

    ensureChargeControls() {
      if (!playlistSource) return;
      const script = new URL(playlistSource, location.href);
      if (script.origin !== location.origin) return;
      for (const [filename, tag, attribute] of [
        ['ita-charge-outline.css', 'link', 'href'],
        ['ita-charge-outline.js', 'script', 'src']
      ]) {
        const target = new URL(filename, script);
        target.search = script.search;
        const present = Array.from(document.querySelectorAll(tag+'['+attribute+']')).some(node => {
          if (tag === 'script' && node.hasAttribute('data-ita-charge-scope')) return false;
          const existing = new URL(node[attribute], location.href);
          return existing.origin === target.origin && existing.pathname === target.pathname;
        });
        if (present) continue;
        const node = document.createElement(tag);
        if (tag === 'link') node.rel = 'stylesheet';
        node[attribute] = target.href;
        document.head.append(node);
      }
    }

    updateMinimizedUi() {
      const content = this.$('player-content');
      const button = this.$('minimize-player');
      const player = this.$('cosmic-music-player');
      if (!content || !button || !player) return;
      content.hidden = this.isMinimized;
      content.style.display = this.isMinimized ? 'none' : 'block';
      button.classList.toggle('is-minimized', this.isMinimized);
      button.setAttribute('aria-expanded', String(!this.isMinimized));
      button.setAttribute('aria-label', this.isMinimized ? 'Expand Cosmic Playlist' : 'Collapse Cosmic Playlist');
      player.style.width = this.isMinimized ? '180px' : '320px';
      if (!this.isMinimized) this.ensureChargeControls();
    }

    updateTrackUi() {
      const track = this.tracks[this.currentTrackIndex];
      if (!track) return;
      if (this.$('current-track')) this.$('current-track').textContent = track.name;
      if (this.$('track-info')) this.$('track-info').textContent = `Track ${this.currentTrackIndex + 1} of ${this.tracks.length} • ${track.description || 'Audio track'}`;
      const download = this.$('download-track');
      if (download) download.setAttribute('aria-label', `Download ${track.name}`);
      this.highlightActiveTrack();
    }

    highlightActiveTrack() {
      this.$('playlist-container')?.querySelectorAll('.playlist-item').forEach(button => {
        const active = Number(button.dataset.index) === this.currentTrackIndex;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }

    refreshPlaybackUi() {
      this.updatePlayButton();
      this.emitState();
    }

    updatePlayButton() {
      const button = this.$('play-pause');
      if (!button) return;
      const playing = this.isActuallyPlaying();
      const pending = Boolean(this.pendingAutoplay || this.playInFlight);
      button.classList.toggle('is-playing', playing || pending);
      button.setAttribute('aria-label', pending ? 'Cancel pending playback' : playing ? 'Pause' : 'Play');
      button.setAttribute('aria-pressed', String(playing || pending));
    }

    updateProgress() {
      const duration = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      const current = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
      const slider = this.$('track-progress');
      if (slider) {
        const canSeek = this.seekRanges().length > 0;
        if (!canSeek && !slider.disabled && document.activeElement === slider) {
          this.$('play-pause')?.focus({ preventScroll: true });
        }
        slider.disabled = !canSeek;
        slider.value = duration > 0 ? String(Math.round(clamp(current / duration, 0, 1) * 1000)) : '0';
        const timing = duration > 0 ? `${this.formatTime(current)} of ${this.formatTime(duration)}` : '';
        const spoken = canSeek ? timing : timing ? `${timing}; seeking unavailable`
          : this.audio.error ? 'Audio unavailable' : 'Track duration not loaded';
        if (slider.getAttribute('aria-valuetext') !== spoken) slider.setAttribute('aria-valuetext', spoken);
      }
      if (this.$('current-time')) this.$('current-time').textContent = this.formatTime(current);
    }

    updateDuration() {
      if (this.$('duration')) this.$('duration').textContent = this.formatTime(this.audio.duration);
      this.updateProgress();
    }

    setPlaylistNotice(message) {
      const notice = this.$('playlist-source-status');
      if (notice && notice.textContent !== message) notice.textContent = message;
    }

    setStatus(message, error = false) {
      const status = this.$('playback-status');
      if (!status) return;
      status.textContent = message;
      status.classList.toggle('is-error', error);
    }

    emitState() {
      window.dispatchEvent(new CustomEvent('ita:musicstate', {
        detail: { playing: this.isActuallyPlaying(), trackIndex: this.currentTrackIndex }
      }));
    }

    formatTime(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
      const minutes = Math.floor(seconds / 60);
      const remainder = Math.floor(seconds % 60);
      return `${minutes}:${String(remainder).padStart(2, '0')}`;
    }

    downloadTrack() {
      const track = this.tracks[this.currentTrackIndex];
      if (!track) return;
      const anchor = document.createElement('a');
      anchor.href = track.url;
      anchor.download = track.filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }

    show() {
      this.$('cosmic-music-player')?.removeAttribute('hidden');
    }

    $(id) {
      return document.getElementById(id);
    }
  }

  let globalMusicPlayer = null;
  const init = () => {
    if (globalMusicPlayer || !document.body) return globalMusicPlayer;
    globalMusicPlayer = new CosmicMusicPlayer();
    window.globalMusicPlayer = globalMusicPlayer;
    return globalMusicPlayer;
  };

  window.CosmicMusicPlayer = CosmicMusicPlayer;
  window.cosmicMusicPlayer = () => globalMusicPlayer || init();
  window.debugCosmicMusicPlayer = () => {
    const player = globalMusicPlayer || init();
    return player ? {
      ready: true,
      trackIndex: player.currentTrackIndex,
      track: player.tracks[player.currentTrackIndex]?.name,
      playing: !player.audio.paused,
      minimized: player.isMinimized,
      volume: player.audio.volume
    } : { ready: false };
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
