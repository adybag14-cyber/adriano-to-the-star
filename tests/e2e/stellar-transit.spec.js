import { test, expect } from '@playwright/test';

const base = new URL(process.env.BASE_URL || 'https://adrianotothestar.com');
test.skip(!['127.0.0.1','localhost'].includes(base.hostname), 'Local feature branch only');

async function openPlate(page) {
  await page.goto('/index.html', {waitUntil:'domcontentloaded'});
  const plate = page.locator('#transit-bench');
  await expect(plate).toBeVisible();
  await plate.scrollIntoViewIfNeeded();
  return plate;
}

test('the model shows a central transit and returns to baseline at either end', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  const plate = await openPlate(page);
  const track = plate.getByRole('slider',{name:'Planet position'});
  const reading = plate.locator('output');
  const star = plate.locator('.photosphere');
  await expect(star).toHaveAttribute('data-star','poster');
  await expect(plate.locator('.crossing-star')).toBeVisible();
  const scene = plate.locator('.crossing');
  await scene.scrollIntoViewIfNeeded();
  const bounds = await scene.boundingBox();
  await page.mouse.move(bounds.x + .50*bounds.width, bounds.y + bounds.height/2);
  await page.mouse.down();
  await expect(reading).toHaveText('95.030%');
  await page.mouse.move(bounds.x + .89*bounds.width, bounds.y + bounds.height/2);
  await page.mouse.up();
  await expect(reading).toHaveText('100.000%');
  await track.focus();
  await track.press('Home');
  await expect(reading).toHaveText('100.000%');
  await track.press('End');
  await expect(reading).toHaveText('100.000%');
  await track.evaluate(el => {
    el.value = '100';
    el.dispatchEvent(new Event('input', {bubbles:true}));
  });
  await expect(reading).toHaveText('95.030%');
  await expect(track).toHaveAttribute('aria-valuetext', /Mid-transit, 95\.030%/);
  for (const [size,expected] of [['5%','99.688%'],['10%','98.752%'],['20%','95.030%']]) {
    await plate.getByRole('radio',{name:size,exact:true}).check();
    await expect(reading).toHaveText(expected);
    const geometry = await plate.evaluate(el => {
      const rect = selector => el.querySelector(selector).getBoundingClientRect();
      const star = rect('.crossing-star'), body = rect('.crossing-planet');
      const x = r => r.x + r.width/2;
      return {offset: Math.abs(x(star)-x(body)), ratio: 100*body.width / star.width};
    });
    expect(geometry.offset).toBeLessThan(.1);
    expect(geometry.ratio).toBeCloseTo(parseFloat(size),1);
  }
  await plate.locator('summary').click();
  await expect(plate.locator('.crossing-depth')).toContainText('95.030%');
  await expect(plate.locator('details')).toContainText('not an observation');
  await page.getByRole('button',{name:'Route sketch'}).click();
  await expect(plate).toBeHidden();
  await expect(page.locator('#route-sketch')).toBeVisible();
  await expect(page.locator('#route-sketch')).toContainText(/Not to scale/);
  await page.getByRole('button',{name:'Transit model'}).click();
  await expect(plate).toBeVisible();
  await expect(reading).toHaveText('95.030%');
  await expect(plate.locator('details')).toHaveAttribute('open','');
});

test('the optional shader makes a varied, transparent, single-pass portrait', async ({page}) => {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const plate = await openPlate(page);
  const canvas = plate.locator('.photosphere');
  const capable = await page.evaluate(() => {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (probe) probe.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(probe) && !navigator.connection?.saveData && !(navigator.deviceMemory <= 2);
  });
  if (!capable) {
    await expect(canvas).toHaveAttribute('data-star','poster');
    await expect(plate.locator('.crossing-star')).toBeVisible();
    return;
  }
  await expect(canvas).toHaveAttribute('data-star','illustrated',{timeout:15000});
  const metrics = await canvas.evaluate(el => {
    const n = el.width;
    const pixels = el.getContext('2d').getImageData(0,0,n,n).data;
    const colours = new Set();
    let lit = 0;
    for(let i=0; i<pixels.length; i+=64) {
      if(pixels[i+3] > 245 && pixels[i] > 120) {
        colours.add((pixels[i+1]<<8) + pixels[i+2]);
        lit++;
      }
    }
    return {width:n, corner:pixels[3], colours:colours.size, fraction:lit/(n*n/16)};
  });
  expect(metrics.width).toBeLessThanOrEqual(640);
  expect(metrics.corner).toBe(0);
  expect(metrics.colours).toBeGreaterThan(70);
  expect(metrics.fraction).toBeGreaterThan(.25);
  expect(metrics.fraction).toBeLessThan(.5);
});

test('a missing art module cannot erase the model or block the route sketch', async ({page}) => {
  await page.route('**/stellar-photosphere.js*', r => r.abort());
  const plate = await openPlate(page);
  await expect(plate.locator('.crossing-star')).toBeVisible();
  await plate.locator('#transit-position').press('Home');
  await expect(plate.locator('output')).toHaveText('100.000%');
  await page.getByRole('button',{name:'Route sketch'}).click();
  await expect(page.locator('#route-sketch')).toBeVisible();
});
