/**
 * H.A.L. Core Logic
 * Handles WebLLM initialization, model loading, and chat processing.
 * Last Updated: 2026-01-10 21:45
 * FINAL_DEPLOY_CONFIRM_V20
 */

let webLLMRuntimePromise = null;
const loadWebLLMRuntime = () => {
    if (!webLLMRuntimePromise) webLLMRuntimePromise = import('https://esm.run/@mlc-ai/web-llm');
    return webLLMRuntimePromise;
};

class HALComputer {
    constructor() {
        this.engine = null;
        this.modelId = "t5_gemma2_verified_v1";
        this.fallbackModelId = "gemma-2-2b-it-q4f16_1-MLC";

        // Custom model record for T5Gemma2 - loads from Cloudflare R2 bucket
        const r2BaseUrl = "https://starisdons-swf-worker.adybag14.workers.dev";
        const wasmUrl = `${r2BaseUrl}/t5_gemma2-q4f16_1/t5_gemma2-q4f16_1-webgpu.wasm`;

        // Custom model records for our R2 bucket
        this.customModelRecord = {
            "t5_gemma2_verified_v1": {
                model: `${r2BaseUrl}/t5_gemma2-q4f16_1/`,
                model_type: "gemma3",
                model_id: "t5_gemma2_verified_v1",
                model_lib: wasmUrl,
                model_lib_tag: "gemma_v2_2b_q4f16_1_webgpu",
                vram_required_MB: 1000,
                low_resource_required: true,
                required_features: ["shader-f16"],
                overrides: {
                    context_window_size: 2048,
                }
            }
        };


        let storedCerebrasKey = null;
        try {
            storedCerebrasKey = localStorage.getItem('stellarAI_cerebras_api_key');
        } catch (e) {
            storedCerebrasKey = null;
        }

        this.cerebrasApiKey = (typeof window !== 'undefined' && window.CEREBRAS_API_KEY)
            ? window.CEREBRAS_API_KEY
            : storedCerebrasKey;
        this.cerebrasModel = 'qwen-3-235b-a22b-instruct-2507';
        this.cerebrasEndpoint = 'https://api.cerebras.ai/v1/chat/completions';
        this.useCerebras = false;
        this.useWebLLM = false;
        this.isLoadingEngine = false;
        this.initProgressCallback = null;
        this.inputListenerAttached = false;

        this.chatHistory = [
            { role: "system", content: "You are HAL 9000, the sentient computer of the spaceship 'Discovery One'. You are helpful, precise, but slightly eerie and calm. You control the ship's systems. Your responses should be concise." }
        ];

        this.initialized = false;
        this.database = null;
        this.catalogueState = 'loading';

        this.ui = {
            input: document.getElementById('text-input'),
            chat: document.getElementById('chat-history'),
            status: document.getElementById('connection-status'),
            modelStatus: document.getElementById('model-status'),
            eye: document.getElementById('hal-eye'),
            log: document.getElementById('system-log')
        };

        this.setupCerebrasToggle();
        this.init();
    }

    setupCerebrasToggle() {
        // Provider activation is intentionally per-session and always requires a fresh click.
        this.useCerebras = false;
        this.useWebLLM = false;

        const webllmToggle = document.getElementById('webllm-toggle');
        if (webllmToggle) {
            webllmToggle.checked = this.useWebLLM;
            webllmToggle.addEventListener('change', async () => {
                this.useWebLLM = !!webllmToggle.checked;
                try { localStorage.setItem('hal_use_webllm', this.useWebLLM ? 'true' : 'false'); } catch (_e) {}
                if (this.useWebLLM) {
                    this.useCerebras = false;
                    const cerebrasToggle = document.getElementById('cerebras-toggle');
                    if (cerebrasToggle) cerebrasToggle.checked = false;
                    try { localStorage.setItem('hal_use_cerebras', 'false'); } catch (_e) {}
                    this.initialized = false;
                    await this.initWebLLMEngine();
                } else {
                    this.initialized = 'mock';
                    if (this.ui?.status) {
                        this.ui.status.textContent = 'ONLINE // LOCAL FALLBACK';
                        this.ui.status.style.color = '#44ff44';
                    }
                    if (this.ui?.modelStatus) this.ui.modelStatus.style.display = 'none';
                }
                this.updateProviderUI();
            });
        }

        const toggle = document.getElementById('cerebras-toggle');
        if (toggle) {
            toggle.checked = this.useCerebras;
            toggle.addEventListener('change', async () => {
                this.useCerebras = !!toggle.checked;
                try {
                    localStorage.setItem('hal_use_cerebras', this.useCerebras ? 'true' : 'false');
                } catch (e) {
                    // ignore
                }

                this.updateProviderUI();

                if (this.useCerebras) {
                    this.useWebLLM = false;
                    const webllmToggle = document.getElementById('webllm-toggle');
                    if (webllmToggle) webllmToggle.checked = false;
                    try { localStorage.setItem('hal_use_webllm', 'false'); } catch (_e) {}
                    this.initialized = 'cerebras';
                    if (this.ui && this.ui.status) {
                        this.ui.status.textContent = 'ONLINE // CEREBRAS LINK READY';
                        this.ui.status.style.color = '#44ff44';
                    }
                    if (this.ui && this.ui.modelStatus) {
                        this.ui.modelStatus.style.display = 'none';
                    }
                    this.log('Cerebras mode enabled.');
                    return;
                }

                if (this.useWebLLM && !this.engine && !this.isLoadingEngine) {
                    if (this.ui && this.ui.status) {
                        this.ui.status.textContent = 'INITIALIZING NEURAL NET...';
                        this.ui.status.style.color = '#ff3333';
                    }
                    await this.initWebLLMEngine();
                    return;
                }

                if (!this.useWebLLM) {
                    this.initialized = 'mock';
                    if (this.ui?.status) {
                        this.ui.status.textContent = 'ONLINE // LOCAL FALLBACK';
                        this.ui.status.style.color = '#44ff44';
                    }
                    this.updateProviderUI();
                    return;
                }

                if (this.engine && this.initialized !== 'mock') {
                    this.initialized = true;
                    if (this.ui && this.ui.status) {
                        this.ui.status.textContent = 'ONLINE // NEURAL LINK ESTABLISHED';
                        this.ui.status.style.color = '#44ff44';
                    }
                    this.log('WebLLM mode enabled.');
                }
            });
        }

        this.updateProviderUI();
    }

    updateProviderUI() {
        const titleEl = document.getElementById('hal-title');
        if (titleEl) {
            titleEl.textContent = this.useCerebras
                ? 'H.A.L. 9000 // CEREBRAS INTEGRATED'
                : (this.useWebLLM ? 'H.A.L. 9000 // WEB-LLM INTEGRATED' : 'H.A.L. 9000 // LOCAL FALLBACK');
        }
    }

    async init() {
        this.log("Initializing HAL Core...");
        this.loadDatabase();

        // Progress callback
        const initProgressCallback = (report) => {
            this.ui.modelStatus.style.display = 'block';
            this.ui.modelStatus.textContent = report.text;

            if (report.progress === 1) {
                this.ui.modelStatus.style.display = 'none';
            }
        };

        this.initProgressCallback = initProgressCallback;

        if (this.useCerebras) {
            this.initialized = 'cerebras';
            if (this.ui && this.ui.modelStatus) this.ui.modelStatus.style.display = 'none';
            if (this.ui && this.ui.status) {
                this.ui.status.textContent = 'ONLINE // CEREBRAS LINK READY';
                this.ui.status.style.color = '#44ff44';
            }
            this.log('Cerebras mode enabled.');
            this.setupInput();
            return;
        }

        if (this.useWebLLM) {
            await this.initWebLLMEngine();
            return;
        }

        this.initialized = 'mock';
        if (this.ui?.modelStatus) this.ui.modelStatus.style.display = 'none';
        if (this.ui?.status) {
            this.ui.status.textContent = 'ONLINE // LOCAL FALLBACK';
            this.ui.status.style.color = '#44ff44';
        }
        this.log('Local fallback mode ready. Enable Local WebLLM to load the browser model.');
        this.setupInput();
        this.updateProviderUI();
        const form = document.getElementById('hal-command-form');
        form.dataset.ready = 'true';
        form.hidden = false;
        form.querySelector('button[type="submit"]').disabled = false;
        form.querySelector('fieldset').disabled = false;
        document.getElementById('hal-model-options').disabled = false;
        for (const id of ['hal-model-options','chat-history','voice-note','connection-status']) {
            document.getElementById(id).hidden = false;
        }
        document.getElementById('hal-starting').hidden = true;
        document.dispatchEvent(new Event('ita:hal-ready'));
    }

    async initWebLLMEngine() {
        if (this.isLoadingEngine) return;
        this.isLoadingEngine = true;

        try {
            // Check WebGPU
            if (!navigator.gpu) {
                throw new Error("WebGPU not supported on this browser.");
            }

            const webllm = await loadWebLLMRuntime();
            try {
                const modelRecord = this.customModelRecord[this.modelId];
                if (!modelRecord) throw new Error(`Model record not found for: ${this.modelId}`);

                this.log(`Attempting verified load: ${this.modelId}`);

                const appConfig = {
                    model_list: [modelRecord],
                    useIndexedDBCache: true
                };

                const chatConfigOverride = {
                    tokenizer_files: ["tokenizer.json", "tokenizer_config.json"],
                    model_type: "gemma",
                    conv_template: "gemma"
                };

                this.engine = await webllm.CreateMLCEngine(
                    this.modelId,
                    {
                        initProgressCallback: (r) => {
                            console.log('HAL_PROGRESS:', r.text, r.progress);
                            this.updateStatus(r.text);
                            if (r.text.includes("100%") || r.text.includes("Finish loading")) {
                                this.updateStatus("ONLINE", true);
                            }
                        },
                        appConfig: appConfig
                    },
                    chatConfigOverride
                );

                this.log("System Online.");
                this.updateStatus("ONLINE", true);

            } catch (primaryError) {
                console.warn("Primary WebLLM model unavailable:", primaryError);
                if (this.fallbackModelId && this.fallbackModelId !== this.modelId) {
                    this.log(`Primary model failed to load (${this.modelId}). Trying fallback model (${this.fallbackModelId})...`);
                    this.modelId = this.fallbackModelId;
                    this.engine = await webllm.CreateMLCEngine(
                        this.modelId,
                        {
                            initProgressCallback: (r) => {
                                this.updateStatus(r.text);
                                if (r.text.includes("Finish loading")) {
                                    this.updateStatus("ONLINE", true);
                                }
                            },
                        }
                    );
                } else {
                    throw primaryError;
                }
            }

            this.initialized = true;
            this.log("Model Loaded Successfully.");

        } catch (e) {
            console.warn('WebLLM unavailable; entering local HAL fallback mode:', e);
            this.ui.status.textContent = "ONLINE // LOCAL FALLBACK";

            let errorMsg = e.message;
            if (e.message.includes('Cache') || e.name === 'QuotaExceededError') {
                errorMsg = 'Browser model storage is unavailable or full. No cache was removed automatically.';
            }

            this.log("WebLLM unavailable: " + errorMsg);
            this.appendMessage("system", `Remote model unavailable: ${errorMsg}. Local logic circuits are active.`);

            // Allow mock mode

            // Allow mock mode
            this.initialized = "mock";
        } finally {
            this.isLoadingEngine = false;
            this.setupInput();
            this.updateProviderUI();
        }
    }

    loadDatabase() {
        const status = document.getElementById('hal-catalogue-status');
        const hint = document.getElementById('hal-command-hint');
        const update = (phase, text) => {
            this.catalogueState = phase;
            status.textContent = text;
            status.hidden = false;
            if (phase !== 'loading' && hint.dataset.waiting) {
                hint.textContent = phase === 'ready'
                    ? 'Your draft is still in the command box. Send it when ready.'
                    : 'Your draft is still in the command box. The saved Kepler sample is unavailable.';
                delete hint.dataset.waiting;
            }
        };
        const accept = () => {
            const data = window.KEPLER_DATABASE;
            if (!Array.isArray(data?.allPlanets) || !data.allPlanets.length) return false;
            this.database = data;
            update('ready','Saved Kepler sample ready. Classifications are historical.');
            this.log(`Database Connected: ${data.allPlanets.length} entries.`);
            return true;
        };
        if (accept()) return;
        this.log('Loading Kepler Database...');
        update('loading','Loading the saved Kepler sample. Other scripted commands are ready.');
        const unavailable = () => update('unavailable','Saved Kepler sample unavailable. Browse the World Database or retry; other scripted commands still work.');
        const deadline = setTimeout(unavailable,7500);
        const script = document.createElement('script');
        script.src = "../../kepler_data_parsed.js";
        script.onload = () => { clearTimeout(deadline); if (!accept()) unavailable(); };
        script.onerror = () => { clearTimeout(deadline); unavailable(); };
        document.body.appendChild(script);
    }

    navigationCommand(text) {
        return text.match(/^(?:please\s+)?(?:warp|navigate)\s+to\b(?:\s+(.+))?$/i);
    }

    catalogueQuestion(text) {
        return text.match(/\babout(?:\s+(.+))?$/i);
    }

    setupInput() {
        if (this.inputListenerAttached) return;
        this.inputListenerAttached = true;
        const form = document.getElementById('hal-command-form');
        const hint = document.getElementById('hal-command-hint');
        form.addEventListener('submit', event => {
            event.preventDefault();
            const text = this.ui.input.value.trim();
            if (!text) return;
            if (this.catalogueState === 'loading' &&
                    (this.navigationCommand(text) || (this.initialized === 'mock' && this.catalogueQuestion(text)))) {
                hint.dataset.waiting = 'true';
                hint.textContent = 'The Kepler sample is still loading. Your command is still in the box.';
                return;
            }
            this.ui.input.value = '';
            hint.textContent = '';
            delete hint.dataset.waiting;
            this.processInput(text);
        });
    }

    async processInput(text) {
        // User Message
        this.appendMessage("user", text);
        this.chatHistory.push({ role: "user", content: text });

        this.ui.eye.classList.add("thinking");
        this.log("> PROCESSING INPUT...");

        try {
            // 1. Check for commands (Warp, etc.)
            const commandResponse = this.checkCommands(text);
            if (commandResponse) {
                await this.respond(commandResponse);
                return;
            }

            // 2. Resolve an explicit catalogue question before supplying context.
            const about = this.catalogueQuestion(text);
            const subject = about ? this.resolvePlanet(about[1] || "") : null;
            if (subject && !subject.planet && this.initialized === "mock") {
                await this.respond(this.catalogueMiss(subject));
                return;
            }
            const context = this.retrieveContext(subject?.planet);
            let systemPrompt = "You are HAL 9000, the sentient computer of the spaceship 'Discovery One'. You are helpful, precise, but slightly eerie and calm. You control the ship's systems. Your responses should be concise. If asked about the mission, be evasive.";

            if (context) {
                systemPrompt += `\n\nDATA CONTEXT:\n${context}\n\nUse this data to answer the user's question accurately.`;
                this.log("> DATA RETRIEVED FOR CONTEXT");
            }

            let reply = "";

            if (this.initialized === "mock") {
                // Mock Logic
                await new Promise(r => setTimeout(r, 1000)); // Fake delay
                reply = this.mockResponse(text, context);
            } else if (this.initialized === 'cerebras') {
                const recentHistory = this.chatHistory.slice(-8).filter(msg => msg.role !== 'system');
                const messages = [
                    { role: 'system', content: systemPrompt },
                    ...recentHistory
                ];
                reply = await this.callCerebrasChatCompletion(messages);
            } else {
                // Real LLM Logic with System Prompt Update
                // We create a temp history to inject the updated system prompt
                // Filter out any existing system messages from history to avoid duplicates
                const recentHistory = this.chatHistory.slice(-5).filter(msg => msg.role !== 'system');
                const messages = [
                    { role: "system", content: systemPrompt },
                    ...recentHistory
                ];

                const response = await this.engine.chat.completions.create({
                    messages: messages,
                    temperature: 0.7,
                    max_tokens: 150, // Keep it short
                });
                reply = response.choices[0].message.content;
            }

            await this.respond(reply);

        } catch (e) {
            this.appendMessage("system", "Error computing response: " + e.message);
        } finally {
            this.ui.eye.classList.remove("thinking");
        }
    }

    async callCerebrasChatCompletion(messages) {
        let lastBackendError = null;
        const backendUrl = (typeof window !== 'undefined')
            ? ((window.STELLAR_AI_BACKEND_URL && typeof window.STELLAR_AI_BACKEND_URL === 'string')
                ? window.STELLAR_AI_BACKEND_URL
                : ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
                    ? 'http://localhost:3001'
                    : ((window.location.hostname === 'adrianotothestar.com' || window.location.hostname.includes('adrianotothestar'))
                        ? 'https://stellar-ai-backend-531866272848.europe-west2.run.app'
                        : null)))
            : null;

        if (backendUrl) {
            try {
                const resp = await fetch(`${backendUrl.replace(/\/$/, '')}/api/cerebras/chat`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        model: this.cerebrasModel,
                        messages,
                        temperature: 0.7,
                        max_tokens: 150
                    })
                });

                let data;
                try {
                    data = await resp.json();
                } catch (_e) {
                    data = null;
                }

                if (!resp.ok) {
                    const detail = data && data.error ? data.error : resp.statusText;
                    throw new Error(`Cerebras backend error (${resp.status}): ${detail}`);
                }

                const content = data && data.content ? data.content : null;
                if (!content) {
                    throw new Error('Empty response from Cerebras backend');
                }

                return content;
            } catch (e) {
                lastBackendError = e;
            }
        }

        const apiKey = (typeof window !== 'undefined' && window.CEREBRAS_API_KEY)
            ? window.CEREBRAS_API_KEY
            : ((typeof window !== 'undefined' && window.ENV && window.ENV.CEREBRAS_API_KEY)
                ? window.ENV.CEREBRAS_API_KEY
                : this.cerebrasApiKey);

        let finalApiKey = apiKey;
        if (!finalApiKey || finalApiKey === 'YOUR_CEREBRAS_API_KEY_HERE') {
            let entered = null;
            try {
                entered = localStorage.getItem('stellarAI_cerebras_api_key');
            } catch (e) {
                entered = null;
            }

            if (!entered) {
                try {
                    entered = (typeof window !== 'undefined' && typeof window.prompt === 'function')
                        ? window.prompt('Enter Cerebras API key')
                        : null;
                } catch (e) {
                    entered = null;
                }

                if (entered && typeof entered === 'string') {
                    entered = entered.trim();
                }

                if (entered) {
                    try {
                        localStorage.setItem('stellarAI_cerebras_api_key', entered);
                    } catch (e) {
                        // ignore
                    }
                }
            }

            if (entered) {
                finalApiKey = entered;
                this.cerebrasApiKey = entered;
            }
        }

        if (!finalApiKey || finalApiKey === 'YOUR_CEREBRAS_API_KEY_HERE') {
            if (lastBackendError) {
                throw new Error(`Cerebras backend unavailable and API key not configured. Backend error: ${lastBackendError.message}`);
            }
            throw new Error('Cerebras API key not configured. Set window.CEREBRAS_API_KEY or enable the backend proxy.');
        }

        const response = await fetch(this.cerebrasEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${finalApiKey}`
            },
            body: JSON.stringify({
                model: this.cerebrasModel,
                messages,
                temperature: 0.7,
                max_tokens: 150
            })
        });

        if (!response.ok) {
            let errorText = '';
            try {
                errorText = await response.text();
            } catch (e) {
                // ignore
            }
            throw new Error(`Cerebras API error (${response.status}): ${errorText || response.statusText}`);
        }

        const data = await response.json();
        const content = data && data.choices && data.choices[0] && data.choices[0].message
            ? data.choices[0].message.content
            : null;

        if (!content) {
            throw new Error('Empty response from Cerebras API');
        }

        return content;
    }

    async respond(reply) {
        this.chatHistory.push({ role: "assistant", content: reply });
        this.appendMessage("hal", reply);
        if (window.voiceBridge) {
            window.voiceBridge.speak(reply);
        }
    }

    checkCommands(text) {
        // An explicit demo command, not a mention in an ordinary question.
        const target = this.navigationCommand(text);
        if (!target) return null;

        const result = this.resolvePlanet(target[1] || "");
        if (!result.planet) return this.catalogueMiss(result);

        const planet = result.planet;
        this.executeWarp(planet);
        return `Simulated warp to saved Kepler entry: ${planet.kepler_name || planet.kepoi_name}. ${this.archiveClassification(planet.status)}`;
    }

    resolvePlanet(name) {
        // A final question mark or full stop is prose; the dot in a KOI is not.
        const target = name.trim().replace(/[.,!?]+$/, "").trim();
        const lower = target.toLowerCase();
        if (!/[a-z0-9]/i.test(lower)) return { target: "", matches: [] };

        const exact = [];
        const partial = [];
        for (const p of this.database?.allPlanets || []) {
            const aliases = [p.kepler_name, p.kepoi_name].filter(Boolean).map(s => s.toLowerCase());
            if (aliases.includes(lower)) exact.push(p);
            else if (aliases.some(s => s.includes(lower))) partial.push(p);
        }

        const matches = exact.length ? exact : partial;
        return { target, matches, planet: matches.length === 1 ? matches[0] : null };
    }

    catalogueMiss({ target, matches }) {
        if (!target) return "Enter a Kepler name or KOI, for example K00571.05.";
        if (this.catalogueState !== 'ready') return this.catalogueState === 'loading'
            ? 'The saved Kepler sample is still loading. Try the command again when it is ready.'
            : 'The saved Kepler sample is unavailable, so I cannot check that identifier.';
        if (!matches.length) return `No matching entry for "${target}" in the saved Kepler sample.`;

        const names = matches.slice(0, 3).map(p => p.kepler_name || p.kepoi_name);
        const more = matches.length > names.length ? ` (and ${matches.length - names.length} more)` : "";
        return `Which entry? ${names.join(", ")}${more}. Enter its full name or KOI.`;
    }

    retrieveContext(planet) {
        if (!planet) return null;
        return `Planet: ${planet.kepler_name || planet.kepoi_name}\n` +
            `Status: ${planet.status}\n` +
            `Radius: ${planet.radius || planet.koi_prad || "Unknown"} Earth Radii\n` +
            `Mass: ${planet.mass || "Unknown"} Earth Masses\n` +
            `Temp: ${planet.temp || planet.koi_teq || "Unknown"} K\n` +
            `Distance: ${planet.distance || "Unknown"} light years\n`;
    }

    archiveClassification(archived) {
        const known = ['Confirmed Planet', 'CANDIDATE', 'FALSE POSITIVE'].includes(archived);
        return `Archived classification: ${known ? archived : 'not recorded in this sample'}. This classification does not establish habitability.`;
    }

    executeWarp(planet) {
        this.log(`> EXEC: WARP TO ${planet.kepid}`);
        const channel = new BroadcastChannel('ship_commands');
        channel.postMessage({ command: 'warp', target: planet });
        this.log("> SIGNAL SENT TO NAVIGATION");
    }

    mockResponse(text, context) {
        if (context) {
            const [entry, classification] = context.trim().split('\n');
            const object = entry?.slice('Planet: '.length).trim() || 'Name not in snapshot';
            const archived = classification?.slice('Status: '.length).trim();
            return `Saved Kepler entry: ${object}. ${this.archiveClassification(archived)}`;
        }
        const t = text.toLowerCase();
        if (t.includes("hello")) return "Greetings. I am HAL 9000.";
        if (t.includes("open the pod bay doors")) return "I'm sorry, Dave. I'm afraid I can't do that.";
        if (t.includes("mission")) return "This mission is too important for me to allow you to jeopardize it.";
        return "I am unable to provide a specific answer to that inquiry at this time.";
    }

    updateStatus(text, isFinal = false) {
        if (this.ui.modelStatus) {
            this.ui.modelStatus.style.display = isFinal ? 'none' : 'block';
            this.ui.modelStatus.textContent = text;
        }
        if (isFinal && this.ui.status) {
            this.ui.status.textContent = "ONLINE // NEURAL LINK ESTABLISHED";
            this.ui.status.style.color = "#44ff44";
        }
    }

    log(message) {
        console.log(`[HAL] ${message}`);
        if (this.ui.log) {
            const entry = document.createElement('div');
            entry.textContent = `> ${message}`;
            entry.style.marginTop = '4px';
            this.ui.log.appendChild(entry);
            this.ui.log.scrollTop = this.ui.log.scrollHeight;
        }
    }

    appendMessage(role, text) {
        if (!this.ui.chat) return;

        const entry = document.createElement('div');
        entry.className = `message chat-entry ${role}`;
        entry.style.margin = '10px 0';
        entry.style.padding = '8px 12px';
        entry.style.borderRadius = '4px';

        const label = document.createElement('span');
        label.style.opacity = '0.68';
        label.style.fontSize = '0.8em';
        label.textContent = role === 'user' ? 'USER: ' : role === 'hal' ? 'HAL: ' : 'SYSTEM: ';
        const content = document.createTextNode(String(text ?? ''));

        if (role === 'user') {
            entry.style.background = 'rgba(255, 255, 255, 0.1)';
            entry.style.textAlign = 'right';
            entry.style.color = '#fff';
            entry.append(label, content);
        } else if (role === 'hal') {
            entry.style.background = 'rgba(255, 50, 50, 0.1)';
            entry.style.borderLeft = '2px solid #ff3333';
            entry.style.color = '#ffaaaa';
            entry.append(label, content);
        } else {
            // System
            entry.style.color = '#ffff00';
            entry.style.fontFamily = 'monospace';
            entry.textContent = `>> ${text}`;
        }

        this.ui.chat.appendChild(entry);
        this.ui.chat.scrollTop = this.ui.chat.scrollHeight;
    }
}

// Start
document.addEventListener('DOMContentLoaded', () => {
    window.hal = new HALComputer();
});
