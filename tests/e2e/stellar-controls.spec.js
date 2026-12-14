import { test, expect } from '@playwright/test';

const base = new URL(process.env.BASE_URL || 'https://adrianotothestar.com');
test.skip(!['127.0.0.1','localhost'].includes(base.hostname), 'Preview tests require the local Pages build.');

const targets = [
  'database', 'tracker', 'education', 'star-maps', 'mechgen', 'broadband-checker',
  'brotli2-memory-profiler', 'service-page/galaxy-object-trading', 'starsector-login', 'offline'
];

for (const route of targets) {
  test('instrument controls stay in reach: ' + route, async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await page.goto('/' + route + '.html', {waitUntil:'domcontentloaded'});
    const appearance = page.locator('#theme-toggle-btn');
    const language = page.locator('.ita-language-toggle');
    const audio = page.locator('#minimize-player');
    await expect(appearance).toBeVisible();
    await expect(language).toBeVisible();
    await expect(page.locator('#observatory-motion')).toBeVisible();
    if (route !== 'service-page/galaxy-object-trading') await expect(audio).toBeVisible();
    for (const [width,height] of [[390,844],[320,740],[844,390],[1440,900]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>document.fonts.ready);
      await expect.poll(() => page.evaluate(() => {
        const selectors = [
          '#theme-toggle-btn','#observatory-motion','#minimize-player','.ita-language-toggle',
          '.stellar-rail .rail-home','.stellar-rail .rail-atlas','.mobile-menu summary',
          '.tracker-nav-shell nav [data-atlas-trigger]'
        ];
        return selectors.flatMap(s => {
          const el = document.querySelector(s);
          if (!el || !el.offsetWidth || getComputedStyle(el).visibility === 'hidden') return [];
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.x + r.width/2,r.y + r.height/2);
          if (r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1 || !el.contains(at)) {
            return [[s,Math.round(r.x),Math.round(r.y),at?.tagName,at?.id]];
          }
          return [];
        });
      }), route + ' reachable at ' + width, {timeout:2500}).toEqual([]);
    }
    await page.setViewportSize({width:390,height:844});
    await appearance.click({timeout:4000});
    await expect(page.locator('#theme-selector-menu')).toBeVisible();
    await expect(page.locator('#theme-selector-menu .theme-option.active')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(appearance).toBeFocused();
    await language.click({timeout:4000});
    await expect(page.locator('#ita-language-menu')).toBeVisible();
    await expect(page.locator('#ita-language-menu')).toBeInViewport({ratio:.95});
    await page.keyboard.press('Escape');
    await expect(page.locator('#ita-language-menu')).toBeHidden();
    if (await audio.count()) {
      await audio.click({timeout:4000});
      await expect(page.locator('#player-content')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#player-content')).toBeHidden();
      await expect(audio).toBeFocused();
    }
    const rail = page.locator('[data-instrument-rail] .rail-atlas');
    if (await rail.count()) {
      await rail.click();
      await expect(page.locator('#ita-atlas-search')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(rail).toBeFocused();
    }
  });
}
