export const SITE_ORIGIN = 'https://adrianotothestar.com';

// Released tools are discoverable while retaining their full-screen controls.
export const INDEXABLE_LABS = [
  { path: 'experimental/procedural-planets/index.html', title: 'Planetary Forge v5 | Realistic Procedural Worlds', description: 'Create fictional exoplanets with adaptive terrain, reflective oceans, volumetric clouds and optical atmospheric rendering in a browser-based planetary visualization tool.' },
  { path: 'experimental/fluid-nebula/index.html', title: 'Fluid Nebula v5 | Volumetric Gas and Dust', description: 'Explore an interactive pressure-solved fluid field with volumetric emission and dust rendering. This browser study is a synthetic visualization, not an observed nebula.' }
];

// Standalone renderers and zero-duration redirects intentionally do not run the
// shared flight animation. Each owns its full viewport or immediately hands off;
// a second background RAF would add work without becoming visible.
export const FLIGHT_EXEMPT_PAGES = [
  ['analysis/plots/hiv_southern_africa_choropleth.html', 'generated-data-visualization'],
  ['experimental/connected-cosmos/cosmic-radio.html', 'self-contained-browser-lab'],
  ['experimental/connected-cosmos/p2p-network.html', 'self-contained-browser-lab'],
  ['experimental/fluid-nebula/index.html', 'self-contained-browser-lab'],
  ['experimental/holographic-xr/ar-star-chart.html', 'self-contained-browser-lab'],
  ['experimental/holographic-xr/surface-explorer.html', 'self-contained-browser-lab'],
  ['experimental/native-integration/captains-log.html', 'self-contained-browser-lab'],
  ['experimental/native-integration/telemetry.html', 'self-contained-browser-lab'],
  ['experimental/procedural-planets/index.html', 'self-contained-browser-lab'],
  ['experimental/sentient-browser/hal-interface.html', 'self-contained-browser-lab'],
  ['experimental/webgpu-galaxy/galaxy-sim.html', 'self-contained-browser-lab'],
  ['experimental/webgpu-galaxy/nebula-sim.html', 'self-contained-browser-lab'],
  ['service-page/database.html', 'legacy-redirect'],
  ['service-page/events.html', 'legacy-redirect'],
  ['service-page/gta-6-videos.html', 'legacy-redirect'],
  ['service-page/offline.html', 'legacy-redirect'],
  ['service-page/projects.html', 'legacy-redirect']
].map(([path, reason]) => ({ path, reason }));

export const SITE_PAGES = [
  ['index.html', 'Interstellar Travel Agency | Explore Worlds Beyond Earth', 'Explore exoplanets, future routes, interactive star maps, space technology, and research from the Adriano To The Star interstellar travel concept.'],
  ['about.html', 'About the Project | Adriano To The Star', 'A short introduction to the Adriano To The Star space education and browser-experiment project.', { breadcrumbI18n: 'pages.aboutExperience.title' }],
  ['ai-fairness.html', 'AI Fairness for Space Research | Adriano To The Star', 'Learn the difference between the curated Stellar AI demo, optional on-device Bonsai, and browser-local metrics. These readouts do not measure fairness.'],
  ['ai-metrics-dashboard.html', 'AI Model Performance Metrics | Adriano To The Star', 'Review request activity, response timing, completion without error and estimated tokens recorded in this browser tab. Not an evaluation of answer quality.'],
  ['ai-predictions.html', 'AI Predictions for Exoplanet Research | Adriano To The Star', 'Read the proposal for a Kepler discovery model, try an illustrative transit and inspect catalogue evidence.'],
  ['analytics-dashboard.html', 'Space Platform Analytics | Adriano To The Star', 'Explore high-level activity, discovery, engagement, and platform metrics across Adriano To The Star.'],
  ['api.html', 'Developer API | Adriano To The Star', 'Review the Adriano To The Star developer API concept, its exoplanet data capabilities, integration guidance, and current availability.'],
  ['badges.html', 'Badges and Achievements | Adriano To The Star', 'Explore the discovery, learning, and community achievements available to Adriano To The Star members.'],
  ['blog.html', 'Field Notes | Adriano To The Star', 'Read dated excerpts from the Adriano To The Star archive and their original illustrations.'],
  ['book-online.html', 'Mission Session Planner | Adriano To The Star', 'Build a free, browser-local observing itinerary. Save the plan on this browser or download a calendar file. No account, payment or reservation.'],
  ['broadband-checker.html', 'Broadband Signal Atlas | Adriano To The Star', 'Search and compare historical UK broadband provider records and undated offer examples. Not a live price or address availability checker.'],
  ['brotli2-memory-profiler.html', 'Brotli2 Memory Profiler | Adriano To The Star', 'Run a bounded browser experiment on a fixed synthetic pattern and inspect byte counts, round trips and optional memory measurements. Research prototype, not standard Brotli.'],
  ['business-promise.html', 'Business Promise | Adriano To The Star', 'Read the Adriano To The Star commitment to transparent claims, responsible experimentation, practical innovation, and clear customer expectations.'],
  ['dashboard.html', 'Mission Workspace | Adriano To The Star', 'Review the saved worlds, personal claim records and interactions kept in this browser. A local profile is optional.'],
  ['database-analytics.html', 'Exoplanet Database Analytics | Adriano To The Star', 'Explore visual summaries and analytical views of the Adriano To The Star exoplanet database.'],
  ['database.html', 'Exoplanet Database | Adriano To The Star', 'Search NASA and Paris Observatory exoplanet catalogues by institution and discovery facility, with source evidence, separate candidate statuses and measurement uncertainties.'],
  ['education.html', 'Galactic Education | Adriano To The Star', 'Explore Solar System planets and catalogue-based observer skies with cited stellar coordinates, orbital geometry and clearly stated exoplanet evidence limits.', { background: 'catalogue-sky' }],
  ['event-calendar.html', 'Space Events Calendar | Adriano To The Star', 'Browse the saved launch schedule and space news by date. Check the linked source before relying on a launch time.'],
  ['events.html', 'Events | Adriano To The Star', 'Discover astronomy, community, learning, and space-exploration events from Adriano To The Star.'],
  ['exoplanet-pioneer.html', 'Exoplanet Pioneer Colony Simulation | Adriano To The Star', 'Build a research colony on Kepler-186f, manage resources, explore modeled scenarios, and learn through an advanced browser simulation.'],
  ['file-storage.html', 'File Storage | Adriano To The Star', 'Review file-storage tools and availability for Adriano To The Star member content and project data.'],
  ['followers.html', 'Connections Preview | Adriano To The Star', 'Open the browser-local profile tools. This preview does not show public follower lists or counts.'],
  ['forum.html', 'Forum Topic Index | Adriano To The Star', 'Read two astronomy discussion starting points and an example note. This is a static index with a separate link to local group topics.'],
  ['games.html', 'Browser Games Archive | Adriano To The Star', 'Explore the Adriano To The Star browser-games archive, including preserved classics and space-themed experiences.'],
  ['groups.html', 'Groups Notebook | Adriano To The Star', 'Browse group topics and keep notes in this browser’s static Groups notebook. This edition does not publish those notes.'],
  ['gta-6-videos.html', 'GTA VI Video Archive | Adriano To The Star', 'Find Rockstar Games’ official Grand Theft Auto VI videos and trailers, with a short note on this independent archive.'],
  ['hiv-market-analysis.html', 'HIV Market Analysis | Adriano To The Star', 'Review a strategic assessment of HIV epidemiology, institutional procurement, customer focus, and market planning in southern Africa.'],
  ['loyalty.html', 'Local Learning Badges | Adriano To The Star', 'See browser-local learning badges and open your mission workspace. This page does not offer redeemable rewards.'],
  ['marketplace.html', 'Planet Marketplace | Adriano To The Star', 'Explore clearly described experimental exoplanet claims, rentals, collectibles, and space-project crowdfunding concepts.'],
  ['mechgen.html', 'MechGen AI Reaction Design Studio | Adriano To The Star', 'Open an existing MechGen reaction-mechanism viewer for this session. This page does not start a backend or verify service availability.'],
  ['members.html', 'Local Profile | Adriano To The Star', 'Open or create a browser-local profile and use your local workspace. This is not a public member directory or online account.'],
  ['messaging.html', 'Local Draft Desk | Adriano To The Star', 'Organize notes and unsent drafts inside this browser. This local draft desk does not send messages or encrypt drafts.'],
  ['monitor.html', 'Website System Monitor | Adriano To The Star', 'Check this browser\'s local delivery, storage estimates and API exposure without testing remote service health.'],
  ['newsletter.html', 'Local Space Update Planner | Adriano To The Star', 'Choose astronomy topics and save a reading plan in your browser. This is not a mailing-list subscription; no email is sent.'],
  ['offline.html', 'Offline | Adriano To The Star', 'Recovery options for a page that could not load: retry the current address or open the observatory home.', { indexable: false }],
  ['projects.html', 'Advanced Browser Projects | Adriano To The Star', 'Launch tested WebGPU, procedural-graphics, local-AI, WebXR, peer-to-peer, and device-integration experiments from the Adriano To The Star flight lab.'],
  ['privacy.html', 'Privacy Centre | Adriano To The Star', 'Learn what Adriano To The Star processes, which browser-local features store data on your device, how external services are disclosed, and how to exercise your privacy rights.'],
  ['secure-chat.html', 'Encrypted Notebook | Adriano To The Star', 'Write password-encrypted notes in this browser. The encrypted notebook does not send messages, sync entries, or back them up.'],
  ['service-page/galaxy-object-trading.html', 'Galaxy Object Trading | Adriano To The Star', 'Explore the clearly labeled Galaxy Object Trading concept for celestial assets, claims, and marketplace activity.', { parent: ['Marketplace', 'marketplace.html'] }],
  ['shop.html', 'Artwork Downloads | Adriano To The Star', 'Preview and download the original Law of Universe artwork as a free 1612 × 945 PNG. No account or checkout is needed.'],
  ['space-dashboard.html', 'Mission Data Array | Adriano To The Star', 'Browse dated launch, mission and exoplanet snapshots with their sources and fallback status.'],
  ['star-maps.html', 'Interactive Star Maps | Adriano To The Star', 'Explore stars, exoplanet systems, and astronomical context with interactive maps from Adriano To The Star.'],
  ['starsector-login.html', 'Starsector Browser Launcher | Adriano To The Star', 'Continue to the separately hosted StarsectorQuick browser launcher on GitHub Pages. There is no sign-in form on this page.'],
  ['starsector.html', 'Opening Starsector | Adriano To The Star', 'Redirect to the separately hosted Starsector browser experience.', { indexable: false }],
  ['stellar-ai.html', 'Stellar AI Cosmic Assistant | Adriano To The Star', 'Explore the Stellar AI experiment for space-data questions, celestial context, and clearly labeled AI-assisted responses.'],
  ['total-war-2.html', 'Total War: Medieval II - Definitive Edition | Adriano To The Star', 'Explore Total War: Medieval II - Definitive Edition, including the Kingdoms expansion. This archive links to the official Steam listing; it does not host the game.'],
  ['tracker.html', 'Stellar Neighbourhood Tracker | Adriano To The Star', 'Explore a responsive 3D map of nearby stars, confirmed exoplanet hosts, and recent NASA mission discoveries using an authoritative build-time research snapshot.']
].map(([path, title, description, options = {}]) => ({ path, title, description, indexable: true, ...options }));

export function canonicalUrl(page) {
  return page.path === 'index.html' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}/${page.path}`;
}
