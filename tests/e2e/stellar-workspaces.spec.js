import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const base = new URL(process.env.BASE_URL || 'https://adrianotothestar.com');
test.skip(!['127.0.0.1','localhost'].includes(base.hostname), 'Preview tests require the local Pages build.');
test.use({ timezoneId: 'Europe/London', reducedMotion: 'reduce' });

const visit = async (page, route, width = 390) => {
  await page.setViewportSize({width,height:844});
  await page.goto('/' + route + '.html', {waitUntil:'domcontentloaded'});
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#universal-graphics-canvas')).toHaveCount(0);
};

async function inBounds(page, selector) {
  await expect.poll(() => page.locator(selector).evaluateAll(nodes => {
    return nodes.filter(node => {
      const box = node.getBoundingClientRect();
      return box.width && (box.left < -1 || box.right > innerWidth+1 ||
        (node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 2));
    }).map(node => node.id || node.className);
  }), selector).toEqual([]);
}

test('seven-day calendar spans leap February and keeps keyboard focus across months', async ({page}) => {
  await page.clock.setFixedTime(new Date('2028-01-31T12:00:00Z'));
  await visit(page, 'event-calendar', 320);
  const date = page.locator('#calendar-view [data-calendar-date][aria-pressed=true]');
  await expect(page.locator('#calendar-source button')).toBeVisible();
  await expect(date).toHaveAccessibleName(/January 31, 2028/);
  await page.locator('#next-month').click();
  await expect(date).toHaveAccessibleName(/February 29, 2028/);
  await expect(page.locator('.calendar-weekdays .weekday')).toHaveCount(7);
  await expect(page.locator('.calendar-day[tabindex="0"]')).toHaveCount(1);
  for (const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:844});
    await inBounds(page, '.calendar-grid, .calendar-weekdays, .calendar-day, .calendar-controls button');
    const cells = await page.locator('.calendar-day').evaluateAll(nodes =>
      nodes.slice(0,7).map(node => node.getBoundingClientRect().toJSON()));
    expect(new Set(cells.map(cell => cell.y)).size).toBe(1);
    expect(cells.every(cell => cell.width >= 24 && cell.height >= 44)).toBeTruthy();
    expect(cells[6].right).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({width:390,height:844});
  await date.focus();
  await page.keyboard.press('ArrowRight');
  await expect(date).toBeFocused();
  await expect(date).toHaveAccessibleName(/March 1, 2028/);
  await page.keyboard.press('ArrowUp');
  await expect(date).toHaveAccessibleName(/February 23, 2028/);
  await page.keyboard.press('Home');
  await expect(date).toHaveAccessibleName(/February 20, 2028/);
  await page.keyboard.press('End');
  await expect(date).toHaveAccessibleName(/February 26, 2028/);
  await page.keyboard.press('PageDown');
  await expect(date).toHaveAccessibleName(/March 26, 2028/);
  await page.keyboard.press('ArrowRight');
  await expect(date).toHaveAccessibleName(/March 27, 2028/);
  await page.keyboard.press('Tab');
  await expect(page.locator('.show-date')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#view-day')).toBeFocused();
  await expect(page.locator('.day-header')).toContainText('March 27, 2028');
});

test('calendar snapshot jump and source dialogue work without opening an external link', async ({page}) => {
  await visit(page, 'event-calendar');
  await page.locator('#calendar-source button').click();
  await expect(page.locator('.calendar-day[aria-pressed=true]')).toBeFocused();
  await expect(page.locator('.calendar-readout')).toContainText(/[1-9]\d* events? in this snapshot/);
  await page.locator('.show-date').click();
  const opener = page.locator('.day-event-card').first();
  await opener.click();
  const dialog = page.getByRole('dialog', {name:/./});
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.close-details')).toBeFocused();
  await expect(dialog.locator('a')).toHaveAttribute('href', /^https:\/\//);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await page.locator('#view-list').click();
  await expect(page.locator('#next-month')).toBeHidden();
  await page.locator('#view-week').click();
  await expect(page.locator('#next-month')).toBeVisible();
  await expect(page.locator('.week-day')).toHaveCount(7);
});

test('offline calendar does not turn an unavailable snapshot into a zero measurement', async ({page}) => {
  await page.route('**/data/space-feeds.json*', route => route.abort());
  await visit(page, 'event-calendar');
  await expect(page.locator('#calendar-source')).toContainText(/empty or offline/);
  await expect(page.locator('.calendar-readout')).not.toContainText('0 events');
  await expect(page.locator('.sidebar-event')).toHaveCount(0);
  await expect(page.locator('.calendar-day')).not.toHaveCount(0);
});

test('the two chart tables, mobile view and download agree on catalogue denominators', async ({page}) => {
  await visit(page, 'database-analytics', 320);
  await expect(page.locator('#database-analytics-status')).toHaveText('Analysis complete.');
  const tables = page.locator('.catalogue-series');
  await expect(tables).toHaveCount(2);
  await expect(tables.first()).toHaveAccessibleName('Catalogue classification');
  await expect(tables.last()).toHaveAccessibleName('Disposition score distribution');
  await inBounds(page, '.catalogue-series, .database-analytics-panel, .database-stat-grid article');
  const read = async table => table.locator('tbody td').evaluateAll(nodes =>
    nodes.map(n => Number(n.textContent.replace(/\D/g, ''))));
  const classification = await read(tables.first());
  const scores = await read(tables.last());
  const download = page.waitForEvent('download');
  await page.locator('#analytics-export').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('kepler-analytics-summary.json');
  const { catalogue } = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(classification).toEqual([catalogue.confirmed, catalogue.candidates, catalogue.falsePositives, catalogue.other]);
  expect(scores).toEqual(catalogue.scoreBins);
  expect(scores.reduce((sum,n) => sum+n,0) + catalogue.missingScores + catalogue.invalidScores).toBe(catalogue.rows);
  await expect(page.locator('.score-coverage')).toContainText('Missing: ' + catalogue.missingScores.toLocaleString());
  await page.setViewportSize({width:1536,height:1024});
  await expect(page.locator('#classification-chart')).toBeVisible();
  await expect(page.locator('#score-chart')).toBeVisible();
  await page.locator('#analytics-reload').click();
  await expect(page.locator('#database-analytics-status')).toHaveText('Analysis complete.');
  await expect(tables).toHaveCount(2);
  expect(await read(tables.last())).toEqual(scores);
});

test('the local vault keeps the full quota and long file names inside the viewport', async ({page}) => {
  await visit(page, 'file-storage', 320);
  await page.waitForFunction(() => Boolean(window.localMissionVault?.db));
  // Synthetic text in an isolated, throwaway browser profile. No OS file access.
  await page.evaluate(async () => {
    await window.localMissionVault.addFiles([new File(['atlas'], 'sky'.repeat(48)+'.txt', {type:'text/plain'})]);
  });
  await expect(page.locator('.file-card')).toHaveCount(1);
  for (const width of [320,390,740,1536]) {
    await page.setViewportSize({width,height:844});
    await inBounds(page, '.storage-stats, .stat-info, .stat-card, .stat-value, .file-card, .file-info, .file-name, .file-actions, #search-files, .section-header');
    await expect(page.locator('#storage-limit')).toBeVisible();
  }
});

test('model sizes are readable on small displays before loading any optional model', async ({page}) => {
  const downloads = [];
  page.on('request', request => {
    if (/\.(gguf|safetensors|onnx)(\?|$)/i.test(request.url())) downloads.push(request.url());
  });
  await visit(page, 'stellar-ai', 320);
  await expect(page.locator('#stellar-utility-dock #cosmic-music-player')).toHaveCount(1);
  await page.selectOption('#bonsai-model','bonsai-27b-gguf');
  await expect(page.locator('#stellar-model-detail')).toContainText('16 GB+ recommended');
  await inBounds(page, '#stellar-model-detail, #bonsai-model, .chat-controls');
  expect(downloads).toEqual([]);
});

test('local AI activity distinguishes no observations from a measured zero', async ({page}) => {
  await visit(page, 'ai-metrics-dashboard');
  await expect(page.locator('.metrics-quiet')).toContainText('No requests recorded');
  await expect(page.locator('.summary-value').nth(1)).toHaveText('N/A');
  await expect(page.locator('.summary-value').nth(2)).toHaveText('N/A');
});

test('a proposal leads to the interactive model, not a forecast claim', async ({page}) => {
  await visit(page, 'ai-predictions');
  await page.getByRole('link', {name:'Try the transit model'}).click();
  await expect(page.locator('#transit-position')).toBeVisible();
  await expect(page.locator('#mission-title')).toBeInViewport();
});

test('local catalogue remains readable, searchable and pageable without a remote runtime', async ({page}) => {
  await page.route('https://**/*',route=>route.abort());
  await visit(page,'games',320);
  await expect(page.locator('#archive-connection-status')).toHaveAttribute('data-state','unavailable');
  await expect(page.locator('#archive-connection-message')).toContainText('still search');
  await expect(page.locator('.game-card:enabled')).toHaveCount(0);
  await expect(page.locator('.game-card')).toHaveCount(48);
  await inBounds(page,'#archive-connection-status, #archive-retry-connection, .games-pager, .game-card');
  const next = page.locator('.games-pager [data-page="next"]');
  await next.click();
  await expect(page.locator('.games-pager')).toContainText('Page 2');
  await expect(next).toBeFocused();
  await page.locator('#game-search').fill('stellar-archive-unmatched-query');
  await expect(page.locator('#game-count')).toHaveText('No games found');
  await expect(page.locator('.games-pager')).toHaveCount(0);
  await page.locator('#game-search').clear();
  await expect(page.locator('.games-pager')).toContainText('Page 1');
});

// Mission commons is static navigation; do not log into a real account.
test('community routes identify the local scope, share the same four shortcuts and do not open services',async ({page},proof)=>{
  const names = ['members','groups','forum','followers'];
  const out = [], errors = [];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/*',route=>{
    const req=route.request(), url=new URL(req.url());
    if(!['GET','HEAD'].includes(req.method())) {
      out.push(req.method()+' '+url.pathname);
      return route.abort();
    }
    if(url.origin!==base.origin && !['blob:','data:'].includes(url.protocol)) {
      return route.abort();
    }
    return route.continue();
  });
  for (const current of names) {
    await page.goto('/'+current+'.html',{waitUntil:'domcontentloaded'});
    const deck=page.locator('.commons-deck');
    await expect(deck).toHaveCount(1);
    await expect(deck.getByRole('heading',{name:/community deck/i})).toBeVisible();
    const list=deck.getByRole('navigation',{name:'Community routes'});
    await expect(list).toBeVisible();
    const links=list.getByRole('link');
    await expect(links).toHaveCount(4);
    expect(await links.evaluateAll(rows=>rows.map(a=>a.getAttribute('href'))))
      .toEqual(names.map(name=>name+'.html'));
    await expect(list.locator('[aria-current="page"]')).toHaveAttribute('href',current+'.html');
    await expect(deck.locator('figure')).toContainText('not a sky chart');
    for (const [width,height] of [[1440,950],[390,844],[320,650]]) {
      await page.setViewportSize({width,height});
      await expect.poll(async()=>await deck.evaluate(root=>{
        const targets=[...root.querySelectorAll('a')];
        return targets.filter(node=>{
          const rect=node.getBoundingClientRect();
          return rect.left<0 || rect.right>innerWidth+1 || rect.height<43.5;
        }).length;
      })).toBe(0);
      if (width>=390) await proof.attach(current+'-'+width,{
        body:await deck.screenshot({type:'jpeg',quality:89,animations:'disabled'}),
        contentType:'image/jpeg'
      });
    }
    const next=list.locator('a[href="'+names[(names.indexOf(current)+1)%4]+'.html"]');
    await next.focus();
    await expect(next).toBeFocused();
    await next.press('Enter');
    await expect(page).toHaveURL(new URL(names[(names.indexOf(current)+1)%4]+'.html',base).href);
  }
  expect(out).toEqual([]);
  expect(errors).toEqual([]);
});

test('Followers links to the real local profile instead of an absent modal',async({page})=>{
  await visit(page,'followers');
  const profile=page.getByRole('link',{name:'Open member profile',exact:true});
  await expect(profile).toHaveAttribute('href','members.html');
  await profile.press('Enter');
  await expect(page).toHaveURL(/\/members\.html$/);
  await expect(page.locator('#login-modal')).toBeHidden();
  await page.locator('#logged-out-view .cosmic-login-button').click();
  await expect(page.locator('#login-modal')).toBeVisible();
  await expect(page.locator('#login-form #login-password')).toHaveValue('');
});

// End-of-page navigation is readable and works without any client script.
// The ordinary footer (including policy links) remains independently present.
test('the field relay leads to adjacent tools and does not enter immersive pages', async({browser},proof)=>{
  const context=await browser.newContext({javaScriptEnabled:false,reducedMotion:'reduce',viewport:{width:1440,height:900}});
  try {
    const page=await context.newPage();
    await context.route('**/*',route=>{
      const request=route.request(), endpoint=new URL(request.url());
      return endpoint.origin===base.origin && ['GET','HEAD'].includes(request.method()) ?
        route.continue():route.abort();
    });
    for (const [name,label,links] of [
      ['database','Evidence to sky',['tracker.html','star-maps.html','education.html']],
      ['projects','Back to the instruments',['database.html','education.html','star-maps.html']],
      ['about','Choose your next stop',['database.html','projects.html','star-maps.html']],
      ['forum','Leave the commons',['database.html','star-maps.html','projects.html']],
      ['privacy','Choose your next stop',['database.html','projects.html','star-maps.html']],
    ]){
      await page.goto('/'+name+'.html',{waitUntil:'domcontentloaded'});
      const relay=page.getByRole('complementary',{name:label});
      const nav=relay.getByRole('navigation',{name:'Related exploration routes'});
      const targets=nav.getByRole('link');
      await expect(relay).toHaveCount(1);
      await expect(targets).toHaveCount(3);
      expect(await targets.evaluateAll(items=>items.map(item=>item.getAttribute('href')))).toEqual(links);
      await expect(page.locator('footer.site-footer, footer.privacy-footer').last()).toBeAttached();
      for (const width of [320,390,1440]){
        await page.setViewportSize({width,height:844});
        await inBounds(page,'.stellar-field-relay, .stellar-field-relay a, .stellar-field-relay .relay-target');
        if(width!==320 || name==='privacy') await proof.attach('relay-'+name+'-'+width,{
          body:await relay.screenshot({type:'jpeg',quality:88,animations:'disabled'}),contentType:'image/jpeg'
        });
      }
      const link=targets.first();
      await link.focus();
      await expect(link).toBeFocused();
      await link.press('Enter');
      await expect(page).toHaveURL(new URL(links[0],base).href);
    }
    for (const route of ['/','/tracker.html','/education.html','/star-maps.html','/experimental/procedural-planets/index.html']){
      await page.goto(route,{waitUntil:'domcontentloaded'});
      await expect(page.locator('[data-stellar-field-relay]')).toHaveCount(0);
    }
  } finally {
    await context.close();
  }
});

// Browser interaction only: no entries, no submit, no account creation.
test('member dialogs have one accessible form, contain focus and return it after closing', async ({page},proof) => {
  const attemptedSubmit=[];
  await page.route('**/*',route=>{
    const request=route.request(), url=new URL(request.url());
    if (!['GET','HEAD'].includes(request.method())) {
      attemptedSubmit.push(request.method());
      return route.abort();
    }
    return url.origin===base.origin || ['blob:','data:'].includes(url.protocol) ? route.continue() : route.abort();
  });
  const capture=async(name,dialog)=>proof.attach(name,{
    body:await dialog.screenshot({type:'jpeg',quality:88,animations:'disabled'}),contentType:'image/jpeg'
  });
  await visit(page,'members',320);
  const main=page.locator('#logged-out-view .cosmic-login-button');
  await main.focus();
  await main.press('Enter');
  const signin=page.getByRole('dialog',{name:'Member sign-in'});
  await expect(signin).toBeVisible();
  await expect(signin.getByRole('textbox',{name:'Username or email'})).toBeFocused();
  await expect(signin.getByLabel('Password',{exact:true})).toHaveValue('');
  await inBounds(page,'.member-dialog[open], .member-dialog[open] input');
  await capture('sign-in-320',signin);
  await signin.getByRole('button',{name:'Create a profile'}).press('Enter');
  const register=page.getByRole('dialog',{name:'Create a local profile'});
  await expect(register).toBeVisible();
  await expect(signin).toHaveCount(0);
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await expect(register.getByLabel('Username',{exact:true})).toBeFocused();
  await expect(register.getByLabel('Full name (optional)')).toHaveValue('');
  await inBounds(page,'.member-dialog[open], .member-dialog[open] input');
  await capture('register-320', register);
  for (let n=0;n<8;n++) {
    await page.keyboard.press('Tab');
    expect(await register.evaluate(root=>root.contains(document.activeElement) ||
        document.activeElement===document.body)).toBeTruthy();
  }
  await register.getByRole('button',{name:'Go to sign-in'}).press('Enter');
  await expect(signin).toBeVisible();
  await expect(register).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(main).toBeFocused();
  await page.setViewportSize({width:1440,height:950});
  await main.press('Enter');
  await capture('sign-in-1440',signin);
  await signin.getByRole('button',{name:'Close member sign-in'}).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(main).toBeFocused();
  expect(attemptedSubmit).toEqual([]);
});
