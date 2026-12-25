// What the browser tests share: the page with the outside world cut off, and names for its parts.
import { readFileSync } from 'node:fs';
import { test as base, expect } from '@playwright/test';
import { findTest, readTests } from '../logic.js';

export { expect };

// Every test in the data file. The numbers the page should show are worked out from these,
// so that the browser tests still hold when a test is added to the file.
export const all = readTests(JSON.parse(readFileSync(new URL('../assessment-data.json', import.meta.url), 'utf8')));
export const inRegion = name => all.filter(({ region }) => region === name);
export const find = link => all[findTest(all, link)];
export const after = link => all[findTest(all, link) + 1];
export const count = n => `${n} test${n === 1 ? '' : 's'}`;

export const test = base.extend({
  // Every request that leaves the machine. Video players get an empty page in reply, so that the
  // tests do not depend on YouTube or Panopto. Anything else is refused, and fails the test.
  outside: [async ({ context, baseURL }, use) => {
    const outside = [];
    const strangers = [];
    await context.route(url => url.origin !== new URL(baseURL).origin && url.protocol.startsWith('http'), route => {
      const url = new URL(route.request().url());
      outside.push({ url, headers: route.request().headers() });
      if (['www.youtube.com', 'deakin.au.panopto.com'].includes(url.hostname)) {
        return route.fulfill({ contentType: 'text/html', body: '<title>video</title>' });
      }
      strangers.push(url.href);
      return route.abort();
    });
    await use(outside);
    expect(strangers).toEqual([]);
  }, { auto: true }],

  // No script may fail in any test.
  errors: [async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});

export const row = (page, link) => page.locator(`.row[href="#${find(link).slug}"]`);
export const current = page => page.locator('.row[aria-current="true"]');
export const listed = page => page.locator('.row:visible');
export const title = page => page.locator('#title');
export const video = page => page.locator('#player iframe');

export async function open(page, address = './') {
  await page.goto(address);
  await expect(page.locator('.row').first()).toBeAttached();
}

// Waits until the browser has drawn the page once more.
export const drawn = page => page.evaluate(() => new Promise(done => {
  requestAnimationFrame(() => requestAnimationFrame(done));
}));

// True when all of the element can be seen: inside the window, and not cut off or covered by anything.
export const inSight = locator => locator.evaluate(element => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  const middle = (left + right) / 2;
  const seen = y => element.contains(document.elementFromPoint(middle, y));
  return left >= -0.5 && top >= -0.5 && right <= innerWidth + 0.5 && bottom <= innerHeight + 0.5
    && seen(top + 2) && seen((top + bottom) / 2) && seen(bottom - 2);
});

// Two clicks at one place, one right after the other: a double tap. The first may put something else
// there for the second to press. Both say that they are a first click, as a browser that does not
// count them would.
export const tapTwice = (locator, part = 0.5) => locator.evaluate((element, part) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  const place = { clientX: left + width / 2, clientY: top + height * part };
  for (let n = 0; n < 2; n++) {
    document.elementFromPoint(place.clientX, place.clientY)
      .dispatchEvent(new MouseEvent('click', { ...place, detail: 1, bubbles: true, cancelable: true }));
  }
}, part);
