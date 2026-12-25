// Checks the rules in logic.js, on a short list of its own. data.test.js checks the real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  embedAddress, filterTests, findTest, isPanopto, neighbour, nextQuestion, oldPosition,
  readMarks, readRound, readTests, seconds, tally, toggleMark, webAddress, writeMarks, writeRound,
} from '../logic.js';

const list = (...regions) => readTests({
  sections: regions.map(([title, ...titles]) => ({ title, tests: titles.map(name => ({ title: name, url: null })) })),
});
const tests = list(
  ['Cervical', 'Valsalva', 'Spurling compression', 'Spurling cervical distraction'],
  ['Scapulothoracic / Glenohumeral', 'Wall/table/floor push-up test'],
  ['Elbow, Forearm, Wrist and Hand', "Passive lateral epicondylitis test (Mill's test)", 'Valgus/varus DIP and PIP'],
  ['Lumbar / Sacroiliac Joint', 'Slump test', 'Passive straight leg raise (Lasègue)', '90/90 hamstring test', "Ober's test"],
  ['Pelvis / Hip', "Ober's test", '90/90 hamstrings'],
  ['Knee / Thigh', 'McMurray test', 'Thessaly test', 'Anterior drawer', 'Posterior drawer'],
  ['Leg / Ankle / Foot', 'Anterior drawer', 'Posterior drawer', 'Square hop test'],
);
const none = new Map();
const place = slug => tests.findIndex(item => item.slug === slug);
const find = (text, filter = {}, marks = none) => filterTests(tests, marks, { text, ...filter }).map(i => tests[i].slug);

// Random numbers that are the same on every run.
function dice(seed) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

test('a link is the title in plain words, with the region when two tests share a title', () => {
  assert.deepEqual(tests.map(({ slug }) => slug), [
    'valsalva', 'spurling-compression', 'spurling-cervical-distraction',
    'wall-table-floor-push-up-test',
    'passive-lateral-epicondylitis-test-mills-test', 'valgus-varus-dip-and-pip',
    'slump-test', 'passive-straight-leg-raise-lasegue', '90-90-hamstring-test', 'obers-test-lumbar-sacroiliac-joint',
    'obers-test-pelvis-hip', '90-90-hamstrings',
    'mcmurray-test', 'thessaly-test', 'anterior-drawer-knee-thigh', 'posterior-drawer-knee-thigh',
    'anterior-drawer-leg-ankle-foot', 'posterior-drawer-leg-ankle-foot', 'square-hop-test',
  ]);
});

test('links never collide, and never take the address of the quiz', () => {
  const odd = list(['Knee', 'Quiz', 'Drawer', 'Drawer', 'Drawer!', '???'], ['Hip', 'Drawer', 'Drawer knee']);
  const slugs = odd.map(({ slug }) => slug);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(!slugs.includes('quiz'));
  assert.ok(slugs.every(Boolean));
  assert.deepEqual(slugs.map(slug => findTest(odd, slug)), [0, 1, 2, 3, 4, 5, 6]);
});

test('a link and a mark keep working when a later region gets a test with the same title', () => {
  const before = list(['Knee', 'Slump test']);
  const after = list(['Knee', 'Slump test'], ['Hip', 'Slump test']);
  assert.equal(findTest(after, before[0].slug), 0);
  assert.equal(findTest(after, 'slump-test-hip'), 1);
  assert.equal(findTest(before, after[0].slug), 0); // and when that test is removed again
  const saved = writeMarks(new Map([[before[0].slug, 'got']]));
  assert.deepEqual([...readMarks(saved, after)], [['slump-test-knee', 'got']]);

  // Which of the two is older cannot be known: a title alone means the first in the file.
  const earlier = list(['Hip', 'Slump test'], ['Knee', 'Slump test']);
  assert.equal(findTest(earlier, before[0].slug), 0);
  assert.deepEqual([...readMarks(saved, earlier)], [['slump-test-hip', 'got']]);
});

test('a link is found however it was typed, and an unknown one is not', () => {
  const slump = place('slump-test');
  for (const hash of ['#slump-test', 'slump-test', '#Slump-Test', '#slump%20test', '#slump_test']) {
    assert.equal(findTest(tests, hash), slump, hash);
  }
  assert.equal(findTest(tests, '#passive-straight-leg-raise-las%C3%A8gue'), place('passive-straight-leg-raise-lasegue'));
  assert.equal(findTest(tests, '#slump-test-lumbar-sacroiliac-joint'), slump);
  for (const hash of ['', '#', '#nothing-here', '#%', '#slump', null, undefined]) {
    assert.equal(findTest(tests, hash), -1, hash);
  }
});

test('data without tests is refused', () => {
  for (const data of [null, {}, [], { sections: {} }, { sections: [] }, { sections: [{ title: 'Knee', tests: [] }] }]) {
    assert.throws(() => readTests(data));
  }
});

test('search ignores case, accents and every kind of apostrophe', () => {
  const obers = ['obers-test-lumbar-sacroiliac-joint', 'obers-test-pelvis-hip'];
  for (const text of ["ober's", 'OBER’S', 'ober‘s', 'oberʼs', 'obers', 'ober']) assert.deepEqual(find(text), obers, text);
  assert.deepEqual(find('lasegue'), ['passive-straight-leg-raise-lasegue']);
  assert.deepEqual(find('LASÈGUE'), ['passive-straight-leg-raise-lasegue']);
});

test('search takes words in any order, and looks at the region too', () => {
  assert.deepEqual(find('leg straight'), ['passive-straight-leg-raise-lasegue']);
  assert.deepEqual(find('drawer ankle'), ['anterior-drawer-leg-ankle-foot', 'posterior-drawer-leg-ankle-foot']);
  assert.deepEqual(find('compression spurling'), ['spurling-compression']);
  assert.deepEqual(find('cervical'), ['valsalva', 'spurling-compression', 'spurling-cervical-distraction']);
  assert.deepEqual(find('hop square foot'), ['square-hop-test']);
  for (const text of ['push-up', 'pushup', 'push up']) assert.deepEqual(find(text), ['wall-table-floor-push-up-test'], text);
  assert.deepEqual(find("mcmurray's"), ['mcmurray-test']);
});

test('an empty search lists everything, and a search for nothing known lists nothing', () => {
  for (const text of ['', '   ', '-', undefined]) assert.equal(find(text).length, tests.length);
  assert.deepEqual(find('zzz'), []);
  assert.deepEqual(find('spurling zzz'), []);
});

test('the filters for region and mark work together with the search', () => {
  const marks = new Map([['mcmurray-test', 'practise'], ['slump-test', 'practise'], ['thessaly-test', 'got']]);
  assert.deepEqual(find('', { region: 'Knee / Thigh' }), [
    'mcmurray-test', 'thessaly-test', 'anterior-drawer-knee-thigh', 'posterior-drawer-knee-thigh',
  ]);
  assert.deepEqual(find('', { mark: 'practise' }, marks), ['slump-test', 'mcmurray-test']);
  assert.deepEqual(find('', { mark: 'practise', region: 'Knee / Thigh' }, marks), ['mcmurray-test']);
  assert.deepEqual(find('thessaly', { mark: 'got' }, marks), ['thessaly-test']);
  assert.equal(find('', { mark: 'none' }, marks).length, tests.length - 3);
  assert.deepEqual(find('', { region: 'Knee' }), []);
});

test('next and previous stay inside the listed tests', () => {
  const listed = [3, 7, 20];
  assert.equal(neighbour(listed, 7, 1), 20);
  assert.equal(neighbour(listed, 7, -1), 3);
  assert.equal(neighbour(listed, 20, 1), undefined);
  assert.equal(neighbour(listed, 3, -1), undefined);
  // The test on screen may not be in the list itself.
  assert.equal(neighbour(listed, 10, 1), 20);
  assert.equal(neighbour(listed, 10, -1), 7);
  assert.equal(neighbour(listed, 50, 1), undefined);
  assert.equal(neighbour([], 5, 1), undefined);
});

test('times are read in every form YouTube writes them', () => {
  const times = { '141s': 141, 141: 141, '2m21s': 141, '1h2m3s': 3723, '1h': 3600, '12.5s': 12, '': 0, abc: 0, '-5': 0 };
  for (const [text, expected] of Object.entries(times)) assert.equal(seconds(text), expected, text);
  assert.equal(seconds(null), 0);
});

test('a YouTube link becomes an embed address with its start time', () => {
  const base = 'https://www.youtube.com/embed/QvsNjFYYrN0?rel=0&playsinline=1';
  const same = {
    'https://www.youtube.com/watch?v=QvsNjFYYrN0': base,
    'https://www.youtube.com/watch?v=QvsNjFYYrN0&t=141s': `${base}&start=141`,
    'https://youtube.com/watch?t=2m21s&v=QvsNjFYYrN0': `${base}&start=141`,
    'https://m.youtube.com/watch?v=QvsNjFYYrN0&list=PL1': base,
    'https://youtu.be/QvsNjFYYrN0?t=141&si=abc': `${base}&start=141`,
    'https://www.youtube.com/shorts/QvsNjFYYrN0': base,
    'https://www.youtube.com/embed/QvsNjFYYrN0?start=141': `${base}&start=141`,
    'https://www.youtube-nocookie.com/embed/QvsNjFYYrN0': base,
  };
  for (const [link, address] of Object.entries(same)) assert.equal(embedAddress(link), address, link);
  assert.equal(embedAddress('https://www.youtube.com/watch?v=QvsNjFYYrN0', true), `${base}&autoplay=1`);
});

test('a Panopto link becomes an embed address that plays only when asked', () => {
  const link = 'https://deakin.au.panopto.com/Panopto/Pages/Viewer.aspx?id=64a243e0-0f13-443e-b7e6-afe70127656b';
  const quiet = new URL(embedAddress(link));
  assert.equal(quiet.origin + quiet.pathname, 'https://deakin.au.panopto.com/Panopto/Pages/Embed.aspx');
  assert.equal(quiet.searchParams.get('id'), '64a243e0-0f13-443e-b7e6-afe70127656b');
  assert.equal(quiet.searchParams.get('autoplay'), 'false');
  assert.equal(quiet.searchParams.get('start'), null);
  assert.equal(new URL(embedAddress(link, true)).searchParams.get('autoplay'), 'true');
  assert.equal(new URL(embedAddress(`${link}&start=30`)).searchParams.get('start'), '30');
  assert.ok(isPanopto(link));
  assert.ok(!isPanopto('https://www.youtube.com/watch?v=QvsNjFYYrN0'));
  assert.ok(!isPanopto(null));
});

test('links that cannot be played inside the page are left alone', () => {
  for (const link of [
    null, undefined, '', 'not a link', 'javascript:alert(1)', 'https://example.com/watch?v=QvsNjFYYrN0',
    'https://notyoutube.com/watch?v=QvsNjFYYrN0', 'https://youtube.com.example.com/watch?v=QvsNjFYYrN0',
    'https://www.youtube.com/watch', 'https://www.youtube.com/watch?v=a"b', 'https://www.youtube.com/@channel',
    'https://deakin.au.panopto.com/Panopto/Pages/Viewer.aspx', 'https://notpanopto.com/Viewer.aspx?id=1',
  ]) assert.equal(embedAddress(link, true), null, String(link));
  assert.equal(webAddress('javascript:alert(1)'), null);
  assert.equal(webAddress('https://example.com/a').hostname, 'example.com');
});

test('saved marks are read back as they were, and broken ones are dropped', () => {
  const marks = new Map([['slump-test', 'got'], ['obers-test-pelvis-hip', 'practise']]);
  assert.deepEqual(readMarks(writeMarks(marks), tests), marks);
  for (const text of [null, undefined, '', '{', 'null', '5', '"got"', '["got"]', '{"slump-test":"maybe"}', '{"slump-test":1}']) {
    assert.equal(readMarks(text, tests).size, 0, String(text));
  }
  // A mark for a test that has gone is kept, in case the test comes back. It is not counted.
  const extra = readMarks('{"slump-test":"got","an-old-test":"got"}', tests);
  assert.equal(extra.size, 2);
  assert.deepEqual(tally(tests, extra), { got: 1, practise: 0, none: tests.length - 1 });
});

test('a mark is set, changed and taken off again', () => {
  const got = toggleMark(none, 'slump-test', 'got');
  assert.equal(got.get('slump-test'), 'got');
  assert.equal(toggleMark(got, 'slump-test', 'practise').get('slump-test'), 'practise');
  assert.equal(toggleMark(got, 'slump-test', 'got').size, 0);
  assert.equal(got.size, 1); // the first map is not changed
  assert.equal(none.size, 0);
});

test('the position saved by the first version of the page is carried over', () => {
  const expected = { 0: 0, 70: 70, 98: 98, 99: 98, 5000: 98, '-4': 0, abc: 0, 3.7: 0, '1e3': 0, Infinity: 0, null: 0, '': 0 };
  for (const [text, position] of Object.entries(expected)) assert.equal(oldPosition(text, 99), position, text);
});

test('the quiz asks every test once before any comes again', () => {
  const all = [2, 3, 5, 7, 11, 13, 17];
  const random = dice(7);
  let quiz = { all };
  for (let round = 0; round < 3; round++) {
    const asked = [];
    let last = quiz.at;
    for (let n = 0; n < all.length; n++) {
      quiz = nextQuestion(quiz, tests, none, random);
      assert.notEqual(quiz.at, last); // never the same twice in a row, also across rounds
      last = quiz.at;
      asked.push(quiz.at);
      assert.equal(quiz.left.length, all.length - n - 1);
    }
    assert.deepEqual(asked.toSorted((a, b) => a - b), all);
  }
});

test('a quiz of one test works, and repeats it', () => {
  let quiz = nextQuestion({ all: [4] }, tests, none);
  assert.deepEqual([quiz.at, quiz.left], [4, []]);
  quiz = nextQuestion(quiz, tests, none);
  assert.deepEqual([quiz.at, quiz.left], [4, []]);
});

test('the quiz favours Practise more, then tests without a mark', () => {
  const marks = new Map([[tests[0].slug, 'got'], [tests[1].slug, 'practise']]);
  const first = { 0: 0, 1: 0, 2: 0 };
  const random = dice(3);
  for (let n = 0; n < 3000; n++) first[nextQuestion({ all: [0, 1, 2] }, tests, marks, random).at]++;
  assert.ok(first[1] > first[2] * 1.5, JSON.stringify(first));
  assert.ok(first[2] > first[0] * 2, JSON.stringify(first));
  assert.ok(first[0] > 0, 'a test marked Got it still comes up now and then');
});

test('the quiz copes with random numbers at both ends', () => {
  for (const number of [0, 0.5, 1 - Number.EPSILON]) {
    const quiz = nextQuestion({ all: [1, 2, 3] }, tests, none, () => number);
    assert.ok([1, 2, 3].includes(quiz.at));
    assert.equal(quiz.left.length, 2);
  }
});

test('a round goes on where it was after the page has loaded again', () => {
  const round = { all: [3, 7, 11, 13], at: 11, left: [3, 13] };
  const stored = structuredClone(writeRound(round, tests)); // the history of the browser keeps a copy
  assert.deepEqual(readRound(stored, tests), round);

  // The data file may have changed in between: here two tests have gone, and one has moved up.
  const gone = [tests[3].slug, tests[0].slug];
  const fewer = tests.filter(({ slug }) => !gone.includes(slug));
  const names = places => places.map(i => fewer[i].slug);
  const { all, at, left } = readRound(stored, fewer);
  assert.deepEqual(names(all), [7, 11, 13].map(i => tests[i].slug));
  assert.deepEqual(names([at]), [tests[11].slug]);
  assert.deepEqual(names(left), [tests[13].slug]);
});

test('without a stored round, or without its question, a new round starts', () => {
  assert.equal(readRound(undefined, tests), null);
  assert.equal(readRound({}, tests), null);
  const stored = writeRound({ all: [0, 1], at: 1, left: [0] }, tests);
  assert.equal(readRound(stored, tests.filter((item, i) => i !== 1)), null);
});
