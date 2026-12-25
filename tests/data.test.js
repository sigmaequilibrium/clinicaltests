// Checks assessment-data.json, and that every test in it gets a link and a player that work.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { embedAddress, findTest, readTests } from '../logic.js';

// Change these two when tests or regions are added.
const TESTS = 99;
const REGIONS = 7;

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const data = JSON.parse(read('../assessment-data.json'));
const items = data.sections.flatMap(section => section.tests);
const tests = readTests(data);

test('the file holds every test and its counts are right', () => {
  assert.equal(items.length, TESTS);
  assert.equal(data.totalEntries, TESTS);
  assert.equal(data.sections.length, REGIONS);
  assert.equal(new Set(data.sections.map(section => section.title)).size, REGIONS);
  // The test without a video counts as one more: 82 links and one empty.
  assert.equal(data.uniqueVideos, new Set(items.map(item => item.url)).size);
});

test('every test has a title and a region, in the order of the file', () => {
  assert.deepEqual(tests.map(({ title }) => title), items.map(({ title }) => title));
  for (const { title, region } of tests) assert.ok(title.trim() && region.trim());
});

test('every link is https, leads to YouTube or Panopto, and suits its type', () => {
  const hosts = { YouTube: ['www.youtube.com', 'youtu.be'], Panopto: ['deakin.au.panopto.com'] };
  for (const { title, url, type } of items) {
    if (type === 'Unavailable') {
      assert.equal(url, null, title);
      continue;
    }
    const { protocol, hostname } = new URL(url);
    assert.equal(protocol, 'https:', title);
    assert.ok(hosts[type]?.includes(hostname), `${title}: ${hostname} does not suit the type ${type}`);
  }
});

test('every link becomes a player for the same video, from the same second', () => {
  for (const { title, url, type } of items) {
    const address = embedAddress(url);
    if (type === 'Unavailable') {
      assert.equal(address, null, title);
      continue;
    }
    const from = new URL(url);
    const to = new URL(address);
    if (type === 'YouTube') {
      assert.equal(to.pathname, `/embed/${from.searchParams.get('v') ?? from.pathname.slice(1)}`, title);
      assert.equal(to.searchParams.get('start') ?? '0', String(parseInt(from.searchParams.get('t') ?? '0', 10)), title);
    } else {
      assert.equal(to.pathname, '/Panopto/Pages/Embed.aspx', title);
      assert.equal(to.searchParams.get('id'), from.searchParams.get('id'), title);
    }
  }
});

test('every test has a link of its own, made of plain words', () => {
  const slugs = tests.map(({ slug }) => slug);
  assert.equal(new Set(slugs).size, TESTS);
  for (const slug of slugs) assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test('every link that has been published still leads to its own test', () => {
  // People may have these addresses in notes and messages. If this fails, a title was changed or removed.
  const published = read('links.txt').trim().split('\n');
  const places = published.map(link => findTest(tests, `#${link}`));
  assert.deepEqual(published.filter((link, i) => places[i] < 0), []);
  assert.equal(new Set(places).size, published.length);
  // A new test joins the list, so that its address is looked after from now on.
  const missing = tests.filter((item, i) => !places.includes(i)).map(({ slug }) => slug);
  assert.ok(!missing.length, `Add to tests/links.txt:\n${missing.join('\n')}`);
});
