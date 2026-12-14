import { test, expect } from '@playwright/test';

const base = new URL(process.env.BASE_URL || 'https://adrianotothestar.com');
test.skip(!['127.0.0.1','localhost'].includes(base.hostname), 'Preview tests require the local Pages build.');
test.use({reducedMotion:'reduce'});

const labs = ['holographic-xr/ar-star-chart','holographic-xr/surface-explorer'];
const open = async (page,name) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/experimental/'+name+'.html', {waitUntil:'domcontentloaded'});
  await page.evaluate(() => document.fonts.ready);
};
const portrait = async page => page.locator('#xr-study').evaluate(canvas => {
  const {data} = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  let hash = 2166136261;
  for (let i=0; i<data.length; i+=2620) hash = Math.imul(hash ^ data[i], 16777619);
  return hash;
});

for (const route of labs) {
  test('XR fallback is interactive without external modules or device permission: '+route,async ({page}) => {
    const requests = [];
    page.on('request',r => requests.push(new URL(r.url())));
    await page.addInitScript(() => Object.defineProperty(navigator,'xr',{value:undefined}));
    await open(page,route);
    await expect(page.locator('#xr-guidance')).toContainText('unavailable');
    await expect(page.locator('#xr-enter')).not.toBeVisible();
    const initial = await portrait(page);
    const bearing = page.locator('#xr-bearing');
    await bearing.press('End');
    await expect(bearing).toHaveAttribute('aria-valuetext','180 degrees');
    await expect.poll(()=>portrait(page)).not.toBe(initial);
    await bearing.press('ArrowLeft');
    await expect(page.locator('output')).toHaveText('179°');
    await bearing.fill('0');
    await expect.poll(()=>portrait(page)).toBe(initial);
    expect(requests.filter(url=>/xr-core|three\.module|unpkg|jsdelivr/.test(url.href))).toEqual([]);
    await page.setViewportSize({width:320,height:640});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test('support check is separate from a session request and denial preserves the preview: '+route, async ({page}) => {
    // A fake interface in an ephemeral browser only; no physical XR call.
    await page.addInitScript(() => {
      window.requests = 0;
      Object.defineProperty(navigator,'xr',{value:{
        isSessionSupported:async ()=>true,
        requestSession:async () => {window.requests++; throw new Error('Simulated denial');}
      }});
    });
    await open(page,route);
    await page.locator('#xr-prepare').click();
    await expect(page.locator('#xr-enter')).toBeVisible();
    expect(await page.evaluate(()=>window.requests)).toBe(0);
    await page.locator('#xr-enter').click();
    expect(await page.evaluate(()=>window.requests)).toBe(1);
    await expect(page.locator('#xr-guidance')).toContainText('did not start');
    await expect(page.locator('#xr-bearing')).toBeEnabled();
    await expect(page.locator('#container canvas')).toHaveCount(0);
  });
}

test('terrain, ridge and procedural sky shader compile on a flat canvas',async ({page})=>{
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{
    if (message.type()==='error' && /WebGL|THREE|shader/i.test(message.text())) errors.push(message.text());
  });
  await open(page,labs[1]);
  const result = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return null;
    const THREE = await import('/vendor/xr/0.160.1/three.module.min.js');
    const {populateTerrain} = await import('/experimental/holographic-xr/xr-core.js');
    const renderer = new THREE.WebGLRenderer({canvas,context:gl});
    renderer.setSize(384,256,false);
    const camera = new THREE.PerspectiveCamera(70,1.5,.04,110);
    camera.position.y = 1.6;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffe9da,0x526795,1.5));
    populateTerrain(scene);
    renderer.render(scene,camera);
    const pixels = new Uint8Array(384*256*4);
    gl.readPixels(0,0,384,256,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    const colours = new Set();
    for (let i=0; i<pixels.length; i+=28) colours.add((pixels[i]<<16) + (pixels[i+1]<<8) + pixels[i+2]);
    const land = new Set();
    // WebGL readback starts at the bottom. Verify the foreground varies
    // in its own right; an elaborate sky cannot pass a flat-ground check.
    for (let y=10; y<67; y+=2) for (let x=30; x<354; x+=3) {
      const i=(y*384+x)*4;
      land.add((pixels[i]<<16) + (pixels[i+1]<<8) + pixels[i+2]);
    }
    const result = { colours:colours.size, groundColours:land.size,
      error:gl.getError(), triangles:renderer.info.render.triangles };
    camera.rotation.y=.64;
    renderer.render(scene,camera);
    gl.readPixels(0,0,384,256,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    let changed=0;
    for (let y=10; y<67; y+=2) for (let x=30;x<354;x+=3) {
      const i=(y*384+x)*4;
      if(!land.has((pixels[i]<<16) + (pixels[i+1]<<8) + pixels[i+2])) changed++;
    }
    result.newGroundSamples=changed;
    result.rotationError=gl.getError();
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:999999';
    document.body.appendChild(canvas);
    renderer.render(scene,camera);
    return result;
  });
  test.skip(!result,'No WebGL2 for the optional immersive software render.');
  expect(errors).toEqual([]);
  expect(result.error).toBe(0);
  expect(result.colours).toBeGreaterThan(200);
  expect(result.groundColours).toBeGreaterThan(150);
  expect(result.newGroundSamples).toBeGreaterThan(50);
  expect(result.rotationError).toBe(0);
  expect(result.triangles).toBeGreaterThan(32000);
});

const renderers = [
  ['procedural-planets/index','.forge-controls','#water-level'],
  ['fluid-nebula/index','.nebula-controls','#turbulence'],
  ['webgpu-galaxy/galaxy-sim','.ui-overlay','#time-slider'],
  ['webgpu-galaxy/nebula-sim','.ui-overlay','#vorticity']
];
for (const [route, panelSelector, input] of renderers) {
  test('clear view preserves the renderer controls and lab disclosure: '+route,async({page})=>{
    await open(page,route);
    const button = page.locator('#stellar-lab-visibility');
    const panel = page.locator(panelSelector), slider = page.locator(input);
    await expect(button).toBeVisible();
    const start = await slider.inputValue();
    await slider.press('ArrowRight');
    await expect(slider).not.toHaveValue(start);
    const changed = await slider.inputValue();
    await button.click();
    await expect(panel).not.toBeVisible();
    await expect(button).toHaveAccessibleName('Show controls');
    await button.press('Escape');
    await expect(button).toBeFocused();
    await expect(panel).toBeVisible();
    await expect(slider).toHaveValue(changed);
    for (const [width,height] of [[390,844],[320,640],[812,375],[1536,1024]]) {
      await page.setViewportSize({width,height});
      await expect.poll(()=>page.evaluate(()=>{
        const qa=document.querySelector('.ita-lab-disclosure > summary').getBoundingClientRect();
        const toggle=document.querySelector('#stellar-lab-visibility').getBoundingClientRect();
        const region=document.querySelector('#forge-telemetry,#nebula-telemetry,.controls-panel');
        const bounds=region.getBoundingClientRect();
        const clip=region.closest('.ui-overlay')?.getBoundingClientRect();
        const subject={left:bounds.left,right:bounds.right,top:bounds.top,bottom:Math.min(bounds.bottom,clip?.bottom??innerHeight)};
        const intersects=(a,b)=>a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom;
        return [intersects(qa,toggle),intersects(qa,subject),intersects(toggle,subject)];
      })).toEqual([false,false,false]);
    }
    const disclosure = page.locator('.ita-lab-disclosure summary');
    await disclosure.click();
    await expect(page.locator('.ita-lab-disclosure a')).toBeVisible();
    await disclosure.press('Escape');
    await expect(disclosure).toBeFocused();
  });
}

const restrictTo2D = async page => page.addInitScript(() => {
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind,...args) {
    return /^webgl/.test(kind) ? null : getContext.call(this,kind,...args);
  };
});

test('the CPU illustration orbits by keyboard and respects the actual controls',async({page})=>{
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await restrictTo2D(page);
  await open(page,'procedural-planets/index');
  const root=page.locator('#canvas-container'), globe=root.locator('canvas');
  await expect(root).toHaveAttribute('data-renderer','cpu-preview-v5');
  await expect(root).toHaveAttribute('data-illustration','painted');
  await expect(root).toHaveAttribute('data-surface-ready','true');
  await expect(root).toHaveAttribute('data-clouds-ready','true');
  await expect(root).toHaveAttribute('data-surface-width','640');
  for (const [width,height] of [[320,640],[390,844],[844,390],[1536,1024]]) {
    await page.setViewportSize({width,height});
    await expect.poll(()=>page.evaluate(()=>{
      const box=selector=>document.querySelector(selector).getBoundingClientRect();
      const rect=box('#canvas-container canvas');
      const clear=target=>rect.right<=target.left || rect.left>=target.right ||
        rect.bottom<=target.top || rect.top>=target.bottom;
      return clear(box('.forge-controls')) && clear(box('#forge-telemetry')) &&
        rect.width>=120 && rect.top>=0 && rect.bottom<=innerHeight;
    })).toBe(true);
  }
  await page.setViewportSize({width:390,height:844});
  const initial=await page.evaluate(()=>window.planetForgeV5.cpu.yaw);
  await globe.press('ArrowRight');
  expect(await page.evaluate(()=>window.planetForgeV5.cpu.yaw)).toBeGreaterThan(initial);
  await globe.press('=');
  expect(await page.evaluate(()=>window.planetForgeV5.cpu.zoom)).toBeGreaterThan(1);
  await globe.press('Home');
  expect(await page.evaluate(()=>window.planetForgeV5.cpu.zoom)).toBe(1);
  expect(await page.evaluate(()=>window.planetForgeV5.cpu.yaw)).toBe(initial);
  const first=(await globe.boundingBox()).width;
  await page.locator('#stellar-lab-visibility').click();
  await expect.poll(async()=>(await globe.boundingBox()).width).toBeGreaterThanOrEqual(first);
  await page.keyboard.press('Escape');
  await page.locator('#planet-type').selectOption('gas');
  await expect(page.locator('#water-level')).toBeDisabled();
  await expect(root).toHaveAttribute('data-clouds-ready','false');
  await page.locator('#planet-type').selectOption('lava');
  await page.locator('#planet-type').selectOption('ice');
  await page.locator('#planet-type').selectOption('archipelago');
  await expect(page.locator('#water-level')).toBeEnabled();
  await expect(root).toHaveAttribute('data-clouds-ready','true');
  await expect(root).toHaveAttribute('data-surface-ready','true');
  await expect(root).toHaveAttribute('data-illustration','painted');
  await expect(page.locator('#forge-status')).toContainText('archipelago');
  expect(errors).toEqual([]);
});

test('the CPU fluid preview names the grid it actually computes even while paused',async({page})=>{
  await restrictTo2D(page);
  await page.emulateMedia({reducedMotion:'reduce'});
  await open(page,'fluid-nebula/index');
  const status=page.locator('#nebula-telemetry');
  expect(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  await expect(page.locator('#nebula')).toHaveAttribute('data-renderer','cpu-fluid-v5');
  await expect(page.locator('#pause-nebula')).toHaveText('Resume simulation');
  for (const [value,width] of [['high',128],['ultra',192],['balanced',96]]) {
    await page.locator('#quality').selectOption(value);
    await expect(status).toContainText(width+' ×');
    await expect(page.locator('#quality option:checked')).toContainText(width+' columns');
  }
  const canvas=page.locator('#nebula');
  const palette=page.locator('#palette');
  const capture=async value=>{
    await expect(canvas).toHaveAttribute('data-palette',value);
    // Wait for the offscreen paint to reach the visible compositor.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const png=await page.screenshot({animations:'disabled',clip:{x:36,y:340,width:296,height:260}});
    return page.evaluate(async base64=>{
      const src=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
      const image=await createImageBitmap(new Blob([src],{type:'image/png'}));
      const down=new OffscreenCanvas(32,32).getContext('2d');
      down.drawImage(image,0,0,32,32);
      image.close();
      return [...down.getImageData(0,0,32,32).data];
    },png.toString('base64'));
  };
  const change=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/3072;
  const before=await capture('1');
  await palette.selectOption('0');
  const other=await capture('0');
  expect(change(before,other)).toBeGreaterThan(5);
  await palette.selectOption('1');
  const back=await capture('1');
  expect(change(before,back)).toBeLessThan(2);
  await expect(canvas).toHaveAttribute('data-simulation-time','0.000');
});

test('a browser without WebGL or workers keeps the route back to the other labs',async({page})=>{
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await restrictTo2D(page);
  await page.addInitScript(()=>Object.defineProperty(window,'Worker',{value:undefined}));
  for (const route of ['procedural-planets','fluid-nebula']) {
    await open(page,route+'/index');
    await expect(page.locator('aside button').first()).toBeDisabled();
    await expect(page.locator('aside a').first()).toHaveAttribute('href',/projects\.html$/);
    await expect(page.locator('#stellar-lab-visibility')).toBeEnabled();
    await page.locator('#stellar-lab-visibility').click();
    await expect(page.locator('aside')).not.toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('aside')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

const signalRoutes=[
  'connected-cosmos/cosmic-radio','connected-cosmos/p2p-network','native-integration/captains-log',
  'native-integration/telemetry','sentient-browser/hal-interface'
];

test('signal studies keep the controls usable without external resources or implicit permissions', async ({page})=>{
  const failures=[], remote=[];
  page.on('pageerror',error=>failures.push(String(error)));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if (url.origin===base.origin || ['blob:','data:'].includes(url.protocol)) return route.continue();
    remote.push(url.hostname);
    return route.abort();
  });
  await page.addInitScript(()=>{
    const reject=()=>{throw new Error('Unexpected permission request');};
    window.showOpenFilePicker=window.showSaveFilePicker=reject;
    Object.defineProperty(navigator,'serial',{value:{requestPort:reject}});
    window.SpeechRecognition=window.webkitSpeechRecognition=class {start(){reject();}};
  });
  for (const route of signalRoutes) {
    await open(page,route);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.signal-mast a').nth(1)).toHaveAttribute('href','../../projects.html');
    for (const [width,height] of [[320,660],[390,844],[844,390],[1440,980]]) {
      await page.setViewportSize({width,height});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),
        route+': width '+width).toBeLessThanOrEqual(1);
    }
  }
  await expect(page.locator('#connection-status')).toHaveText('ONLINE // LOCAL FALLBACK');
  await expect(page.locator('#webllm-toggle')).not.toBeChecked();
  await expect(page.locator('#cerebras-toggle')).not.toBeChecked();
  expect(remote).toEqual([]);
  expect(failures).toEqual([]);
});

test('radio honours reduced motion, manual input, pause and a missing channel',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.addInitScript(()=>{delete window.BroadcastChannel;});
  await open(page,signalRoutes[0]);
  await expect(page.locator('#signal-strength')).toHaveText('LOCAL ONLY');
  await expect(page.locator('#radio-motion')).toContainText('still trace');
  const pixels=()=>page.locator('#viz').evaluate(n=>n.toDataURL());
  const first=await pixels();
  await expect.poll(()=>page.locator('#peak-value').textContent()).toBe('0.80');
  expect(await pixels()).toBe(first);
  await page.locator('#knob-freq').press('End');
  await expect(page.locator('#frequency-value')).toHaveText('4.0');
  expect(await pixels()).not.toBe(first);
  await page.locator('#knob-gain').press('Home');
  await expect(page.locator('#peak-value')).toHaveText('0.00');
  await page.locator('#radio-pause').click();
  await expect(page.locator('#signal-strength')).toHaveText('PAUSED');
  await page.locator('#radio-pause').click();
  await expect(page.locator('#signal-strength')).toHaveText('LOCAL ONLY');
});

test('two-tab mesh draws actual neighbours and counts received practice packets',async({page,context})=>{
  const other=await context.newPage();
  try {
    await open(page,signalRoutes[1]);
    await open(other,signalRoutes[1]);
    for (const tab of [page,other]) {
      await expect(tab.locator('#peer-list li')).toHaveCount(1);
      await expect(tab.locator('#mesh-arcs text')).toHaveText(await tab.locator('#peer-list li').innerText());
    }
    const id=(await other.locator('#self-label').innerText()).split(' / ').at(-1);
    await expect(page.locator('#mesh-arcs text')).toHaveText(id);
    await page.locator('#broadcast-btn').click();
    await expect(page.locator('#tx-total')).toHaveText('1 sent');
    await expect(other.locator('#rx-total')).toHaveText('1 received');
    await expect(other.locator('#data-log')).toContainText('Received Data Chunk: Practice world 001');
    await expect(other.locator('#data-log')).not.toContainText('Kepler');
    // A page transition retires a tab from the channel, including bfcache.
    await other.goto('about:blank');
    await expect(page.locator('#peer-list li')).toHaveCount(0);
    await expect(page.locator('#mesh-arcs text')).toHaveCount(0);
  } finally { await other.close(); }
});

test('simulated samples reconcile with the plots, history and command state',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'serial',{value:undefined}));
  await open(page,signalRoutes[3]);
  const button=page.locator('#simulate-btn');
  await expect(page.locator('#sample-empty')).toBeVisible();
  await expect(page.locator('#cmd-input')).toBeDisabled();
  await button.click();
  await expect(page.locator('#connect-btn')).toBeDisabled();
  await expect(page.locator('#terminal')).toContainText('[TELEMETRY]');
  await button.click();
  await expect(page.locator('#send-btn')).toBeDisabled();
  await page.locator('#sample-table summary').click();
  const latest=await page.locator('#sample-rows tr').last().locator('td').allInnerTexts();
  expect(latest).toHaveLength(3);
  expect(Number(latest[0])).toBeGreaterThan(0);
  for (const [key,value,unit,low,range] of [['temp',latest[1],'°C',20,5],['pressure',latest[2],'kPa',100,10]]) {
    await expect(page.locator('#'+key+'-value')).toHaveText(value+' '+unit);
    const graph=page.locator('#'+key+'-plot');
    const y=Number(await graph.locator('circle').getAttribute('cy'));
    expect(y).toBeCloseTo(60-54*(Number(value)-low)/range,5);
    await expect(graph).toHaveAttribute('aria-label',new RegExp('^Latest value '+value));
  }
  await expect(page.locator('#terminal')).toContainText('TEMP: '+latest[1]+'C | PRESS: '+latest[2]+'kPa');
});

test('opening a text file never silently copies it to browser drafts; a failed open retains the right destination',async({page})=>{
  await page.addInitScript(()=>{
    window.savedForTest=[];
    let count=0;
    window.showOpenFilePicker=async()=>{
      const name=(++count===1?'first':'second')+'.txt';
      return [{name,getFile:async()=>{
        if (name==='second.txt') throw Error('Unreadable file fixture');
        return {name,text:async()=>'Fixture document'};
      },createWritable:async()=>({
        write:async value=>window.savedForTest.push({name,value}),close:async()=>{}
      })}];
    };
    window.showSaveFilePicker=async()=>{throw Error('unexpected picker');};
  });
  await open(page,signalRoutes[2]);
  await page.locator('#open-btn').click();
  await expect(page.locator('#current-file')).toHaveText('first.txt');
  await expect(page.locator('#editor')).toHaveValue('Fixture document');
  await page.locator('#open-btn').click();
  await expect(page.locator('#status-msg')).toContainText('Could not open');
  const editor=page.locator('#editor');
  await editor.fill('Fixture document\nSecond line.');
  await expect(page.locator('#ln-count')).toHaveText('2');
  await expect(page.locator('#words')).toHaveText('4 words');
  await page.locator('#save-btn').click();
  await expect(page.locator('#status-msg')).toHaveText('Saved successfully');
  const result=await page.evaluate(()=>({writes:window.savedForTest,draft:localStorage.getItem('ita-captains-log-draft')}));
  expect(result).toEqual({writes:[{name:'first.txt',value:'Fixture document\nSecond line.'}],draft:null});
});
