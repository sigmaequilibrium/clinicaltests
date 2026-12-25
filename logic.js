// The rules of the player: names, links, search, marks and the quiz.
// Nothing here touches the page, so the tests can run it in Node.

// The quiz has its own address, #quiz, so no test may take that name.
const RESERVED = ['quiz'];

// How often each kind of test comes up in the quiz, compared with the others.
const CHANCE = { practise: 6, none: 3, got: 1 };

const PANOPTO_OPTIONS = 'offerviewer=true&showtitle=true&showbrand=true&captions=true&interactivity=all';

// Lower case, no accents, no apostrophes, words split by single spaces.
export function plain(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['‘’ʼ`´′]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function slug(text) {
  return plain(text).replaceAll(' ', '-');
}

// Turns the data file into one flat list. Each test gets the name used in its link:
// its title, plus the region when another test has the same title.
export function readTests(data) {
  if (!Array.isArray(data?.sections)) throw new Error('no sections in the data file');
  const tests = data.sections.flatMap(section => section.tests.map(({ title, url }) => {
    const name = plain(title);
    return {
      title,
      region: section.title,
      url,
      // Searched as written and without spaces, so "pushup" finds "push-up".
      words: `${name} ${name.replaceAll(' ', '')}`,
      regionWords: plain(section.title).split(' '),
    };
  }));
  if (!tests.length) throw new Error('no tests in the data file');

  const titles = tests.map(test => slug(test.title));
  const taken = new Set(RESERVED);
  tests.forEach((test, i) => {
    const shared = titles.indexOf(titles[i]) !== titles.lastIndexOf(titles[i]);
    const base = (shared ? slug(`${test.title} ${test.region}`) : titles[i]) || 'test';
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
    taken.add(name);
    test.slug = name;
  });
  return tests;
}

// The place in the list of the test a link names, or -1.
export function findTest(tests, hash) {
  let text = String(hash ?? '').replace(/^#/, '');
  try { text = decodeURIComponent(text); } catch { /* a broken % code: use it as it is */ }
  const name = slug(text);
  if (!name) return -1;
  const at = tests.findIndex(test => test.slug === name);
  if (at >= 0) return at;
  // A title that two regions share leads to the first of them in the file. So an older link keeps its
  // test when a later region gets the same title.
  const long = tests.findIndex(test => slug(`${test.title} ${test.region}`) === name);
  return long >= 0 ? long : tests.findIndex(test => slug(test.title) === name);
}

// The places in the list of the tests that match every part of the filter.
export function filterTests(tests, marks, { text = '', region = '', mark = '' } = {}) {
  // A final s is optional, so "McMurray's" finds "McMurray test".
  const words = plain(text).split(' ').filter(Boolean).map(w => (w.length > 3 ? w.replace(/s$/, '') : w));
  const listed = [];
  tests.forEach((test, i) => {
    if (region && test.region !== region) return;
    if (mark && (marks.get(test.slug) ?? 'none') !== mark) return;
    const found = words.every(w => test.words.includes(w) || test.regionWords.some(r => r.startsWith(w)));
    if (found) listed.push(i);
  });
  return listed;
}

// The next (step 1) or previous (step -1) listed test, also when the current one is not listed.
export function neighbour(listed, current, step) {
  return step > 0 ? listed.find(i => i > current) : listed.findLast(i => i < current);
}

// A link that is safe to open, or null.
export function webAddress(link) {
  try {
    const url = new URL(link);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

// "141s", "141", "2m21s" and "1h2m3s" in seconds.
export function seconds(text) {
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)(?:\.\d+)?s?)?$/.exec(text ?? '');
  return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : 0;
}

export function isPanopto(link) {
  return /(^|\.)panopto\.com$/.test(webAddress(link)?.hostname ?? '');
}

// The address of the player for a YouTube or Panopto link, or null if it is neither.
export function embedAddress(link, autoplay = false) {
  const url = webAddress(link);
  if (!url) return null;
  const query = url.searchParams;

  if (isPanopto(link)) {
    const id = query.get('id');
    if (!id) return null;
    const start = seconds(query.get('start'));
    return `https://${url.host}/Panopto/Pages/Embed.aspx?id=${encodeURIComponent(id)}`
      + `&autoplay=${autoplay}&${PANOPTO_OPTIONS}${start ? `&start=${start}` : ''}`;
  }

  let id = null;
  if (url.hostname === 'youtu.be') id = url.pathname.split('/')[1];
  else if (/^(www\.|m\.)?youtube(-nocookie)?\.com$/.test(url.hostname)) {
    id = query.get('v') ?? /^\/(?:embed|shorts|live)\/([^/]+)/.exec(url.pathname)?.[1];
  }
  if (!/^[\w-]+$/.test(id ?? '')) return null;
  const start = seconds(query.get('t') ?? query.get('start'));
  // playsinline keeps the video in the page on an iPhone, where the default is full screen.
  return `https://www.youtube.com/embed/${id}?rel=0&playsinline=1`
    + `${start ? `&start=${start}` : ''}${autoplay ? '&autoplay=1' : ''}`;
}

// Saved marks, as a map from a test's link name to 'got' or 'practise'. Anything broken is dropped.
// Names are looked up the way links are, so a mark also stays when its test gets a longer name.
export function readMarks(text, tests = []) {
  let saved;
  try { saved = JSON.parse(text); } catch { /* not JSON: start with no marks */ }
  const entries = saved && !Array.isArray(saved) ? Object.entries(saved) : [];
  return new Map(entries
    .filter(([, mark]) => mark === 'got' || mark === 'practise')
    .map(([name, mark]) => [tests[findTest(tests, name)]?.slug ?? name, mark]));
}

export function writeMarks(marks) {
  return JSON.stringify(Object.fromEntries(marks));
}

// Sets a mark, or takes it off again when it is already set.
export function toggleMark(marks, name, mark) {
  const next = new Map(marks);
  if (next.get(name) === mark) next.delete(name);
  else next.set(name, mark);
  return next;
}

export function tally(tests, marks) {
  const count = { got: 0, practise: 0, none: 0 };
  for (const test of tests) count[marks.get(test.slug) ?? 'none']++;
  return count;
}

// The first version of this page saved the position as an index, such as "71".
// Past the end means the last test, as it did there. Anything else unreadable means the first.
export function oldPosition(text, length) {
  return /^\d+$/.test(text ?? '') ? Math.min(Number(text), length - 1) : 0;
}

// The next question of a quiz over the tests at the places in all. Nothing repeats until every one
// has come up, and a new round does not open with the test that closed the last one.
export function nextQuestion({ all, left = all, at }, tests, marks, random = Math.random) {
  const round = left.length ? left : all;
  const others = round.filter(i => i !== at);
  const pool = others.length ? others : round;
  const chances = pool.map(i => CHANCE[marks.get(tests[i].slug) ?? 'none']);
  let point = random() * chances.reduce((sum, chance) => sum + chance, 0);
  const picked = pool.at(chances.findIndex(chance => (point -= chance) < 0));
  return { all, at: picked, left: round.filter(i => i !== picked) };
}

// A round by the link names of its tests, to put away while the page loads again, and the way back.
// Names still fit when the data file has changed since. Without its question there is no round: null.
export function writeRound({ all, at, left }, tests) {
  const names = places => places.map(i => tests[i].slug);
  return { all: names(all), at: tests[at].slug, left: names(left) };
}

export function readRound(round, tests) {
  const at = findTest(tests, round?.at);
  if (at < 0) return null;
  const places = names => names.map(name => findTest(tests, name)).filter(i => i >= 0);
  return { all: places(round.all), at, left: places(round.left) };
}
