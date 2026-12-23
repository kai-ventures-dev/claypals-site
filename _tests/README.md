# Consent and tracking checks

`consent.spec.js` drives real Chrome through the cookie banner and the App Store
click tracking on `/` and `/produce/`. Google and Meta *event* requests are
blocked at the network layer, so a run sends nothing to either; Meta's script and
pixel config are still fetched, because the behaviour under test depends on them.

Folders starting with `_` are not published by GitHub Pages (Jekyll), so this
stays out of claypals.app.

```bash
npm i playwright-core            # once, anywhere; uses the installed Google Chrome

# The live site
BASE=https://claypals.app node _tests/consent.spec.js

# This checkout, served AT claypals.app (Meta's automatic click tracking is tied
# to the domain, so a localhost run cannot see it — case K needs this mode)
BASE=https://claypals.app LOCALROOT=$PWD node _tests/consent.spec.js
```

Ends with `GREEN` or `RED: n failure(s)`; exit code 0 or 1.

Recorded red runs: 30 failures against ed99945 (no banner), 16 against 0d0babb
(first banner), 10 against 4f72a0f (Decline click reached Meta).

# Holiday Sale banner checks

`promo.verify.js` drives `assets/js/promo.js` on `/` and `/produce/` with a faked
clock and time zone. The checkout is served from disk at `https://claypals.app`
and every other request is aborted, so a run sends nothing anywhere.

```bash
node _tests/promo.verify.js                                   # Google Chrome
ENGINE=webkit node _tests/promo.verify.js                     # Playwright's WebKit, if installed
PROMO=$PWD/_tests/fixtures/promo.pr2-34008a3.js node _tests/promo.verify.js   # must end RED
```

Expected times are Apple's own: a price change dated D starts at 04:00 UTC in the
US and Canada and 00:00 UTC in the UK ("App Store pricing and availability start
times by country or region", date selector read on 2026-12-23 for Dec 26, Dec 27
and Jan 4). It covers a fresh visit and an open tab one second before, at, and one
second after each change, in eight US, Canada and UK time zones; a tab that slept
through a change; eight zones outside the sale; the page compared with the same
page without `promo.js`; the banner link; consent, storage and click tracking with
the banner showing; and layout at five screen sizes, light and dark.

Recorded runs, 2026-12-23: GREEN, 2451 checks, in Chrome and in WebKit. Against
`fixtures/promo.pr2-34008a3.js` (the banner as first proposed, switching at 05:00
UTC): RED, 864 failures in Chrome and 876 in WebKit. Against `promo.js` as it was at
commit 25872cb, which looked up the country without an own-key guard
(`git show 25872cb:assets/js/promo.js`): RED, 4 failures, `selectPromo` throwing for
"constructor", "__proto__", "toString" and "hasOwnProperty".

Not covered: Safari itself (WebKit is its engine, not the app), real devices, and
the App Store's own switch-over. `aeo-website.spec.js` still expects the November
Black Friday banner, removed on 7 December, so it stops at its first November case
on `main` as well.
