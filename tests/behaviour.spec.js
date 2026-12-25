import { pathToFileURL } from 'node:url';
import {
  after, all, count, current, drawn, expect, find, inRegion, inSight, listed, open, row, test, title, video,
} from './page.js';

const first = all[0];
const last = all.at(-1);
const slump = find('slump-test');
const roos = find('roos-test');
const drawers = inRegion('Leg / Ankle / Foot').filter(({ title }) => title.includes('drawer')); // a short quiz
const marks = page => page.evaluate(() => JSON.parse(localStorage.getItem('hse707-marks')));
const off = (page, id, is = true) => expect(page.locator(id)).toHaveAttribute('aria-disabled', String(is));

// On a phone the two menus are behind the Filter button.
async function filter(page, menu, value) {
  if (await page.locator(menu).isHidden()) await page.click('#filter');
  await page.selectOption(menu, value);
}

test.describe('the video', () => {
  test('opens at the first test without starting it', async ({ page }) => {
    await open(page);
    await expect(title(page)).toHaveText(first.title);
    await expect(page.locator('#where')).toHaveText(`${first.region}, test 1 of ${all.length}`);
    await expect(video(page)).not.toHaveAttribute('src', /autoplay=1/);
    await expect(page).toHaveURL(/\/clinicaltests\/$/);
    expect(await inSight(current(page))).toBe(true);
  });

  test('plays a chosen YouTube test from its start time, and tells YouTube where it plays', async ({ page, outside }) => {
    await open(page);
    await row(page, 'fair-test').click();
    await expect(video(page)).toHaveAttribute('src', 'https://www.youtube.com/embed/QvsNjFYYrN0?rel=0&playsinline=1&start=141&autoplay=1');
    await expect(video(page)).toHaveAttribute('title', 'Video: FAIR test');
    await expect(video(page)).toHaveAttribute('allow', /autoplay/);
    await expect(page.locator('#open')).toHaveAttribute('href', 'https://www.youtube.com/watch?v=QvsNjFYYrN0&t=141s');
    await expect(page.locator('#login')).toBeHidden();
    await expect.poll(() => outside.at(-1).headers.referer).toBe('http://127.0.0.1:8331/');
  });

  test('starts again when its test is chosen again', async ({ page }) => {
    await open(page);
    const frames = [];
    page.on('frameattached', frame => frames.push(frame));
    await row(page, 'fair-test').dblclick(); // a double click is one choice
    await expect(title(page)).toHaveText('FAIR test');
    expect(frames).toHaveLength(1);
    const steps = await page.evaluate(() => history.length);
    await row(page, 'fair-test').click();
    await expect.poll(() => frames.length).toBe(2);
    await expect(video(page)).toHaveAttribute('src', /&start=141&autoplay=1$/);
    expect(await page.evaluate(() => history.length)).toBe(steps);
  });

  test('says what a Panopto video needs, and offers the original', async ({ page }) => {
    await open(page, './#slump-test');
    await expect(video(page)).toHaveAttribute('src', /^https:\/\/deakin\.au\.panopto\.com\/Panopto\/Pages\/Embed\.aspx\?id=b7d12ae0-87ba-4cc3-962e-afe701276766&autoplay=false&/);
    await expect(page.locator('#login')).toHaveText('Needs a Deakin login. If no video shows, open the original.');
    const link = page.locator('#open');
    await expect(link).toHaveAttribute('href', 'https://deakin.au.panopto.com/Panopto/Pages/Viewer.aspx?id=b7d12ae0-87ba-4cc3-962e-afe701276766');
    await expect(link).toHaveAttribute('target', '_blank');
    await current(page).click();
    await expect(video(page)).toHaveAttribute('src', /&autoplay=true&/);
  });

  test('says so when a test has no video', async ({ page }) => {
    await open(page, './#ottawa-ankle-rules-oar-no-dedicated-video-found');
    await expect(page.locator('#no-video')).toContainText('No dedicated video was found in the course pages for this test.');
    await expect(video(page)).toHaveCount(0);
    await expect(page.locator('#open')).toBeHidden();
    await expect(page.locator('#login')).toBeHidden();
    await page.click('#got');
    await expect(page.locator('#got')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('the list', () => {
  test('is grouped by region with counts', async ({ page }) => {
    await open(page);
    const regions = [...new Set(all.map(({ region }) => region))];
    await expect(page.locator('.group h2')).toHaveText(regions);
    await expect(page.locator('.group p')).toHaveText(regions.map(name => count(inRegion(name).length)));
    await expect(listed(page)).toHaveCount(all.length);
  });

  test('keeps the focus on the row that was chosen, and the player on screen', async ({ page }) => {
    await open(page);
    for (const n of [2, 41, 83, all.length - 1]) {
      const chosen = page.locator('.row').nth(n - 1);
      await chosen.focus();
      await page.keyboard.press('Enter');
      await expect(chosen).toHaveAttribute('aria-current', 'true');
      await expect(title(page)).toHaveText(await chosen.locator('.title').textContent());
      await expect(chosen).toBeFocused();
      expect(await inSight(page.locator('#player'))).toBe(true);
      expect(await inSight(chosen)).toBe(true);
      await page.keyboard.press('Tab');
      await expect(page.locator('.row').nth(n)).toBeFocused();
    }
  });

  test('Next and Prev follow the filtered list and stop at its ends', async ({ page }) => {
    const knee = inRegion('Knee / Thigh');
    await open(page);
    await off(page, '#prev');
    await filter(page, '#region', 'Knee / Thigh');
    await expect(listed(page)).toHaveCount(knee.length);
    await expect(title(page)).toHaveText(first.title); // still the one that was on screen
    await page.click('#next');
    await expect(title(page)).toHaveText(knee[0].title);
    await off(page, '#prev');
    for (let n = 1; n < knee.length; n++) await page.click('#next');
    await expect(title(page)).toHaveText(knee.at(-1).title);
    await expect(page.locator('#where')).toContainText('Knee / Thigh');
    await off(page, '#next');
    await page.locator('#next').focus();
    await page.keyboard.press('Enter');
    await expect(title(page)).toHaveText(knee.at(-1).title);
    await expect(page.locator('#next')).toBeFocused();
    await page.click('#prev');
    await expect(title(page)).toHaveText(knee.at(-2).title);
    await off(page, '#next', false);
  });

  test('Next starts at the top of a list that does not hold the test on screen', async ({ page }) => {
    await open(page, `./#${last.slug}`);
    await off(page, '#next');
    await filter(page, '#region', first.region);
    await off(page, '#prev');
    await page.click('#next');
    await expect(title(page)).toHaveText(first.title);
    await page.goBack();
    await expect(title(page)).toHaveText(last.title);
    await page.click('#next');
    await expect(title(page)).toHaveText(first.title);
  });

  test('keeps the current row in sight after Next and after a reload', async ({ page }) => {
    await open(page);
    for (let n = 0; n < 20; n++) {
      await page.click('#next');
      expect(await inSight(current(page)), `after ${n + 1} times Next`).toBe(true);
    }
    await page.goto('./');
    await expect(title(page)).toHaveText(all[20].title);
    expect(await inSight(current(page))).toBe(true);
  });

  test('finds tests by words in any order, whatever the case, accent or apostrophe', async ({ page }) => {
    await open(page);
    const names = page.locator('.row:visible .title');
    await page.fill('#search', 'ober’s');
    await expect(names).toHaveText(["Ober's test", "Ober's test"]);
    const regions = ['Lumbar / Sacroiliac Joint', 'Pelvis / Hip'];
    await expect(page.locator('.group:visible p')).toHaveText(regions.map(name => `1 of ${count(inRegion(name).length)}`));
    await page.fill('#search', 'LEG lasegue');
    await expect(names).toHaveText(['Passive straight leg raise (Lasègue)']);
    await page.fill('#search', '');
    await expect(names).toHaveCount(all.length);
  });

  test('shows what a search found from the top, also when the test on screen is further down', async ({ page }) => {
    await open(page, './#thessaly-test');
    await page.fill('#search', 'test');
    await drawn(page);
    expect(await inSight(listed(page).first())).toBe(true);
    expect(await inSight(current(page))).toBe(false);
  });

  test('says when nothing matches, and offers to clear the filter', async ({ page }) => {
    await open(page);
    await filter(page, '#region', 'Cervical');
    await page.fill('#search', 'drawer');
    await expect(page.locator('#empty')).toContainText('No tests match this search and filter.');
    await expect(listed(page)).toHaveCount(0);
    for (const id of ['#prev', '#next', '#quiz']) await off(page, id);
    await page.click('#clear');
    await expect(listed(page)).toHaveCount(all.length);
    await expect(page.locator('#search')).toHaveValue('');
    await expect(page.locator('#region')).toHaveValue('');
    await expect(current(page)).toBeFocused();
  });
});

test.describe('marks', () => {
  test('take one tap, can be taken back, and survive a reload', async ({ page }) => {
    await open(page, './#slump-test');
    await page.click('#got');
    await page.click('#next');
    await page.click('#practise');
    await page.reload();
    await expect(page.locator('#practise')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, 'slump-test').locator('.flag')).toHaveText('Got it');
    await expect(row(page, after('slump-test').slug).locator('.flag')).toHaveText('Practise more');
    const { region } = after('slump-test');
    await expect(page.locator('.group', { hasText: region }).locator('p'))
      .toHaveText(`${count(inRegion(region).length)}, 1 got it, 1 to practise`);
    await expect(page.locator('#count-got')).toHaveText('1 got it');
    await expect(page.locator('#count-practise')).toHaveText('1 to practise');
    await expect(page.locator('#count-none')).toHaveText(`${all.length - 2} not marked`);
    await page.click('#practise');
    await expect(page.locator('#practise')).toHaveAttribute('aria-pressed', 'false');
    expect(await marks(page)).toEqual({ [slump.slug]: 'got' });
  });

  test('can be used as a filter', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('hse707-marks', JSON.stringify({
        'roos-test': 'practise', 'slump-test': 'practise', 'thessaly-test': 'practise', 'faber-pelvis-hip': 'got',
      }));
    });
    const names = page.locator('.row:visible .title');
    await open(page);
    await filter(page, '#mark', 'practise');
    await expect(names).toHaveText(['Roos test', 'Slump test', 'Thessaly test']);
    await page.click('#next');
    await page.click('#next');
    await page.click('#got'); // no longer in the list, and still on screen to take back
    await expect(names).toHaveText(['Roos test', 'Thessaly test']);
    await expect(title(page)).toHaveText('Slump test');
    await page.click('#practise');
    await expect(names).toHaveText(['Roos test', 'Slump test', 'Thessaly test']);
    await page.click('#got');
    await page.click('#next'); // goes on from where it was
    await expect(title(page)).toHaveText('Thessaly test');
    await off(page, '#next');
  });

  test('that take the focused row out of the list move the focus to the row beside it', async ({ page }) => {
    const [before, middle, end] = all.slice(-3).map(({ slug }) => row(page, slug));
    await open(page);
    await filter(page, '#mark', 'none');
    await middle.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('g');
    await expect(middle).toBeHidden();
    await expect(end).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('g');
    await expect(before).toBeFocused();
  });

  test('are removed only after a question', async ({ page }) => {
    await open(page);
    await off(page, '#reset');
    await page.click('#got');
    const dialog = page.locator('#reset-dialog');
    const answer = async how => {
      await page.click('#reset');
      await expect(dialog).toContainText('Remove all marks?');
      // The browser closes the dialog first and tells the page a moment later. The marks are read after that.
      await dialog.evaluate(box => { box.told = new Promise(done => box.addEventListener('close', () => done(), { once: true })); });
      await how();
      await dialog.evaluate(box => box.told);
      await expect(dialog).toBeHidden();
    };
    await answer(() => page.click('text=Keep marks'));
    expect(await marks(page)).toEqual({ [first.slug]: 'got' });
    await answer(() => dialog.locator('text=Remove marks').click());
    expect(await marks(page)).toEqual({});
    await expect(page.locator('#got')).toHaveAttribute('aria-pressed', 'false');
    await page.click('#practise');
    await answer(() => page.keyboard.press('Escape')); // does not repeat the last answer
    expect(await marks(page)).toEqual({ [first.slug]: 'practise' });
  });

  test('made in another tab are kept', async ({ page, context }) => {
    await open(page);
    const second = await context.newPage();
    await open(second, './#slump-test');
    await second.click('#got');
    await expect(page.locator('#overall')).toHaveText(`1 of ${all.length} got it`);
    await page.click('#practise');
    expect(await marks(page)).toEqual({ [slump.slug]: 'got', [first.slug]: 'practise' });
  });
});

test.describe('the quiz', () => {
  test('shows the name, then the video, then the marks, and repeats nothing', async ({ page }) => {
    const foot = inRegion('Leg / Ankle / Foot');
    await open(page, './#slump-test');
    await filter(page, '#region', 'Leg / Ankle / Foot');
    await page.click('#quiz');
    const name = page.locator('#question-name');
    const asked = [];
    for (let n = 1; n <= foot.length; n++) {
      await expect(page.locator('#progress')).toHaveText(`Quiz: ${n} of ${foot.length}`);
      const text = await name.textContent();
      asked.push(text);
      if (!text.startsWith('Ottawa')) {
        await expect(name).toBeVisible();
        for (const id of ['#player iframe', '#got', '#practise', '#next', '#title', '#list', '#search', '#skip']) {
          await expect(page.locator(id)).toBeHidden();
        }
        await expect(page.locator('#show')).toBeFocused();
        await page.click('#show');
        await expect(video(page)).toHaveAttribute('src', /autoplay=(1|true)/);
      } else {
        await expect(page.locator('#no-video')).toBeVisible();
      }
      await expect(title(page)).toHaveText(text);
      await page.click(n % 2 ? '#got' : '#practise');
      await page.click('#next');
    }
    expect(asked.toSorted()).toEqual(foot.map(item => item.title).toSorted());
    await expect(page.locator('#round')).toContainText('Every test in this round has come up');
    await expect(page.locator('#round-result'))
      .toHaveText(`${Math.ceil(foot.length / 2)} got it, ${Math.floor(foot.length / 2)} to practise, 0 not marked.`);
    await page.click('#again');
    await expect(page.locator('#progress')).toHaveText(`Quiz: 1 of ${foot.length}`);
    expect(await name.textContent()).not.toBe(asked.at(-1));

    await page.click('#end');
    await expect(listed(page)).toHaveCount(foot.length); // the filter is as it was
    await expect(title(page)).toHaveText('Slump test'); // and so is the test that was on screen
    await expect(page.locator('#quiz')).toBeFocused();
    await expect(page).toHaveURL(/#slump-test$/);
  });

  test('goes on after a reload, with the same round and the same filter', async ({ page }) => {
    const progress = page.locator('#progress');
    const name = page.locator('#question-name');
    await open(page, './#slump-test');
    await filter(page, '#region', 'Leg / Ankle / Foot');
    await page.fill('#search', 'drawer');
    await page.click('#quiz');
    const asked = [await name.textContent()];

    await page.reload(); // at the question
    await expect(progress).toHaveText(`Quiz: 1 of ${drawers.length}`);
    await expect(name).toHaveText(asked[0]);
    await expect(page.locator('#show')).toBeFocused();

    await page.click('#show');
    await page.reload(); // at the video
    await expect(progress).toHaveText(`Quiz: 1 of ${drawers.length}`);
    await expect(title(page)).toHaveText(asked[0]);
    await expect(video(page)).not.toHaveAttribute('src', /autoplay=(1|true)/);
    await page.click('#got');
    for (let n = 2; n <= drawers.length; n++) {
      await page.click('#next');
      await expect(progress).toHaveText(`Quiz: ${n} of ${drawers.length}`);
      asked.push(await name.textContent());
      await page.click('#show');
    }
    expect(asked.toSorted()).toEqual(drawers.map(item => item.title).toSorted());

    await page.click('#next');
    await page.reload(); // at the end of the round
    await expect(page.locator('#round')).toContainText('Every test in this round has come up');
    await expect(page.locator('#round-result')).toHaveText(`1 got it, 0 to practise, ${drawers.length - 1} not marked.`);

    await page.click('#end');
    await expect(listed(page)).toHaveCount(drawers.length);
    await expect(page.locator('#search')).toHaveValue('drawer');
    await expect(page.locator('#region')).toHaveValue('Leg / Ankle / Foot');
    await expect(title(page)).toHaveText('Slump test');
    await page.click('#show-all');
    await page.click('#quiz');
    await expect(progress).toHaveText(`Quiz: 1 of ${all.length}`); // a new quiz is a new round
  });

  test('ends with the Back button of the browser', async ({ page }) => {
    await open(page);
    await page.fill('#search', 'thessaly');
    await page.click('#quiz');
    await expect(page).toHaveURL(/#quiz$/);
    await page.click('#show');
    await page.goBack();
    await expect(page.locator('#list')).toBeVisible();
    await expect(title(page)).toHaveText(first.title);
    await expect(video(page)).not.toHaveAttribute('src', /autoplay=1/);
    await page.reload();
    await expect(title(page)).toHaveText(first.title); // the quiz does not move the saved place
  });

  test('names the region only when two regions share the title', async ({ page }) => {
    await open(page);
    await page.fill('#search', 'anterior drawer');
    await page.click('#quiz');
    await expect(page.locator('#question-region')).toHaveText(/Knee \/ Thigh|Leg \/ Ankle \/ Foot/);
    await expect(page.locator('#question-region')).toBeVisible();
    await page.click('#end');
    await page.fill('#search', 'thessaly');
    await page.click('#quiz');
    await expect(page.locator('#question-name')).toHaveText('Thessaly test');
    await expect(page.locator('#question-region')).toBeHidden();
  });

  test('can be opened by its address', async ({ page }) => {
    await open(page, './#quiz');
    await expect(page.locator('#question-name')).not.toBeEmpty();
    await page.click('#end');
    await expect(title(page)).toHaveText(first.title);
    await expect(page).toHaveURL(/\/clinicaltests\/$/);
  });
});

test.describe('links', () => {
  test('open their test, and Back and Forward move between tests', async ({ page }) => {
    await open(page, './#slump-test');
    await expect(title(page)).toHaveText('Slump test');
    await expect(page).toHaveTitle('Slump test | HSE707 assessment player');
    const before = await page.evaluate(() => history.length);
    await row(page, 'roos-test').click();
    await expect(page).toHaveURL(new RegExp(`#${roos.slug}$`));
    await page.click('#next');
    await expect(page).toHaveURL(new RegExp(`#${after('roos-test').slug}$`));
    expect(await page.evaluate(() => history.length)).toBe(before + 2); // the videos add no steps of their own
    await page.goBack();
    await expect(title(page)).toHaveText('Roos test');
    await expect(current(page)).toHaveAttribute('href', `#${roos.slug}`);
    await expect(video(page)).not.toHaveAttribute('src', /autoplay=(1|true)/);
    await page.goBack();
    await expect(title(page)).toHaveText('Slump test');
    await page.goForward();
    await expect(title(page)).toHaveText('Roos test');
    expect(await inSight(current(page))).toBe(true);
  });

  test('lead back to the plain address and the test it showed', async ({ page }) => {
    await open(page);
    await row(page, 'slump-test').click();
    await page.reload();
    await expect(title(page)).toHaveText('Slump test');
    await page.goBack();
    await expect(title(page)).toHaveText(first.title);
    await expect(page).toHaveURL(/\/clinicaltests\/$/);
  });

  test('to a test that does not exist say so, and open the last one watched', async ({ page }) => {
    await open(page, './#roos-test');
    await page.goto('about:blank');
    await open(page, './#no-such-test');
    await expect(page.locator('#notice')).toHaveText('There is no test at #no-such-test, so here is Roos test.');
    await expect(title(page)).toHaveText('Roos test');
    await expect(page).toHaveURL(/\/clinicaltests\/$/);
    await expect.poll(() => inSight(current(page))).toBe(true);
    await page.click('#next');
    await expect(page.locator('#notice')).toBeHidden();
  });

  test('typed over the address open their test', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { location.hash = '#Slump-Test'; });
    await expect(title(page)).toHaveText('Slump test');
  });

  test('to the old player.html go on to the same test', async ({ page }) => {
    await page.goto('./player.html#slump-test');
    await expect(page).toHaveURL(/\/clinicaltests\/#slump-test$/);
    await expect(title(page)).toHaveText('Slump test');
    await page.goto('./player.html');
    await expect(page).toHaveURL(/\/clinicaltests\/$/);
    await expect(title(page)).toHaveText('Slump test');
  });

  test('can be opened in a new tab or window', async ({ page }) => {
    await open(page);
    // The browser does the opening, so the page only has to leave such a click alone. No tab opens
    // here: Chromium sometimes fails to open one while its requests are intercepted.
    await page.evaluate(() => addEventListener('click', event => {
      window.leftAlone = !event.defaultPrevented;
      event.preventDefault();
    }));
    for (const key of ['Control', 'Meta', 'Shift', 'Alt']) {
      await row(page, 'roos-test').click({ modifiers: [key] });
      expect(await page.evaluate(() => window.leftAlone), key).toBe(true);
    }
    await expect(title(page)).toHaveText(first.title);
  });
});

test.describe('what the browser has saved', () => {
  for (const [saved, { title: name }] of [['70', all[70]], ['5000', last], ['-4', first], ['abc', first]]) {
    test(`the position ${saved} from the first version is carried over once`, async ({ page }) => {
      await open(page);
      await page.evaluate(value => localStorage.setItem('hse707-current', value), saved);
      await page.reload();
      await expect(title(page)).toHaveText(name);
      expect(await inSight(current(page))).toBe(true);
      expect(await page.evaluate(() => localStorage.getItem('hse707-current'))).toBe(null);
      await row(page, 'slump-test').click();
      await page.goto('./');
      await expect(title(page)).toHaveText('Slump test');
    });
  }

  test('broken marks do no harm', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('hse707-marks', '{"slump-test":'));
    await open(page);
    await expect(page.locator('#overall')).toHaveText(`0 of ${all.length} got it`);
  });

  test('nothing, because it blocks storage: the page works and says marks will not last', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Access is denied', 'SecurityError'); } });
    });
    await open(page);
    await row(page, 'slump-test').click();
    await expect(title(page)).toHaveText('Slump test');
    await page.click('#got');
    await expect(page.locator('#got')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#notice')).toHaveText('This browser is not saving marks. They last until you close the page.');
    await expect(page.locator('#saving')).toHaveText('This browser is not saving marks. They last until you close the page.');
    await page.click('#next');
    await page.click('#got');
    await expect(page.locator('#overall')).toHaveText(`2 of ${all.length} got it`);
  });

  test('no more, because its storage is full: old marks stay and new ones count', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('hse707-marks', '{"roos-test":"got"}');
      Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
    });
    await open(page, './#slump-test');
    await expect(page.locator('#overall')).toHaveText(`1 of ${all.length} got it`);
    await page.click('#got');
    await page.click('#next');
    await page.click('#got');
    await expect(page.locator('#overall')).toHaveText(`3 of ${all.length} got it`);
    await expect(page.locator('#notice')).toContainText('not saving marks');
  });
});

test.describe('when something is missing', () => {
  const failed = page => page.locator('#failed');

  test('a list that fails says why, switches off what cannot work, and loads on Try again', async ({ page }) => {
    let answers = 0;
    await page.route('**/assessment-data.json', route => {
      answers++;
      return answers > 2 ? route.continue() : route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>Not Found</h1>' });
    });
    await page.goto('./');
    await expect(failed(page)).toContainText('The list of tests did not load.');
    await expect(failed(page)).toContainText('The server answered 404.');
    await expect(failed(page)).not.toContainText('<');
    for (const id of ['#prev', '#next', '#got', '#practise', '#search', '#region', '#mark', '#quiz']) {
      await expect(page.locator(id)).toBeDisabled();
      await expect(page.locator(id)).toBeHidden();
    }
    await expect(page.locator('#skip')).toBeHidden();
    answers = 1; // the page may ask twice while it starts: once early, once from the script
    await page.click('#retry');
    await expect(page.locator('#reason')).toHaveText('The server answered 404.');
    await expect(page.locator('#retry')).toBeFocused();
    answers = 2;
    await page.locator('#retry').dblclick();
    await expect(listed(page)).toHaveCount(all.length);
    await expect(title(page)).toBeFocused();
    await expect(page.locator('#next')).toBeEnabled();
  });

  for (const [name, breaks] of [
    ['no connection', page => page.route('**/assessment-data.json', route => route.abort())],
    ['a connection that breaks off', page => page.addInitScript(() => {
      Response.prototype.text = () => Promise.reject(new TypeError('network error'));
    })],
  ]) {
    test(`${name} is explained`, async ({ page }) => {
      await breaks(page);
      await page.goto('./');
      await expect(page.locator('#reason')).toHaveText('No complete answer came from the server. Check your connection.');
      await expect(page.locator('#retry')).toBeVisible();
    });
  }

  for (const [name, body] of [['cut short', '{"sections": ['], ['replaced by a web page', '<html>Sign in</html>'], ['without tests', '{"sections": []}']]) {
    test(`a data file ${name} is explained`, async ({ page }) => {
      await page.route('**/assessment-data.json', route => route.fulfill({ body }));
      await page.goto('./');
      await expect(page.locator('#reason')).toHaveText('The file assessment-data.json is not valid.');
      await expect(page.locator('#retry')).toBeVisible();
    });
  }

  test('a script that does not arrive is explained', async ({ page }) => {
    await page.route('**/logic.js', route => route.fulfill({ status: 404, body: '' }));
    await page.goto('./');
    await expect(page.locator('#broken')).toContainText('Part of this page did not load.');
    await expect(page.locator('#loading')).toBeHidden();
  });

  test('a script from another version of the page is explained as well', async ({ page, errors }) => {
    await page.route('**/logic.js', route => route.fulfill({ contentType: 'text/javascript', body: 'export const plain = 1;' }));
    await page.goto('./');
    await expect(page.locator('#broken')).toContainText('Part of this page did not load.');
    await expect(page.locator('#loading')).toBeHidden();
    expect(errors.splice(0)).toHaveLength(1); // the one that was meant to happen
  });

  test('a link that cannot be shown in the page still opens on its own site', async ({ page }) => {
    const odd = { sections: [{ title: 'Knee', tests: [
      { title: 'Elsewhere', url: 'https://vimeo.com/76979871' }, { title: 'Not a link', url: 'javascript:alert(1)' }, { title: 'No link' },
    ] }] };
    await page.route('**/assessment-data.json', route => route.fulfill({ json: odd }));
    await open(page);
    await expect(page.locator('#other-link')).toContainText('This video cannot play inside the page.');
    await expect(page.locator('#open')).toHaveAttribute('href', 'https://vimeo.com/76979871');
    for (const name of ['Not a link', 'No link']) {
      await page.click('#next');
      await expect(title(page)).toHaveText(name);
      await expect(page.locator('#no-video')).toBeVisible();
      await expect(page.locator('#open')).toBeHidden();
    }
    await expect(video(page)).toHaveCount(0);
  });

  test('a page opened from disk says how to run it', async ({ page }) => {
    await page.goto(pathToFileURL('index.html').href);
    await expect(page.locator('#disk')).toBeVisible();
    await expect(page.locator('#disk')).toHaveText('This page cannot load its list when it is opened from disk: '
      + 'run python3 -m http.server 8330 --bind 127.0.0.1 in this folder (on Windows, py instead of python3), '
      + 'then open http://127.0.0.1:8330/ in the browser.');
    expect((await page.locator('#disk a').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.goto(pathToFileURL('player.html').href);
    await expect(page.locator('#disk')).toBeVisible();
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page says so and links to the data', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('.no-script')).toContainText('This page needs JavaScript to list and play the videos.');
    expect((await page.locator('.no-script a').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('#app')).toBeHidden();
    await page.click('.no-script a');
    await expect(page).toHaveURL(/\/clinicaltests\/assessment-data\.json$/);
  });

  test('player.html still leads to the page', async ({ page }) => {
    await page.goto('./player.html');
    await expect(page).toHaveURL(/\/clinicaltests\/$/);
  });
});

test.describe('the keyboard', () => {
  const press = (page, ...keys) => keys.reduce((done, key) => done.then(() => page.keyboard.press(key)), Promise.resolve());

  test('is enough to find, play and mark a test', async ({ page }) => {
    await open(page);
    await press(page, 'Tab');
    await expect(page.locator('#skip')).toBeFocused();
    expect(await inSight(page.locator('#skip'))).toBe(true);
    await press(page, 'Enter');
    await expect(page.locator('#search')).toBeFocused();
    await page.keyboard.type('thessaly');
    await press(page, 'Enter');
    await expect(row(page, 'thessaly-test')).toBeFocused();
    await press(page, 'Enter');
    await expect(title(page)).toHaveText('Thessaly test');
    await press(page, 'g');
    await expect(page.locator('#got')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, 'thessaly-test')).toBeFocused(); // a shortcut does not take the focus away
    await press(page, '/');
    await expect(page.locator('#search')).toBeFocused();
    await press(page, 'Escape');
    await expect(listed(page)).toHaveCount(all.length);
    await press(page, 'ArrowDown');
    await expect(page.locator('.row').first()).toBeFocused();
    await press(page, 'n');
    await expect(title(page)).toHaveText(after('thessaly-test').title);
    await press(page, 'p', 'm');
    await expect(title(page)).toHaveText('Thessaly test');
    await expect(page.locator('#practise')).toHaveAttribute('aria-pressed', 'true');
  });

  test('can choose one row right after another, also in Firefox', async ({ page }) => {
    await open(page);
    // Firefox reports Enter on a link as a first click in the corner of the page. Two of them are not
    // a double click.
    await page.evaluate(() => {
      for (const name of ['roos-test', 'thessaly-test']) {
        document.querySelector(`.row[href="#${name}"]`)
          .dispatchEvent(new PointerEvent('click', { detail: 1, bubbles: true, cancelable: true }));
      }
    });
    await expect(title(page)).toHaveText('Thessaly test');
  });

  test('reaches every control, in the order of the page', async ({ page, isMobile }) => {
    await open(page);
    const seen = [];
    for (let n = 0; n < 40; n++) {
      await press(page, 'Tab');
      const id = await page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName);
      if (seen.at(-1) !== id) seen.push(id);
    }
    const help = isMobile ? [] : ['help']; // touch screens do not show this one
    const expected = ['skip', 'IFRAME', 'got', 'practise', 'next', 'open', 'search', 'quiz', ...help, 'row'];
    expect(seen.filter(id => expected.includes(id)).slice(0, expected.length)).toEqual(expected);
  });

  test('does nothing else while typing, or while a menu has the focus', async ({ page }) => {
    const untouched = async text => {
      await expect(page.locator('#search')).toHaveValue(text);
      await expect(title(page)).toHaveText(first.title);
      await expect(page.locator('#got')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('#help-dialog')).toBeHidden();
      await expect(page.locator('#progress')).toBeHidden();
    };
    await open(page);
    await page.locator('#search').focus();
    await page.keyboard.type('gnpmqv/?');
    await untouched('gnpmqv/?');
    await page.fill('#search', 'drawer');
    await filter(page, '#region', 'Leg / Ankle / Foot');
    await page.locator('#region').focus();
    await press(page, 'g', 'n', 'q', '/', '?', 'Escape');
    await untouched('drawer');
    await expect(page.locator('#region')).toBeFocused();
    await page.locator('#search').focus();
    await press(page, 'Escape');
    await page.locator('#skip').focus();
    await press(page, 'Control+g', 'Alt+n');
    await expect(page.locator('#got')).toHaveAttribute('aria-pressed', 'false');
    await expect(title(page)).toHaveText(first.title);
  });

  test('clears the search with Escape, wherever the focus is', async ({ page }) => {
    const thessaly = row(page, 'thessaly-test');
    await open(page);
    await page.locator('#search').focus();
    await page.keyboard.type('thessaly');
    await press(page, 'Enter', 'Escape');
    await expect(page.locator('#search')).toHaveValue('');
    await expect(listed(page)).toHaveCount(all.length);
    await expect(thessaly).toBeFocused();
    expect(await inSight(thessaly)).toBe(true); // also in the long list
    await page.fill('#search', 'drawer');
    await page.locator('#next').focus();
    await press(page, '?', 'Escape'); // only closes the list of shortcuts
    await expect(page.locator('#help-dialog')).toBeHidden();
    await expect(page.locator('#search')).toHaveValue('drawer');
    await press(page, 'Escape');
    await expect(listed(page)).toHaveCount(all.length);
    await expect(page.locator('#next')).toBeFocused();
  });

  test('has a list of shortcuts, and they can be switched off', async ({ page }) => {
    await open(page);
    await page.locator('#next').focus();
    await press(page, '?');
    await expect(page.locator('#help-title')).toBeFocused(); // the dialog opens at its top
    await press(page, 'n', 'Space'); // not behind an open dialog, and no switch under the first key
    await expect(title(page)).toHaveText(first.title);
    await expect(page.locator('#use-shortcuts')).toBeChecked();
    await page.uncheck('#use-shortcuts');
    await press(page, 'Escape');
    await expect(page.locator('#next')).toBeFocused();
    await press(page, 'n', '?');
    await expect(title(page)).toHaveText(first.title);
    await expect(page.locator('#help-dialog')).toBeHidden();
    await page.fill('#search', 'drawer');
    await page.locator('#next').focus();
    await press(page, 'Escape'); // this one stays on
    await expect(page.locator('#search')).toHaveValue('');
    await page.reload();
    await press(page, 'n');
    await expect(title(page)).toHaveText(first.title);
    await page.click('#help'); // also there on a touch screen now, or nobody could switch them on again
    await page.check('#use-shortcuts');
    await press(page, 'Escape', 'n');
    await expect(title(page)).toHaveText(all[1].title);
  });

  test('runs the quiz', async ({ page }) => {
    await open(page);
    await page.fill('#search', 'drawer ankle');
    await press(page, 'Enter', 'q');
    await expect(page.locator('#progress')).toHaveText(`Quiz: 1 of ${drawers.length}`);
    await press(page, 'v');
    await expect(video(page)).toBeVisible();
    await press(page, 'Tab', 'Enter');
    await expect(page.locator('#got')).toHaveAttribute('aria-pressed', 'true');
    await press(page, 'n');
    await expect(page.locator('#progress')).toHaveText(`Quiz: 2 of ${drawers.length}`);
    await press(page, 'Escape');
    await expect(listed(page)).toHaveCount(drawers.length);
  });
});

test('changes are announced once, and typing only when it settles', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await open(page);
  await page.clock.pauseAt(60_000); // from here on, time only passes when it is told to
  await page.evaluate(() => {
    window.heard = [];
    new MutationObserver(() => window.heard.push(document.getElementById('status').textContent))
      .observe(document.getElementById('status'), { childList: true, characterData: true, subtree: true });
  });
  const heard = async () => {
    await page.clock.runFor(1000);
    return page.evaluate(() => window.heard.splice(0));
  };
  await page.locator('#search').focus();
  for (const letter of 'ultt') {
    await page.keyboard.type(letter);
    await page.clock.runFor(150);
  }
  const found = all.filter(item => item.title.startsWith('ULTT'));
  expect(await heard()).toEqual([`${count(found.length)} listed`]);
  await row(page, found[0].slug).click();
  expect(await heard()).toEqual([`${found[0].title}, ${found[0].region}`]);
  await page.click('#next');
  expect(await heard()).toEqual([`${found[1].title}, ${found[1].region}`]);
});
