/**
 * Education 3D Viewer - Powered by Three.js
 * Provides interactive planet visualization (Earth, Mars, Solar System, Exoplanets).
 */

const clampEducationValue = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, Number(value) || 0));

const educationSolarPlanets = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
// Stable display names for the two exoplanets already present in the teaching controls.
const educationTeachingTargets = new Map([
    ['kepler-186f', 'Kepler-186 f'],
    ['trappist-1e', 'TRAPPIST-1 e']
]);
const educationTargetKey = name => String(name || '').trim().toLowerCase().replace(/\s+/g, '');

class PlanetViewer {
    constructor() {
        this.container = document.getElementById('viewer-container');
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.planetMesh = null;
        this.cloudMesh = null;
        this.atmosphereMesh = null;
        this.stars = null;
        this.active = true; // Safety flag for animation loop
        this.animationFrameId = null;
        this.contextRecoveryTimer = null;
        this.loadGeneration = 0;
        this.textureLoadTimer = null;
        this.motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        this.prefersReducedMotion = Boolean(this.motionQuery?.matches || window.__itaMotionPaused);
        this.lastAnimationTime = null;
        this.renderedFrames = 0;
        this.appearanceModel = window.__planetaryAppearanceModel
            || (typeof window.PlanetaryAppearanceModel === 'function'
                ? new window.PlanetaryAppearanceModel(window.__exoplanetAtmosphereCatalog)
                : null);

        this.ambientLight = null;
        this.hemiLight = null;
        this.sunLight = null;
        this.fillLight = null;

        // Planet Data
        // Planet Data
        this.planets = {
            'Mercury': {
                texture: 'images/textures/mercury-equirectangular-8k.jpg',
                textureHd: 'images/textures/mercury-equirectangular-8k.jpg',
                color: 0x94a3b8,
                size: 0.38,
                speed: 0.004,
                data: {
                    name: 'MERCURY',
                    diameter: '4,879 km',
                    distance: '0.39 AU',
                    surface: 'Rocky, Cratered',
                    desc: 'The smallest planet in the Solar System and the closest to the Sun. It has no atmosphere to speak of and experiences extreme temperature swings.'
                }
            },
            'Venus': {
                texture: 'images/textures/venus-equirectangular-4k.jpg',
                textureHd: 'images/textures/venus-equirectangular-4k.jpg',
                color: 0xeab308,
                size: 0.95,
                speed: 0.0002,
                data: {
                    name: 'VENUS',
                    diameter: '12,104 km',
                    distance: '0.72 AU',
                    surface: 'Volcanic, Hottest Planet',
                    desc: 'Similar in size to Earth but with a toxic atmosphere that traps heat, making it the hottest planet in the Solar System.'
                }
            },
            'Earth': {
                texture: 'images/textures/earth-blue-marble-2048.jpg',
                textureHd: 'images/textures/earth-blue-marble-5400.jpg',
                clouds: 'images/textures/earth-clouds-2048.jpg',
                color: 0x3b82f6,
                size: 1,
                speed: 0.001,
                data: {
                    name: 'EARTH',
                    diameter: '12,742 km',
                    distance: '1 AU',
                    surface: '71% Water',
                    desc: 'The third planet from the Sun, rendered with NASA Blue Marble surface data, an independent cloud layer, atmospheric scattering, and directional sunlight.'
                }
            },
            'Mars': {
                texture: 'images/textures/mars-equirectangular-8k.jpg',
                textureHd: 'images/textures/mars-equirectangular-8k.jpg',
                color: 0xef4444,
                size: 0.53,
                speed: 0.0008,
                data: {
                    name: 'MARS',
                    diameter: '6,779 km',
                    distance: '1.52 AU',
                    surface: 'Red Iron Oxide',
                    desc: 'The fourth planet from the Sun. A dusty, cold, desert world with a very thin atmosphere. Home to Olympus Mons.'
                }
            },
            'Jupiter': {
                texture: 'images/textures/jupiter-equirectangular-4k.jpg',
                textureHd: 'images/textures/jupiter-equirectangular-4k.jpg',
                color: 0xd97706,
                size: 11.2,
                speed: 0.002,
                data: {
                    name: 'JUPITER',
                    diameter: '139,820 km',
                    distance: '5.2 AU',
                    surface: 'Gas Giant',
                    desc: 'The largest planet in the Solar System. A gas giant composed mostly of hydrogen and helium, featuring the Great Red Spot.'
                }
            },
            'Saturn': {
                texture: 'images/textures/saturn-equirectangular-4k.jpg',
                textureHd: 'images/textures/saturn-equirectangular-4k.jpg',
                color: 0xfde047,
                size: 9.45,
                speed: 0.0018,
                data: {
                    name: 'SATURN',
                    diameter: '116,460 km',
                    distance: '9.5 AU',
                    surface: 'Gas Giant',
                    desc: 'Adorned with a dazzling, complex system of icy rings, Saturn is unique in our solar system. The other giant planets have rings, but none are as spectacular.'
                }
            },
            'Uranus': {
                texture: 'images/textures/uranus-equirectangular-2k.jpg',
                color: 0x60a5fa,
                size: 4.0,
                speed: 0.001,
                data: {
                    name: 'URANUS',
                    diameter: '50,724 km',
                    distance: '19.8 AU',
                    surface: 'Ice Giant',
                    desc: 'The seventh planet from the Sun. It has the third-largest planetary radius and fourth-largest planetary mass in the Solar System.'
                }
            },
            'Neptune': {
                texture: 'images/textures/neptune-equirectangular-2k.jpg',
                color: 0x3b82f6,
                size: 3.88,
                speed: 0.0012,
                data: {
                    name: 'NEPTUNE',
                    diameter: '49,244 km',
                    distance: '30.1 AU',
                    surface: 'Ice Giant',
                    desc: 'Dark, cold and whipped by supersonic winds, ice giant Neptune is the eighth and most distant planet in our solar system.'
                }
            },
            'Kepler-186f': {
                texture: null,
                color: 0xffaa00,
                size: 1.1,
                speed: 0.0005,
                data: {
                    name: 'KEPLER-186f',
                    diameter: '~14,000 km',
                    distance: '580 Light Years',
                    surface: 'Potentially Rocky',
                    desc: 'The first Earth-size planet found in the habitable zone of another star. It orbits a red dwarf star every 130 days.'
                }
            },
            'Trappist-1e': {
                texture: null,
                color: 0x00aaff,
                size: 0.9,
                speed: 0.003,
                data: {
                    name: 'TRAPPIST-1e',
                    diameter: '~11,500 km',
                    distance: '39 Light Years',
                    surface: 'Terrestrial',
                    desc: 'One of seven Earth-sized planets in the TRAPPIST-1 system. It is considered one of the most promising candidates for habitability.'
                }
            }
        };

        this.currentPlanet = 'Earth';
        this.hdTexturesEnabled = false;
        try {
            const savedHdPreference = localStorage.getItem('education_hd_textures');
            if (savedHdPreference !== null) this.hdTexturesEnabled = savedHdPreference === 'true';
        } catch (e) {
            this.hdTexturesEnabled = false;
        }

        const hdToggle = document.getElementById('hd-textures-toggle');
        if (hdToggle) {
            hdToggle.checked = this.hdTexturesEnabled;
            hdToggle.addEventListener('change', (e) => {
                this.setHdTextures(e.target.checked);
            });
        }
        this.init();
        if (this.softwareRenderer) {
            new MutationObserver(() => {
                const pending = this.surfaceLoad;
                if (pending && this.container.dataset.surfaceReady === 'true') {
                    this.revealSurface(pending.generation, pending.name);
                }
            }).observe(this.container, { attributes: true, attributeFilter: ['data-surface-ready'] });
            this.softwareRenderer.worker.addEventListener('error', () => {
                const pending = this.surfaceLoad;
                if (pending) this.surfaceFailed(pending.generation, pending.name);
            });
        }
        const syncMotion = () => {
            this.prefersReducedMotion = Boolean(this.motionQuery?.matches || window.__itaMotionPaused);
            if (this.controls) this.controls.enableDamping = !this.prefersReducedMotion;
            const config = this.planets[this.currentPlanet];
            this.softwareRenderer?.worker?.postMessage({type:'motion', speed:this.prefersReducedMotion ? 0 : (config?.speed || 0) * 60});
            this.lastAnimationTime = null;
            this.requestRender();
        };
        this.motionQuery?.addEventListener?.('change', syncMotion);
        window.addEventListener('ita:motion-preference', syncMotion);
        this.controls?.addEventListener('change', () => this.requestRender());
        this.animate();

        const requestedTarget = window.__pendingEducationPlanet || new URLSearchParams(window.location.search).get('target');
        this.loadPlanet(requestedTarget || 'Earth');

        window.addEventListener('resize', () => this.onWindowResize(), false);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId);
                this.animationFrameId = null;
            } else if (this.active && this.animationFrameId === null && !this.renderer?.getContext?.().isContextLost?.()) {
                this.animate();
            }
        });
    }

    init() {
        // Scene
        this.scene = new THREE.Scene();

        // Camera
        this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.camera.position.z = 5;

        // Renderer
        // The Education scene only needs WebGL1 features. Explicitly use a WebGL1 context
        // because current Chromium's WebGL2 driver path intermittently rejects Three r128's
        // generated attribute programs (including USE_COLOR) despite valid source data.
        const educationCanvas = document.createElement('canvas');
        const educationContext = educationCanvas.getContext('webgl', {
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance'
        }) || educationCanvas.getContext('experimental-webgl', { antialias: true, alpha: true });
        if (!educationContext) {
            this.softwareRenderer = new window.EducationSoftwareRenderer(this);
            this.container.dataset.renderer = 'cpu-textured';
            return;
        }
        this.container.dataset.renderer = 'webgl';
        // WebGL permits a null info-log value. Three r128 assumes strings and calls trim()
        // during program diagnostics, which crashes after a transient context recovery in
        // current Chromium. Normalize only null/undefined logs; genuine compiler text passes
        // through unchanged.
        const originalProgramInfoLog = educationContext.getProgramInfoLog.bind(educationContext);
        const originalShaderInfoLog = educationContext.getShaderInfoLog.bind(educationContext);
        educationContext.getProgramInfoLog = (program) => originalProgramInfoLog(program) || '';
        educationContext.getShaderInfoLog = (shader) => originalShaderInfoLog(shader) || '';
        this.renderer = new THREE.WebGLRenderer({ canvas: educationCanvas, context: educationContext, antialias: true, alpha: true });

        // Three r128 occasionally reports LINK_STATUS=false on current Chromium before its
        // asynchronous driver work has settled, with gl.getProgramInfoLog() completely empty.
        // The same GLSL has been verified to compile/link via raw WebGL. Downgrade only that
        // exact empty-log diagnostic; real compiler/linker messages still remain errors.
        if (!window.__educationThreeErrorGuardInstalled) {
            const originalConsoleError = console.error.bind(console);
            console.error = (...args) => {
                const transientThreeDiagnostic =
                    args[0] === 'THREE.WebGLProgram: shader error: ' &&
                    args[1] === 0 &&
                    String(args[2]) === '35715' &&
                    args[3] === false &&
                    args[4] === 'gl.getProgramInfoLog' &&
                    typeof args[5] === 'string' &&
                    args[5].trim() === '' &&
                    [args[6], args[7]].every((log) => typeof log !== 'string' || !/\bERROR\s*:/i.test(log));
                if (transientThreeDiagnostic) {
                    console.warn('Three.js r128 transient empty shader-status diagnostic; waiting for Chromium context recovery.');
                    return;
                }
                originalConsoleError(...args);
            };
            window.__educationThreeErrorGuardInstalled = true;
        }

        this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            this.active = false;
            if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
            clearTimeout(this.contextRecoveryTimer);
            console.warn('Education 3D viewer WebGL context temporarily lost; waiting for automatic recovery.');
            this.contextRecoveryTimer = setTimeout(() => {
                if (this.renderer?.getContext?.().isContextLost?.()) {
                    console.error('Education 3D viewer WebGL context did not recover.');
                }
            }, 3000);
        });
        this.renderer.domElement.addEventListener('webglcontextrestored', () => {
            clearTimeout(this.contextRecoveryTimer);
            this.contextRecoveryTimer = null;
            this.renderer?.resetState?.();
            this.active = true;
            console.info('Education 3D viewer WebGL context restored; rendering resumed.');
            if (this.animationFrameId === null) this.animate();
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        const compactViewport = window.matchMedia?.('(max-width: 760px)').matches;
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compactViewport ? 1.5 : 2));
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 0.92;
        this.container.appendChild(this.renderer.domElement);

        // Controls
        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = !this.prefersReducedMotion;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = 2;
        this.controls.maxDistance = 20;

        // Lighting
        this.ambientLight = new THREE.AmbientLight(0x9bb8d8, 0.22);
        this.scene.add(this.ambientLight);

        this.hemiLight = new THREE.HemisphereLight(0x9fdcff, 0x02030a, 0.15);
        this.scene.add(this.hemiLight);

        this.sunLight = new THREE.DirectionalLight(0xfff4df, 1.12);
        this.sunLight.position.set(-3.6, 2.25, 4.8);
        this.scene.add(this.sunLight);

        this.fillLight = new THREE.DirectionalLight(0x5d7cff, 0.05);
        this.fillLight.position.set(4, -2, -3);
        this.scene.add(this.fillLight);

        // Stars Background
        this.createStars();
    }

    createStars() {
        // Keep the starfield in CSS behind the transparent WebGL canvas. The previous
        // 5,000-point GPU field required a second shader program and could trigger context
        // loss on current Chromium/Three r128. No gameplay or interaction depends on it.
        this.stars = null;
    }

    resolvePlanetName(name) {
        if (!name) return null;
        const requested = String(name).trim();
        const modelTarget = this.appearanceModel?.resolveTarget?.(requested);
        if (modelTarget?.planet?.name) return modelTarget.planet.name;
        return educationSolarPlanets.find(key => key.toLowerCase() === requested.toLowerCase())
            || educationTeachingTargets.get(educationTargetKey(requested)) || null;
    }

    updatePlanetSelection(name) {
        document.querySelectorAll('[data-education-planet]').forEach(button => {
            const selected = Boolean(name) && educationTargetKey(button.dataset.educationPlanet) === educationTargetKey(name);
            button.setAttribute('aria-pressed', String(selected));
        });
    }

    showUnavailableTarget(name, exoplanet = false) {
        const label = String(name || 'Unknown target').trim() || 'Unknown target';
        const catalogueUnavailable = Boolean(window.__exoplanetAtmosphereCatalog?.loadError);
        const context = exoplanet ? 'Exoplanet · surface unavailable' : 'Target not resolved';
        const summary = catalogueUnavailable
            ? 'The planet appearance catalogue is unavailable. No surface is shown.'
            : exoplanet
                ? 'A surface model is unavailable. No surface is shown.'
                : window.__planetaryAppearanceModelError
                    ? 'The planet viewer could not check this name. No surface is shown.'
                    : 'This name did not match a planet in the loaded snapshot. No surface is shown.';
        const description = exoplanet ? `${label} is outside the Solar System. ${summary}` : summary;

        this.currentPlanet = null;
        this.unavailableTarget = label;
        this.loadGeneration++;
        this.surfaceLoad = null;
        this.surfaceFrame = null;
        this.surfaceNotice('none');
        clearTimeout(this.textureLoadTimer);
        this.textureLoadTimer = null;
        const software = this.softwareRenderer;
        if (software) {
            // Discard any late texture/paint acknowledgements for the old target.
            software.generation++;
            software.canvas.style.visibility = 'hidden';
            this.container.dataset.surfaceReady = 'false';
            delete this.container.dataset.surfaceWidth;
            delete this.container.dataset.cloudsReady;
            software.worker.postMessage({ type: 'visibility', hidden: true });
        }
        if (this.renderer) this.renderer.domElement.style.visibility = 'hidden';
        this.updatePlanetSelection(exoplanet ? label : null);

        this.showUnavailableEvidence(label, context, description);
        this.container?.setAttribute('aria-label', description);
        this.container?.classList.add('education-renderer-ready');
        document.dispatchEvent(new CustomEvent('education-planet-unavailable', { detail: { target: label } }));
    }


    showUnavailableEvidence(label, context, description) {
        const card = document.getElementById('data-overlay');
        if (!card) return;
        let panel = document.getElementById('education-unavailable-evidence');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'education-unavailable-evidence';
            const heading = document.createElement('h2');
            heading.id = 'education-unavailable-name';
            heading.style.cssText = 'border:none;margin:0';
            const status = document.createElement('div');
            status.className = 'planet-context-label';
            status.setAttribute('role', 'status');
            const message = document.createElement('p');
            const source = document.createElement('a');
            source.href = 'https://exoplanetarchive.ipac.caltech.edu/';
            source.target = '_blank';
            source.rel = 'noopener noreferrer';
            source.textContent = 'NASA Exoplanet Archive';
            const links = document.createElement('nav');
            links.className = 'planet-source-links';
            links.setAttribute('aria-label', 'Scientific data sources');
            links.append(source);
            panel.append(heading, status, message, links);
            card.append(panel);
        }
        const [heading, status, message] = panel.children;
        heading.textContent = label.toUpperCase();
        status.textContent = context;
        message.textContent = description;
        this.syncEvidenceCard(true);
    }

    syncEvidenceCard(unavailable) {
        const panel = document.getElementById('education-unavailable-evidence');
        if (!panel) return;
        document.getElementById('data-overlay').setAttribute('aria-labelledby',
            unavailable ? 'education-unavailable-name' : 'planet-name');
        document.getElementById('planet-name').hidden = unavailable;
        document.getElementById('planet-context-label').hidden = unavailable;
        panel.hidden = !unavailable;
    }

    surfaceNotice(state, name) {
        this.container.dataset.surfaceState = state;
        this.syncEarthDetailControl();
        let notice = document.getElementById('education-surface-status');
        if (!notice && (state === 'loading' || state === 'unavailable')) {
            const context = document.getElementById('planet-context-label');
            if (!context) return;
            notice = document.createElement('div');
            notice.id = 'education-surface-status';
            const text = document.createElement('p');
            text.setAttribute('role', 'status');
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'planet-btn';
            retry.textContent = 'Retry surface';
            retry.addEventListener('click', () => {
                if (!this.currentPlanet || this.container.dataset.surfaceState !== 'unavailable') return;
                const heading = document.getElementById('planet-name');
                if (heading) {
                    heading.tabIndex = -1;
                    heading.focus({ preventScroll: true });
                }
                this.loadPlanet(this.currentPlanet);
            });
            notice.append(text, retry);
            context.after(notice);
        }
        if (!notice) return;
        const [text, retry] = notice.children;
        notice.hidden = state !== 'loading' && state !== 'unavailable';
        retry.hidden = state !== 'unavailable';
        const evidenceToggle = document.getElementById('education-details-toggle');
        if (evidenceToggle) evidenceToggle.style.marginTop = state === 'unavailable' ? '6px' : '';
        text.textContent = state === 'loading' ? `Loading surface for ${name}…`
            : state === 'unavailable' ? `Surface unavailable for ${name}. No substitute is shown.` : '';
    }

    beginSurface(generation, name, config) {
        const view = config.planetaryModel ? 'Hypothetical 3D model' : 'Interactive 3D view';
        const loadingLabel = `Loading visual surface for ${name}.`;
        this.surfaceFrame = null;
        this.surfaceLoad = { generation, name, loadingLabel, readyLabel: `${view} of ${config.data.name}. ${config.data.desc}` };
        const canvas = this.softwareRenderer?.canvas || this.renderer?.domElement;
        if (canvas) canvas.style.visibility = 'hidden';
        this.container.dataset.surfaceReady = 'false';
        delete this.container.dataset.surfaceWidth;
        delete this.container.dataset.cloudsReady;
        this.container.setAttribute('aria-label', loadingLabel);
        this.surfaceNotice('loading', name);
        // Only the initial Earth load can show the correct static Blue Marble poster.
        if (generation !== 1 || name !== 'Earth') this.container.classList.add('education-renderer-ready');
    }

    isPendingSurface(generation, name) {
        return this.surfaceLoad?.generation === generation && this.currentPlanet === name
            && !this.unavailableTarget && !this.skyOnly && this.container.dataset.surfaceState === 'loading';
    }

    revealSurface(generation, name, width) {
        if (!this.isPendingSurface(generation, name)) return;
        const canvas = this.softwareRenderer?.canvas || this.renderer?.domElement;
        if (width) this.container.dataset.surfaceWidth = String(width);
        if (canvas) canvas.style.visibility = '';
        this.container.dataset.surfaceReady = 'true';
        this.container.setAttribute('aria-label', this.surfaceLoad.readyLabel);
        this.container.classList.add('education-renderer-ready');
        this.surfaceNotice('ready', name);
    }

    surfaceFailed(generation, name) {
        if (!this.isPendingSurface(generation, name)) return;
        this.surfaceFrame = null;
        this.container.dataset.surfaceReady = 'false';
        const canvas = this.softwareRenderer?.canvas || this.renderer?.domElement;
        if (canvas) canvas.style.visibility = 'hidden';
        delete this.container.dataset.surfaceWidth;
        delete this.container.dataset.cloudsReady;
        this.container.setAttribute('aria-label', `Surface unavailable for ${name}. No substitute is shown.`);
        this.container.classList.add('education-renderer-ready');
        this.surfaceNotice('unavailable', name);
    }

    createCatalogPlanet(name) {
        const target = this.appearanceModel?.resolveTarget?.(name);
        return target ? this.appearanceModel.toViewerConfig(target) : null;
    }

    loadPlanet(name) {
        const resolvedTarget = this.resolvePlanetName(name);
        if (name && !resolvedTarget) {
            this.showUnavailableTarget(name);
            return;
        }
        const resolvedName = resolvedTarget || 'Earth';
        const isSolarPlanet = educationSolarPlanets.includes(resolvedName);
        const config = isSolarPlanet ? this.planets[resolvedName] : this.createCatalogPlanet(resolvedName);
        if (!config?.texture && !config?.planetaryModel) {
            this.showUnavailableTarget(resolvedName, !isSolarPlanet);
            return;
        }
        this.planets[resolvedName] = config;
        this.skyOnly = false;
        this.unavailableTarget = null;
        this.currentPlanet = resolvedName;
        this.syncEvidenceCard(false);
        this.requestRender();
        const generation = ++this.loadGeneration;
        this.beginSurface(generation, resolvedName, config);
        this.updateDataOverlay(config.data);
        const textureCredit = document.getElementById('solar-texture-credit');
        if (textureCredit) textureCredit.hidden = resolvedName === 'Earth' || Boolean(config.planetaryModel);
        this.updatePlanetSelection(resolvedName);

        clearTimeout(this.textureLoadTimer);
        this.textureLoadTimer = null;

        if (this.softwareRenderer) {
            // This saved preference belongs to Earth; other worlds keep their published
            // single texture or their separate procedural model resolution.
            const renderConfig = resolvedName === 'Earth' ? config : { ...config, textureHd: null };
            this.softwareRenderer.load(renderConfig, resolvedName).then(() => {
                // This shared renderer reports a failed decode/request through the container
                // label. Read it only after its own load has settled and before another
                // selection is allowed to change this generation's outcome.
                if (this.isPendingSurface(generation, resolvedName)
                    && this.container.getAttribute('aria-label') !== this.surfaceLoad.loadingLabel) {
                    this.surfaceFailed(generation, resolvedName);
                }
            }).catch(() => this.surfaceFailed(generation, resolvedName));
            document.dispatchEvent(new CustomEvent('education-planet-change', {
                detail: { name: resolvedName, config, model: config.planetaryModel || null }
            }));
            return;
        }

        // Reuse one high-density sphere for the session. Texture maps stay in texture space;
        // baking them into vertex colours (the previous implementation) reduced a 5,400 px
        // source to a 96x96 sampling grid and was the direct cause of the blurred Earth.
        if (!this.planetMesh || !this.planetMesh.userData.educationTextureSurface) {
            if (this.planetMesh) {
                this.scene.remove(this.planetMesh);
                this.planetMesh.geometry?.dispose?.();
                this.planetMesh.material?.dispose?.();
            }
            // 128 x 96 keeps 24,320 triangles per sphere layer while reducing
            // startup geometry work. Surface detail remains texture-native, so
            // the 2K/5.4K Blue Marble maps are not downsampled by this change.
            const geometry = new THREE.SphereGeometry(1, 128, 96);
            const material = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 9 });
            this.planetMesh = new THREE.Mesh(geometry, material);
            this.planetMesh.userData.educationTextureSurface = true;
            this.scene.add(this.planetMesh);
        }

        for (const key of ['cloudMesh', 'atmosphereMesh']) {
            const mesh = this[key];
            if (!mesh) continue;
            this.scene.remove(mesh);
            mesh.geometry?.dispose?.();
            mesh.material?.map?.dispose?.();
            mesh.material?.dispose?.();
            this[key] = null;
        }

        const mesh = this.planetMesh;
        mesh.name = `EducationPlanet:${resolvedName}`;
        mesh.rotation.set(0.05, resolvedName === 'Earth' ? -0.72 : 0, resolvedName === 'Earth' ? -0.18 : 0);
        mesh.userData.surfaceImage = null;
        mesh.material.map?.dispose?.();
        mesh.material.bumpMap?.dispose?.();
        mesh.material.dispose?.();
        mesh.material = new THREE.MeshPhongMaterial({
            color: config.color || 0x888888,
            shininess: resolvedName === 'Earth' ? 1 : (config.planetaryModel?.appearance?.roughness > 0.7 ? 3 : 10),
            specular: resolvedName === 'Earth' ? 0x080b10 : 0x151924
        });

        const configureTexture = (texture) => {
            const image = texture.image || {};
            const width = image.naturalWidth || image.width || 0;
            const height = image.naturalHeight || image.height || 0;
            const powerOfTwo = value => value > 0 && (value & (value - 1)) === 0;
            const mipmaps = this.renderer.capabilities.isWebGL2 || (powerOfTwo(width) && powerOfTwo(height));
            texture.encoding = THREE.sRGBEncoding;
            texture.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
            // WebGL1 otherwise asks Three to shrink the 5.4K map to 4K.
            texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
            texture.magFilter = THREE.LinearFilter;
            texture.generateMipmaps = mipmaps;
            texture.needsUpdate = true;
            return texture;
        };

        if (config.planetaryModel && this.appearanceModel) {
            const model = config.planetaryModel;
            const compactTexture = window.matchMedia?.('(max-width: 760px)').matches === true;
            const textureWidth = compactTexture ? 512 : window.innerWidth >= 1800 ? 1024 : 768;
            const texture = this.appearanceModel.createSurfaceTexture(THREE, model, { width: textureWidth, height: textureWidth / 2 });
            if (texture) {
                configureTexture(texture);
                mesh.material.map = texture;
                if (!model.appearance.banding) {
                    mesh.material.bumpMap = texture;
                    mesh.material.bumpScale = 0.006;
                }
                mesh.material.color.setHex(0xffffff);
                mesh.material.needsUpdate = true;
                const image = texture.image || {};
                mesh.userData.surfaceImage = {
                    src: `generated://${model.planetId}/${model.modelVersion}`,
                    width: image.width || 0,
                    height: image.height || 0,
                    anisotropy: texture.anisotropy,
                    nativeTexture: false,
                    proceduralTexture: true,
                    modelVersion: model.modelVersion,
                    planetId: model.planetId,
                    evidenceClass: model.evidence.class,
                    spatialConstraint: model.evidence.spatialConstraint,
                    generatedFromSnapshot: model.generatedFromSnapshot
                };
                this.surfaceFrame = { generation, name: resolvedName, width: mesh.userData.surfaceImage.width };
                this.requestRender();
            } else this.surfaceFailed(generation, resolvedName);
            mesh.userData.planetaryModel = model;
            mesh.userData.displayRadiusNormalised = true;
            mesh.userData.physicalRadiusEarth = model.physical.radiusEarth;
            if (model.appearance.atmosphereOpacity > 0.01) this.createAtmosphere(mesh.geometry, model);
            const cloudTexture = this.appearanceModel.createCloudTexture(THREE, model, { width: textureWidth, height: textureWidth / 2 });
            if (cloudTexture) this.createProceduralCloudLayer(cloudTexture, model, generation, mesh.geometry);
            this.container?.classList.add('education-renderer-ready');
            const detail = { name: resolvedName, config, model, system: model.system, planet: model.record };
            document.dispatchEvent(new CustomEvent('education-planet-change', { detail }));
            window.ExoplanetAtmosphereCatalog?.refreshEducation?.(resolvedName);
            return;
        }

        mesh.userData.planetaryModel = null;
        if (resolvedName === 'Earth') this.createAtmosphere(mesh.geometry);
        document.dispatchEvent(new CustomEvent('education-planet-change', {
            detail: { name: resolvedName, config, model: null, system: null, planet: null }
        }));

        if (!config.texture) return;

        const applySurface = (texture, sourceUrl, onInvalid) => {
            if (!this.isPendingSurface(generation, resolvedName) || this.planetMesh !== mesh) {
                texture.dispose();
                return;
            }
            const image = texture.image || {};
            const width = image.naturalWidth || image.width;
            const height = image.naturalHeight || image.height;
            if (!width || !height || width !== height * 2) {
                texture.dispose();
                onInvalid();
                return;
            }
            configureTexture(texture);
            mesh.material.map?.dispose?.();
            mesh.material.map = texture;
            mesh.material.color.setHex(0xffffff);
            if (resolvedName === 'Earth') {
                mesh.material.bumpMap = texture;
                mesh.material.bumpScale = 0.002;
            }
            mesh.material.needsUpdate = true;
            mesh.userData.surfaceImage = {
                src: sourceUrl, width, height, anisotropy: texture.anisotropy, nativeTexture: true
            };
            this.surfaceFrame = { generation, name: resolvedName, width };
            this.requestRender();

            if (resolvedName === 'Earth' && config.clouds) this.loadCloudLayer(config.clouds, generation, mesh.geometry);
        };

        const standardUrl = config.texture;
        const preferredUrl = resolvedName === 'Earth' && this.hdTexturesEnabled && config.textureHd ? config.textureHd : standardUrl;
        this.textureLoadTimer = setTimeout(() => {
            const stillPending = () => this.isPendingSurface(generation, resolvedName) && this.planetMesh === mesh;
            if (!stillPending()) return;
            const loader = new THREE.TextureLoader();
            const fail = () => this.surfaceFailed(generation, resolvedName);
            const loadMap = (url, onInvalid) => {
                if (stillPending()) loader.load(url, texture => applySurface(texture, url, onInvalid), undefined, onInvalid);
            };
            loadMap(preferredUrl, preferredUrl === standardUrl ? fail : () => loadMap(standardUrl, fail));
        }, 80);
    }

    createAtmosphere(geometry, model = null) {
        const rawColour = model?.appearance?.atmosphereColour || [41, 122, 235];
        const colour = new THREE.Color(rawColour[0] / 255, rawColour[1] / 255, rawColour[2] / 255);
        const opacity = model ? clampEducationValue(model.appearance.atmosphereOpacity, 0.01, 0.48) : 0.26;
        const material = new THREE.ShaderMaterial({
            uniforms: {
                uAtmosphereColour: { value: colour },
                uAtmosphereOpacity: { value: opacity }
            },
            vertexShader: `
                varying vec3 vNormal;
                varying vec3 vViewDirection;
                void main() {
                    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
                    vNormal = normalize(normalMatrix * normal);
                    vViewDirection = normalize(-viewPosition.xyz);
                    gl_Position = projectionMatrix * viewPosition;
                }
            `,
            fragmentShader: `
                varying vec3 vNormal;
                varying vec3 vViewDirection;
                uniform vec3 uAtmosphereColour;
                uniform float uAtmosphereOpacity;
                void main() {
                    float rim = pow(1.0 - max(dot(vNormal, vViewDirection), 0.0), 2.35);
                    gl_FragColor = vec4(uAtmosphereColour, rim * uAtmosphereOpacity);
                }
            `,
            side: THREE.BackSide,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false
        });
        this.atmosphereMesh = new THREE.Mesh(geometry.clone(), material);
        this.atmosphereMesh.name = model ? `EducationPlanet:${model.planetId}:Atmosphere` : 'EducationEarth:Atmosphere';
        this.atmosphereMesh.userData.evidenceClass = model?.evidence?.class || 'observed-map';
        this.atmosphereMesh.userData.geometricThicknessExaggerated = Boolean(model);
        this.atmosphereMesh.scale.setScalar(model ? 1.022 + opacity * 0.025 : 1.018);
        this.scene.add(this.atmosphereMesh);
        this.requestRender();
    }

    createProceduralCloudLayer(texture, model, generation, sourceGeometry) {
        if (generation !== this.loadGeneration || this.currentPlanet !== model.planetName) {
            texture.dispose();
            return;
        }
        texture.encoding = THREE.sRGBEncoding;
        texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        const material = new THREE.MeshPhongMaterial({
            map: texture,
            color: 0xe6f1f4,
            transparent: true,
            opacity: clampEducationValue(model.appearance.cloudOpacity, 0.02, 0.72),
            depthWrite: false,
            shininess: 2
        });
        this.cloudMesh = new THREE.Mesh(sourceGeometry.clone(), material);
        this.cloudMesh.name = `EducationPlanet:${model.planetId}:CloudScenario`;
        this.cloudMesh.userData.spatialConstraint = 'none';
        this.cloudMesh.userData.modelVersion = model.modelVersion;
        this.cloudMesh.scale.setScalar(1.009);
        this.cloudMesh.rotation.copy(this.planetMesh.rotation);
        this.scene.add(this.cloudMesh);
        this.requestRender();
    }

    loadCloudLayer(url, generation, sourceGeometry) {
        new THREE.TextureLoader().load(url, (texture) => {
            if (generation !== this.loadGeneration || this.currentPlanet !== 'Earth') {
                texture.dispose();
                return;
            }
            texture.encoding = THREE.sRGBEncoding;
            texture.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
            const material = new THREE.MeshPhongMaterial({
                map: texture,
                color: 0xdff6ff,
                transparent: true,
                opacity: 0.52,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                shininess: 3
            });
            this.cloudMesh = new THREE.Mesh(sourceGeometry.clone(), material);
            this.cloudMesh.name = 'EducationEarth:Clouds';
            this.cloudMesh.scale.setScalar(1.012);
            this.cloudMesh.rotation.copy(this.planetMesh.rotation);
            this.scene.add(this.cloudMesh);
        this.requestRender();
        }, undefined, () => console.info('Cloud texture unavailable; Earth surface and atmosphere remain active.'));
    }

    canChangeEarthDetail() {
        const earth = this.planets.Earth;
        return this.currentPlanet === 'Earth' && !this.skyOnly && !this.unavailableTarget
            && Boolean(earth.texture && earth.textureHd && earth.texture !== earth.textureHd);
    }

    syncEarthDetailControl() {
        const control = document.getElementById('hd-textures-toggle');
        const help = document.getElementById('education-earth-detail-help');
        if (!control) return;
        const available = this.canChangeEarthDetail();
        control.disabled = !available;
        control.checked = this.hdTexturesEnabled;
        if (!help) return;

        let description = 'Earth only. Switching worlds keeps this preference.';
        if (available) {
            const state = this.container.dataset.surfaceState;
            const width = Number(this.container.dataset.surfaceWidth);
            const size = this.hdTexturesEnabled ? '5.4K' : '2K';
            if (state === 'ready' && width > 0) {
                const actual = width.toLocaleString('en-GB');
                description = this.hdTexturesEnabled && width < 5400
                    ? `5.4K requested; showing the ${actual}-pixel source map.`
                    : `Showing the ${actual}-pixel Blue Marble source map.`;
            } else if (state === 'unavailable') {
                description = `${size} requested; Earth’s surface image is unavailable.`;
            } else {
                description = `Loading the ${size} Blue Marble source map…`;
            }
        }
        if (help.textContent !== description) help.textContent = description;
    }

    setHdTextures(enabled) {
        const next = Boolean(enabled);
        if (!this.canChangeEarthDetail() || next === this.hdTexturesEnabled) {
            this.syncEarthDetailControl();
            return;
        }
        this.hdTexturesEnabled = next;
        try {
            localStorage.setItem('education_hd_textures', String(next));
        } catch (e) {
        }
        this.loadPlanet('Earth');
    }

    updateDataOverlay(data) {
        const values = {
            'planet-name': data.name,
            'planet-diameter': data.diameter,
            'planet-distance': data.distance,
            'planet-surface': data.surface,
            'planet-desc': data.desc
        };
        for (const [id, value] of Object.entries(values)) {
            const node = document.getElementById(id);
            if (node && node.textContent.trim().replace(/\s+/g, ' ') !== String(value).trim().replace(/\s+/g, ' ')) {
                node.textContent = value;
            }
        }
    }

    onWindowResize() {
        if (this.softwareRenderer) { this.softwareRenderer.resize(); return; }
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.requestRender();
    }

    requestRender() {
        if (this.softwareRenderer || !this.active || document.hidden || this.skyOnly || this.animationFrameId !== null) return;
        this.animationFrameId = requestAnimationFrame(time => this.animate(time));
    }

    animate(time = performance.now()) {
        this.animationFrameId = null;
        if (this.softwareRenderer || !this.active || document.hidden || this.skyOnly) return;
        try {
            const dt = this.lastAnimationTime === null ? 0 : Math.max(0, Math.min(.05, (time - this.lastAnimationTime) / 1000));
            this.lastAnimationTime = time;
            const config = this.planets[this.currentPlanet];
            // Preserve the old 60 Hz apparent spin rate without making rotation depend on FPS.
            if (this.planetMesh && config && !this.prefersReducedMotion) this.planetMesh.rotation.y += config.speed * dt * 60;
            if (this.cloudMesh && config && !this.prefersReducedMotion) this.cloudMesh.rotation.y += config.speed * dt * 72;
            this.controls?.update();
            if (this.renderer && this.scene && this.camera) {
                this.renderer.render(this.scene, this.camera);
                this.renderedFrames++;
                if (this.surfaceFrame) {
                    const { generation, name, width } = this.surfaceFrame;
                    this.surfaceFrame = null;
                    this.revealSurface(generation, name, width);
                }
            }
            if (!this.prefersReducedMotion) this.requestRender();
        } catch (error) {
            console.error('Education Viewer Animation Error:', error);
            this.active = false;
            if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    }

}

const educationExtraLoads = new Map();
window.ensureEducationExtra = function (kind) {
    const spec = kind === 'games'
        ? { src: 'educational-games.js', ready: () => window.educationalGames }
        : kind === 'courses'
            ? { src: 'astronomy-courses.js', ready: () => window.astronomyCourses }
            : null;
    if (!spec) return Promise.reject(new Error(`Unknown Education module: ${kind}`));
    const existing = spec.ready();
    if (existing) return Promise.resolve(existing);
    if (educationExtraLoads.has(kind)) return educationExtraLoads.get(kind);

    const promise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = spec.src;
        script.async = true;
        script.dataset.educationExtra = kind;
        script.onload = () => {
            const instance = spec.ready();
            if (instance) resolve(instance);
            else reject(new Error(`${kind} module loaded without initializing`));
        };
        script.onerror = () => reject(new Error(`Unable to load ${spec.src}`));
        document.head.appendChild(script);
    }).catch((error) => {
        educationExtraLoads.delete(kind);
        throw error;
    });
    educationExtraLoads.set(kind, promise);
    return promise;
};

window.openEducationExtra = function (kind) {
    return window.ensureEducationExtra(kind).then((instance) => {
        if (kind === 'games') instance.createGamesWidget();
        else instance.renderCourseList();
        return instance;
    }).catch((error) => {
        console.error('Education module load failed:', error);
        alert('That module could not be loaded. Please try again.');
        return null;
    });
};

// Initialize
window.viewer = new PlanetViewer();
if (window.__pendingEducationExtra) {
    const pendingExtra = window.__pendingEducationExtra;
    window.__pendingEducationExtra = null;
    queueMicrotask(() => window.openEducationExtra?.(pendingExtra));
}
