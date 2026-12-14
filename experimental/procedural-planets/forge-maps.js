// Painted, synthetic geography for the *lab* only. Not an input to the
// catalogue, appearance classifier, orbit visualiser or education viewer.
// Sample a lattice in 3D on the sphere, not at equirectangular UVs: the
// longitude seam and the two poles should not need any texture stitching.
const clamp = v => Math.max(0, Math.min(1, v));
const ease = v => v * v * (3 - 2*v);
const mix = (a,b,t) => a + (b-a)*t;
const smooth = (a,b,v) => ease(clamp((v-a)/(b-a)));

function lattice(seed) {
    const values = new Float32Array(32*32*32);
    let state = (0x9e3779b9 ^ Math.round(seed*1000)) >>> 0;
    for (let i=0;i<values.length;i++) {
        state = (Math.imul(state,1664525) + 1013904223) >>> 0;
        values[i] = state / 2147483648 - 1;
    }
    return (x,y,z) => {
        const ix=Math.floor(x), iy=Math.floor(y), iz=Math.floor(z);
        const tx=ease(x-ix), ty=ease(y-iy), tz=ease(z-iz);
        const u=ix&31, U=(ix+1)&31, v=(iy&31)<<5, V=((iy+1)&31)<<5;
        const w=(iz&31)<<10, W=((iz+1)&31)<<10;
        return mix(
            mix(mix(values[w+v+u],values[w+v+U],tx),
                mix(values[w+V+u],values[w+V+U],tx),ty),
            mix(mix(values[W+v+u],values[W+v+U],tx),
                mix(values[W+V+u],values[W+V+U],tx),ty),tz
        );
    };
}

const palettes = {
    terran:      [[188,186,119],[65,126,99],[42, 91, 80],[127,116, 87],[217,202,167],[248,246,237]],
    archipelago: [[229,207,153],[61,159,116],[17,100, 93],[ 35, 68, 63],[144,128,108],[242,228,199]],
    desert:      [[252,209,144],[223,151, 86],[183, 89, 48],[148, 60, 49],[243,171, 94],[255,224,170]],
    ice:         [[ 85,151,174],[150,206,225],[228,245,245],[168,202,226],[164,166,215],[255,250,253]],
    alien:       [[238,198,169],[205,115, 91],[148, 56, 84],[ 93, 46, 95],[ 94,120,158],[182,220,224]],
    lava:        [[255,191, 84],[143, 43, 24],[ 58, 38, 43],[ 28, 23, 33],[ 65, 55, 66],[128, 98, 77]],
    gas:         [[ 48, 43, 72],[116, 74, 74],[197,120, 82],[236,181,129],[255,224,185],[239,239,233]]
};
const oceans = {
    blue:  [[8,17,46],[9,41,83],[18,75,119],[26,138,156],[82,192,174]],
    alien: [[5,10,39],[18,46,95],[29,110,137],[36,193,180],[153,244,201]],
    ice:   [[8,26,59],[21,64,118],[48,100,160],[76,157,196],[192,228,238]],
    lava:  [[116,14,10],[227,45,11],[249,109,14],[248,49,14],[255,175,61]]
};

function ramp(stops) {
    const table = new Uint8ClampedArray(512*3);
    for (let i=0; i<512; i++) {
        const t = (stops.length-1)*i/511;
        const p = Math.min(Math.floor(t),stops.length-2);
        for (let c=0;c<3;c++) table[3*i+c]=mix(stops[p][c],stops[p+1][c],t-p);
    }
    return table;
}

// Reuse the field when only water, atmosphere, playback or coverage changes.
// Centre sampling in latitude would leave a slight pinwheel at the pole:
// row zero and row H-1 are therefore the actual pole samples.
export function createGlobeField({seed,scale,type}, width) {
    const noise = lattice(seed);
    const size = width * width / 2, height = width/2;
    const land = new Float32Array(size), air = new Float32Array(size);
    const strata = new Float32Array(size);
    const radius = 1.25+scale*1.04;
    const lonX = new Float64Array(width), lonZ = new Float64Array(width);
    for (let i=0;i<width;i++) {
        const lon = (i/width-.5)*Math.PI*2;
        lonX[i] = Math.sin(lon);
        lonZ[i] = Math.cos(lon);
    }
    for (let j=0;j<height;j++) {
        const latitude = (0.5-j/(height-1))*Math.PI;
        const latitudeRadius = j===0 || j===height-1 ? 0 : Math.cos(latitude);
        const y=Math.sin(latitude);
        const sweep = Math.sin(y*9.4)*.19 + .89*y;
        const s = Math.sin(sweep), c = Math.cos(sweep);
        for (let i=0;i<width;i++) {
            const offset = j*width+i;
            const x = lonX[i]*latitudeRadius, z = lonZ[i]*latitudeRadius;
            const warp = noise(x*3.5+9.4, y*3.5-7.1, z*3.5+3.7);
            const u = x*radius+2.72+warp*.71, v = y*radius-6.3, w = z*radius+warp*.52+4.41;
            const grit = noise(u*22, v*22, w*22);
            const folds = noise(v*7.77-3, w*7.77+1, u*7.77+2);
            const grain = noise(w*3.87+2, u*3.87-6, v*3.87+3);
            strata[offset] = .57*grain+.31*folds+.12*grit;
            if (type === 'gas') {
                // Differential shear tears the cloud lanes into streaks.
                const p = (x*c-z*s)*5.4, q = (z*c+x*s)*5.4;
                const band = (y+.018*warp+.009*grain)*53;
                const eddy = noise(p,band*.43,q);
                land[offset] = clamp(.54+.18*Math.sin(band+eddy*2.47)+.09*Math.sin(band*3.1)
                    +.18*noise(p*.23,y*9,q*.23)+.11*eddy+.05*strata[offset]);
                continue;
            }
            const plate = noise(u,v,w)*.57 + noise(-v*1.93, u*1.93, w*1.93)*.26;
            land[offset] = clamp(.481+.60*plate+.156*grain+.084*folds+.042*grit);
            const a = (x*c-z*s)*8.3 + warp*.8, b = 12.5*y+.4*folds, d = (z*c+x*s)*8.3;
            air[offset] = clamp(.49+.39*noise(a,b,d) + .21*noise(b*2.47,d*2.47,a*2.47)
                + .10*noise(d*5.1,a*5.1,b*5.1)+.078*grit);
        }
    }
    return {land,air,strata,width,height};
}

export function paintGlobe(field, {type, water, cloudsEnabled, clouds}) {
    const {land,air,strata,width,height}=field;
    const rock=ramp(palettes[type]||palettes.terran), ocean=ramp(oceans[type]||oceans.blue);
    const pixels = new Uint8ClampedArray(land.length*4);
    const cloud = cloudsEnabled && clouds > 0 && type!=='gas' ? new Uint8ClampedArray(pixels.length) : null;
    for (let j=0;j<height;j++) {
        const latitude=Math.abs(2*j/(height-1)-1);
        const polar = type==='terran' || type==='archipelago';
        for (let i=0;i<width;i++) {
            const k=j*width+i, base=k*4, h=land[k];
            const grad = land[j*width + (i+1)%width] - land[j*width+(i+width-1)%width]
                + land[Math.min(height-1,j+1)*width+i] - land[Math.max(0,j-1)*width+i];
            const shade= (j===0 || j===height-1) ? 0 : Math.max(-.34, Math.min(.31, grad * (width/485)));
            const sea=type!=='gas' && h<water;
            const tone=sea ? ocean : rock;
            const value = type==='gas' ? h : sea
                ? smooth(-.36,.03,h-water) * .82 + .11 + .14*strata[k]
                : .025 + 1.91*(h-water) + .18*strata[k];
            const ink=3*Math.round(511*clamp(value));
            const ice=polar ? smooth(.67, .92, latitude+.17*strata[k]+Math.max(0,h-water)*.24) : 0;
            const strength=type==='gas' ? .18 : sea ? .32 : 1;
            // Only the source palette is shaded here. The moving terminator
            // and limb are projected separately in the sphere worker.
            for (let ch=0; ch<3; ch++) {
                pixels[base+ch] = mix(tone[ink+ch], 232+ch*8, ice) * (1+shade*strength);
            }
            pixels[base+3]=255;
            if (cloud) {
                cloud[base]=cloud[base+1]=cloud[base+2]=255;
                cloud[base+3]=255*smooth(.78-clouds*.75, 1.13-clouds*.75,air[k]);
            }
        }
    }
    return {pixels,cloud};
}
