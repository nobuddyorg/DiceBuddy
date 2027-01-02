# DiceBuddy

Roll dice and see the odds 🎲

![TypeScript](https://img.shields.io/badge/language-TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/UI-React-20232a?logo=react&logoColor=white)
![Next.js](https://img.shields.io/badge/framework-Next.js-black?logo=nextdotjs&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/styling-Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white)
![PWA](https://img.shields.io/badge/installable-PWA-5A0FC8?logo=pwa&logoColor=white)
![No backend](https://img.shields.io/badge/backend-none-2ea44f)
![GitHub Pages](https://img.shields.io/badge/hosting-GitHub%20Pages-blue?logo=github)
![Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)
![fast-check](https://img.shields.io/badge/property%20tests-fast--check-8A2BE2)
![Playwright](https://img.shields.io/badge/e2e-Playwright-2EAD33)
![Accessibility](https://img.shields.io/badge/a11y-jsx--a11y%20%2B%20axe--core-663399)
[![CI](https://github.com/nobuddyorg/DiceBuddy/actions/workflows/ci.yml/badge.svg)](https://github.com/nobuddyorg/DiceBuddy/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/nobuddyorg/DiceBuddy)](LICENSE)

| | |
|---|---|
| ![A roll of 2d6+1d8 with the exact chance of exactly, at least and at most its total, next to 3D dice thrown in the desert skin](docs/screenshots/roll.webp) | ![A session's evaluation: the luck meter, rolled vs. expected, notable results and the luck curve](docs/screenshots/session.webp) |
| ![The calculator: the chance of at least 15 on 3d6, and the dice that come closest to a 50 % chance](docs/screenshots/calculator.webp) | ![The bell curve forming from 2d6, and the test bench catching a die that rolls too many sixes](docs/screenshots/bench.webp) |

![3D dice thrown in four world skins: arcane, desert, cyberpunk and dragon](docs/screenshots/skins.webp)

On a computer, Roll, Session and the Calculator use the whole screen:

| | |
|---|---|
| ![Roll on a computer: the total and its odds along the top of a tray, large dice, and a dock with the notation field, a button per die and a big Roll button; whose turn it is and the session beside it, in the cosmic horror skin](docs/screenshots/desktop-roll.webp) | ![3D dice landing inside the roll tray on a computer, in the cosmic horror skin](docs/screenshots/desktop-throw.webp) |
| ![The session as a dashboard: luck, rolls and the rarest roll along the top, rolled vs. expected beside the luck curve](docs/screenshots/desktop-session.webp) | ![The calculator on a computer: what is the chance that 3d6 or 2d10 rolls a sum of at least 15, with both chances, the distribution and the table of every total](docs/screenshots/desktop-calculator.webp) |

## What it is

A dice roller that tells you how likely every result was. Roll `2d6+1d8`, and next to the total you see the exact chance of rolling exactly that, at least that and at most that. Behind it sits a small statistics lab:

- **Roll** – standard dice (d2 to d1000, `d%`), flat modifiers and dice taken away (`1d20-1d4+2`), custom dice (`3d[1,1,2]`, `d[★,☐]`), named dice of your own (`2{Red d20}`), hidden rolls, real dice entered by hand or read with the camera, Bluetooth smart dice (Pixels), shake to roll, table mode, roll clips (a 3D throw recorded as a short video with its odds, to share or save).
- **Session** – a roll log, players and pass-and-play, rolled vs. expected, a luck meter, a luck curve with chance bands, streaks and droughts, a shareable session card, long-term statistics across sessions.
- **Calculator** – the chance of a sum or of "at least k dice showing x", pools compared side by side, "until it works" (how many tries), and the reverse: which dice give the chance you want. With the odds lab switched on: two pools head to head (who wins, ties, the margin and its distribution), the fewest dice of one kind for a goal, the total a pool reaches with a chance, and k hits in n rolls with the rolls needed for 50/90/99 %.
- **Dice** – your collection: named dice and sets with a photo (shrunk on the device), material, colour and origin, each with its own luck and fairness record (your luckiest die, your most tested set); the dice forge: standard dice with the same average but another risk (a d6 with −1, 0, 1, 6, 7, 8), dice that say yes or no or name an action, and any die of your own, face by face; dice jail; and a test bench: a chi-square test that says up front how many rolls it needs to catch a loaded die, and tests of the order of the rolls that catch a throw that slides instead of tumbling (the same face again too often) or results set down by hand (too rarely).
- **Learn** – the bell curve forming as dice are added, and the law of large numbers from a seeded simulation.
- **Shared session** – devices connect directly by scanning codes; the host rolls for everyone with a commit-reveal scheme, and every guest verifies every roll at the end.

A first visit shows the core only: rolling with its odds, the session log and evaluation, and the calculator. The extras – favourites, hidden rolls, real dice, the camera dice reader, smart dice, table mode, roll clips, players, the session card, long-term statistics, shared sessions, the dice workshop, Learn and the odds lab – are switched on one by one in Settings → Features.

Every figure has an info button with the formula and the inputs it used. Every probability is computed exactly (convolution, Poisson-binomial), never simulated. Every roll uses `crypto.getRandomValues` with rejection sampling, so there is no modulo bias. There are no game mechanics: no advantage, keep/drop, rerolls or exploding dice.

It speaks English, German, Spanish, French, Italian, Dutch and Polish (picked from the header or Settings, or from the browser's languages on a first visit), has light and dark themes, 3D dice, optional world skins that dress the dice, the table and the whole app, and works offline once loaded.

## Privacy

Everything stays on your device. DiceBuddy has no server, no account, no tracking and no third-party scripts; rolls, sessions and settings live in your browser's IndexedDB, and you can export (photos of your dice only if you tick the box) or delete them at any time. A shared session talks device to device (WebRTC); to find a path between devices it may ask a public STUN server (Google) for your public IP address, which you can switch off in Settings. The end-to-end tests fail if any page requests anything from another origin.

## Development

The app lives in [`web/`](web): Next.js as a static export, React, TypeScript and Tailwind.

```sh
cd web
npm ci
npm run dev        # http://localhost:3000
npm run build      # static export in out/, plus the service worker's precache list
npm test           # unit and property tests (Vitest, fast-check)
npm run test:mutation  # Stryker mutation testing of the logic; report in reports/mutation/
npm run lint       # ESLint, type-aware, with jsx-a11y
npm run e2e        # Playwright against the built export; run `npm run build` first
npm run lighthouse # Lighthouse CI against the export, which it builds first; budgets in lighthouserc.json
npm run icons      # re-render the icons and preview.png from public/logo.svg
```

- `src/engine/` is the maths: pure TypeScript with no React or storage, held to 100 % test coverage.
- `src/storage/` is IndexedDB behind a small interface, with versioned migrations for the database and for exports.
- `src/state/` works out what the pages show from the stored records; `AppState.tsx` holds the data and writes every change.
- `src/appearance/`, `src/feedback/`, `src/share/`, `src/smartdice/`, `src/camera/` and `src/effects/` are the look, the sound, shared sessions, smart dice, the camera reader and the canvas effects; `src/lib/` holds small shared helpers.
- `src/components/` and `src/app/` are the UI and the routes.
- `src/i18n/` holds every string of the app, one dictionary per language (`en.json`, `de.json`, …), and the registry of languages ([`languages.ts`](web/src/i18n/languages.ts)).

[`web/ARCHITECTURE.md`](web/ARCHITECTURE.md) says what goes where, the rules between the folders (checked by ESLint), and how the app loads and works offline.

### Adding a language

1. Copy `web/src/i18n/en.json` to `web/src/i18n/<code>.json` (the ISO 639-1 code, e.g. `fr`) and translate every string, keeping each `{placeholder}`.
2. Counted strings come as `key` and `key_one` in English. Give the forms the language needs by its CLDR plural rules: `key` is "other", and each further category gets a suffix (`_zero`, `_one`, `_two`, `_few`, `_many`). Polish needs `key_one`, `key_few`, `key_many` and `key`; French, Spanish and Italian `key_one`, `key_many` and `key`; Dutch `key_one` and `key`.
3. Add one entry to the registry in [`languages.ts`](web/src/i18n/languages.ts): `{ code: 'fr', name: 'Français', load: () => import('./fr.json') }`, the name written in the language itself.
4. Run `npx vitest run src/i18n` in `web/`: it lists every missing, extra or mismatched string and plural form.

The pickers, the command palette, the pre-paint script that sets `<html lang>` and the layout tests read the registry; nothing else needs to change. Each dictionary is a chunk of the app's own bundle, loaded when the language is first used and precached for offline use like the rest; nothing comes from anywhere else.

CI ([`ci.yml`](.github/workflows/ci.yml)) builds, type-checks, checks formatting, lints, runs the unit tests with coverage, and in six parallel parts the Playwright suite on desktop and phone Chromium: every page through axe in both themes, offline use, and a two-device shared session. Lighthouse CI holds the roll page, the calculator, the session page and the help to the budgets in [`lighthouserc.json`](web/lighthouserc.json). [`pages-deploy.yml`](.github/workflows/pages-deploy.yml) deploys to GitHub Pages only a commit on `main` that passed CI, then runs the tests tagged `@live` against the live site: every page, offline use, links and the device APIs that need https.

The address, `dice.nobuddy.org`, is set in the repository's Pages settings, and its DNS record comes from [`dns/main.tf`](dns/main.tf): [`dns.yml`](.github/workflows/dns.yml) applies it to Cloudflare on `main`, with the organisation secret `CLOUDFLARE_DNS`. To rename the site, change the Pages setting first, then the file, and remove the old record in Cloudflare by hand, since the workflow stores no state and never deletes.

[`mutation.yml`](.github/workflows/mutation.yml) mutation-tests the logic modules ([`mutation-targets.mjs`](web/mutation-targets.mjs), the same list the coverage report measures) with Stryker in three shards, then merges the reports and fails below the threshold in [`stryker.config.mjs`](web/stryker.config.mjs). Pull requests and pushes reuse earlier results incrementally; the weekly run starts from scratch.

## License

[MIT](LICENSE)
