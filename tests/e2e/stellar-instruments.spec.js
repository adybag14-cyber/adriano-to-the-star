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
