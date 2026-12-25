# HSE707 assessment player

This page plays the course videos for 99 physical assessment tests in 7 body regions. It is made for practical assessment revision, on a phone or at a desk.

Open it here: https://sigmaequilibrium.github.io/clinicaltests/

- 71 tests have their video on Panopto, which needs a Deakin login.
- 27 tests have their video on YouTube, which needs no login.
- 1 test has no video: Ottawa Ankle Rules. The page says so.

Some tests share one video on purpose.

## How to use it

- **Play:** choose a test in the list. Choose it again to start its video again. Open original opens the video on its own site.
- **Search:** type words from the name or the region, in any order. Capitals, accents and apostrophes do not matter.
- **Filter:** choose a region, a mark, or both. On most phones the two menus are behind the Filter button. Prev and Next follow the list as filtered.
- **Mark:** press Got it or Practise more. Press the same mark again to take it off.
- **Progress:** the list shows your counts for each region and overall. Reset asks first, then removes every mark.
- **Quiz me:** picks a random test from the list as filtered. It shows the name first, so you can perform or describe the test. Then press Show video, choose a mark and press Next.
- **Links:** every test has its own address, such as https://sigmaequilibrium.github.io/clinicaltests/#spurling-compression

The quiz favours tests marked Practise more, then tests without a mark. No test repeats until every test in the round has come up. If the page loads again during a quiz, the round goes on.

### Keyboard shortcuts

| Key | What it does |
| --- | --- |
| `/` | Go to the search box |
| `N` | Next |
| `P` | Previous |
| `G` | Got it |
| `M` | Practise more |
| `Q` | Quiz me |
| `V` | Show video, in the quiz |
| `Esc` | Clear the search, or end the quiz |
| `?` | Show this list. Every shortcut except `Esc` can be switched off there |

In the search box, Enter or the down arrow goes to the first test found. While you type there, only `Esc` works as a shortcut. No shortcut works while a menu or the video itself has the focus.

## Where marks are stored

Marks are stored in your browser, on the device you use. They are not sent anywhere, and they do not follow you to another device. The browser also remembers the last test you opened, and whether the shortcuts are on.

- Clearing the site data in your browser removes them.
- Safari removes them after seven days of use without a visit to this page: https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
- If the browser blocks its storage, or the storage is full, the page still works. It tells you that marks last only until you close it.

## Editing the list

The list is in `assessment-data.json`: regions under `sections`, and the tests of each region under `tests`. Each test has these fields:

- `title`: the name in the list.
- `url`: the link to the video on YouTube or Panopto, or `null` if there is none. A time in a YouTube link, such as `t=141s`, sets where the video starts.
- `type`: `YouTube`, `Panopto` or `Unavailable`. The page works it out from the link, and `npm test` checks that the two agree.
- `embedUrl`: not used. The page builds the player from `url`.

After a change:

1. Correct `totalEntries` and `uniqueVideos`. The second counts the different links, plus one if any test has no video.
2. If the number of tests or regions changed, correct `TESTS` and `REGIONS` in `tests/data.test.js`, and the numbers at the top of this file.
3. Run `npm test`. It checks the counts, and that every link leads to YouTube or Panopto. It does not open the videos. For a new test, it also prints the line to add to `tests/links.txt`.

The title of a test makes its address. Changing a title breaks old links to that test and drops its mark. If you do change or remove one, correct its line in `tests/links.txt` too. When two regions use the same title, the address also names the region: `#faber-pelvis-hip`. Links and marks from before that go to the first of the two in the file.

A new region works at once. To light it up on the figure, add it to the list of regions in `style.css`.

## Running it on your computer

The page is plain HTML, CSS and JavaScript, with nothing to build. Browsers do not let a page opened from disk load its list, so it needs a small web server. With Python 3, run this in the project folder:

```
python3 -m http.server 8330 --bind 127.0.0.1
```

On Windows, write `py` instead of `python3`. Then open http://127.0.0.1:8330/ in your browser.

Panopto videos stay empty on your computer, because Panopto only plays inside pages with an https address. Use Open original, or check them on the published page. YouTube videos play in both places.

## Testing

You need Node.js 22. This checks the data file and the rules in `logic.js`:

```
npm test
```

The browser tests need Chromium, which the second command downloads:

```
npm ci
npx playwright install chromium
npm run test:browser
```

They open the page at desktop, tablet and phone sizes. Empty pages stand in for YouTube and Panopto, so the tests do not depend on them. GitHub runs all tests on every pull request and on every push to `main`.

## Files

- `index.html`, `style.css` and `app.js`: the page.
- `logic.js`: search, filters, links, marks and the quiz, kept apart from the page so they can be tested.
- `player.html`: the old address of the player. It sends people to the page with the test they asked for.
- `assessment-data.json`: the tests and their links.
- `icon.svg` and `icon.png`: the icons for the browser tab and the home screen of a phone.
- `fonts/`: Barlow Semi Condensed, under the SIL Open Font License in `fonts/OFL.txt`.
- `tests/`: the tests, and `links.txt` with the address of every test.
