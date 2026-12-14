import { test, expect } from '@playwright/test';

const base = new URL(process.env.BASE_URL || 'https://adrianotothestar.com');
test.skip(!['127.0.0.1','localhost'].includes(base.hostname), 'Run against a local Pages artifact.');

test('the tracker ruler reflects rounded values from its accessible table, not a sampled render', async ({page}) => {
  await page.goto('/tracker.html', {waitUntil:'domcontentloaded'});
  const scale = page.locator('.tracker-ruler');
  await expect(scale).toBeVisible();
  if (!(await scale.evaluate(node => node.open))) await scale.locator('summary').click();
  const chart = await scale.evaluate(node => Array.from(node.querySelectorAll('li'), row => ({
    name: row.firstElementChild.textContent,
    text: row.lastElementChild.textContent,
    percent: parseFloat(row.querySelector('.tracker-range-line').style.getPropertyValue('--distance')),
  })));
  const rows = await page.locator('#tracker-static-fallback tbody').evaluate(node =>
    Array.from(node.rows, row => [row.cells[0].textContent.trim(),row.cells[1].textContent.trim()]));
  expect(chart).toHaveLength(6);
  const ceiling = Math.ceil(parseFloat(chart.at(-1).text));
  for (const [i,bar] of chart.entries()) {
    expect(rows).toContainEqual([bar.name,bar.text]);
    expect(bar.text).toMatch(/^\d+(\.\d+)? ly$/);
    expect(bar.percent).toBeCloseTo(parseFloat(bar.text)*100/ceiling,4);
    expect(bar.percent).toBeLessThanOrEqual(100);
    if (i) expect(bar.percent).toBeGreaterThanOrEqual(chart[i - 1].percent);
  }
  for (const width of [320,390,768,942,1180,1440]) {
    await page.setViewportSize({width,height:890});
    await expect.poll(() => page.evaluate(() => {
      const children = document.querySelectorAll('.tracker-ruler li > span, .tracker-header button, .tracker-header a');
      return Array.from(children).filter(el => {
        const box = el.getBoundingClientRect();
        return box.width && el.matches(':not([hidden])') && getComputedStyle(el).visibility === 'visible' &&
          (box.right > innerWidth + 1 || box.left < -1);
      }).map(el => el.outerHTML.slice(0,125));
    }), 'visible chart/navigation outside viewport, width ' + width).toEqual([]);
  }
});

test('the tracker table works with scripts turned off and the optional plot absent',async ({ browser }) => {
  const context = await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
  try {
    const page = await context.newPage();
    await page.goto(new URL('/tracker.html',base).href);
    await expect(page.locator('.tracker-ruler')).toBeHidden();
    await expect(page.locator('#tracker-static-fallback tbody tr').first()).toContainText('Proxima Centauri');
    await expect(page.locator('#tracker-static-fallback table')).toBeVisible();
    await expect(page.locator('#tracker-methods')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('narrow menu opens Systems Atlas, counts matches and restores keyboard focus', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/about.html', {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.i18n?.().ready);
  const summary = page.locator('summary[aria-label="Open navigation"]');
  await summary.press('Enter');
  const trigger = page.locator('.mobile-menu [data-atlas-trigger]');
  await expect(trigger).toBeVisible();
  await trigger.press('Enter');
  const search = page.locator('#ita-atlas-search');
  await expect(search).toBeFocused();
  const count = page.locator('#ita-atlas-overlay .ita-atlas-status b');
  const total = Number(await count.textContent());
  expect(total).toBeGreaterThan(20);
  await search.fill('absentqueryXY473221');
  await expect(count).toHaveText('0 / ' + total);
  const worlds = page.locator('.ita-atlas-link[data-route="database.html"]');
  await search.fill('planet');
  await expect(worlds).toBeVisible();
  await search.fill('CATÁLOGO planetas');
  await expect(worlds).toBeVisible();
  await search.fill('pioneer colony');
  await expect(page.locator('.ita-atlas-link[data-route="exoplanet-pioneer.html"]')).toBeVisible();
  await expect(worlds).toBeHidden();
  await search.fill('database');
  const matches = page.locator('#ita-atlas-overlay .ita-atlas-link:visible');
  const n = await matches.count();
  expect(n).toBeGreaterThan(0);
  await expect(count).toHaveText(n + ' / ' + total);
  await search.press('ArrowDown');
  await expect(matches.first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ita-atlas-overlay')).toBeHidden();
  await expect(page.locator('.mobile-menu summary')).toBeFocused();
  await expect(page.locator('.mobile-menu nav')).toBeHidden();
});

test('offline retry has an internal target and a readable standalone layout without shared assets', async ({page}) => {
  await page.route('**/*', route => route.request().isNavigationRequest() ? route.continue() : route.abort());
  await page.goto('/offline.html',{waitUntil:'domcontentloaded'});
  const retry = page.getByRole('link',{name:'Retry connection'});
  await expect(retry).toBeVisible();
  await expect(page.locator('.offline-orbit h1')).toContainText('offline');
  const response = page.waitForResponse(r => r.request().isNavigationRequest() && r.url() === page.url());
  await retry.click();
  expect((await response).status()).toBe(200);
});

test('Pioneer offers working alternatives when the 3D surface is unavailable', async ({page}) => {
  const dialogs = [];
  page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (/webgl/i.test(kind)) return null;
      return original.call(this, kind, ...args);
    };
  });
  await page.goto('/exoplanet-pioneer.html', {waitUntil:'load'});
  const arrival = page.locator('#ep-arrival');
  await expect(arrival).toBeVisible();
  await expect(arrival.locator('[role="status"]')).toContainText('WebGL');
  await expect(page.locator('#ep-touch-controls')).toBeHidden();
  for (const [width,height] of [[320,650],[844,390],[1536,960]]) {
    await page.setViewportSize({width,height});
    const size = await arrival.evaluate(node => [node.clientWidth,node.scrollWidth]);
    expect(size[1]).toBeLessThanOrEqual(size[0] + 1);
    await page.locator('#ep-retry').click({trial:true});
    await arrival.getByRole('link',{name:'Explore the sky'}).click({trial:true});
  }
  expect(dialogs).toEqual([]);
  await arrival.getByRole('link',{name:'World database'}).click();
  await expect(page).toHaveURL(/\/database\.html/);
});

test('Pioneer names a local text route without scripts', async ({browser}) => {
  const context = await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:650}});
  try {
    const page = await context.newPage();
    await page.goto(new URL('/exoplanet-pioneer.html',base).href);
    await expect(page.locator('#ep-no-script')).toBeVisible();
    await page.getByRole('link',{name:'Read the nearby star table'}).click();
    await expect(page.locator('#tracker-static-fallback tbody tr').first()).toContainText('Proxima Centauri');
  } finally { await context.close(); }
});

test('the texture fallback renders one globe inside the measured mobile frame', async ({page}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (/webgl/i.test(kind)) return null;
      return original.call(this, kind, ...args);
    };
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/education.html',{waitUntil:'domcontentloaded'});
  const viewer = page.locator('#viewer-container');
  const globe = viewer.locator('canvas:not(#education-sky)');
  await expect(viewer).toHaveAttribute('data-renderer','cpu-textured');
  await expect(viewer).toHaveAttribute('data-surface-ready','true');
  await expect(viewer).toHaveAttribute('data-surface-width',/^[1-9]\d+$/);
  expect(await viewer.evaluate(node => getComputedStyle(node,'::before').display)).toBe('none');
  await expect(globe).toHaveCount(1);
  const centred = () => expect.poll(() => globe.evaluate(canvas => {
    const b = canvas.getBoundingClientRect();
    const low = document.querySelector('#education-sky-status').getBoundingClientRect().bottom;
    const high = document.querySelector('#data-overlay').getBoundingClientRect().top;
    return Math.abs((b.top + b.bottom - low - high) * .5);
  })).toBeLessThan(1);
  await centred();
  await page.locator('#education-details-toggle').click();
  await centred();
  await page.locator('#education-details-toggle').click();
  await page.setViewportSize({width:320,height:690});
  await centred();
  const bounds = await globe.boundingBox();
  expect(bounds.height).toBeGreaterThan(145);

  // At medium desktop sizes the old window-centred globe could underlap
  // the right evidence card. Measure the actual rendered content area.
  await page.setViewportSize({width:1100,height:760});
  const frame = () => globe.evaluate(canvas => {
    const b=canvas.getBoundingClientRect(), side=document.getElementById('ui-sidebar');
    const right=document.getElementById('data-overlay').getBoundingClientRect().left-16;
    const left=side.classList.contains('active') ? side.offsetLeft+side.offsetWidth+18 : 22;
    return {left,right,globeLeft:b.left,globeRight:b.right,centreError: Math.abs((b.left+b.right-right-left)*.5)};
  });
  await expect.poll(async()=>(await frame()).centreError).toBeLessThan(1);
  const opened=await frame();
  expect(opened.globeLeft).toBeGreaterThanOrEqual(opened.left-1);
  expect(opened.globeRight).toBeLessThanOrEqual(opened.right+1);
  await page.locator('#education-menu-toggle').press('Enter');
  await expect.poll(async()=>(await frame()).centreError).toBeLessThan(1);
  expect((await frame()).globeLeft).toBeLessThan(opened.globeLeft-100);
});

async function trackerWithoutWebGL(page) {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      return /webgl/i.test(kind) ? null : get.call(this,kind,...options);
    };
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/tracker.html',{waitUntil:'domcontentloaded'});
  const canvas=page.locator('.tracker-canvas[data-projection="orthographic"]');
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  return canvas;
}

async function fingerprint(plate) {
  return plate.evaluate(async canvas => {
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let hash=0, marked=0;
    for (let i=3;i<pixels.length;i+=4) {
      if (pixels[i]>180) marked++;
      hash=(Math.imul(hash,31)+pixels[i])>>>0;
    }
    return {hash,marked};
  });
}

test('tracker without GL rotates by keyboard, stops at rest and inspects the origin',async ({page}) => {
  const errors=[];
  page.on('pageerror',error => errors.push(String(error)));
  const canvas=await trackerWithoutWebGL(page);
  await expect(page.locator('.tracker-diagnostics')).toContainText('Canvas 2D');
  await expect(page.getByRole('button',{name:'Drift paused by preference'})).toBeDisabled();
  await expect(page.locator('#tracker-static-fallback')).toBeHidden();
  await expect.poll(async ()=>(await fingerprint(canvas)).marked).toBeGreaterThan(300);
  const start=await fingerprint(canvas);
  expect(await fingerprint(canvas)).toEqual(start);
  await canvas.press('ArrowLeft');
  expect((await fingerprint(canvas)).hash).not.toBe(start.hash);
  await canvas.press('Home');
  expect(await fingerprint(canvas)).toEqual(start);
  await canvas.click();
  await expect(page.locator('#tracker-detail-title')).toHaveText('Sun');
  await expect(page.locator('.tracker-coordinate-block')).toContainText('No sky direction');
  await canvas.press('Enter');
  await expect(page.locator('#tracker-detail-title')).toBeFocused();
  await page.locator('#neighbourhood-tab').press('ArrowRight');
  await expect(page.locator('#discoveries-tab')).toBeFocused();
  await expect(page.locator('#discoveries-panel')).toBeVisible();
  await page.locator('#discoveries-tab').press('Home');
  await expect(page.locator('#neighbourhood-tab')).toBeFocused();
  await expect(canvas).toBeVisible();
  await expect(page.locator('#tracker-detail-title')).toHaveText('Sun');
  expect(errors).toEqual([]);
});

test('teaching offsets are optional and never silently change table or detail distances',async ({page}) => {
  // Remove Three itself as well as the context, exercising independent boot.
  await page.route('**/three.min.js',route=>route.abort());
  const plate=await trackerWithoutWebGL(page);
  const pair=page.getByRole('checkbox',{name:'Separate binary companions for clarity'});
  await expect(pair).toBeChecked();
  const message=page.locator('.tracker-pair-note [role="status"]');
  for (const name of ['Alpha Centauri B','Sirius B','Luyten 726-8 B']) {
    await expect(message).toContainText(name);
  }
  await page.locator('#tracker-search').fill('Sirius B');
  await expect(page.locator('#tracker-detail-title')).toHaveText('Sirius B');
  await expect(page.locator('.tracker-offset-note')).toContainText('+0.045 pc along Z');
  await expect(message).not.toContainText('Alpha Centauri');
  const table=page.locator('#neighbourhood-panel tbody');
  const before=await table.innerText();
  const facts=await page.locator('.tracker-facts').innerText();
  const coord=await page.locator('.tracker-coordinate-block code').textContent();
  await pair.press('Space');
  await expect(pair).not.toBeChecked();
  await expect(message).toContainText('without display offsets');
  expect(await table.innerText()).toBe(before);
  expect(await page.locator('.tracker-facts').innerText()).toBe(facts);
  expect(await page.locator('.tracker-coordinate-block code').textContent()).toBe(coord);
  await page.locator('#tracker-search').fill('Proxima');
  await expect(pair).toHaveCount(0);
  await expect(page.locator('#tracker-detail-title')).toHaveText('Proxima Cen');
  await page.locator('#tracker-search').fill('nonexistent-system-4be4');
  await expect(page.locator('.tracker-empty')).toBeVisible();
  await expect(plate).toHaveCount(0);
  await page.locator('#tracker-search').fill('');
  await expect(plate).toHaveCount(1);
});

test('tracker restores the static catalogue if no canvas is available',async ({page})=>{
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = function () { return null; };
  });
  await page.goto('/tracker.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#tracker-react-root')).toHaveAttribute('data-tracker-error','true');
  await expect(page.locator('#tracker-boot-status')).toContainText('remains available');
  await expect(page.locator('#tracker-static-fallback tbody tr').first()).toContainText('Proxima Centauri');
  await expect(page.locator('#tracker-static-fallback table')).toBeVisible();
});

test('tracker context loss preserves the current filter, selection and keyboard focus',async ({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/tracker.html',{waitUntil:'domcontentloaded'});
  const canvas=page.locator('.tracker-canvas');
  await expect(canvas).toBeVisible();
  const projection=await canvas.getAttribute('data-projection');
  test.skip(projection!=='perspective','Requires WebGL or a software WebGL implementation.');
  await page.locator('#tracker-search').fill('Proxima');
  await expect(page.locator('#tracker-detail-title')).toHaveText('Proxima Cen');
  await canvas.press('ArrowRight');
  const supported=await canvas.evaluate(node=>{
    const gl=node.getContext('webgl2')||node.getContext('webgl');
    const loss=gl?.getExtension('WEBGL_lose_context');
    loss?.loseContext();
    return Boolean(loss);
  });
  test.skip(!supported,'WEBGL_lose_context unavailable.');
  await expect(canvas).toHaveAttribute('data-projection','orthographic');
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toBeFocused();
  await expect(page.locator('#tracker-search')).toHaveValue('Proxima');
  await expect(page.locator('#tracker-detail-title')).toHaveText('Proxima Cen');
  await expect(page.locator('#tracker-react-root')).toHaveAttribute('aria-busy','false');
  await expect(page.locator('#tracker-static-fallback')).toBeHidden();
});

test('Education keeps privacy notice clickable inside the phone controls, not over the globe',async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/education.html',{waitUntil:'domcontentloaded'});
  const toggle=page.locator('#education-menu-toggle');
  const controls=page.locator('#ui-sidebar');
  await expect(controls).toHaveAttribute('inert','');
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  const link=page.locator('#ui-sidebar .ita-policy-links a');
  await expect(link).toHaveAttribute('href','privacy.html');
  await link.focus();
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  await link.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(controls).toHaveAttribute('inert','');
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await link.click();
  await expect(page).toHaveURL(/\/privacy\.html/);
});


test('star-map artwork is opt-in, does not relabel the data and has a 2D mode',async({page})=>{
  await page.addInitScript(()=>{
    const context=HTMLCanvasElement.prototype.getContext;
    window.illustrationContextCalls=0;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      if (this.id==='star-map-cosmos' && /^webgl/.test(kind)) {
        window.illustrationContextCalls++;
        return null;
      }
      return context.call(this,kind,...args);
    };
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/star-maps.html',{waitUntil:'domcontentloaded'});
  const camera=page.locator('#star-map');
  await expect(camera).toBeVisible();
  await page.locator('#stellar-map-search').fill('TRAPPIST');
  await expect(page.locator('#stellar-map-name')).toHaveText('TRAPPIST-1');
  await page.locator('#stellar-map-projection').selectOption('yz');
  await expect(camera).toHaveAttribute('aria-label',/YZ projection/);
  const position=await camera.getAttribute('aria-label');
  const controls=page.getByRole('checkbox',{name:'Illustrated background'});
  const badge=page.locator('#stellar-map-backdrop-status');
  const canvas=page.locator('#star-map-cosmos');
  const text=page.locator('.stellar-map-layer-note');
  const actual=page.locator('.stellar-map-detail');
  const original=await actual.innerText();
  await expect(controls).not.toBeChecked();
  await expect(canvas).toBeHidden();
  await expect(badge).toContainText('catalogue objects only');
  expect(await page.evaluate(()=>window.illustrationContextCalls)).toBe(0);
  const fingerprint=()=>camera.evaluate(n=>n.toDataURL());
  const proof=await fingerprint();
  await controls.press('Space');
  await expect(controls).toBeChecked();
  await expect(badge).toContainText('points are not observations');
  await expect(text.getByRole('link',{name:'nearby-star tracker'})).toHaveAttribute('href','tracker.html');
  await expect.poll(async()=>await fingerprint()).not.toBe(proof);
  expect(await actual.innerText()).toBe(original);
  expect(await camera.getAttribute('aria-label')).toBe(position);
  expect(await page.evaluate(()=>window.illustrationContextCalls)).toBe(1);
  await controls.press('Space');
  await expect.poll(async()=>await fingerprint()).toBe(proof);
  await expect(badge).toContainText('catalogue objects only');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
