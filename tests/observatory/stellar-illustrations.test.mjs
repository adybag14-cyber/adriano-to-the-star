import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createGlobeField,paintGlobe } from '../../experimental/procedural-planets/forge-maps.js';

const earth = {seed:731.25, scale:1.8, type:'terran', water:.49, cloudsEnabled:true, clouds:.52};
const field = createGlobeField(earth,256);

test('the synthetic atlas has two collapsed poles, a continuous seam and a repeatable seed', () => {
    const {width:w, height:h, land, air} = field;
    assert.equal(w,2*h);
    const same=createGlobeField(earth,w);
    assert.deepEqual(same.land,land);
    assert.deepEqual(same.air,air);
    assert.notDeepEqual(createGlobeField({...earth,seed:632},w).land,land);
    assert.notDeepEqual(createGlobeField({...earth,scale:2.8},w).land,land);
    for (const channel of [land,air]) {
        assert.ok(channel.every(v => v>=0 && v<=1));
        for (const row of [0,h-1]) assert.equal(new Set(channel.slice(row*w,(row+1)*w)).size,1);
        let seam=0, rest=0;
        for (let row=0;row<h;row++) {
            const start=row*w;
            seam+=Math.abs(channel[start]-channel[start+w-1]);
            for (let i=1;i<w;i++) rest+=Math.abs(channel[start+i]-channel[start+i-1]);
        }
        assert.ok(seam<2.5*rest/(w-1), 'The boundary step should resemble interior sampling.');
    }
    const wet = land.filter(v=>v<earth.water).length/land.length;
    assert.ok(wet>.1 && wet<.9);
});

test('all seven fictional palettes are distinct; oceans and cloud coverage are live controls', () => {
    const signatures = new Set();
    for (const type of ['terran','archipelago','desert','ice','alien','lava','gas']) {
        const params={...earth,type};
        const f=type==='gas' ? createGlobeField(params,256) : field;
        const {pixels,cloud}=paintGlobe(f,params);
        assert.equal(pixels.length,4*f.width*f.height);
        assert.equal(Boolean(cloud),type!=='gas');
        for (const row of [0,f.height-1]) {
            const start=4*row*f.width;
            for (let i=0;i<4*f.width;i++) assert.equal(pixels[start+i],pixels[start+i%4]);
        }
        assert.ok(pixels.every((v,i)=>i%4!==3 || v===255));
        signatures.add(pixels.reduce((sum,v,i)=>sum+(i%4+1)*v,0));
    }
    assert.equal(signatures.size,7);
    const bare=paintGlobe(field,{...earth,cloudsEnabled:false});
    assert.equal(bare.cloud,null);
    const wet=paintGlobe(field,{...earth,water:.78});
    assert.notDeepEqual(wet.pixels,bare.pixels);
    const total=bytes=>bytes.reduce((sum,v,i)=>sum+(i%4===3?v:0),0);
    const thick=paintGlobe(field,{...earth,clouds:.94});
    assert.ok(total(thick.cloud)>total(wet.cloud));
    assert.deepEqual(thick.pixels,bare.pixels);
});

test('the 2D nebula maps solver density, retains dye under palette changes and restores a seed', async () => {
    const src=await readFile(new URL('../../experimental/fluid-nebula/nebula-cpu-worker.js',import.meta.url),'utf8');
    const stats=[];
    class Canvas {
        constructor(width,height) { this.width=width; this.height=height; }
        getContext() {
            return {
                createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
                putImageData() {}, drawImage() {}
            };
        }
    }
    const env=vm.createContext({
        OffscreenCanvas:Canvas, Uint8ClampedArray, Float32Array, Math,
        self:{postMessage:m=>stats.push(m)},
        setTimeout(){throw new Error('A paused study must not keep scheduling frames');}
    });
    const run=s=>vm.runInContext(s,env);
    run(src);
    const send=data=>env.self.onmessage({data});
    const params={quality:'balanced',turbulence:1.4,density:1.4,exposure:1.6,timeScale:1,seed:618,palette:1};
    send({type:'init',canvas:new Canvas(360,720),playing:false,params});
    send({type:'resize',width:360,height:720});
    const dye=()=>run('dye.slice()');
    const ink=()=>run('fieldImage.data.slice()');
    assert.equal(stats[0].width,96);
    assert.equal(stats[0].height,192);
    const first=dye(), initial=ink();
    assert.equal(first.every(v=>Number.isFinite(v) && v>=0),true);
    assert.equal(new Set(initial).size>140,true);
    send({type:'params',params:{...params,palette:0},playing:false});
    assert.deepEqual(first,dye());
    assert.notDeepEqual(initial,ink());
    send({type:'splat',splat:{x:.41,y:.76,dx:.01,dy:.03}});
    assert.notDeepEqual(first,dye());
    send({type:'reset',seed:12});
    assert.notDeepEqual(first,dye());
    send({type:'reset',seed:618});
    assert.deepEqual(first,dye());
    send({type:'params',params:{...params},playing:false});
    assert.deepEqual(ink(),initial);
    send({type:'resize',width:10,height:900});
    assert.equal(stats.at(-1).height,512);
});
