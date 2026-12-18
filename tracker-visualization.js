(function initialiseTrackerScene(global) {
  'use strict';

  const SPECTRAL_COLOURS = Object.freeze({ O: 0x9bb0ff, B: 0xaabfff, A: 0xcad7ff, F: 0xf8f7ff, G: 0xfff4d6, K: 0xffd2a1, M: 0xffa06a, D: 0xdce7ff, U: 0xc4b5fd });

  function spectralColour(type) {
    const key = String(type || 'U').trim().charAt(0).toUpperCase();
    return SPECTRAL_COLOURS[key] || SPECTRAL_COLOURS.U;
  }

  // Orthographic fallback. Positions in the snapshot are heliocentric
  // equatorial xyz in parsecs; the GPU maps z to scene up. Use the same
  // right/up camera basis without perspective division, not a reconstruction
  // from catalogue labels, rounded distances or screen coordinates.
  function project(pc, camera) {
    const {xPc:x,yPc:y,zPc:z}=pc;
    const {sy,cy,sp,cp}=camera;
    const radial=cy*x+sy*y;
    return {x:sy*x-cy*y, y:cp*z-sp*radial, depth:cp*radial+sp*z};
  }

  function frame(yaw,pitch) {
    return {sy:Math.sin(yaw),cy:Math.cos(yaw),sp:Math.sin(pitch),cp:Math.cos(pitch)};
  }

  function hasPosition(star) {
    const pc=star.coordinatesPc;
    return pc && [pc.xPc,pc.yPc,pc.zPc].every(Number.isFinite);
  }

  // The source generator separates three binary landmarks along the
  // teaching frame's z axis. Identify only that documented construction:
  // angles and distance must exist, x/y must still match within rounding,
  // and a sub-parsec z shift must really be present. Never mutate records.
  function withoutDisplayOffset(star) {
    if (star.kind!=='landmark' || !hasPosition(star) ||
        ![star.raDeg,star.decDeg,star.distancePc].every(Number.isFinite) || star.distancePc<=0) return star;
    const radians=Math.PI/180, ra=star.raDeg*radians, dec=star.decDeg*radians;
    const planar=star.distancePc*Math.cos(dec);
    const pc={xPc:planar*Math.cos(ra),yPc:planar*Math.sin(ra),zPc:star.distancePc*Math.sin(dec)};
    const shown=star.coordinatesPc, dz=shown.zPc-pc.zPc;
    if (Math.abs(shown.xPc-pc.xPc)>.00001 || Math.abs(shown.yPc-pc.yPc)>.00001 ||
        dz<.001 || dz>=.1) return star;
    return {...star,coordinatesPc:pc};
  }

  // The atlas contains only catalogue systems. Rings, axes and the
  // selection ruler are geometry; brightness and symbols are categorical.
  class AtlasPlate {
    constructor() {
      this.domElement=document.createElement('canvas');
      this.domElement.dataset.projection='orthographic';
      this.context=this.domElement.getContext('2d');
      if (!this.context) throw new Error('A 2D canvas is unavailable');
      this.hits=[];
    }

    readContrastPalette(active) {
      if (!active) { this.contrast=null;return; }
      const css=getComputedStyle(this.domElement);
      this.contrast={ink:css.color,paper:css.backgroundColor};
    }

    resize(width,height) {
      this.width=width;
      this.height=height;
      this.ratio=Math.min(devicePixelRatio || 1,1.8,Math.sqrt(1800000/(width*height)));
      this.domElement.width=Math.max(1,Math.round(width*this.ratio));
      this.domElement.height=Math.max(1,Math.round(height*this.ratio));
    }

    locate(event) {
      const box=this.domElement.getBoundingClientRect();
      const x=event.clientX-box.left, y=event.clientY-box.top;
      let distance=event.pointerType==='touch' ? 18 : 10;
      let chosen;
      // Nearest point in screen space, with nearer depth at a tie.
      for (const point of this.hits) {
        const d=Math.hypot(point.x-x,point.y-y);
        if (d<=distance) { chosen=point.star.id; distance=d; }
      }
      return chosen;
    }

    paint({yaw,pitch,radius,stars,selectedId}) {
      const ctx=this.context;
      const {width:w,height:h,ratio,contrast}=this;
      const camera=frame(yaw,pitch);
      const cx=w*.5, cy=h*.5;
      const extent=stars.reduce((r,star)=>Math.max(r,star.distancePc||0),15);
      const px=Math.min(w,h)*.44/extent*36/radius;
      const screen=pc=>{
        const p=project(pc,camera);
        return {x:cx+p.x*px,y:cy-p.y*px,depth:p.depth};
      };
      const line=(a,b)=>{
        ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
      };
      ctx.setTransform(ratio,0,0,ratio,0,0);
      ctx.clearRect(0,0,w,h);
      ctx.lineWidth=1;
      ctx.strokeStyle=contrast?.ink || 'rgba(126,174,214,.30)';
      if (contrast) ctx.globalAlpha=.49;
      for (const ring of [5,10,15,20,25]) {
        ctx.beginPath();
        ctx.ellipse(cx,cy,ring*px,Math.max(.01,ring*px*Math.abs(camera.sp)),0,0,Math.PI*2);
        ctx.stroke();
      }
      ctx.setLineDash([2,6]);
      ctx.strokeStyle=contrast?.ink || 'rgba(169,195,233,.44)';
      if (contrast) ctx.globalAlpha=.61;
      for (const axis of ['xPc','yPc','zPc']) {
        const a={xPc:0,yPc:0,zPc:0,[axis]:-28};
        line(screen(a),screen({...a,[axis]:28}));
      }
      ctx.setLineDash([]);
      if (contrast) ctx.globalAlpha=1;
      this.hits=stars.map(star=>({star,...screen(star.coordinatesPc)}))
        .filter(p=>p.x>=0 && p.y>=0 && p.x<w && p.y<h).sort((a,b)=>a.depth-b.depth);
      let target;
      for (const p of this.hits) {
        const sol=p.star.id==='sol', host=p.star.kind==='planet-host';
        const r=sol?4.8:host?2.6:2.1;
        if (contrast) {
          // Shape, not brightness or colour, distinguishes the three classes.
          ctx.fillStyle=ctx.strokeStyle=contrast.ink;
          ctx.lineWidth=1.35;
          if (sol) {
            ctx.beginPath(); ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.stroke();
            line({x:p.x-8,y:p.y},{x:p.x+8,y:p.y});
            line({x:p.x,y:p.y-8},{x:p.x,y:p.y+8});
          } else if (host) {
            ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();
          } else {
            ctx.strokeRect(p.x-r,p.y-r,r*2,r*2);
          }
          if (p.star.id===selectedId) target=p;
          continue;
        }
        const ink=sol?'#ff9f6c':host?'#83e9f8':'#efeffb';
        ctx.fillStyle=ink;
        ctx.globalAlpha=.16;
        ctx.beginPath(); ctx.arc(p.x,p.y,r*2,0,Math.PI*2); ctx.fill();
        ctx.globalAlpha=1;
        ctx.beginPath(); ctx.arc(p.x,p.y,r,0,Math.PI*2); ctx.fill();
        if (sol) {
          ctx.strokeStyle=ink;
          line({x:p.x-10,y:p.y},{x:p.x+10,y:p.y});
          line({x:p.x,y:p.y-10},{x:p.x,y:p.y+10});
        }
        if (p.star.id===selectedId) target=p;
      }
      if (target) {
        ctx.strokeStyle=contrast?.ink || '#ffaf8b';
        ctx.lineWidth=1.3;
        ctx.setLineDash([3,4]);
        line({x:cx,y:cy},target);
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(target.x,target.y,9,0,Math.PI*2);
        if (contrast) {
          ctx.strokeStyle=contrast.paper;ctx.lineWidth=3.8;ctx.stroke();
          ctx.strokeStyle=contrast.ink;ctx.lineWidth=1.6;
        }
        ctx.stroke();
        ctx.font='600 12px Outfit, sans-serif';
        const label=target.star.name;
        const tw=Math.min(w-20,ctx.measureText(label).width+16);
        const x=Math.max(10,Math.min(w-tw-10,target.x+16));
        const y=Math.max(30,Math.min(h-26,target.y-16));
        ctx.fillStyle=contrast?.ink || 'rgba(3,7,16,.94)'; ctx.fillRect(x,y-16,tw,23);
        ctx.fillStyle=contrast?.paper || '#fff4ed'; ctx.fillText(label,x+8,y,Math.max(1,tw-16));
      }
      this.pointsOnCanvas=this.hits.length;
    }
  }

  class TrackerScene {
    static withoutDisplayOffset = withoutDisplayOffset;

    constructor(container, stars, options = {}) {
      if (!(container instanceof HTMLElement)) throw new TypeError('A scene container is required');
      this.container = container;
      this.options = options;
      this.stars = [];
      this.starById = new Map();
      this.pointIndexToStar = [];
      this.selectedId = null;
      this.drag = null;
      this.yaw = options.resume?.yaw ?? 0.68;
      this.pitch = options.resume?.pitch ?? 0.34;
      this.radius = options.resume?.radius ?? 36;
      this.running = true;
      this.visible = true;
      this.intersecting = true;
      this.autoRotate = options.autoRotate ?? !matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.lastFrame = performance.now();
      this.frameHandle = 0;
      this.disposables = [];

      // A missing GL context must not unmount the catalogue, source links,
      // tutorial or discovery filters. Keep the same scene and input API.
      this.animate = this.animate.bind(this);
      this.renderer = null;
      if (!options.forcePlate && global.THREE) {
        const canvas = document.createElement('canvas');
        const settings = { antialias:innerWidth>=720, alpha:true, powerPreference:'high-performance' };
        try {
          const context=canvas.getContext('webgl2',settings) || canvas.getContext('webgl',settings);
          if (context) this.renderer=new THREE.WebGLRenderer({...settings,canvas,context});
        } catch { /* The 2D projection does not require a GL driver. */ }
      }
      if (this.renderer) {
        this.target = new THREE.Vector3(0,0,0);
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x030611, 0.0135);
        this.camera = new THREE.PerspectiveCamera(48, 1, 0.05, 180);
        this.renderer.setPixelRatio(Math.min(devicePixelRatio||1, innerWidth<720 ? 1.35 : 1.8));
        this.renderer.setClearColor(0x030611,0);
        this.renderer.outputEncoding=THREE.sRGBEncoding;
        this.world=new THREE.Group();
        this.scene.add(this.world);
        this.createReferenceGeometry();
        this.createSelectionMarker();
        this.canvas=this.renderer.domElement;
        this.canvas.dataset.projection='perspective';
      } else {
        this.plate=new AtlasPlate();
        this.canvas=this.plate.domElement;
      }
      this.canvas.className='tracker-canvas';
      this.canvas.tabIndex=0;
      this.canvas.setAttribute('role','application');
      this.canvas.setAttribute('aria-label',this.plate
        ? 'Interactive orthographic view of the local stellar neighbourhood.'
        : 'Interactive perspective view of the local stellar neighbourhood.');
      this.canvas.setAttribute('aria-describedby','tracker-scene-help');
      container.replaceChildren(this.canvas);
      if (this.plate) {
        this.contrastQuery=matchMedia('(forced-colors: active)');
        this.paletteQuery=matchMedia('(prefers-color-scheme: dark)');
        this.onContrast=()=>{
          this.plate.readContrastPalette(this.contrastQuery.matches);
          this.invalidate();
        };
        this.contrastQuery.addEventListener('change',this.onContrast);
        this.paletteQuery.addEventListener('change',this.onContrast);
        this.onContrast();
      }
      this.resize();
      this.setStars(stars);
      this.bindEvents();
      this.updateCamera();
    }

    track(resource) { this.disposables.push(resource); return resource; }

    createReferenceGeometry() {
      const ringMaterial = this.track(new THREE.LineBasicMaterial({ color: 0x214e68, transparent: true, opacity: 0.42 }));
      for (const radius of [5, 10, 15, 20, 25]) {
        const positions = [];
        for (let index = 0; index <= 128; index += 1) {
          const angle = index / 128 * Math.PI * 2;
          positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
        }
        const geometry = this.track(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        this.world.add(new THREE.Line(geometry, ringMaterial));
      }

      const axes = this.track(new THREE.BufferGeometry());
      axes.setAttribute('position', new THREE.Float32BufferAttribute([
        -28, 0, 0, 28, 0, 0,
        0, -28, 0, 0, 28, 0,
        0, 0, -28, 0, 0, 28
      ], 3));
      const axesMaterial = this.track(new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.16 }));
      this.world.add(new THREE.LineSegments(axes, axesMaterial));

      const equatorial = this.track(new THREE.CircleGeometry(25, 96));
      equatorial.deleteAttribute('normal');
      equatorial.deleteAttribute('uv');
      const equatorialMaterial = this.track(new THREE.MeshBasicMaterial({ color: 0x4c1d95, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false }));
      const disc = new THREE.Mesh(equatorial, equatorialMaterial);
      disc.rotation.x = -Math.PI / 2;
      this.world.add(disc);
    }

    createSelectionMarker() {
      const geometry = this.track(new THREE.RingGeometry(0.28, 0.38, 40));
      const material = this.track(new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false }));
      this.marker = new THREE.Mesh(geometry, material);
      this.marker.visible = false;
      this.marker.renderOrder = 20;
      this.world.add(this.marker);

      const lineGeometry = this.track(new THREE.BufferGeometry());
      lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
      const lineMaterial = this.track(new THREE.LineDashedMaterial({ color: 0x67e8f9, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.65 }));
      this.selectionLine = new THREE.Line(lineGeometry, lineMaterial);
      this.selectionLine.computeLineDistances();
      this.selectionLine.visible = false;
      this.world.add(this.selectionLine);
    }

    setStars(stars) {
      this.stars = Array.isArray(stars) ? stars.filter(hasPosition) : [];
      this.invalidate();
      this.starById = new Map(this.stars.map(star => [star.id, star]));
      this.pointIndexToStar = [...this.stars];
      if (this.plate) {
        if (!this.starById.has(this.selectedId)) this.clearSelection();
        this.options.onDiagnostics?.(this.getDiagnostics());
        return;
      }
      if (this.points) {
        this.world.remove(this.points);
        this.points.geometry.dispose();
        this.points.material.dispose();
      }
      const positions = [];
      const colours = [];
      const sizes = [], kinds=[];
      for (const star of this.stars) {
        const coordinate = star.coordinatesPc;
        // Map equatorial z to Three.js y so north is visually vertical.
        positions.push(coordinate.xPc, coordinate.zPc, coordinate.yPc);
        const colour = new THREE.Color(star.id === 'sol' ? 0xffffff : spectralColour(star.spectralType));
        colours.push(colour.r, colour.g, colour.b);
        sizes.push(star.id === 'sol' ? 14 : star.kind === 'planet-host' ? 9 : 6.5);
        kinds.push(star.id === 'sol' ? 2 : star.kind === 'planet-host' ? 1 : 0);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
      geometry.setAttribute('pointSize', new THREE.Float32BufferAttribute(sizes, 1));
      geometry.setAttribute('markerKind',new THREE.Float32BufferAttribute(kinds,1));
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexColors: true,
        uniforms: { pixelRatio: { value: this.renderer.getPixelRatio() } },
        vertexShader: `
          attribute float pointSize;
          attribute float markerKind;
          varying float vKind;
          varying vec3 vColour;
          uniform float pixelRatio;
          void main() {
            vColour = color;
            vKind = markerKind;
            vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * viewPosition;
            gl_PointSize = pointSize * pixelRatio * (40.0 / max(8.0, -viewPosition.z));
            gl_PointSize = clamp(gl_PointSize, 4.0, 25.0);
          }
        `,
        fragmentShader: `
          varying vec3 vColour;
          varying float vKind;
          void main() {
            vec2 p = (gl_PointCoord-.5)*2.;
            float d = length(p);
            if (d>1.) discard;
            float core = 1.-smoothstep(.08,.47,d);
            float halo = exp(-4.2*d*d);
            float host = step(.5,vKind);
            float sol = step(1.5,vKind);
            float rim = (1.-smoothstep(.05,.21,abs(d-.67)))*host;
            float rays = exp(-min(abs(p.x),abs(p.y))*17.) * (1.-d) * sol;
            vec3 ink = mix(vec3(.92,.95,1.),vec3(.51,.91,.97),host);
            ink = mix(ink,vec3(1.,.62,.42),sol);
            gl_FragColor = vec4(mix(ink,vColour,core*.72),
              clamp(core+.41*halo+.68*rim+1.8*rays,0.,1.));
          }
        `
      });
      this.points = new THREE.Points(geometry, material);
      this.world.add(this.points);
      if (this.selectedId && this.starById.has(this.selectedId)) this.select(this.selectedId, false);
      else this.clearSelection();
      this.options.onDiagnostics?.(this.getDiagnostics());
    }

    select(id, notify = true) {
      const star = this.starById.get(id);
      if (!star) return false;
      this.selectedId = id;
      this.invalidate();
      if (this.plate) {
        if (notify) this.options.onSelect?.(star);
        return true;
      }
      const coordinate = star.coordinatesPc;
      const position = new THREE.Vector3(coordinate.xPc, coordinate.zPc, coordinate.yPc);
      this.marker.position.copy(position);
      this.marker.visible = true;
      this.selectionLine.geometry.attributes.position.setXYZ(1, position.x, position.y, position.z);
      this.selectionLine.geometry.attributes.position.needsUpdate = true;
      this.selectionLine.computeLineDistances();
      this.selectionLine.visible = star.id !== 'sol';
      if (notify) this.options.onSelect?.(star);
      return true;
    }

    clearSelection() {
      this.selectedId = null;
      if (this.marker) this.marker.visible = false;
      if (this.selectionLine) this.selectionLine.visible = false;
    }

    setAutoRotate(value) {
      this.autoRotate = Boolean(value);
      this.invalidate();
      return this.autoRotate;
    }
    reset() { this.yaw = 0.68; this.pitch = 0.34; this.radius = 36; this.target?.set(0, 0, 0); this.updateCamera(); }

    updateCamera() {
      this.invalidate();
      if (this.plate) return;
      const cosPitch = Math.cos(this.pitch);
      this.camera.position.set(
        this.target.x + this.radius * cosPitch * Math.cos(this.yaw),
        this.target.y + this.radius * Math.sin(this.pitch),
        this.target.z + this.radius * cosPitch * Math.sin(this.yaw)
      );
      this.camera.lookAt(this.target);
      if (this.marker?.visible) this.marker.quaternion.copy(this.camera.quaternion);
    }

    bindEvents() {
      const canvas = this.canvas;
      this.onLoss = event => {
        event.preventDefault();
        this.running = false;
        this.options.onLost?.({
          yaw:this.yaw, pitch:this.pitch, radius:this.radius, focused:document.activeElement===canvas
        });
      };
      canvas.addEventListener('webglcontextlost',this.onLoss);
      this.onResize = () => this.resize();
      this.onVisibility = () => {
        this.visible = !document.hidden && this.intersecting;
        if (this.visible) { this.lastFrame=performance.now(); this.invalidate(); }
      };
      const beyondTap = (drag, event) =>
        Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) > 2;
      this.onPointerDown = event => {
        if (!event.isPrimary || event.button !== 0 || this.drag) return;
        canvas.setPointerCapture(event.pointerId);
        this.drag = {
          id: event.pointerId, x: event.clientX, y: event.clientY,
          startX: event.clientX, startY: event.clientY, moved: false
        };
      };
      this.onPointerMove = event => {
        if (!this.drag || this.drag.id !== event.pointerId) return;
        const dx = event.clientX - this.drag.x;
        const dy = event.clientY - this.drag.y;
        if (beyondTap(this.drag, event)) this.drag.moved = true;
        this.yaw -= dx * 0.006;
        this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + dy * 0.005));
        this.drag.x = event.clientX;
        this.drag.y = event.clientY;
        this.updateCamera();
      };
      this.onPointerUp = event => {
        if (!this.drag || this.drag.id !== event.pointerId) return;
        const drag = this.drag;
        this.drag = null;
        if (event.type === 'pointerup' && !drag.moved && !beyondTap(drag, event)) this.pick(event);
      };
      this.onWheel = event => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !event.deltaY) return;
        event.preventDefault();
        this.radius = Math.max(4, Math.min(82, this.radius * Math.exp(event.deltaY * 0.0012)));
        this.updateCamera();
      };
      this.onKeyDown = event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '_', 'Home', 'Enter'];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        if (event.key === 'Enter') return this.options.onInspect?.();
        if (event.key === 'ArrowLeft') this.yaw += 0.1;
        if (event.key === 'ArrowRight') this.yaw -= 0.1;
        if (event.key === 'ArrowUp') this.pitch = Math.min(1.35, this.pitch + 0.08);
        if (event.key === 'ArrowDown') this.pitch = Math.max(-1.35, this.pitch - 0.08);
        if (event.key === '+' || event.key === '=') this.radius = Math.max(4, this.radius * 0.88);
        if (event.key === '-' || event.key === '_') this.radius = Math.min(82, this.radius * 1.14);
        if (event.key === 'Home') this.reset();
        this.updateCamera();
      };
      window.addEventListener('resize', this.onResize, { passive: true });
      document.addEventListener('visibilitychange', this.onVisibility);
      canvas.addEventListener('pointerdown', this.onPointerDown);
      canvas.addEventListener('pointermove', this.onPointerMove);
      canvas.addEventListener('pointerup', this.onPointerUp);
      canvas.addEventListener('pointercancel', this.onPointerUp);
      canvas.addEventListener('lostpointercapture', this.onPointerUp);
      canvas.addEventListener('wheel', this.onWheel, { passive: false });
      canvas.addEventListener('keydown', this.onKeyDown);

      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
      this.intersectionObserver = new IntersectionObserver(entries => {
        this.intersecting = Boolean(entries[0]?.isIntersecting);
        this.onVisibility();
      }, { rootMargin: '120px', threshold: 0.01 });
      this.intersectionObserver.observe(this.container);
    }

    pick(event) {
      if (this.plate) {
        const id=this.plate.locate(event);
        if (id) this.select(id);
        return;
      }
      if (!this.points || !this.stars.length) return;
      const bounds = this.renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.params.Points.threshold = Math.max(0.12, this.radius * 0.013);
      raycaster.setFromCamera(pointer, this.camera);
      const hit = raycaster.intersectObject(this.points, false)[0];
      if (hit && Number.isInteger(hit.index)) this.select(this.pointIndexToStar[hit.index]?.id);
    }

    resize() {
      const width = Math.max(1, this.container.clientWidth);
      const height = Math.max(1, this.container.clientHeight);
      this.invalidate();
      if (this.plate) {
        this.plate.resize(width,height);
        this.options.onDiagnostics?.(this.getDiagnostics());
        return;
      }
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
      if (this.points?.material?.uniforms?.pixelRatio) this.points.material.uniforms.pixelRatio.value = this.renderer.getPixelRatio();
      this.options.onDiagnostics?.(this.getDiagnostics());
    }

    getDiagnostics() {
      if (this.plate) return {
        api:'Canvas 2D',stars:this.stars.length,pixelRatio:this.plate.ratio,
        width:this.canvas.width,height:this.canvas.height
      };
      const context = this.renderer.getContext();
      return {
        api: global.WebGL2RenderingContext && context instanceof global.WebGL2RenderingContext ? 'WebGL 2' : 'WebGL 1',
        stars: this.stars.length,
        pixelRatio: this.renderer.getPixelRatio(),
        width: this.renderer.domElement.width,
        height: this.renderer.domElement.height
      };
    }

    invalidate() {
      if (this.running && this.visible && !this.frameHandle) {
        this.frameHandle = requestAnimationFrame(this.animate);
      }
    }

    animate(now) {
      this.frameHandle=0;
      if (!this.running || !this.visible) return;
      const delta=Math.min(.05,(now-this.lastFrame)/1000);
      // Keep the software projection below 30 paints per second while drifting.
      if (this.plate && this.autoRotate && !this.drag && delta < .032 && this.lastPainted) {
        this.invalidate();
        return;
      }
      this.lastFrame=now;
      this.lastPainted=true;
      if (this.autoRotate && !this.drag) {
        this.yaw+=delta*.035;
        this.updateCamera();
      }
      if (this.plate) this.plate.paint(this);
      else {
        if (this.marker?.visible) {
          this.marker.scale.setScalar(this.autoRotate ? 1+Math.sin(now*.003)*.12 : 1);
          this.marker.quaternion.copy(this.camera.quaternion);
        }
        this.renderer.render(this.scene,this.camera);
      }
      if (this.autoRotate) this.invalidate();
    }

    destroy() {
      this.running = false;
      cancelAnimationFrame(this.frameHandle);
      this.resizeObserver?.disconnect();
      this.intersectionObserver?.disconnect();
      this.contrastQuery?.removeEventListener('change',this.onContrast);
      this.paletteQuery?.removeEventListener('change',this.onContrast);
      window.removeEventListener('resize', this.onResize);
      document.removeEventListener('visibilitychange', this.onVisibility);
      const canvas = this.canvas;
      canvas.removeEventListener('webglcontextlost',this.onLoss);
      canvas.removeEventListener('pointerdown', this.onPointerDown);
      canvas.removeEventListener('pointermove', this.onPointerMove);
      canvas.removeEventListener('pointerup', this.onPointerUp);
      canvas.removeEventListener('pointercancel', this.onPointerUp);
      canvas.removeEventListener('lostpointercapture', this.onPointerUp);
      canvas.removeEventListener('wheel', this.onWheel);
      canvas.removeEventListener('keydown', this.onKeyDown);
      this.points?.geometry.dispose();
      this.points?.material.dispose();
      this.disposables.forEach(resource => resource?.dispose?.());
      this.renderer?.dispose();
      this.renderer?.forceContextLoss?.();
      this.container.replaceChildren();
    }
  }

  global.ITAStarTrackerScene = TrackerScene;
})(window);
