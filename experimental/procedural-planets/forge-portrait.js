// An off-main-thread illustrated path for Planetary Forge, not an attempt
// to infer real landscapes or a replacement for the WebGL volume integrator.
const sky = {
    terran:[68,160,255], archipelago:[86,212,245], ice:[158,202,255],
    desert:[255,172,100], lava:[245,84,39], alien:[190,116,244], gas:[255,211,160]
};
export class ForgePortrait extends window.EducationSoftwareRenderer {
    constructor(viewer) {
        super(viewer);
        this.container = viewer.container;
        this.canvas.setAttribute('aria-label','Synthetic globe. Use arrows to orbit and plus or minus to zoom.');
        this.canvas.tabIndex = 0;
        this.canvas.setAttribute('role','img');
        this.canvas.addEventListener('keydown', event => {
            if (event.ctrlKey || event.altKey || event.metaKey) return;
            const step = event.shiftKey ? .3 : .09;
            switch (event.key) {
                case 'ArrowLeft': this.yaw -= step; break;
                case 'ArrowRight': this.yaw += step; break;
                case 'ArrowUp': this.pitch -= step; break;
                case 'ArrowDown': this.pitch += step; break;
                case '+': case '=': this.zoom = Math.min(1.8, this.zoom * 1.12); break;
                case '-': this.zoom = Math.max(.25, this.zoom / 1.12); break;
                case 'Home': this.resetView(); break;
                default: return;
            }
            event.preventDefault();
            this.pitch = Math.max(-1.4,Math.min(1.4,this.pitch));
            this.worker.postMessage({type:'view',yaw:this.yaw,pitch:this.pitch});
            this.resize();
        });
        const schedule = () => {
            if (this.reflow) return;
            this.reflow=requestAnimationFrame(() => { this.reflow=0; this.resize(); });
        };
        this.layout = typeof ResizeObserver === 'function' && new ResizeObserver(schedule);
        this.visibility = new MutationObserver(schedule);
        for (const node of document.querySelectorAll('.forge-controls,#forge-telemetry')) {
            if (this.layout) this.layout.observe(node);
            this.visibility.observe(node,{attributes:true,attributeFilter:['class','inert']});
        }
        this.startPainter();
    }

    resetView() {
        this.zoom=1;
        this.yaw=-.72;
        this.pitch=.05;
        this.worker.postMessage({type:'view', yaw:this.yaw, pitch:this.pitch});
        this.resize();
    }

    // Respect the actual instrument panel, not a fixed mobile safe area.
    // This override also runs inside the parent constructor.
    resize() {
        const rect = node => !node?.inert ? node?.getBoundingClientRect() : null;
        const panel = rect(document.querySelector('.forge-controls'));
        const bar = rect(document.querySelector('#forge-telemetry'));
        const stacked = panel && panel.width > innerWidth*.68;
        const left = !panel || stacked ? 0 : panel.right;
        const top = stacked ? panel.bottom : 0;
        const bottom = bar?.top || innerHeight-56;
        const width=Math.max(80,innerWidth-left), height=Math.max(80,bottom-top);
        const size=Math.max(80,Math.min(width,height)*.88*this.zoom);
        this.canvas.style.left=(left+width/2)+'px';
        this.canvas.style.top=(top+height/2)+'px';
        this.canvas.style.width=this.canvas.style.height=size+'px';
        // Projection holds a nine-float entry per visible pixel. Bound memory
        // even at high zoom and device scale; this is a software preview.
        const pixels=Math.min(768,Math.round(size*Math.min(devicePixelRatio||1,1.5)));
        if (pixels!==this.outputSize) {
            this.outputSize=pixels;
            this.worker.postMessage({type:'resize',size:pixels});
        }
    }

    startPainter() {
        try {
            this.painter=new Worker(new URL('./forge-map-worker.js',import.meta.url),{type:'module'});
            this.painter.onerror=event => { event.preventDefault(); this.useBasic(); };
        } catch { this.useBasic(); return; }
        this.painter.onmessage=({data}) => {
            this.busy=false;
            if (data.failed) { this.useBasic(); return; }
            const {surface,clouds,generation}=data;
            if (generation!==this.generation) {
                surface.close(); clouds?.close();
                this.paintLatest();
                return;
            }
            const {params:p}=this.latest;
            this.worker.postMessage({
                type:'planet',generation,surface,clouds,
                yaw:this.yaw,pitch:this.pitch,day:p.day,speed:this.speed,
                atmosphere:p.atmosphere,atmosphereColour:sky[p.type],
                atmosphereOpacity:Math.min(.72,.4*p.density),
                cloudAlpha:true,cloudOpacity:.85
            },clouds ? [surface,clouds] : [surface]);
        };
    }

    useBasic() {
        this.painter?.terminate();
        this.painter=null;
        this.container.dataset.illustration='basic';
        this.basic?.();
    }

    paintLatest() {
        if (!this.painter || this.busy || !this.latest) return;
        this.busy=true;
        this.painter.postMessage(this.latest);
    }

    draw(params,playing,basic) {
        this.basic=basic;
        if (!this.painter) { basic(); return; }
        this.speed=playing ? .03 : 0;
        const key=[params.type,params.seed,params.scale,params.clouds,params.cloudsEnabled,
            params.water,params.atmosphere,params.density,params.day].join(':');
        if (key===this.key) {
            this.worker.postMessage({type:'motion',speed:this.speed});
            return;
        }
        this.key=key;
        const width=innerWidth <= 760 ? 640 : 1024;
        this.container.dataset.illustration='painted';
        this.container.dataset.surfaceReady='false';
        this.latest={params:{...params},width,generation:++this.generation};
        this.paintLatest();
    }
}
