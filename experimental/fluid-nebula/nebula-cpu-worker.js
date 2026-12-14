/* Incompressible CPU compatibility solver. GPU-only depth integration is not
   falsely advertised here; the 2D pressure/advection simulation still works. */
let canvas,
    ctx,
    fieldCanvas,
    fieldContext,
    W = 128,
    H = 128,
    N = 0;
let vx, vy, vx1, vy1, dye, dye1, pressure, pressure1, divergence, curl;
let fieldImage, stars, plateWidth, plateHeight;
let params = {},
    playing = true,
    hidden = false,
    pending = null,
    previous = 0,
    time = 0,
    frames = 0,
    lastStats = 0;
const cell = (x, y) => Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x));
function sample(a, x, y) {
    x = Math.max(0, Math.min(W - 1, x));
    y = Math.max(0, Math.min(H - 1, y));
    const ix = Math.floor(x),
        iy = Math.floor(y),
        fx = x - ix,
        fy = y - iy;
    return (
        (a[cell(ix, iy)] * (1 - fx) + a[cell(ix + 1, iy)] * fx) * (1 - fy) +
        (a[cell(ix, iy + 1)] * (1 - fx) + a[cell(ix + 1, iy + 1)] * fx) * fy
    );
}
// The CPU study paints density, not a shader screenshot. Two artist's
// transfer functions expose the shape of the advected field even without
// ray integration. No map, spectrum or colour here is observational data.
const RIBBONS = [
    [[3,4,12],[9,11,27],[22,34,62],[25,84,102],[38,148,152],[116,81,132],
        [169,53,99],[216,55,83],[241,108,125],[252,199,176],[254,247,234]],
    [[2,4,11],[6,9,24],[17,25,53],[26,47,87],[47,89,128],[89,132,153],
        [171,123,120],[225,106,67],[254,172,88],[255,221,169],[247,249,249]]
].map(colours => {
    const table = new Uint8ClampedArray(1024*3);
    for (let i=0; i<1024; i++) {
        const t=(colours.length-1)*i/1023, k=Math.min(colours.length-2,Math.floor(t));
        for (let c=0;c<3;c++) table[3*i+c]=colours[k][c]*(1-t+k)+colours[k+1][c]*(t-k);
    }
    return table;
});

function randomSource(seed) {
    let state = (seed*1009 ^ 0x665a77fe) >>> 0;
    return () => {
        state=(Math.imul(state,1664525)+1013904223) >>> 0;
        return state/4294967296;
    };
}

function birthCloud(seed) {
    const rand=randomSource(seed);
    const lattice=Float32Array.from({length:64*64},()=>rand()*2-1);
    const n=(x,y) => {
        const ix=Math.floor(x), iy=Math.floor(y), p=x-ix, q=y-iy;
        const a=ix&63, b=(ix+1)&63, c=(iy&63)*64, d=((iy+1)&63)*64;
        const t=p*p*(3-2*p), u=q*q*(3-2*q);
        return (lattice[a+c]*(1-t)+lattice[b+c]*t)*(1-u)
            + (lattice[a+d]*(1-t)+lattice[b+d]*t)*u;
    };
    // Bend a pair of outflow lobes around a branching central dust lane.
    // Only initial conditions use this function; motion is still solved.
    const theta=-.48+(rand()-.5)*.42, c=Math.cos(theta), s=Math.sin(theta);
    return (x,y) => {
        const a=x*c+y*s, b=y*c-x*s;
        const u=a+.084*n(a*5+1,b*5-9), v=b+.068*n(b*6,a*6+9);
        const broad=n(u*7+9,v*9-11);
        const dust=n(v*21+6,u*18-9);
        const fine=n(u*42,v*37)*.59+n(v*85,u*89)*.41;
        const fold=Math.abs(v+.09*broad+.024*dust+.014*fine);
        const core=Math.exp(-46*u*u-80*v*v);
        const plume=Math.exp(-4.6*u*u - 15*v*v);
        const split=.09+.91*(1-Math.exp(-fold*fold*460));
        const shock=Math.exp(-Math.pow((fold-.087-.19*Math.abs(u))*19,2));
        const detail=.53+.30*broad+.19*dust+.16*fine;
        return Math.max(0, plume*split*(detail+.34*shock) + core*.23);
    };
}

// A dim, fixed synthetic field provides a visual reference while stirring.
// Bound the cache independently of the simulation grid and device scale.
function starPlate() {
    const size=Math.min(1,Math.sqrt(1200000/(canvas.width*canvas.height)));
    const width=Math.max(1,Math.round(canvas.width*size));
    const height=Math.max(1,Math.round(canvas.height*size));
    const plate=new OffscreenCanvas(width,height), pen=plate.getContext('2d');
    const image=pen.createImageData(width,height), pixels=image.data;
    const rand=randomSource(9127);
    for (let i=0;i<width*height*.0015;i++) {
        const x=Math.floor(rand()*width), y=Math.floor(rand()*height);
        const peak=rand()**5, radius=peak>.945 ? 6 : peak>.62 ? 2 : 0;
        const warmth=rand();
        for (let dy=-radius;dy<=radius;dy++) for (let dx=-radius;dx<=radius;dx++) {
            if (x+dx<0 || x+dx>=width || y+dy<0 || y+dy>=height) continue;
            const offset=4*((y+dy)*width+x+dx);
            const r2=dx*dx+dy*dy;
            const spread=1/(1+2.4*r2)+(radius>2 && (!dx || !dy) ? .13/(1+r2*.15) : 0);
            pixels[offset]=157+95*warmth;
            pixels[offset+1]=202+35*warmth;
            pixels[offset+2]=255-54*warmth;
            pixels[offset+3]=(20+224*peak)*spread;
        }
    }
    pen.putImageData(image,0,0);
    return plate;
}

function reset() {
    W = { balanced: 96, high: 128, ultra: 192 }[params.quality] || 128;
    H = Math.min(512, Math.max(64, Math.round((W * canvas.height) / canvas.width)));
    N = W * H;
    [vx, vy, vx1, vy1, dye, dye1, pressure, pressure1, divergence, curl] = Array.from(
        { length: 10 },
        () => new Float32Array(N)
    );
    fieldCanvas = new OffscreenCanvas(W, H);
    fieldContext = fieldCanvas.getContext('2d');
    fieldImage = fieldContext.createImageData(W,H);
    if (plateWidth!==canvas.width || plateHeight!==canvas.height) {
        stars = starPlate();
        plateWidth = canvas.width;
        plateHeight = canvas.height;
    }
    const field = birthCloud(params.seed);
    const zoom = Math.max(1, canvas.height/canvas.width);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const px = ((x / W - 0.5) * canvas.width) / canvas.height,
                py = y / H - 0.5,
                index = y * W + x;
            vx[index] = -py * 0.14;
            vy[index] = px * 0.14;
            dye[index] = field(px*zoom,py*zoom);
        }
    time = 0;
    previous = 0;
    paint();
    report();
}
function report() {
    self.postMessage({ type:'stats', width:W, height:H, frames, time, palette:params.palette });
}
function advect(source, destination, dt) {
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            destination[i] = sample(source, x - vx[i] * dt * W, y - vy[i] * dt * H);
        }
}
function step(dt) {
    advect(vx, vx1, dt);
    advect(vy, vy1, dt);
    [vx, vx1] = [vx1, vx];
    [vy, vy1] = [vy1, vy];
    for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            curl[i] = (vy[i + 1] - vy[i - 1]) * W * 0.5 - (vx[i + W] - vx[i - W]) * H * 0.5;
        }
    for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
            const i = y * W + x,
                gx = Math.abs(curl[i + 1]) - Math.abs(curl[i - 1]),
                gy = Math.abs(curl[i + W]) - Math.abs(curl[i - W]);
            const scale =
                (curl[i] * params.turbulence * dt) /
                Math.max(W, H) /
                (Math.hypot(gx, gy) + 0.00001);
            vx[i] += gy * scale;
            vy[i] -= gx * scale;
        }
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            divergence[i] =
                (vx[cell(x + 1, y)] - vx[cell(x - 1, y)]) * W * 0.5 +
                (vy[cell(x, y + 1)] - vy[cell(x, y - 1)]) * H * 0.5;
        }
    const hx = 1 / (W * W),
        hy = 1 / (H * H);
    for (let iteration = 0; iteration < 20; iteration++) {
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                pressure1[i] =
                    ((pressure[cell(x - 1, y)] + pressure[cell(x + 1, y)]) * hy +
                        (pressure[cell(x, y - 1)] + pressure[cell(x, y + 1)]) * hx -
                        divergence[i] * hx * hy) /
                    (2 * (hx + hy));
            }
        [pressure, pressure1] = [pressure1, pressure];
    }
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            vx[i] -= (pressure[cell(x + 1, y)] - pressure[cell(x - 1, y)]) * W * 0.5;
            vy[i] -= (pressure[cell(x, y + 1)] - pressure[cell(x, y - 1)]) * H * 0.5;
            if (x === 0 || x === W - 1) vx[i] = 0;
            if (y === 0 || y === H - 1) vy[i] = 0;
        }
    advect(dye, dye1, dt);
    [dye, dye1] = [dye1, dye];
    for (let i = 0; i < N; i++) dye[i] *= Math.exp(-dt * 0.002);
}
function paint() {
    if (!dye || !ctx) return;
    const pixels=fieldImage.data, lut=RIBBONS[params.palette ? 1 : 0];
    const optical=params.density*Math.sqrt(params.exposure)*1.42;
    for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
        const i=y*W+x, mass=dye[i];
        const slope=dye[cell(x-1,y-1)]-dye[cell(x+1,y+1)];
        const shade=Math.max(.65,Math.min(1.16,.98+slope*.89));
        const tone=1-Math.exp(-mass*optical);
        const ink=3*Math.round(Math.min(1,Math.max(0,tone*shade))*1023);
        pixels[4*i]=lut[ink];
        pixels[4*i+1]=lut[ink+1];
        pixels[4*i+2]=lut[ink+2];
        pixels[4*i+3]=255;
    }
    fieldContext.putImageData(fieldImage,0,0);
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(fieldCanvas,0,0,canvas.width,canvas.height);
    ctx.globalCompositeOperation='screen';
    ctx.drawImage(stars,0,0,canvas.width,canvas.height);
    ctx.globalCompositeOperation='source-over';
    frames++;
}
function tick(now) {
    pending = null;
    if (hidden || !playing) return;
    const dt = Math.min(0.033, previous ? (now - previous) / 1000 : 1 / 60) * params.timeScale;
    previous = now;
    time += dt;
    step(dt);
    paint();
    if (now - lastStats > 500) {
        report();
        lastStats = now;
    }
    schedule();
}
function schedule() {
    if (!pending && !hidden && playing && dye)
        pending = setTimeout(() => tick(performance.now()), 16);
}
self.onmessage = ({ data }) => {
    if (data.type === 'init') {
        canvas = data.canvas;
        ctx = canvas.getContext('2d', { alpha: false });
        params = data.params;
        playing = data.playing;
    }
    if (data.type === 'resize') {
        canvas.width = data.width;
        canvas.height = data.height;
        reset();
    }
    if (data.type === 'reset') {
        params.seed = data.seed;
        reset();
    }
    if (data.type === 'params') {
        const changed = params.quality !== data.params.quality;
        params = data.params;
        playing = data.playing;
        previous = 0;
        if (changed) reset();
        else if (dye) {
            paint();
            report();
        }
    }
    if (data.type === 'visibility') {
        hidden = data.hidden;
        previous = 0;
    }
    if (data.type === 'splat' && dye) {
        const s = data.splat;
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const dx = ((x / W - s.x) * canvas.width) / canvas.height,
                    dy = y / H - (1 - s.y),
                    g = Math.exp(-(dx * dx + dy * dy) / 0.0015),
                    i = y * W + x;
                dye[i] += g * 0.1;
                vx[i] += s.dx * g * 2;
                vy[i] -= s.dy * g * 2;
            }
        paint();
    }
    schedule();
};
