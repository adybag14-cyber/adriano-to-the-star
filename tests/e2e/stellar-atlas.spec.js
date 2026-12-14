import { test, expect } from '@playwright/test';

const base = new URL(process.env.BASE_URL || 'https://adrianotothestar.com');
test.skip(!['127.0.0.1','localhost'].includes(base.hostname), 'The feature-branch candidate must be tested on loopback.');

const home = async page => {
  await page.goto('/index.html', {waitUntil:'domcontentloaded'});
  await expect(page.locator('.scene-buttons')).toBeVisible();
  await expect.poll(() => page.locator('.planet-texture').evaluate(img => img.naturalWidth)).toBeGreaterThan(1000);
};

test('the hero lens draws changing pixels, obeys pause and restores after context loss', async ({page}) => {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const faults = [];
  page.on('pageerror', err => faults.push(err.message));
  page.on('console', msg => { if (msg.text().includes('[Orrery]')) faults.push(msg.text()); });
  await home(page);
  const lens = page.locator('.orbital-lens');
  const stage = page.locator('.hero-stage');
  const supported = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl) && !navigator.connection?.saveData && !(navigator.deviceMemory <= 2);
  });
  if (supported) {
    await expect(stage).toHaveAttribute('data-lens','webgl2', {timeout:15000});
    expect(await lens.evaluate(el => el.width * el.height)).toBeLessThanOrEqual(1700000);
    const sample = async () => lens.evaluate(el => new Promise(resolve => {
      // Capture the presentation canvas in the same frame as the application's
      // draw, not a stale, cleared back buffer from a different browser frame.
      const copy = document.createElement('canvas');
      const ctx = copy.getContext('2d', {willReadFrequently:true});
      copy.width = 120;
      copy.height = 80;
      let tries = 0;
      const read = () => {
        ctx.drawImage(el,0,0,120,80);
        const bytes = ctx.getImageData(0,0,120,80).data;
        let bright = 0;
        for (let i = 0; i < bytes.length; i += 4) if (bytes[i] + bytes[i+1] + bytes[i+2] > 95) bright++;
        if (bright || tries++ > 40) resolve({ bright, frame:copy.toDataURL() });
        else requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    }));
    const first = await sample();
    expect(first.bright).toBeGreaterThan(200);
    await page.mouse.move(640,360);
    await page.waitForTimeout(500);
    const second = await sample();
    expect(second.bright).toBeGreaterThan(200);
    expect(first.frame === second.frame).toBeFalsy();
    const canLose = await lens.evaluate(el => {
      const ext = el.getContext('webgl2').getExtension('WEBGL_lose_context');
      if (!ext) return false;
      el.addEventListener('webglcontextlost', () => setTimeout(() => ext.restoreContext(), 550), {once:true});
      ext.loseContext();
      return true;
    });
    if (canLose) {
      await expect(stage).toHaveAttribute('data-lens','poster');
      await expect(page.locator('.planet-texture')).toBeVisible();
      await expect(stage).toHaveAttribute('data-lens','webgl2', {timeout:15000});
    }
  }
  await page.locator('#observatory-motion').click();
  await expect(lens).toBeHidden();
  await expect(stage).toHaveAttribute('data-lens','poster');
  await page.getByRole('button',{name:'Next illustration'}).click();
  await expect(page.locator('.stage-caption')).toContainText('A spiral galaxy');
  await expect(lens).toBeHidden();
  await page.locator('#observatory-motion').click();
  await expect(stage).toHaveAttribute('data-lens', supported ? 'webgl2' : 'poster');
  expect(faults).toEqual([]);
});

test('keyboard changes views without a GPU; system motion changes preserve slide and language', async ({page}) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
      return kind === 'webgl2' ? null : get.call(this,kind,...args);
    };
  });
  await home(page);
  await expect(page.locator('.orbital-lens')).toBeHidden();
  const next = page.getByRole('button',{name:'Next illustration'});
  await next.focus();
  for (const [action,name,image] of [['ArrowLeft','Orbital approach','landfall'],['Enter','Kepler-452 b','rings'],['ArrowRight','A spiral galaxy','andromeda']]) {
    await next.press(action);
    await expect(page.locator('.stage-caption strong')).toHaveText(name);
    await expect(page.locator('.planet-texture')).toHaveAttribute('src',new RegExp(image + '\\.webp'));
    await expect(next).toBeFocused();
  }
  await page.evaluate(() => window.i18n().setLanguage('es'));
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('#observatory-motion')).toHaveText('Reduced motion');
  await expect(page.locator('.stage-caption strong')).toHaveText('A spiral galaxy');
  await expect(page.locator('html')).toHaveAttribute('lang','es');
  await expect(page.locator('#hero-title b')).toBeHidden();
  await expect(page.locator('.planet-texture')).toBeVisible();
});

test('broken optional media cannot replace the last complete view or disable navigation', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/images/stellar/andromeda.webp*', route => route.abort());
  await home(page);
  await page.getByRole('button',{name:'Next illustration'}).click();
  await expect(page.locator('.stage-caption')).toContainText('Other view unavailable');
  await expect(page.locator('.planet-texture')).toHaveAttribute('src',/rings\.webp/);
  await page.getByRole('button',{name:'Previous illustration'}).click();
  await expect(page.locator('.stage-caption')).toContainText('Orbital approach');
  await expect(page.locator('.hero a.button-primary')).toHaveAttribute('href','database.html');
});

test('compact navigation does not cover controls or text at narrow and translated widths', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await home(page);
  for (const width of [320,360,390,430,760,1180,1536]) {
    await page.setViewportSize({width,height:844});
    for (const language of ['es','en']) {
      await page.evaluate(lang => window.i18n().setLanguage(lang),language);
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => page.evaluate(() => {
        const controls = ['.site-header .brand','#observatory-motion','#theme-toggle-btn','#minimize-player','.ita-language-toggle','.mobile-menu summary','.nav-cta'];
        const boxes = controls.map(sel => document.querySelector(sel)?.getBoundingClientRect()).filter(box => box?.width);
        return {
          overflow:document.documentElement.scrollWidth > innerWidth + 1,
          outside:boxes.some(rect => rect.left < -1 || rect.right > innerWidth+1),
          overlap:boxes.some((a,i) => boxes.slice(i+1).some(b =>
            a.left < b.right-1 && b.left < a.right-1 && a.top < b.bottom-1 && a.bottom > b.top+1)),
          copy:document.querySelector('#hero-title').getBoundingClientRect().top < document.querySelector('.site-header').getBoundingClientRect().bottom,
        };
      }), width + 'px, ' + language).toEqual({overflow:false,outside:false,overlap:false,copy:false});
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator('#minimize-player').click();
  await expect(page.locator('#player-content')).toBeVisible();
  await page.locator('.mobile-menu summary').click();
  await expect(page.locator('#player-content')).toBeHidden();
  await expect(page.locator('.mobile-menu nav')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.mobile-menu nav')).toBeHidden();
  await expect(page.locator('.mobile-menu summary')).toBeFocused();
});

test('the unenhanced hero remains an operable link with a real local poster', async ({browser}) => {
  const context = await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
  try {
    const page = await context.newPage();
    await page.goto(new URL('/index.html',base).href);
    await expect(page.locator('.planet-texture')).toBeVisible();
    await expect(page.locator('.hero a.button-primary')).toBeVisible();
    await expect(page.locator('.scene-buttons')).toBeHidden();
    await expect(page.locator('.passage-world')).toHaveCSS('background-image',/landfall\.webp/);
    await expect(page.locator('.final-orbit')).toHaveCSS('background-image',/andromeda\.webp/);
    await page.locator('.hero a.button-primary').click();
    await expect(page).toHaveURL(/database\.html/);
    await expect(page.locator('main h1')).toBeVisible();
  } finally {
    await context.close();
  }
});

const arrivalResources = page => page.evaluate(() => {
  const sizes = entries => entries.reduce((sum,entry)=>sum+entry.encodedBodySize,0);
  const network = performance.getEntriesByType('resource');
  const art = network.filter(entry=>/\/images\/stellar\/[^/]+\.webp$/.test(new URL(entry.name).pathname));
  const navigation=performance.getEntriesByType('navigation')[0];
  return {
    size:[innerWidth,innerHeight], scrollY, dataLens:document.querySelector('.hero-stage')?.dataset.lens,
    resourceBytes:sizes(network)+(navigation?.encodedBodySize||0),
    artBytes:sizes(art),
    plates:art.map(item=>[new URL(item.name).pathname.split('/').at(-1), item.initiatorType, item.encodedBodySize]),
  };
});

// The eager arrival and links do not depend on decorative CSS images from
// below the fold. Scroll restores original bytes, not a substitute scene.
test('lower artwork waits while the arrival poster and links remain available', async ({page},proof) => {
  const artRequests = new Set();
  page.on('request',request=>{
    const u=new URL(request.url());
    if(u.origin===base.origin && /\/images\/stellar\/[^/]+\.webp$/.test(u.pathname)) artRequests.add(u.pathname.split('/').pop());
  });
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await home(page);
  const root=page.locator('html');
  const hero=page.locator('.planet-texture');
  const chart=page.locator('.route-chart');
  const passage=page.locator('.passage-world');
  const final=page.locator('.final-orbit');
  await expect(root).toHaveAttribute('data-stellar-art','deferred');
  await expect(hero).toHaveAttribute('src',/rings\.webp$/);
  await expect(page.locator('.hero a.button-primary')).toBeVisible();
  await expect(passage).not.toHaveAttribute('data-plate-ready');
  await expect(final).not.toHaveAttribute('data-plate-ready');
  expect(artRequests.has('rings.webp')).toBe(true);
  expect(artRequests.has('landfall.webp')).toBe(false);
  expect(artRequests.has('pulsar.webp')).toBe(false);
  await page.waitForTimeout(450);
  const first=await arrivalResources(page);
  expect(first.scrollY).toBe(0);
  expect(first.plates.some(([name])=>name==='landfall.webp'||name==='pulsar.webp')).toBe(false);
  await proof.attach('arrival-mobile-before-scroll',{
    body:Buffer.from(JSON.stringify(first,null,2)),contentType:'application/json'
  });
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toHaveAttribute('data-plate-ready','');
  await expect.poll(()=>chart.evaluate(el=>getComputedStyle(el,'::before').backgroundImage)).toContain('andromeda.webp');
  await expect.poll(()=>artRequests.has('andromeda.webp')).toBe(true);
  await passage.scrollIntoViewIfNeeded();
  await expect(passage).toHaveAttribute('data-plate-ready','');
  await expect(passage).toHaveCSS('background-image',/landfall\.webp/);
  await expect.poll(()=>artRequests.has('landfall.webp')).toBe(true);
  await proof.attach('lazy-passage-after-scroll-390',{
    body:await page.locator('.passage-section').screenshot({type:'jpeg',quality:87,animations:'disabled'}),contentType:'image/jpeg'
  });
  await final.scrollIntoViewIfNeeded();
  await expect(final).toHaveAttribute('data-plate-ready','');
  await expect(final).toHaveCSS('background-image',/andromeda\.webp/);
  await expect(hero).toHaveAttribute('src',/rings\.webp$/);
});

// A fresh desktop page is measured separately from the mobile scroll test.
// This proves which actual bytes fire, not a public-speed or FPS number.
test('desktop arrival keeps far panels out of the first artwork receipt', async ({page},proof) => {
  await page.setViewportSize({width:1536,height:1024});
  await page.emulateMedia({reducedMotion:'reduce'});
  await home(page);
  await expect(page.locator('html')).toHaveAttribute('data-stellar-art','deferred');
  await page.waitForTimeout(450);
  const first=await arrivalResources(page);
  expect(first.scrollY).toBe(0);
  expect(first.plates.some(([name])=>name==='rings.webp')).toBe(true);
  expect(first.plates.some(([name])=>name==='landfall.webp')).toBe(false);
  expect(first.plates.some(([name])=>name==='pulsar.webp')).toBe(false);
  await proof.attach('arrival-desktop-before-scroll',{
    body:Buffer.from(JSON.stringify(first,null,2)),contentType:'application/json'
  });
});

test('older browser without an intersection observer keeps static lower artwork', async ({page}) => {
  await page.addInitScript(()=>{ delete globalThis.IntersectionObserver; });
  await page.goto('/index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('html')).not.toHaveAttribute('data-stellar-art');
  await expect(page.locator('.passage-world')).toHaveCSS('background-image',/landfall\.webp/);
  await expect(page.locator('.final-orbit')).toHaveCSS('background-image',/andromeda\.webp/);
});
