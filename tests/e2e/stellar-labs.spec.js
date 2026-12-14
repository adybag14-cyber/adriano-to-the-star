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
    const result = { colours:colours.size, error:gl.getError(), triangles:renderer.info.render.triangles };
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:999999';
    document.body.appendChild(canvas);
    renderer.render(scene,camera);
    return result;
  });
  test.skip(!result,'No WebGL2 for the optional immersive software render.');
  expect(errors).toEqual([]);
  expect(result.error).toBe(0);
  expect(result.colours).toBeGreaterThan(200);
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
