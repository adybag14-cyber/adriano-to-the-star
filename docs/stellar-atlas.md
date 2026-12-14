# Stellar Atlas · visual review

**Work in progress.** This isolated branch is for review, not a release or a
production deployment.

The homepage is an illustrated invitation to the catalogue. The catalogue is
a research tool. Those are different jobs. This branch changes the presentation
of the generated Pages site without changing the science snapshots.

## Where the art ends

- The three manually selected views on the homepage are **artist's concepts**.
  In particular, the rings, cloud patterns, moons and night lights on the
  Kepler-452 b illustration are invented. They do not describe observations of
  that planet. The diagram of a journey from Sol to TRAPPIST-1 e is not to
  scale, nor is it a trajectory calculation.
- The interactive crossing is a **teaching model** unrelated to any actual
  object. It computes a projected central transit, not an observation or a
  fitted light curve. Each stellar annulus has the area-averaged intensity of
  a linear limb-darkening law with coefficient 0.6. The obscured area is the
  difference of the planet's circle intersections with the two annulus
  boundaries. The total unobscured flux is π(1−u/3) in normalized units.
  The illustration's spots and prominences are not inputs to the model.
- The art plates are original, AI-generated illustrations, exported as local
  WebP files in `images/stellar/`. They are not telescope photographs. Outfit
  and Cormorant Garamond are local Latin font subsets, with their SIL Open Font
  License texts in `fonts/`. There is no font service or new remote art API.
- `stellar-lens.js` only instantiates a canvas on the home hero. A WebGL2
  full-screen triangle samples the same image as the HTML poster. Coordinates
  follow the poster's cover crop. A moving noise field runs tangent to the
  atmosphere and is masked away from the ring plane; that plane has a separate
  pass in the same fragment program for ice glints. The galaxy uses sheared
  dust lanes. The valley uses a horizon-weighted refraction field. The
  renderer is optical illustration, **not** a physical simulation.
- A per-frame area ceiling of 1.7 million pixels, a 1.5 DPR cap and a 24 Hz
  update ceiling constrain the effect. It yields to reduced motion, the site's
  pause control, an open Systems Atlas, a hidden tab or a hero outside the
  viewport. Browsers with data saving on, little reported device memory or no
  WebGL2 use the still. The image is present before JS runs. If an optional
  view will not decode, the current one remains usable.
- Education still owns its sky. It must never receive an ornamental sky,
  substitute observer, generated sky points or a lens. Its controls can open
  before the renderer is ready; the closed mobile panel cannot steal focus.
  The software globe measures a safe area between the panels, not a fixed
  window centre. This reframes the planet image, never a catalogue position.
  In the database, an
  indexed record is **not** necessarily a confirmed planet. Discovery facility
  and catalogue source remain separate filters. The tracker ruler reads the
  rounded light-year figures already published in the accessible table; it
  does not infer values from the 3D view.
- Interactive Star Maps still uses its small, approximate teaching frame.
  The plotted buttons, sources and CPU geometry do not depend on GL.
  The illustrated field is off by default and cannot change selections,
  coordinate planes, route lines, data or distance labels. If requested,
  it runs as a bounded decorative layer; without WebGL, the same option
  uses a deterministic canvas. It is neither Gaia data nor sky photography.
- The nearby-star tracker uses its **own** dated teaching snapshot (257
  systems: Sol, 12 landmarks and 244 host stars with 410 attached planets).
  The 30 NASA mission cards are a separate feed in the same file. Filters
  count matching records, not stars currently in a camera's field of view.
  The plot has no synthetic background stars. Its marks convey categories,
  not apparent magnitude. Rings lie in the equatorial plane at intervals
  of 5 pc. Right ascension and declination do not locate Sol at its origin.
- Perspective WebGL and orthographic canvas views use the same heliocentric
  axes and snapshot. The fallback projects onto the right and up vectors of
  the camera, preserving depth for ordering but not using it to change scale.
  Losing GL keeps the current direction, selector, filters and keyboard
  focus. Without either canvas the source-linked static table remains.
- A **display option**, enabled initially to match the teaching scene, uses
  the generator's existing +Z shifts for Alpha Centauri B (+0.040 pc), Sirius B
  (+0.045 pc) and Luyten 726-8 B (+0.035 pc). They are not measured binary
  separations. Disable the option to use the Cartesian vector computed from
  the recorded distance and sky angles. No catalogue record is mutated.
  The numeric detail uses the unshifted vector in both modes. Close points
  can overlap; the table presents the components independently.
- The analytics page reads a separate, historical Kepler snapshot. In this
  snapshot there are 9,564 rows: 2,746 labelled confirmed, 1,979 candidates and
  4,839 false positives. 1,510 scores are absent and 3,482 are exactly zero.
  An absent score is not a low score. The five bins are lower-inclusive and
  upper-exclusive except for the last, which includes 1. Only the 8,054 valid
  numerical scores enter those bins. The table reports the exclusions.
- The XR sky and ridges are **illustrative studies**, not a star chart of
  measured positions or a reconstruction of a known planet. The ordinary
  previews work in 2D without WebGL. Testing support is separate from entering
  a headset session. The latter requires an explicit action; the preview and
  controls remain available after a refusal or a failure. The local Pages
  build copies its renderer from the locked version of Three.js along with
  the licence. There is no third-party module CDN at runtime. The actual
  terrain scene layers low-frequency sediment, veins, bounded microtexture,
  skimming light and aerial perspective in its fragment program. Inset rings
  and markers are a model observation platform, not geology or a real
  landing site.
- Five Signal Studies share `experimental/connected-cosmos/signal-deck.css`.
  On the radio, the loop and trace show the **same** 100 dimensionless
  samples, not a spectrum or a physical radio feed. The simulated mesh is
  a same-origin browser demonstration. Its SVG shows up to eight real
  neighbouring tabs; the adjacent list is complete. Counts distinguish
  packets offered to the channel from packets actually received. World
  names and temperatures in demo packets are fictional.
- The serial terminal starts disconnected. Its two fixed-scale plots and
  accessible history use only the locally simulated numbers; no device
  reading is interpreted or plotted. The log editor uses the browser-draft
  fallback only when file pickers aren't supported. A file being edited
  isn't silently copied into the local-storage draft slot. A failed open
  or save-as does not change the destination of the next save.
- The ship console keeps the existing deterministic demo and provider
  controls. The diagram is a status icon, not hardware diagnostics. Voice
  input may use an external recognition service. Test the demo with fresh
  contexts and blocked external requests, not a saved user session. No
  recording, provider activation or file/device permissions are needed.

## Architecture

The Mission Commons rail links Members, Groups, Forum and Followers. Its
engraving shows routes, not stars. The static site's group content and profile
storage are browser-local; the forum is a static index and Followers has no
public feed. This rail does not open a service, request permissions or send
messages. On Followers, the profile link leads to the Members form instead
of pointing at a dialog that is not present on that route.

The unit of review is the generated site, not a source file opened directly.
`scripts/prepare-production-pages.mjs` gives each eligible document one route
identity and one visual family. The source homepage remains directly readable.
The output inventory at this revision is:

| Surface | Count | Treatment |
|---|---:|---|
| Home | 1 | Shared navigation + custom landing scene |
| Editorial, social, catalogue, project and dashboard pages | 35 | Shared navigation + route-aware folios |
| Standalone tools and special portals | 10 | Local controls, tool-specific hierarchy |
| Experimental renderer labs | 11 | Shared lab chrome; individual renderers retained |
| Redirects | 6 | No theme, destination unchanged |
| Generated data plot | 1 | No art or layout transformation |

Total: **64 HTML files**, of which **57** have the new theme. This is not a
count of indexable URLs or of catalogue objects.

- `stellar-atlas.css`: type, focus, contrast, Systems Atlas and instrument
  berths. The same audio, pause, language and theme controls are reused.
- `site-header.css`, `site-header.js` and `scripts/shared-site-header.mjs`:
  masthead on the 36 eligible documents. At narrow widths, navigation uses a
  native disclosure. Keyboard focus returns to its summary after the Systems
  Atlas closes. The search box supports subject aliases and accent-insensitive
  filtering. Use the arrow keys, Enter on a result, Tab or Escape. Seven
  standalone pages share a compact utility rail instead of floating panels;
  the planet viewer keeps a bottom-edge dock outside its evidence panel.
- `stellar-home.css`, `stellar-lens.js` and `landing-experience.js`: opening,
  route index, landscape, manifesto and closing scene.
- `stellar-transit.js`, `stellar-transit-model.js`, `stellar-photosphere.js`:
  a keyboard-operable transit ruler, geometric light curve and an optional,
  one-shot procedural portrait. It paints to an ordinary bitmap and releases
  the WebGL context. No rendering loop is needed during interaction. The
  underlying model, chart and range control also work without WebGL.
- `stellar-pages.css`, `stellar-pages.js`: deep routes. English editorial
  emphasis wraps existing text only when a known phrase boundary matches.
  Translations still own the actual strings. The offline page also has a
  self-contained fallback for a missing stylesheet.
- `stellar-workspace.css`: responsive calendars, private workspaces, local
  storage, directories and controls. See `scripts/stellar-workspaces.mjs`
  for the opt-in list. The generated pages with an editorial masthead use
  one motion-aware sky instead of layering an independent particle engine.
- `stellar-instruments.css`, `tracker-distance-scale.js`, `stellar-labs.css`:
  specialised tools and renderers. Avoid adding global effects to WebGL,
  chart or data layers. On mobile, the education texture worker fits the
  surface between the measured caption and evidence panel. If Pioneer
  cannot initialise 3D, use its alternate links or retry. The fallback
  artwork is not a running simulation.
- The Education sky keeps the UTC date and magnitude cut readable together
  on narrow screens. Bright-star names may sit to the left of their dot at
  an edge, or be omitted if they cannot fit without overlap. The catalogue
  points, camera, time and magnitude filter are unchanged. Tracker names
  its dated archive snapshot rather than advertising a live discovery feed.
- `stellar-labs.js` lets a visitor temporarily clear the panels on the
  full-screen renderer labs, then restore them via the button or Escape.
  `experimental/holographic-xr/` keeps the 2D study, optional renderer and
  session controls separate. A shader test on a flat canvas cannot verify
  binocular rendering, headset input or physical tracking.
- The two Forge labs have their own software materials. Planetary Forge
  builds a seeded spherical surface, relief mask and optional cloud map in
  an off-main-thread painter. The projection worker receives these maps as
  bitmaps. It does not have to rebuild a texture when you pause. The compact
  fallback is retained for browsers without module workers. Fluid Nebula
  colours the actual advected 2D field; its star field does not supply density,
  velocities or measurements. CPU and GPU grid sizes are labelled separately.
  Neither study is an observation or a scientific reconstruction.
- `scripts/stellar-plates.mjs` produces five decorative line engravings
  for the tool headers. They have no runtime, inputs or coordinates from
  the catalogue. The astrometry engraving is a wireframe icon, not a plot.
- The arrival poster loads immediately. Six decorative surfaces further
  down the homepage request their existing illustrations as they approach
  view or receive keyboard focus. Without JavaScript or an intersection
  observer the same static art is available. Data, links, motion settings
  and the explicit illustration controls do not wait on these plates.
- The Field Relay links ordinary shared pages to nearby parts of the site.
  Its etched signal is decorative. The card descriptions separate source
  records from modelled views, the footer and policy links stay where they
  were, and the Relay needs no script, font or image request of its own.
  Standalone tools, redirect routes and full-screen studies are excluded.
- The Members page uses a single visible profile dialog at a time. Moving
  between sign-in and setup preserves the original keyboard return point;
  Escape or the named close button closes the form. This changes navigation
  and labeling, not browser-local account storage or authentication.

## Local review, not a deployment

Work from an isolated feature checkout. Use the repository's locked packages
and normal Pages build with `REFRESH_PUBLIC_DATA=false`; no deployment key
or production service should be required. The build replaces **generated**
`public/` output, so don't keep unrelated work there.

```powershell
npm ci --ignore-scripts --no-audit --no-fund
$env:REFRESH_PUBLIC_DATA = 'false'
.\build-pages.ps1
node scripts/audit-stellar-atlas.mjs
node --test tests/observatory/stellar-transit.test.mjs tests/observatory/stellar-catalogue.test.mjs tests/observatory/stellar-illustrations.test.mjs tests/observatory/stellar-projection.test.mjs
node scripts/serve-stellar-atlas.mjs
```

The last command prints a loopback URL with a free port. It serves **only**
the generated site. It accepts GET/HEAD, does not proxy APIs, blocks outbound
resource loads with a local preview policy and does not install a service
worker. Use Ctrl+C in that terminal to stop it. Normal external links still
lead to their stated destinations. Live account state, third-party sign-in,
PWA installation and remote publishing are intentionally not part of this
preview.

The static audit checks route coverage and exceptions, header and control
counts, stylesheet paths, science-page isolation and the compressed art
budget. Browser contracts live in the six `tests/e2e/stellar-*.spec.js`
files for the atlas, instruments, shared controls, transits, workspaces and
renderer labs. They require a loopback
`BASE_URL`; also set the Playwright base URL to that origin. Run the existing
site, tracker and observatory regressions against the same local origin.
Inspect successful renders visually too: automatic checks alone cannot
establish legibility over an illustration.
