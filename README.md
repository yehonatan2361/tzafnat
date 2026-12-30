# Site tests

Automated tests for the Tzafnat Duchan static site. This folder is test tooling only and must not be shipped with the site.

The tests live on their own `tests` branch, which shares no history with `main` and is never merged or deployed. They expect to sit in `.claude/tests` inside a checkout of the site:

```
git clone https://github.com/yehonatan2361/tzafnat.git
cd tzafnat
git fetch origin tests
git worktree add .claude/tests tests
```

`main` ignores `.claude/`, so commit and push test changes from inside `.claude/tests`.

## Setup

```
cd .claude/tests
npm install
```

WebKit is downloaded into `.claude/tests/browsers` (ignored by git). Point `PLAYWRIGHT_BROWSERS_PATH` at that folder in every shell that installs or runs the tests. The config does not set it.

PowerShell:

```
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\browsers"
npx playwright install webkit
```

cmd:

```
set PLAYWRIGHT_BROWSERS_PATH=%CD%\browsers
npx playwright install webkit
```

Edge is used from the machine installation (`channel: "msedge"`). Java 21 is needed for the W3C Nu checker (`vnu-jar`).

## Run

```
npx playwright test                    all projects
npx playwright test --project=static   source checks and the Nu HTML checker (no browser)
npx playwright test --project=edge     Chromium (Edge)
npx playwright test --project=webkit   nearest local stand-in for Safari
npx playwright test -g "requirement 8" one requirement
npx playwright test --project=phone    Chrome on an Android phone, see below
```

Run the projects one at a time (`static`, then `edge`, then `webkit`) with the `--project` flag shown above. The default is 2 workers; set `TEST_WORKERS` to override it.

`specs/static/page-sync.spec.js` runs `tools/sync-pages.mjs` on the real site (`--check`) and on a temporary copy in the operating system temp folder, which it removes afterwards. Set `SYNC_SCRIPT_PATH` to run the sync tests against another script file.

## Phone tests

`specs/phone/` drives the real Chrome of an Android phone or emulator with real taps, swipes and on-screen keyboard input sent through `adb`. The project exists only when `PHONE_SERIAL` is set.

1. Create a phone in Android Studio (Device Manager) with a Google APIs image and start it, or connect a phone that has USB debugging on. The tests clear all Chrome data on that phone, so do not use a personal one.
2. Find its serial with `adb devices`, for example `emulator-5554`.
3. Run `$env:PHONE_SERIAL = "emulator-5554"; npx playwright test --project=phone`. It takes about 7 minutes.

`adb` is found through `ANDROID_HOME`, the default Android SDK folder on Windows, or the path. Chrome's own "Translate page?" offer covers the site header, so the fixture turns it off. Known behaviour: in the contact window on the home page, the message field can stay behind the keyboard until the first character is typed, so the window tests check the field after typing. An iPhone cannot be emulated on Windows; the `webkit` project is the closest check for Safari.

## Layout

- `server/` static server on 127.0.0.1:47613: serves the site root, `404.html` with status 404 for unknown paths, extensionless `/services` for `services.html`, never serves `.claude`
- `support/` fixtures, helpers and expected spec data
- `specs/static/` checks that read the served source and run the Nu checker
- `specs/browser/` checks that run in Edge and WebKit
- `specs/phone/` checks that run in Chrome on an Android phone
- `support/approved-content.html` the approved mockup the page texts are compared with

The line-ending check in `specs/static/site-files.spec.js` lists the tracked files with `git ls-files`, so it needs git and a checkout of the repository.

`specs/static/render-blueprint.spec.js` reads `render.yaml`, runs its build command with `bash` in a temporary copy of the site in the operating system temp folder and removes the copy afterwards. `bash` must be on the path (Git Bash on Windows).

The privacy window, privacy page, FAQ scrolling, contact form layout and Web3Forms checks live in `specs/browser/privacy-dialog.spec.js`, `privacy-page.spec.js`, `faq-scroll.spec.js`, `layout.spec.js` and `contact-form.spec.js`. No request may reach web3forms.com: the contact form specs answer from a stub endpoint, and the shipped configuration is checked to post only to Web3Forms, where the request is blocked.

All third-party hosts are stubbed or blocked. Google Maps and the Google tag script (`googletagmanager.com/gtag/js`) answer with local stubs. Configured states are tested by intercepting `js/site-config.js`. By default the fixture serves the real `js/site-config.js` with only `googleAnalyticsId` blanked, so the cookie banner does not cover the pages in unrelated specs. A spec that needs the shipped, unblanked configuration sets `test.use({ useShippedSiteConfig: true })`.
