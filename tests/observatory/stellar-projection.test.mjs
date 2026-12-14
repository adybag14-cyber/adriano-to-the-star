import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const read = relative => readFile(new URL('../../'+relative,import.meta.url),'utf8');
const data = JSON.parse(await read('data/tracker/stellar-neighborhood.json'));
const script = await read('tracker-visualization.js');
// The module is a classic browser script. Export the three pure functions
// only to the isolated test context; add no debugging API in the application.
const scope = vm.createContext({window:{}});
vm.runInContext(script.replace('global.ITAStarTrackerScene = TrackerScene;',
  'global.model={frame,project,hasPosition,withoutDisplayOffset};'),scope);
const {frame,project,hasPosition,withoutDisplayOffset}=scope.window.model;

test('orthographic camera preserves the equatorial frame, depth and origin',()=>{
    assert.equal(data.stars.length,data.statistics.sceneStars);
    const sol=data.stars.find(star=>star.id==='sol');
    for (const [yaw,pitch] of [[0,0],[.68,.34],[1.37,-.89],[7.10,1.34]]) {
        const camera=frame(yaw,pitch);
        for (const star of data.stars) {
            assert.ok(hasPosition(star));
            const p=project(star.coordinatesPc,camera);
            const {xPc,yPc,zPc}=star.coordinatesPc;
            assert.ok(Math.abs(Math.hypot(xPc,yPc,zPc)-Math.hypot(p.x,p.y,p.depth))<1e-10);
        }
        const centre=project(sol.coordinatesPc,camera);
        assert.equal(Math.hypot(centre.x,centre.y,centre.depth),0);
    }
    const zero=frame(0,0);
    assert.equal(project({xPc:0,yPc:0,zPc:1},zero).y,1);
    assert.equal(project({xPc:0,yPc:1,zPc:0},zero).x,-1);
    assert.equal(project({xPc:1,yPc:0,zPc:0},zero).depth,1);
    assert.ok(!hasPosition({}));
    assert.ok(!hasPosition({coordinatesPc:{xPc:null,yPc:2,zPc:1}}));
    assert.ok(!hasPosition({coordinatesPc:{xPc:2,yPc:3,zPc:Infinity}}));
});

test('the three documented display shifts can be removed without changing a catalogue value',()=>{
    const source=JSON.stringify(data.stars);
    const offsets=new Map();
    for (const star of data.stars) {
        const original=withoutDisplayOffset(star);
        if (original!==star) {
            const {xPc,yPc,zPc}=original.coordinatesPc;
            assert.ok(Math.abs(Math.hypot(xPc,yPc,zPc)-star.distancePc)<1e-10);
            assert.equal(original.distanceLy,star.distanceLy);
            assert.equal(original.sourceIds,star.sourceIds);
            offsets.set(star.id,Number((star.coordinatesPc.zPc-zPc).toFixed(4)));
        }
    }
    assert.deepEqual(offsets,new Map([['alpha-centauri-b',.04],['sirius-b',.045],['luyten-726-8-b',.035]]));
    assert.equal(JSON.stringify(data.stars),source);
});
