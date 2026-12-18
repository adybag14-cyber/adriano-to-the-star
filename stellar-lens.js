/**
 * The Orrery — an illustrative, opt-in-by-capability lens, not an observed sky.
 * The HTML image is always the source of truth. One texture, one triangle, no
 * offscreen targets; pause, context loss and unsupported systems use the image.
 */
(() => {
  'use strict';

  const stage = document.querySelector('.hero-stage[data-lens]');
  if (!stage) return;

  const plate = stage.querySelector('.planet-texture');
  const canvas = stage.querySelector('.orbital-lens');
  const controls = stage.querySelector('.scene-buttons');
  const caption = stage.querySelector('.stage-caption strong');
  const captionDetail = stage.querySelector('.stage-caption span');
  const defaultCaptionDetail = captionDetail?.textContent ?? '';
  const defaultPlateVisibility = plate.style.visibility;
  let startupRecoveryUsed = false;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const economy = navigator.connection?.saveData || navigator.deviceMemory <= 2;
  const slides = [
    { name: 'First light', image: 'first-light', effect: 3 },
    { name: 'Kepler-452 b', image: 'rings', effect: 0 },
    { name: 'A spiral galaxy', image: 'andromeda', effect: 1 },
    { name: 'Orbital approach', image: 'landfall', effect: 2 },
  ];

  const vertex = `#version 300 es
    out vec2 uv;
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      uv = vec2(p.x, 1.0 - p.y);
      gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    in vec2 uv;
    out vec4 colour;
    uniform sampler2D image;
    uniform vec2 look;
    uniform vec4 crop;
    uniform float clockTime;
    uniform int scene;

    // Hash & linearly interpolated, C1-continuous noise for the drifting layers.
    float hash(vec2 p) {
      vec3 q = fract(p.xyx * vec3(.11369, .13787, .09987));
      q += dot(q, q.yzx + 19.19);
      return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
      vec2 id = floor(p), u = fract(p);
      u = u*u*(3. - 2.*u);
      return mix(mix(hash(id), hash(id+vec2(1,0)), u.x),
                 mix(hash(id+vec2(0,1)), hash(id+vec2(1,1)), u.x), u.y);
    }
    float fog(vec2 p) {
      mat2 drift = mat2(1.72,1.17,-1.17,1.72);
      float n = noise(p);
      p = drift * p + vec2(7.,2.);
      return .58*n + .28*noise(p) + .14*noise(drift*p);
    }
    float dust(vec2 p, float t) {
      vec2 cell = floor(p);
      float seed = hash(cell);
      vec2 point = fract(p) - .15 - .70*vec2(seed, hash(cell.yx+5.));
      float pulse = .5+.5*cos(t*(.6+seed)+43.7*seed);
      return (1.-smoothstep(.005,.051, length(point))) * pulse*pulse * step(.55,seed);
    }
    // Colour dispersion of a point source, modelled in plate space.
    vec3 corona(vec2 p, float t) {
      float r = max(length(p), .001);
      float theta = atan(p.y, p.x+.00001);
      float spokes = pow(.5+.5*cos(theta*14.+sin(theta*7.+t*.4)), 6.);
      float scatter = exp(-r*13.)*(.4+.6*spokes);
      float streak = exp(-abs(p.y)*340.-abs(p.x)*4.);
      return vec3(1.,.52,.24)*(.28*scatter + .24*streak)*(.82+.18*sin(t));
    }
    void main() {
      float t = clockTime;
      // 3:2 plates. Keep optical effects registered even when object-fit crops them.
      vec2 tc = crop.zw + uv * crop.xy;
      tc = mix(tc, vec2(.5), .019) + look * vec2(.005,.006);
      vec2 p = tc * vec2(1.5,1.);
      vec2 flow = vec2(0.);
      vec3 light = vec3(0.);
      vec3 tint = vec3(1.);
      float sky = 1.;
      if (scene == 0) {
        vec2 local = p - vec2(1.305,.794);
        float limb = length(local) - .725;
        float band = p.y + .346*p.x - .939;
        float belt = 1.-smoothstep(.057,.095,abs(band));
        float air = (1.-smoothstep(-.08,-.01,limb))*(1.-belt);
        sky = smoothstep(0.,.02,limb);
        // Cloud currents move tangentially, never across the limb or the rings.
        if (air > 0.) {
          float n = fog(local * 14. + vec2(t*.035, -t*.018));
          vec2 tangent = vec2(-local.y, local.x);
          flow += tangent * (sin(t*.25+n*5.)*.0038 + (n-.5)*.003)*air;
          tint += vec3(.15,.09,.055)*(n-.45)*air;
        }
        // Suspended ice flecks travel along the plane of the rings.
        vec2 ice = vec2(p.x+t*.007,band)*vec2(55.,91.);
        light += vec3(.72,.83,1.)*dust(ice,t*2.)*belt*.81;
        float breath = .72+.28*sin(t*.5+local.x*11.);
        light += vec3(.16,.34,.66)*exp(-abs(limb)*90.)*.32*breath*(1.-belt);
        light += corona(p-vec2(.815,.264),t);
      } else if (scene == 1) {
        vec2 local = p-vec2(.955,.47);
        float lane = local.y + local.x*.326;
        float body = exp(-abs(lane)*11.);
        float pressure = fog(vec2(local.x*6.-t*.026, lane*24.+sin(t*.14)*.21));
        flow += vec2(-lane,local.x*.36)*body*(pressure-.5)*.024;
        tint += body*(pressure-.42)*vec3(.49,.27,.52);
        light += corona(local,t*.53)*.39;
        light += vec3(.69,.81,1.)*dust(vec2(local.x, lane)*58.+vec2(t*.11,0.),t)*body;
      } else if (scene == 3) {
        // Register this thin auroral layer to the illustrated limb; don't
        // displace the poster, smear its edge or add a render pass.
        vec2 local = p - vec2(1.469,.990);
        float limb = length(local) - .942;
        float band = exp(-abs(limb)*126.) *
          smoothstep(.49,.62,p.x) * (1.-smoothstep(1.17,1.34,p.x));
        float veil = noise(vec2(p.x*16.-t*.064,p.y*19.+t*.052));
        light += vec3(.22,.69,.60)*band*(.018+.032*veil);
        sky = smoothstep(-.003,.022,limb);
      } else {
        float horizon = .703 + .057*(p.x-.8);
        sky = 1.-smoothstep(.52,.7,p.y);
        // A little thermal refraction over the imaginary valley, and the
        // moving specular glint of a probe. No fabricated telemetry.
        if (p.y > .52) {
          float haze = exp(-abs(p.y-horizon)*24.);
          float n = fog(vec2(p.x*9.-t*.08,p.y*33.+t*.06));
          flow.y += .002*(n-.45)*haze;
          light += vec3(1.,.44,.21)*haze*n*.21;
        }
        vec2 glint = p-vec2(.955,.47);
        light += corona(glint,t)*pow(.5+.5*sin(t*.84),6.);
        flow += look*.004*sky;
      }
      light += vec3(.72,.81,1.)*.39*dust((p-look*.01)*37.+vec2(t*.03,-t*.02),t)*sky;
      vec3 base = texture(image, tc + flow).rgb;
      colour = vec4(base*tint+light,1.);
    }`;

  function createLens() {
    const gl = canvas.getContext('webgl2', {
      powerPreference: 'low-power', antialias: false, alpha: false, depth: false, stencil: false,
    });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        gl.deleteProgram(program);
        throw new Error(message || 'Shader compilation failed.');
      }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(message || 'Lens link failed.');
    }
    gl.useProgram(program);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    }
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    }
    const uniform = name => gl.getUniformLocation(program, name);
    const clockTime = uniform('clockTime');
    const look = uniform('look');
    const crop = uniform('crop');
    const scene = uniform('scene');
    gl.uniform1i(uniform('image'), 0);
    return {
      upload() {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate);
        gl.uniform1i(scene, slides[current].effect);
        if (gl.getError() !== gl.NO_ERROR) throw new Error('Plate upload failed.');
      },
      resize() {
        const { width, height } = plate.getBoundingClientRect();
        if (!width || !height || !plate.naturalWidth || !plate.naturalHeight) return;
        const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(pixelBudget / (width * height)));
        const w = Math.max(1, Math.floor(width * scale));
        const h = Math.max(1, Math.floor(height * scale));
        if (w !== canvas.width) canvas.width = w;
        if (h !== canvas.height) canvas.height = h;
        gl.viewport(0, 0, canvas.width, canvas.height);
        const ratio = (width / height) / (plate.naturalWidth / plate.naturalHeight);
        const dx = Math.min(1, ratio);
        const dy = Math.min(1, 1 / ratio);
        const [ax, ay] = getComputedStyle(plate).objectPosition.split(' ').map(parseFloat);
        gl.uniform4f(crop, dx, dy, (1 - dx) * ax / 100, (1 - dy) * ay / 100);
      },
      draw(time, x, y) {
        gl.uniform1f(clockTime, time);
        gl.uniform2f(look, x, y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  let current = 0;
  let requested = 0;
  let generation = 0;
  let lens;
  let broken = false;
  let inView = false;
  let suspended = false;
  let frame = 0;
  let last = 0;
  let time = 0;
  let x = 0, y = 0, tx = 0, ty = 0;
  let dirty = true;
  let pixelBudget = 1700000;
  let slowFrames = 0;

  function pause() {
    cancelAnimationFrame(frame);
    frame = last = slowFrames = 0;
    canvas.hidden = true;
    stage.dataset.lens = 'poster';
  }

  function draw(now) {
    // 24 frames/s upper bound. No measured sky or data tool shares this program.
    if (!last || now - last >= 1000 / 24 - .5) {
      // Allow a transient stall after decode or scrolling. If repeated frames
      // miss the budget, reduce only the effect buffer; never scale DOM text.
      if (pixelBudget > 360000 && last) {
        slowFrames = now - last > 85 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
        if (slowFrames >= 12) {
          pixelBudget = Math.max(360000, Math.floor(canvas.width * canvas.height * .54));
          slowFrames = 0;
          lens.resize();
        }
      }
      time += last ? Math.min(80, now - last) / 1000 : 0;
      last = now;
      x += (tx - x) * .11;
      y += (ty - y) * .11;
      lens.draw(time, x, y);
      if (canvas.hidden) {
        canvas.hidden = false;
        stage.dataset.lens = 'webgl2';
      }
    }
    frame = requestAnimationFrame(draw);
  }

  function reconcile() {
    if (suspended || broken || economy || !inView || document.hidden || motion.matches ||
        document.body.classList.contains('ita-atlas-open') ||
        document.documentElement.dataset.motionPaused === 'true' || !plate.complete || !plate.naturalWidth) {
      pause();
      return;
    }
    try {
      if (!lens) lens = createLens();
      if (!lens) {
        broken = true;
        return;
      }
      if (dirty) {
        lens.upload();
        lens.resize();
        dirty = false;
      }
      if (!frame) frame = requestAnimationFrame(draw);
    } catch (error) {
      broken = true;
      pause();
      console.warn('[Orrery] Showing the still illustration.', error);
    }
  }

  function showDecodedPlate(img, index, animate) {
    const next = slides[index];
    pause();
    current = requested = index;
    dirty = true;
    plate.src = img.src;
    plate.style.visibility = defaultPlateVisibility;
    caption.textContent = next.name;
    if (captionDetail) captionDetail.textContent = defaultCaptionDetail;
    stage.dataset.view = next.image;
    stage.style.setProperty('--view', String(current));
    stage.removeAttribute('data-error');
    if (animate && !motion.matches && document.documentElement.dataset.motionPaused !== 'true') {
      plate.parentElement.animate?.([{opacity: .42}, {opacity: 1}], {duration: 520, easing: 'ease-out'});
    }
    reconcile();
  }

  async function decodePlate(index) {
    const img = new Image();
    img.src = 'images/stellar/' + slides[index].image + '.webp';
    await img.decode();
    return img;
  }

  function noIllustration() {
    stage.dataset.error = 'true';
    plate.style.visibility = 'hidden';
    caption.textContent = 'Illustration unavailable';
    if (captionDetail) captionDetail.textContent = 'Choose another view.';
  }

  async function recoverInitialPlate() {
    if (startupRecoveryUsed || generation !== 0 || current !== 0 || !plate.complete || plate.naturalWidth) return;
    startupRecoveryUsed = true;
    const token = ++generation;
    // A manual choice still starts from the last requested plate, not this silent fallback.
    plate.style.visibility = 'hidden';
    if (captionDetail) captionDetail.textContent = 'First light unavailable. Loading an alternate view…';
    try {
      const img = await decodePlate(1);
      if (token !== generation) return;
      showDecodedPlate(img, 1, false);
    } catch {
      if (token === generation) noIllustration();
    }
  }

  async function move(step) {
    const token = ++generation;
    const index = requested = (requested + step + slides.length) % slides.length;
    try {
      const img = await decodePlate(index);
      if (token !== generation) return;
      showDecodedPlate(img, index, true);
    } catch {
      if (token !== generation) return;
      requested = current;
      if (plate.complete && !plate.naturalWidth) noIllustration();
      else {
        stage.dataset.error = 'true';
        caption.textContent = slides[current].name + ' · Other view unavailable';
      }
    }
  }

  controls.hidden = false;
  controls.addEventListener('click', event => {
    const step = event.target.closest('button[data-scene-step]')?.dataset.sceneStep;
    if (step) move(Number(step));
  });
  controls.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1);
  });
  stage.addEventListener('pointermove', event => {
    if (!frame || event.pointerType === 'touch') return;
    tx = 2 * event.clientX / innerWidth - 1;
    ty = 2 * event.clientY / innerHeight - 1;
  }, {passive:true});
  stage.addEventListener('pointerleave', () => { tx = ty = 0; });

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    broken = true;
    lens = null;
    pause();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    broken = false;
    dirty = true;
    reconcile();
  });
  addEventListener('pagehide', () => { suspended = true; pause(); });
  addEventListener('pageshow', () => { suspended = false; reconcile(); });
  addEventListener('ita:motion-preference', reconcile);
  addEventListener('ita:atlas-visibility', reconcile);
  motion.addEventListener?.('change', reconcile);
  document.addEventListener('visibilitychange', reconcile);
  plate.addEventListener('load', () => { dirty = true; reconcile(); });
  plate.addEventListener('error', recoverInitialPlate);
  recoverInitialPlate();
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => lens?.resize()).observe(plate);
  } else {
    addEventListener('resize', () => lens?.resize());
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      reconcile();
    }).observe(stage);
  }
})();
