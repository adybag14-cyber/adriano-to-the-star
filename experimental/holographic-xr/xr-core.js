/* The desktop illustration does not import Three.js, query a device or create
 * a WebGL context. This module is prepared only if an immersive mode exists.
 * The entry point requests an actual session on a separate, explicit click. */
import * as THREE from '../../vendor/xr/0.160.1/three.module.min.js';

const skyVertex = /* glsl */`
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const skyFragment = /* glsl */`
  varying vec3 vDirection;
  float hash(vec2 v) {
    vec3 p = fract(v.xyx * vec3(0.139, 0.171, 0.133));
    p += dot(p, p.zxy + vec3(16.3));
    return fract((p.x + p.y) * p.z);
  }
  void main() {
    vec3 d = normalize(vDirection);
    float altitude = max(0.0, d.y);
    vec3 horizon = vec3(0.89, 0.32, 0.135);
    vec3 night = vec3(0.002, 0.004, 0.018);
    vec3 light = normalize(vec3(0.62, 0.125, -1.0));
    vec3 colour = mix(night, vec3(0.075, 0.088, 0.18), exp(-4.3*altitude));
    colour += horizon * exp(-13.0*altitude);
    float sun = max(dot(d,light),0.0);
    colour += vec3(1.0, 0.54, 0.22) * (0.33*pow(sun,16.0) + 0.64*pow(sun,230.0));
    colour += vec3(3.0, 2.1, 1.7) * smoothstep(0.9994,0.9996,sun);
    vec2 sky = vec2(atan(d.x,d.z),asin(clamp(d.y,-1.0,1.0))) * vec2(75.0,83.0);
    float spark = 1.0 - smoothstep(0.025,0.124,length(fract(sky)-0.5));
    colour += vec3(0.88,0.94,1.0)*spark*step(0.967,hash(floor(sky)))*smoothstep(0.0,0.36,d.y);
    vec3 moon = d - normalize(vec3(-0.53,0.34,-1.0));
    float distanceToMoon = length(moon);
    float rim = sqrt(max(0.0, 0.024 - distanceToMoon*distanceToMoon));
    float phase = max(0.0, dot(normalize(moon + vec3(0.0,0.0,rim)),light));
    vec3 face = vec3(0.015,0.023,0.048)+vec3(0.75,0.347,0.196)*pow(phase,1.85);
    colour = mix(colour,face,1.0-smoothstep(0.153,0.156,distanceToMoon));
    colour += vec3(0.09,0.07,0.08)*exp(-110.0*abs(distanceToMoon-0.155));
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Exported separately so a software WebGL test can compile the actual material
// and inspect the scene without opening an XR session or touching any device.
export function createHorizon() {
    const backdrop = new THREE.Mesh(
        new THREE.SphereGeometry(80, 48, 28),
        new THREE.ShaderMaterial({
            side: THREE.BackSide, vertexShader: skyVertex, fragmentShader: skyFragment,
            depthWrite: false, fog: false
        })
    );
    backdrop.renderOrder = -2;
    return backdrop;
}

export function populateTerrain(scene) {
    scene.background = new THREE.Color(0x0d192e);
    scene.fog = new THREE.FogExp2(0xb47465, 0.020);
    scene.add(createHorizon());
    // Keep a broad level walking area around the origin. These distant
    // procedurally inset ridges are an illustration, not elevation data.
    const surface = new THREE.PlaneGeometry(104,104,128,128);
    surface.rotateX(-Math.PI / 2);
    const position = surface.attributes.position;
    for (let i=0;i<position.count;i++) {
        const x = position.getX(i), z = position.getZ(i);
        const distance = Math.hypot(x,z);
        const blend = THREE.MathUtils.smoothstep(distance,5,25);
        const wave = Math.sin(x*.5+Math.cos(z*.4)) + Math.cos(z*.64-Math.sin(x*.27));
        const detail = 0.5*Math.sin(x*2.7+z) + 0.33*Math.cos(z*2.9-x);
        position.setY(i, blend * (2.8 + wave + detail + Math.sin((x+z)*.24)*1.25));
    }
    surface.computeVertexNormals();
    const ground = new THREE.Mesh(surface, new THREE.MeshStandardMaterial({
        color: 0x72505b, roughness: .93, metalness: .02, flatShading: true
    }));
    scene.add(ground);
    // Direction markers are deliberately unlike measured terrain features.
    const post = new THREE.BoxGeometry(.12,.7,.12);
    const postMaterial = new THREE.MeshStandardMaterial({color:0x34475f,roughness:.8});
    const tip = new THREE.BoxGeometry(.12,.035,.12);
    const amber = new THREE.MeshBasicMaterial({color:0xffb481});
    for (let i=0;i<12;i++) {
        const a = Math.PI*i/6;
        const marker = new THREE.Mesh(post,postMaterial);
        marker.position.set(3.5*Math.cos(a),.35,3.5*Math.sin(a));
        const lamp = new THREE.Mesh(tip,amber);
        lamp.position.y = .35;
        marker.add(lamp);
        scene.add(marker);
    }
}

export class XRManager {
    constructor(containerId,mode,report) {
        this.mode = mode;
        this.report = report;
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50,1,.04,110);
        this.camera.position.set(0,0,0);
        this.renderer = new THREE.WebGLRenderer({ antialias:true, alpha:mode==='AR' });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.setSize(window.innerWidth,window.innerHeight);
        this.renderer.xr.enabled = true;
        this.renderer.xr.setReferenceSpaceType(mode==='VR'?'local-floor':'local');
        document.getElementById(containerId).appendChild(this.renderer.domElement);
        this.scene.add(new THREE.HemisphereLight(0xffe9da,0x526795,1.5));
        const light = new THREE.DirectionalLight(0xffc48e,2.6);
        light.position.set(7,3,-10);
        this.scene.add(light);
        if (mode==='VR') populateTerrain(this.scene);
        else this.setupPlacement();
        // Track the real controller poses but draw local, neutral indicators.
        // No headset profile, CDN request or remote GLTF model is required.
        for(let i=0;i<2;i++) {
            const controller = this.renderer.xr.getController(i);
            this.scene.add(controller);
            if (mode!=='VR') continue;
            controller.add(new THREE.Line(
                new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0,0,-1)]),
                new THREE.LineBasicMaterial({color:0xffccac,transparent:true,opacity:.68})
            ));
            const grip = this.renderer.xr.getControllerGrip(i);
            grip.add(new THREE.Mesh(new THREE.TorusGeometry(.041,.004,8,32),
                new THREE.MeshStandardMaterial({color:0xc6daef,emissive:0x273344})));
            this.scene.add(grip);
        }
    }

    setupPlacement() {
        this.reticle = new THREE.Mesh(new THREE.RingGeometry(.105,.115,48).rotateX(-Math.PI/2),
            new THREE.MeshBasicMaterial({color:0xffc6a1,side:THREE.DoubleSide}));
        this.reticle.matrixAutoUpdate = false;
        this.reticle.visible = false;
        this.scene.add(this.reticle);
        this.star = new THREE.IcosahedronGeometry(.078,2);
        this.starMaterial = new THREE.MeshStandardMaterial({color:0xffc276,emissive:0xf96227,emissiveIntensity:.55,flatShading:true});
        this.placed = [];
        this.renderer.xr.getController(0).addEventListener('select', () => {
            if (!this.reticle.visible || this.disposed) return;
            const obj = this.placed.length < 32 ? new THREE.Mesh(this.star,this.starMaterial) : this.placed.shift();
            this.reticle.matrix.decompose(obj.position,obj.quaternion,obj.scale);
            obj.translateY(.095);
            this.scene.add(obj);
            this.placed.push(obj);
        });
    }

    async start(session) {
        await this.renderer.xr.setSession(session);
        if (this.disposed) return;
        if (this.mode==='AR') {
            const space = await session.requestReferenceSpace('viewer');
            if (this.disposed) return;
            const source = await session.requestHitTestSource({space});
            if (this.disposed) { source.cancel(); return; }
            this.hitSource = source;
            this.report('Aim at a surface. Tap the ring to place a model star.');
        }
        this.renderer.setAnimationLoop((time, frame) => {
            if (this.disposed) return;
            if (this.hitSource && frame) {
                const hit = frame.getHitTestResults(this.hitSource)[0];
                const pose = hit?.getPose(this.renderer.xr.getReferenceSpace());
                this.reticle.visible = Boolean(pose);
                if (pose) this.reticle.matrix.fromArray(pose.transform.matrix);
            }
            this.renderer.render(this.scene,this.camera);
        });
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.renderer.setAnimationLoop(null);
        try { this.hitSource?.cancel(); } catch { /* The session may already have ended. */ }
        const resources = new Set([this.star,this.starMaterial]);
        this.scene.traverse(object => {
            resources.add(object.geometry);
            resources.add(object.material);
        });
        resources.forEach(resource => resource?.dispose());
        this.renderer.dispose();
        this.renderer.domElement.remove();
    }
}
