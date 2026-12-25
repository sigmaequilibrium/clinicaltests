// The page: draws the list, plays the videos, keeps the marks and runs the quiz.
// The rules it follows are in logic.js.
import {
  embedAddress, filterTests, findTest, isPanopto, neighbour, nextQuestion, oldPosition,
  readMarks, readRound, readTests, slug, tally, toggleMark, webAddress, writeMarks, writeRound,
} from './logic.js';

const KEYS = {
  marks: 'hse707-marks',
  test: 'hse707-test',
  shortcuts: 'hse707-shortcuts',
  old: 'hse707-current', // the position as an index, from the first version of this page
};
const MARK_NAMES = { got: 'Got it', practise: 'Practise more', none: '' };
const PAGE_NAME = document.title;

const $ = id => document.getElementById(id);
const copy = id => $(id).content.firstElementChild.cloneNode(true);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Writes a name that may go on to the next line after a slash. Chrome does not do that by itself.
function writeName(element, name) {
  const parts = String(name ?? '').match(/[^/]*\/?/g); // "a/b" gives "a/" and "b"
  element.replaceChildren(...parts.flatMap(part => [part, document.createElement('wbr')]));
}

const app = $('app');
const stage = $('player');
const scroller = $('scroller');
const search = $('search');
const region = $('region');
const mark = $('mark');

let tests = []; // every test, in the order of the data file
let rows = []; // the row of each test
let groups = []; // the regions, with the places of their tests
let listed = []; // places of the tests that the search and filters leave
let current = -1; // place of the test on screen
let inView = false; // whether its row could be seen when the browser last drew the list
let from = -1; // where Prev and Next count from: see setSteps
let quiz = null; // the quiz, while one runs
let marks = new Map();
let marksSaved = true;

const markOf = i => marks.get(tests[i].slug) ?? 'none';
const focusedRow = () => rows.findIndex(({ link }) => link === document.activeElement);

// Storage. A browser that blocks site data throws, and so does one that is full.
// Reading gives undefined when it is blocked, and null when nothing is stored.
function read(key) {
  try { return localStorage.getItem(key); } catch { return undefined; }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// Loading the list

async function load(cache = 'default') {
  let answer;
  let text;
  try {
    answer = await fetch('assessment-data.json', { cache, signal: AbortSignal.timeout?.(20000) });
    text = await answer.text();
  } catch {
    return fail('No complete answer came from the server. Check your connection.');
  }
  if (!answer.ok) return fail(`The server answered ${answer.status}.`);
  try {
    tests = readTests(JSON.parse(text));
  } catch (error) {
    // The text of this error can quote raw HTML, from the login page of a Wi-Fi network for example.
    console.error(error);
    return fail('The file assessment-data.json is not valid.');
  }

  syncMarks();
  drawList();
  // When the page loads again during a quiz, its filter comes back. See enter().
  if (history.state?.filter) [search.value, region.value, mark.value] = history.state.filter;
  region.value ||= ''; // all regions, if the one in that filter has gone from the data file
  paintList();
  for (const id of ['tools', 'filters']) $(id).disabled = false;
  const retried = document.activeElement === $('retry');
  route();
  if (retried) $('title').focus();
}

function fail(reason) {
  $('reason').textContent = reason;
  setOff($('retry'), false);
  app.dataset.mode = 'stopped';
  if (location.protocol === 'file:') return card('disk');
  card('failed');
  say(`The list of tests did not load. ${reason}`);
}

// Drawing the list. This happens once: after it, rows are only hidden and shown, so focus is never lost.

function drawList() {
  for (const name of new Set(tests.map(test => test.region))) {
    const places = tests.flatMap((test, i) => (test.region === name ? [i] : []));
    const zone = slug(name);

    const box = copy('group-template');
    box.querySelector('.figure').dataset.region = zone;
    box.querySelector('h2').textContent = name;
    box.querySelector('.ticks').append(...places.map(drawTick));
    box.querySelector('ul').append(...places.map(drawRow));
    $('list').append(box);

    const button = copy('region-template');
    button.querySelector('.figure').dataset.region = zone;
    button.querySelector('.title').textContent = name;
    button.querySelector('.ticks').append(...places.map(drawTick));
    button.addEventListener('click', () => {
      region.value = region.value === name ? '' : name;
      filterChanged();
    });
    $('regions').append(button);

    const part = document.createElement('span');
    part.style.flexGrow = places.length;
    part.append(...places.map(drawTick));
    $('ruler').append(part);

    region.append(new Option(`${name} (${places.length})`, name));
    groups.push({ name, places, box, button });
  }
}

function drawRow(i) {
  const item = copy('row-template');
  const link = item.querySelector('a');
  link.href = `#${tests[i].slug}`;
  link.dataset.test = i;
  link.querySelector('.number').textContent = i + 1;
  writeName(link.querySelector('.title'), tests[i].title);
  rows[i] = { item, link, flag: link.querySelector('.flag') };
  return item;
}

function drawTick(i) {
  const tick = document.createElement('i');
  tick.className = 'tick';
  tick.dataset.test = i;
  return tick;
}

// Painting: these bring the page in line with the state above.

function paintList() {
  listed = filterTests(tests, marks, { text: search.value, region: region.value, mark: mark.value });
  const kept = new Set(listed);
  const focused = focusedRow();
  rows.forEach((row, i) => { row.item.hidden = !kept.has(i); });
  if (focused >= 0 && !kept.has(focused)) {
    // A new mark took the row out of the list as filtered: the focus goes to the row beside it.
    const beside = neighbour(listed, focused, 1) ?? neighbour(listed, focused, -1);
    (rows[beside]?.link ?? search).focus();
  }

  for (const { name, places, box, button } of groups) {
    const shown = places.filter(i => kept.has(i)).length;
    const { got, practise } = tally(places.map(i => tests[i]), marks);
    box.hidden = !shown;
    box.querySelector('p').textContent = [
      shown === places.length ? plural(shown, 'test') : `${shown} of ${plural(places.length, 'test')}`,
      got && `${got} got it`,
      practise && `${practise} to practise`,
    ].filter(Boolean).join(', ');
    button.setAttribute('aria-pressed', region.value === name);
    button.querySelector('.count').textContent = `${got} of ${places.length} got it`;
  }

  const filtered = listed.length < tests.length;
  $('overview').hidden = filtered; // makes room for what was found
  $('filtered').hidden = !filtered || !listed.length;
  $('filtered-count').textContent = `${listed.length} of ${plural(tests.length, 'test')} listed.`;
  $('empty').hidden = listed.length > 0;
  $('filter').classList.toggle('strong', Boolean(region.value || mark.value));
  setOff($('quiz'), !listed.length);
  paintSteps();
}

// Prev and Next count from the test on screen, or from the top of a list that does not hold it.
// A mark can also take that test out of the list. Then they still go on from its place.
function setSteps() {
  from = listed.includes(current) ? current : -1;
  paintSteps();
}

function paintSteps() {
  setOff($('prev'), neighbour(listed, from, -1) === undefined);
  setOff($('next'), !quiz && neighbour(listed, from, 1) === undefined);
}

function paintMarks() {
  const onScreen = quiz ? quiz.at : current;
  for (const tick of document.querySelectorAll('.tick[data-test]')) {
    tick.dataset.mark = markOf(tick.dataset.test);
    tick.classList.toggle('current', Number(tick.dataset.test) === onScreen);
  }
  rows.forEach(({ flag }, i) => {
    flag.dataset.mark = markOf(i);
    flag.querySelector('use').setAttribute('href', `#icon-${markOf(i)}`);
    flag.lastElementChild.textContent = MARK_NAMES[markOf(i)];
  });
  for (const kind of ['got', 'practise']) $(kind).setAttribute('aria-pressed', markOf(onScreen) === kind);

  const { got, practise, none } = tally(tests, marks);
  $('overall').textContent = `${got} of ${tests.length} got it`;
  $('count-got').textContent = `${got} got it`;
  $('count-practise').textContent = `${practise} to practise`;
  $('count-none').textContent = `${none} not marked`;
  setOff($('reset'), !marks.size);
}

// A button that has nothing to do is dimmed and ignores clicks. It is not disabled,
// because browsers take the focus away from a disabled button.
function setOff(button, off) {
  button.setAttribute('aria-disabled', off);
}

function onPress(id, action) {
  $(id).addEventListener('click', event => {
    if (event.currentTarget.getAttribute('aria-disabled') !== 'true') action();
  });
}

// Read out by screen readers. A wait lets typing settle first.
let speaking;
function say(text, wait = 0) {
  clearTimeout(speaking);
  speaking = setTimeout(() => { $('status').textContent = text; }, wait);
}

function notice(text) {
  if (text === $('notice').textContent) return;
  $('notice').textContent = text;
  $('notice').hidden = !text;
  if (text) say(text);
}

// The video

// Puts one card on the stage, or none to make room for a video.
function card(id, test) {
  stage.querySelector('iframe')?.remove();
  for (const box of stage.querySelectorAll('.card')) box.hidden = box.id !== id;
  if (test) $(id).querySelector('.figure').dataset.region = slug(test.region);
}

function play(i, autoplay) {
  const test = tests[i];
  writeName($('title'), test.title);
  $('place-name').textContent = test.region;
  $('number').textContent = `, test\u00a0${i + 1}\u00a0of\u00a0${tests.length}`; // the number stays on one line
  $('place').dataset.region = slug(test.region);
  $('login').hidden = !isPanopto(test.url);
  $('open').hidden = !webAddress(test.url);
  if (webAddress(test.url)) $('open').href = test.url;
  $('about').hidden = false;

  const address = embedAddress(test.url, autoplay);
  if (!address && webAddress(test.url)) return card('other-link');
  if (!address) return card('no-video', test);

  // A new frame each time: changing the address of an old one would add steps to the Back button.
  card(null);
  const frame = document.createElement('iframe');
  frame.title = `Video: ${test.title}`;
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  frame.allowFullscreen = true;
  // YouTube refuses to play when it is not told which site the player is on.
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.src = address;
  stage.append(frame);
}

function show(i, autoplay) {
  rows[current]?.link.removeAttribute('aria-current');
  rows[i].link.setAttribute('aria-current', 'true');
  current = i;
  follow();
  play(i, autoplay);
  document.title = `${tests[i].title} | ${PAGE_NAME}`;
  if (write(KEYS.test, tests[i].slug)) localStorage.removeItem(KEYS.old);
  paintMarks();
  setSteps();
  bringIntoView();
}

// First the video, at the top of the page: this only matters in a window too short for the whole page.
// Then the row. Neither uses scrollIntoView, which would also move the place where Tab starts.
function bringIntoView() {
  scrollTo(0, 0);
  reveal();
}

// When a row is out of view, scrolls the list, never the page, until it is in view, with a row to
// spare if there is room.
function reveal(i = current) {
  const row = rows[i];
  if (!row || row.item.hidden) return;
  if (i === current) inView = true;
  const heading = row.item.closest('.group').firstElementChild;
  const covered = getComputedStyle(heading).position === 'sticky' ? heading.offsetHeight : 0;
  const view = scroller.getBoundingClientRect();
  const top = Math.max(view.top, 0) + covered;
  const bottom = Math.min(view.bottom, innerHeight);
  const box = row.item.getBoundingClientRect();
  if (box.top >= top && box.bottom <= bottom) return;
  const spare = Math.max(0, Math.min(box.height, (bottom - top - box.height) / 2));
  const move = box.top < top ? box.top - spare - top : box.bottom + spare - bottom;
  const far = Math.abs(move) > bottom - top;
  scroller.scrollTop += far ? (box.top + box.bottom - top - bottom) / 2 : move;
}

// The current row stays in view when something moves the list: a phone that turns, a window that gets
// lower, a line above it, fonts that arrive late. A row that was scrolled out of view stays there.
const sight = new IntersectionObserver(seen => { inView = seen.at(-1).isIntersecting; }, { root: scroller });
const layout = new ResizeObserver(() => { if (inView) reveal(); });
for (const id of ['scroller', 'list']) layout.observe($(id));

// Starts afresh, for another current row or another choice of rows.
function follow() {
  inView = false;
  sight.disconnect();
  if (rows[current]) sight.observe(rows[current].item);
}

// Choosing a test

// Choosing the test on screen again starts its video again, and adds no step to the history.
function choose(i) {
  notice('');
  history[i === current ? 'replaceState' : 'pushState'](null, '', `#${tests[i].slug}`);
  show(i, true);
  say(`${tests[i].title}, ${tests[i].region}`);
}

function step(direction) {
  if (!quiz) return choose(neighbour(listed, from, direction));
  if (quiz.left.length) ask();
  else endRound();
}

function filterChanged(wait) {
  paintList();
  setSteps();
  follow();
  const focused = focusedRow();
  if (focused >= 0) reveal(focused);
  else if (search.value || rows[current]?.item.hidden) scroller.scrollTop = 0;
  else reveal();
  say(listed.length ? `${plural(listed.length, 'test')} listed` : 'No tests match', wait);
}

function clearFilter() {
  search.value = region.value = mark.value = '';
  filterChanged();
  rows[current].link.focus({ preventScroll: true });
}

// The address: #name-of-a-test, #quiz, or neither. The event is there when Back, Forward
// or a typed address led here, and missing when the page opens.
function route(event) {
  if (location.hash === '#quiz') {
    if (!quiz) startQuiz();
    return;
  }
  const afterQuiz = quiz !== null;
  quiz = null;
  app.dataset.mode = 'list';

  let to = findTest(tests, location.hash);
  const missing = to < 0 && location.hash;
  if (to < 0) {
    // Going back to the plain address brings back the test it showed. It opens at the last one watched.
    to = findTest(tests, event && history.state?.test);
    if (to < 0) to = current < 0 ? lastWatched() : current;
    history.replaceState({ test: tests[to].slug }, '', location.pathname + location.search);
  }
  if (to !== current || afterQuiz) {
    notice('');
    show(to, false);
    if (event) say(`${tests[to].title}, ${tests[to].region}`);
  }
  if (missing) {
    const place = missing.length > 60 ? 'this address' : missing; // a long one would push the list away
    notice(`There is no test at ${place}, so here is ${tests[to].title}.`);
  }
  if (afterQuiz) $('quiz').focus({ preventScroll: true });
}

function lastWatched() {
  const old = read(KEYS.old);
  if (old) return oldPosition(old, tests.length);
  return Math.max(findTest(tests, read(KEYS.test)), 0);
}

// Marks

// Another tab may have saved marks since this one last looked.
function syncMarks() {
  const text = marksSaved ? read(KEYS.marks) : undefined;
  if (text === undefined) savedMarks(false);
  else marks = readMarks(text, tests);
}

function savedMarks(saved) {
  marksSaved = saved;
  $('saving').textContent = saved
    ? 'Marks are saved on this device only.'
    : 'This browser is not saving marks. They last until you close the page.';
}

function changeMarks(change) {
  syncMarks();
  marks = change(marks);
  savedMarks(write(KEYS.marks, writeMarks(marks)));
  notice(marksSaved ? '' : $('saving').textContent);
  paintMarks();
  paintList();
}

function toggle(kind) {
  const { slug: name } = tests[quiz ? quiz.at : current];
  changeMarks(old => toggleMark(old, name, kind));
}

// Quiz

// The round stays with its step in the history of the browser, and so survives a reload. A phone may
// reload a page by itself after some time in another tab.
function enter(mode) {
  app.dataset.mode = mode;
  setOff($('end'), false);
  const filter = [search.value, region.value, mark.value];
  history.replaceState({ ...history.state, mode, filter, round: writeRound(quiz, tests) }, '');
}

function startQuiz() {
  document.title = `Quiz | ${PAGE_NAME}`;
  const { mode, round } = history.state ?? {};
  quiz = readRound(round, tests);
  if (!quiz) {
    quiz = { all: listed.length ? listed : tests.map((test, i) => i) };
    return ask();
  }
  if (mode === 'over') return endRound();
  question();
  if (mode === 'answer') answer(false);
}

function ask() {
  quiz = nextQuestion(quiz, tests, marks);
  question();
}

function question() {
  const { title, region: place, url } = tests[quiz.at];
  const number = quiz.all.length - quiz.left.length;
  $('progress').textContent = `Quiz: ${number} of ${quiz.all.length}`;
  writeName($('question-name'), title);
  // Some titles are used in more than one region. Those need the region to make sense.
  $('question-region').textContent = place;
  $('question-region').hidden = tests.filter(test => test.title === title).length < 2;
  enter('question');
  card('question');
  paintMarks();
  paintSteps();
  if (webAddress(url)) $('show').focus({ preventScroll: true });
  else answer();
  say(`Question ${number} of ${quiz.all.length}: ${title}`);
}

function answer(autoplay = true) {
  enter('answer');
  play(quiz.at, autoplay);
  $('tools').focus({ preventScroll: true });
}

function endRound() {
  const { got, practise, none } = tally(quiz.all.map(i => tests[i]), marks);
  $('round-result').textContent = `${got} got it, ${practise} to practise, ${none} not marked.`;
  enter('over');
  card('round');
  $('again').focus({ preventScroll: true });
  say(`Every test in this round has come up. ${$('round-result').textContent}`);
}

function endQuiz() {
  if (!history.state?.fromList) {
    history.replaceState(null, '', location.pathname + location.search);
    return route();
  }
  // The quiz was opened from the list: going back leaves no trace of it in the history. It takes
  // a moment, and a second press in that time would go back one step too many.
  setOff($('end'), true);
  history.back();
}

// Buttons, boxes and keys

// The second half of a double click or double tap does nothing when the first half has put something
// else in its place: twice on Show video would also press Got it. Not every browser counts such clicks
// in event.detail, so this goes by time and place.
let press = { time: -Infinity };
document.addEventListener('click', event => {
  if (!event.detail || event.pointerType === '') return; // this one came from the keyboard
  const { clientX: x, clientY: y, timeStamp: time } = event;
  const control = event.target.closest('a, button');
  if (time - press.time > 500 || Math.hypot(x - press.x, y - press.y) > 30) {
    press = { control, x, y, time };
    return;
  }
  press.time = time;
  if (!press.control || press.control === control) return; // Next can be pressed as fast as you like
  event.preventDefault();
  event.stopPropagation();
}, true);

$('list').addEventListener('click', event => {
  const link = event.target.closest('a');
  // A click that asks for a new tab or window stays with the browser.
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  // The second half of a double click does nothing: the list may have moved under the pointer.
  if (event.detail < 2) choose(Number(link.dataset.test));
});

onPress('prev', () => step(-1));
onPress('next', () => step(1));
onPress('got', () => toggle('got'));
onPress('practise', () => toggle('practise'));
onPress('quiz', () => {
  history.pushState({ fromList: true }, '', '#quiz');
  route();
});
onPress('show', answer);
onPress('again', ask);
onPress('end', endQuiz);
onPress('show-all', clearFilter);
onPress('clear', clearFilter);
onPress('skip', () => search.focus());
onPress('filter', () => {
  $('filter').setAttribute('aria-expanded', $('filter').getAttribute('aria-expanded') !== 'true');
});
onPress('retry', () => {
  setOff($('retry'), true); // one try at a time
  $('reason').textContent = 'Trying again.';
  load('reload');
});

search.addEventListener('input', () => filterChanged(700));
region.addEventListener('change', () => filterChanged());
mark.addEventListener('change', () => filterChanged());
search.addEventListener('keydown', event => {
  if (event.isComposing || (event.key !== 'Enter' && event.key !== 'ArrowDown')) return;
  event.preventDefault();
  rows[listed[0]]?.link.focus();
});

onPress('reset', () => openDialog('reset-dialog'));
onPress('help', () => openDialog('help-dialog'));
function openDialog(id) {
  $(id).returnValue = ''; // the last answer stays there otherwise, and Escape would repeat it
  $(id).showModal();
}
$('reset-dialog').addEventListener('close', () => {
  if ($('reset-dialog').returnValue !== 'remove') return;
  changeMarks(() => new Map());
  say('All marks removed');
});

const useShortcuts = $('use-shortcuts');
useShortcuts.checked = read(KEYS.shortcuts) !== 'off';
useShortcuts.addEventListener('change', () => write(KEYS.shortcuts, useShortcuts.checked ? 'on' : 'off'));

// Each shortcut presses its button, when that button is on the screen. The one for the list of
// shortcuts always works: a touch screen does not show its button, and may still have a keyboard.
const SHORTCUTS = {
  '/': 'search', n: 'next', p: 'prev', g: 'got', m: 'practise', q: 'quiz', v: 'show', '?': 'help', escape: 'end',
};
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.repeat || event.isComposing) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.('select') || document.querySelector('dialog[open]')) return;

  // Escape is not a letter: it also works in the search box, and when the shortcuts are off.
  if (event.key === 'Escape' && search.value && !quiz) {
    event.preventDefault();
    search.value = '';
    filterChanged();
    return;
  }
  if (event.key !== 'Escape' && (event.target === search || !useShortcuts.checked)) return;

  const target = $(SHORTCUTS[event.key?.toLowerCase()]);
  if (!target || (target.id !== 'help' && !target.getClientRects().length)) return;
  event.preventDefault();
  if (target === search) {
    search.focus();
    search.select();
    return;
  }
  target.click(); // and the focus stays where it is
  if (target.matches('.mark')) {
    say(`${target.textContent}: ${target.getAttribute('aria-pressed') === 'true' ? 'on' : 'off'}`);
  }
});

addEventListener('popstate', event => tests.length && route(event));
addEventListener('hashchange', event => tests.length && route(event));
addEventListener('storage', event => {
  if (!tests.length || (event.key !== KEYS.marks && event.key !== null)) return;
  syncMarks();
  paintMarks();
  paintList();
});

load();
