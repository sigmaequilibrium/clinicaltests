import { all, current, drawn, expect, inRegion, inSight, open, row, tapTwice, test, title } from './page.js';

// Every size at which the first version of the page failed or was checked, and a few common ones:
// phones upright and on their side with the bars of the browser, tablets, zoomed laptops, half screens.
const SIZES = [
  [320, 568], [360, 640], [360, 740], [375, 553], [390, 664], [390, 844], [768, 1024], [820, 1106],
  [640, 360], [640, 400], [667, 375], [740, 360], [768, 390], [780, 370], [812, 375], [844, 390], [932, 430],
  [683, 650], [768, 730], [800, 600], [1024, 768], [1280, 720], [1280, 800], [1366, 650], [1920, 1080],
  [900, 750], [1080, 900], // 6 by 5, where the wide layout begins
  [1050, 600], // 7 by 4, where the quiz bar begins to stand beside the video
  [768, 1024, 24], [1280, 800, 24], [1024, 768, 32], // larger text, set in the browser itself
];

// Scrolls to the element as a person would, then checks that all of it can be seen and pressed.
async function reach(locator) {
  await locator.evaluate(element => element.scrollIntoView({ block: 'nearest' }));
  expect(await inSight(locator), await locator.evaluate(element => element.id || element.textContent)).toBe(true);
}

// How many names in the list can be read without scrolling.
const names = page => page.locator('.row .title').evaluateAll(all => {
  const list = document.getElementById('scroller').getBoundingClientRect();
  return all.filter(name => {
    const { top, bottom } = name.getBoundingClientRect();
    return top >= list.top && bottom <= Math.min(list.bottom, innerHeight);
  }).length;
});

const faults = page => page.evaluate(() => {
  const found = [];
  const { scrollWidth, clientWidth } = document.documentElement;
  if (scrollWidth > clientWidth) found.push(`the page is ${scrollWidth - clientWidth}px too wide`);
  for (const element of document.querySelectorAll('button, a, input, select')) {
    const { width, height, left, right } = element.getBoundingClientRect();
    if (!width || element.id === 'skip' || element.closest('.stage p')) continue;
    const name = element.id || element.textContent.trim();
    if (width < 43.9 || height < 43.9) found.push(`${name} is ${Math.round(width)}x${Math.round(height)}`);
    if (left < 0 || right > clientWidth + 0.5) found.push(`${name} sticks out`);
  }
  for (const element of document.querySelectorAll('h1, h2, p, .title, button')) {
    if (element.scrollWidth > element.clientWidth + 1 && element.id !== 'status') {
      found.push(`"${element.textContent.trim()}" does not fit`);
    }
  }
  const video = document.querySelector('#player iframe')?.getBoundingClientRect();
  for (const element of document.querySelectorAll('.quiz-bar > *, .tools, .about, .browse')) {
    const box = element.getBoundingClientRect();
    if (video && box.width && box.left < video.right - 0.5 && box.right > video.left + 0.5
      && box.top < video.bottom - 0.5 && box.bottom > video.top + 0.5) found.push(`"${element.id || element.className}" covers the video`);
  }
  const text = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (text.nextNode()) {
    const node = text.currentNode;
    if (!node.data.trim() || !node.parentElement.getClientRects().length) continue;
    if (parseFloat(getComputedStyle(node.parentElement).fontSize) < 13) found.push(`"${node.data.trim()}" is smaller than 13px`);
    if (node.parentElement.id === 'notice') continue; // it repeats an unknown link, which may be one long word
    for (const { index, 0: word } of node.data.matchAll(/[^\s/-]+/g)) {
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
      if (lines.size > 1) found.push(`"${word}" is broken over ${lines.size} lines`);
    }
  }
  return found;
});

// What people set as "font size" in the settings of Chrome.
async function setTextSize(page, size) {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Page.setFontSizes', { fontSizes: { standard: size } });
}

for (const [width, height, size = 16] of SIZES) {
  test.describe(`${width}x${height}${size > 16 ? ` with text of ${size}px` : ''}`, () => {
    test.use({ viewport: { width, height }, isMobile: width < 1000, hasTouch: width < 1000 });

    test('everything can be reached and the video stays in view', async ({ page }) => {
      if (size > 16) await setTextSize(page, size);
      await open(page);
      const stage = page.locator('#player');
      expect((await stage.boundingBox()).height).toBeGreaterThanOrEqual(200); // the least that YouTube allows
      expect(await inSight(page.locator('#tools'))).toBe(true);
      expect(await inSight(current(page))).toBe(true);
      expect(await faults(page)).toEqual([]);

      const folded = await page.locator('#filter').isVisible();
      if (folded) await page.click('#filter');
      await drawn(page); // nobody scrolls before that, and until then the list may still move by itself
      for (const id of ['prev', 'got', 'practise', 'next', 'open', 'search', 'quiz', 'region', 'mark', 'reset']) {
        await reach(page.locator(`#${id}`));
      }
      if (width >= 1000) await reach(page.locator('#help')); // touch screens do not show it
      expect(await faults(page)).toEqual([]);
      if (folded) await page.click('#filter');

      // A long title, the longest word together with the line about the login, and the last test.
      for (const name of ['royal-london-hospital-test-achilles-tendinopathy', 'ultt-median-musculocutaneous-axillary', all.at(-1).slug]) {
        await drawn(page);
        await reach(row(page, name));
        await row(page, name).click();
        await expect(row(page, name)).toHaveAttribute('aria-current', 'true');
        expect(await inSight(stage), `the video of ${name}`).toBe(true);
        expect(await inSight(current(page)), `the row of ${name}`).toBe(true);
        expect(await faults(page)).toEqual([]);
        expect(await names(page), `names to read beside ${name}`).toBeGreaterThanOrEqual(2);
      }
      // The video stays where it is while the list scrolls.
      await page.locator('#scroller').evaluate(element => { element.scrollTop = 0; });
      expect(await inSight(stage)).toBe(true);

      // A quiz with short names, which leave the most room to the video, and the longest word.
      const total = all.filter(item => item.title.startsWith('ULTT')).length;
      await page.fill('#search', 'ultt');
      await page.click('#quiz');
      for (let n = 1; n <= total; n++) {
        await expect(page.locator('#progress')).toHaveText(`Quiz: ${n} of ${total}`);
        await reach(page.locator('#show'));
        await reach(page.locator('#end'));
        expect(await faults(page)).toEqual([]);
        await page.click('#show');
        for (const id of ['got', 'practise', 'next', 'open', 'end']) await reach(page.locator(`#${id}`));
        expect(await inSight(stage)).toBe(true);
        expect(await faults(page)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), 'text cut off').toBe(0);
        await page.click('#next');
      }
      await reach(page.locator('#again'));
      expect(await faults(page)).toEqual([]);
    });
  });
}

// Gives the page a new size, and waits until it has it.
async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForFunction(size => size === `${innerWidth}x${innerHeight}`, `${width}x${height}`);
}

test('the current row is still in sight after the phone is turned', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `./#${all.at(-2).slug}`);
  for (const [width, height] of [[844, 390], [390, 844], [1280, 800], [390, 664]]) {
    await resize(page, width, height);
    await expect.poll(() => inSight(current(page)), { message: `${width}x${height}` }).toBe(true);
    expect(await inSight(page.locator('#player'))).toBe(true);
  }
});

test('the current row stays in sight when the window changes, unless the list was scrolled away', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await open(page);
  const lowest = await page.locator('.row').evaluateAll(rows => rows.findLastIndex(row => row.getBoundingClientRect().bottom <= innerHeight));
  await page.locator('.row').nth(lowest).click();
  await expect(title(page)).toHaveText(all[lowest].title);
  await resize(page, 1280, 640);
  await expect.poll(() => inSight(current(page))).toBe(true);

  await page.locator('#scroller').evaluate(element => { element.scrollTop = 3000; });
  await drawn(page);
  for (const [width, height] of [[1280, 500], [390, 664]]) {
    await resize(page, width, height);
    await drawn(page);
    expect(await inSight(current(page)), `${width}x${height}`).toBe(false);
  }
});

test('the current row stays in sight when the fonts arrive late', async ({ page }) => {
  let arrive;
  const wait = new Promise(done => { arrive = done; });
  await page.route('**/*.woff2', async route => {
    await wait;
    await route.continue();
  });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('./#thessaly-test', { waitUntil: 'commit' });
  await expect(current(page)).toBeAttached();
  // Chrome holds the rows in place by itself. Safari does not always, so here Chrome may not either.
  await page.addStyleTag({ content: '#scroller { overflow-anchor: none }' });
  await drawn(page);
  const height = () => page.locator('#list').evaluate(list => list.offsetHeight);
  const before = await height();
  arrive();
  await expect.poll(height).not.toBe(before);
  await drawn(page);
  expect(await inSight(current(page))).toBe(true);
});

test('the regions under the video on a wide screen filter the list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  const knee = page.locator('#regions button', { hasText: 'Knee / Thigh' });
  await reach(knee);
  await knee.click();
  await expect(knee).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#region')).toHaveValue('Knee / Thigh');
  await expect(page.locator('.row:visible')).toHaveCount(inRegion('Knee / Thigh').length);
  await knee.click();
  await expect(knee).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.row:visible')).toHaveCount(all.length);
});

// On its side, a phone shows End quiz where Quiz me was, and the marks where Show video was.
for (const [width, height] of [[667, 375], [740, 360], [844, 390], [683, 650], [390, 664], [1280, 800]]) {
  test(`a double tap presses only one button at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install({ time: 0 });
    await open(page);
    await page.clock.pauseAt(60_000); // from here on, time only passes when it is told to
    await row(page, 'thessaly-test').click();
    await page.fill('#search', 'thessaly');
    for (const part of [0.1, 0.5, 0.9]) {
      await tapTwice(page.locator('#quiz'), part);
      await expect(page.locator('#question-name')).toBeVisible();
      await tapTwice(page.locator('#show'), part);
      await expect(page.locator('#tools')).toBeVisible();
      await expect(page.locator('.mark[aria-pressed="true"]')).toHaveCount(0);
      await tapTwice(page.locator('#end'), part);
      await expect(page.locator('#list')).toBeVisible();
      await expect(page).toHaveURL(/#thessaly-test$/); // one step back, not two
      await page.clock.runFor(1000);
    }
  });
}

test('a long link that leads nowhere does not push the page apart', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 664], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    for (const length of [59, 300]) {
      await page.goto('about:blank');
      await open(page, `./#${'a'.repeat(length)}`);
      await expect(page.locator('#notice')).toBeVisible();
      expect(await faults(page), `${length} letters at ${width}x${height}`).toEqual([]);
      await expect.poll(() => inSight(current(page))).toBe(true);
    }
  }
  await expect(page.locator('#notice')).toHaveText(`There is no test at this address, so here is ${all[0].title}.`);
});
