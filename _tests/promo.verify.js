// Holiday Sale banner checks for assets/js/promo.js. A real browser with a faked clock and time zone.
// The checkout is served from disk AT https://claypals.app; every other request is aborted, so a run
// sends nothing anywhere. Not published: Jekyll skips _-prefixed folders.
//
//   node _tests/promo.verify.js                                              # must end GREEN
//   PROMO=$PWD/_tests/fixtures/promo.pr2-34008a3.js node _tests/promo.verify.js   # must end RED
//   ENGINE=webkit WEBKIT=/path/to/pw_run.sh node _tests/promo.verify.js      # Safari's engine
//
// Expected times are Apple's, not this script's: a price change dated D starts at 04:00 UTC in the
// US and Canada and 00:00 UTC in the UK ("App Store pricing and availability start times by country
// or region", date selector read 2026-12-23 for Dec 26, Dec 27 and Jan 4).
const fs = require('node:fs');
const path = require('node:path');
const pw = require('playwright-core');
const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'https://claypals.app';
const PROMO = process.env.PROMO || path.join(ROOT, 'assets/js/promo.js');
const ENGINE = process.env.ENGINE || 'chrome';
const SHOTS = process.env.PROMO_SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

let fails = 0, checks = 0;
const heights = [];
const check = (name, ok, detail) => { checks++; if (!ok) { fails++; console.log(`FAIL  ${name}${detail === undefined ? '' : '  (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')'}`); } };

const HOUR = { US: '04', CA: '04', GB: '00' };
const DAYS = ['2026-12-23', '2026-12-26', '2026-12-27', '2027-01-04'];
const AFTER = [null, 'sale', 'flash', 'sale', null];            // state once n of DAYS have started
const at = (cc, day) => Date.parse(`${day}T${HOUR[cc]}:00:00Z`);
const stateAt = (cc, t) => AFTER[DAYS.filter(d => t >= at(cc, d)).length];
const OFFER = {
  US: { sale: '$1.99', flash: '$0.99', was: '$4.99', place: 'the US', store: 'us' },
  CA: { sale: 'CA$2.99', flash: 'CA$0.99', was: 'CA$6.99', place: 'Canada', store: 'ca' },
  GB: { sale: '£1.99', flash: '£0.99', was: '£4.99', place: 'the UK', store: 'gb' },
};
// zone, country, flash wording, sale wording: when the offer ends on that visitor's own clock.
const ZONES = [
  ['America/Los_Angeles', 'US', 'until 8:00 PM on Dec 26', 'until 8:00 PM on Jan 3'],
  ['America/New_York', 'US', 'until 11:00 PM on Dec 26', 'until 11:00 PM on Jan 3'],
  ['Pacific/Honolulu', 'US', 'until 6:00 PM on Dec 26', 'until 6:00 PM on Jan 3'],
  ['America/Toronto', 'CA', 'until 11:00 PM on Dec 26', 'until 11:00 PM on Jan 3'],
  ['America/Halifax', 'CA', 'today only, Dec 26', 'until Jan 3'],
  ['America/St_Johns', 'CA', 'until 12:30 AM on Dec 27', 'until 12:30 AM on Jan 4'],
  ['Europe/London', 'GB', 'today only, Dec 26', 'until Jan 3'],
  ['America/Atikokan', 'CA', 'until 11:00 PM on Dec 26', 'until 11:00 PM on Jan 3'],   // Chrome reports it as America/Coral_Harbour
];
const EXCLUDED = ['Asia/Almaty', 'Asia/Qyzylorda', 'Europe/Paris', 'Europe/Dublin', 'America/Mexico_City', 'America/Nassau', 'Australia/Sydney', 'Asia/Manila'];
const PAGES = [
  { route: '/', id: '6794948298', slug: 'claypals-toddler-puzzles', product: 'all 23 animals in ClayPals: Toddler Puzzles' },
  { route: '/produce/', id: '6798962112', slug: 'claypals-fruits-veggies', product: 'all 28 foods in ClayPals: Fruits & Veggies' },
];

async function open(browser, route, tz, time, { width = 1280, height = 800, noPromo = false, locale = 'en-US', dark = false } = {}) {
  const ctx = await browser.newContext({ timezoneId: tz, locale, viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.errors = []; page.offsite = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== ORIGIN) { page.offsite.push(u.hostname); return r.abort(); }
    if (/promo\.js$/.test(u.pathname)) return r.fulfill({ status: 200, contentType: TYPES['.js'], body: noPromo ? '' : fs.readFileSync(PROMO) });
    const file = path.join(ROOT, decodeURIComponent(u.pathname) + (u.pathname.endsWith('/') ? 'index.html' : ''));
    if (/\.(mp4|webm)$/.test(file) || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return r.abort();
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  // Frozen clock: the page sees exactly `time` until the test moves it.
  await page.clock.install({ time: new Date(time - 60000) });
  await page.clock.pauseAt(new Date(time));
  await page.goto(ORIGIN + route, { waitUntil: 'load' });
  if (dark) await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  return page;
}
const read = page => page.evaluate(() => {
  const clean = s => (s || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
  const b = document.querySelector('.cp-holiday'), a = b?.querySelector('a');
  return {
    now: Date.now(), n: document.querySelectorAll('.cp-holiday').length,
    copy: b ? clean(b.querySelector('p').textContent) : null, label: b?.getAttribute('aria-label') || null,
    link: a ? { href: a.href, cta: a.dataset.cta, text: clean(a.textContent) } : null,
    amount: clean(document.querySelectorAll('.price-split .amount')[1].textContent),
    notes: [...document.querySelectorAll('.cp-holiday-note')].map(e => clean(e.textContent)),
    localDay: new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
    others: [...document.querySelectorAll('a[data-cta]:not(.cp-holiday a)')].map(e => e.href),
  };
});
// What "the normal page" is measured against: all text, structured data, element count, price card.
const snapshot = page => page.evaluate(() => JSON.stringify([
  document.body.textContent.replace(/\s+/g, ' '), [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent),
  document.querySelectorAll('*').length, document.querySelector('.price-card').innerHTML, document.querySelectorAll('.cp-holiday,.cp-holiday-note,.cp-holiday-original').length,
  Object.keys(localStorage).sort(), Object.keys(sessionStorage).sort(), document.cookie,
]));

function expectState(name, got, pg, zone, t) {
  const [tz, cc, flashUntil, saleUntil] = zone, o = OFFER[cc], kind = stateAt(cc, t);
  if (got.now !== t) return check(`${name}: clock`, false, [got.now, t]);
  if (!kind) return check(`${name}: normal page`, got.n === 0 && got.copy === null && got.amount === '$4.99 once' && got.notes.length === 0, got);
  const label = kind === 'flash' ? '24-hour flash sale' : 'Holiday Sale', until = kind === 'flash' ? flashUntil : saleUntil;
  const copy = `${label}: ${pg.product} for ${o[kind]} (was ${o.was}) in ${o.place}, ${until}. One purchase, no subscription. Prices vary by App Store country.`;
  check(`${name}: ${kind} banner copy`, got.n === 1 && got.copy === copy && got.label === label, [got.copy, copy]);
  check(`${name}: price card`, got.amount === `Regular price ${o.was} ${o[kind]} once` && got.notes.length === 1 && got.notes[0] === `${label} price in ${o.place}, ${until}`, [got.amount, got.notes]);
  check(`${name}: banner link is this app in the ${o.store} store`, got.link && got.link.href === `https://apps.apple.com/${o.store}/app/${pg.slug}/id${pg.id}` && got.link.cta === 'holiday-banner', got.link);
  check(`${name}: page's own store links untouched`, got.others.length === 3 && got.others.every(h => h === `https://apps.apple.com/us/app/${pg.slug}/id${pg.id}`), got.others);
  // Whatever day the copy calls "today" must be the day on the visitor's own calendar.
  const today = /today only, Dec (\d+)/.exec(got.copy || '');
  check(`${name}: "today" is the visitor's date`, !today || got.localDay === `2026-12-${today[1]}`, [got.copy, got.localDay]);
}

(async () => {
  // Pure logic first, to the millisecond, straight from the module.
  const { countryOf, selectPromo } = require(PROMO);
  for (const cc of Object.keys(OFFER)) for (const day of DAYS) for (const d of [-1, 0, 1]) {
    const t = at(cc, day) + d, got = selectPromo(cc, t);
    check(`selectPromo ${cc} ${new Date(t).toISOString()}`, (got ? got.kind + got.price : null) === (stateAt(cc, t) ? stateAt(cc, t) + OFFER[cc][stateAt(cc, t)] : null), got);
  }
  for (const cc of ['KZ', 'FR', 'MX', null, undefined, '', 'us', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    let got; try { got = selectPromo(cc, at('US', '2026-12-26')); } catch (e) { got = 'threw: ' + e.message; }
    check(`selectPromo ${JSON.stringify(cc)} never has an offer and never throws`, got === null, got);
  }
  for (const [tz, cc] of ZONES) check(`countryOf ${tz}`, countryOf(tz) === cc);
  for (const tz of EXCLUDED) check(`countryOf ${tz} is no sale country`, countryOf(tz) === null);

  const browser = ENGINE === 'webkit'
    ? await pw.webkit.launch(process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {})
    : await pw.chromium.launch({ channel: 'chrome' });
  const jobs = [];
  for (const pg of PAGES) {
    const refs = {};
    const normal = (tz, opts = {}) => refs[tz + JSON.stringify(opts)] ||= (async () => {
      const p = await open(browser, pg.route, tz, at('US', '2026-12-24') + 8 * 3600e3, { ...opts, noPromo: true });
      const out = { snap: await snapshot(p), offsite: [...new Set(p.offsite)].sort() };
      await p.context().close();
      return out;
    })();

    for (const zone of ZONES) for (const day of DAYS) {
      const [tz, cc] = zone, edge = at(cc, day);
      // A fresh visit one second before, exactly at, and one second after each change.
      for (const d of [-1000, 0, 1000]) jobs.push(async () => {
        const p = await open(browser, pg.route, tz, edge + d);
        expectState(`${pg.route} ${tz} ${new Date(edge + d).toISOString()} fresh`, await read(p), pg, zone, edge + d);
        check(`${pg.route} ${tz} ${day} ${d}: no script error`, !p.errors.length, p.errors);
        await p.context().close();
      });
      // A tab already open across the change: switches on the second, with no reload.
      jobs.push(async () => {
        const p = await open(browser, pg.route, tz, edge - 1000);
        for (const d of [-1000, 0, 1000]) {
          if (d > -1000) await p.clock.runFor(1000);
          expectState(`${pg.route} ${tz} ${new Date(edge + d).toISOString()} open tab`, await read(p), pg, zone, edge + d);
        }
        if (!stateAt(cc, edge)) check(`${pg.route} ${tz} ${day}: open tab is restored to the normal page`, (await snapshot(p)) === (await normal(tz)).snap);
        check(`${pg.route} ${tz} ${day} open tab: no script error`, !p.errors.length, p.errors);
        await p.context().close();
      });
    }

    // A tab that missed the change: shown again, restored from the back/forward cache, a late timer,
    // or woken from sleep (the clock has jumped an hour, timers have not: right within a minute).
    for (const [zone, day] of [[ZONES[0], '2026-12-27'], [ZONES[3], '2027-01-04'], [ZONES[6], '2027-01-04']]) for (const wake of ['visibilitychange', 'pageshow', 'timer', 'sleep']) jobs.push(async () => {
      const [tz, cc] = zone, edge = at(cc, day);
      const p = await open(browser, pg.route, tz, edge - 3600e3);
      if (wake === 'timer') await p.clock.fastForward(2 * 3600e3);
      else if (wake === 'sleep') { await p.clock.setSystemTime(new Date(edge + 3600e3)); await p.clock.runFor(60000); }
      else { await p.clock.setSystemTime(new Date(edge + 3600e3)); await p.evaluate(w => (w === 'pageshow' ? window : document).dispatchEvent(new Event(w)), wake); }
      const got = await read(p);
      expectState(`${pg.route} ${tz} woken by ${wake} an hour after ${day}`, got, pg, zone, got.now);
      check(`${pg.route} ${tz} woken by ${wake}: clock moved past ${day}`, got.now >= edge, got.now);
      if (!stateAt(cc, edge)) check(`${pg.route} ${tz} woken by ${wake}: back to the normal page`, (await snapshot(p)) === (await normal(tz)).snap);
      await p.context().close();
    });

    // Countries outside the sale, and sale countries outside the dates: identical to a page without promo.js.
    const quiet = [...EXCLUDED.flatMap(tz => ['2026-12-24T12:00:00Z', '2026-12-26T12:00:00Z'].map(t => [tz, Date.parse(t)])),
      ...ZONES.flatMap(([tz, cc]) => [[tz, at(cc, '2026-12-23') - 1000], [tz, at(cc, '2027-01-04')], [tz, Date.parse('2027-03-01T12:00:00Z')]])];
    for (const [tz, t] of quiet) jobs.push(async () => {
      const p = await open(browser, pg.route, tz, t);
      const got = await read(p), ref = await normal(tz);
      check(`${pg.route} ${tz} ${new Date(t).toISOString()} equals the page without promo.js`, got.n === 0 && got.amount === '$4.99 once' && (await snapshot(p)) === ref.snap && !p.errors.length, [got.copy, p.errors]);
      check(`${pg.route} ${tz} ${new Date(t).toISOString()} same off-site requests as without promo.js`, JSON.stringify([...new Set(p.offsite)].sort()) === JSON.stringify(ref.offsite), [p.offsite, ref.offsite]);
      await p.context().close();
    });

    // Consent, storage and tracking with the banner showing.
    for (const zone of [ZONES[0], ZONES[3], ZONES[6]]) jobs.push(async () => {
      const [tz, cc] = zone, t = at(cc, '2026-12-26') + 3600e3;
      const p = await open(browser, pg.route, tz, t), ref = await normal(tz);
      const consent = await p.locator('#cp-consent-banner').isVisible().catch(() => false);
      check(`${pg.route} ${tz} banner adds no off-site request`, JSON.stringify([...new Set(p.offsite)].sort()) === JSON.stringify(ref.offsite), [p.offsite, ref.offsite]);
      check(`${pg.route} ${tz} cookie banner ${cc === 'GB' ? 'still shown, nothing loaded' : 'still not needed'}`, cc === 'GB' ? consent && p.offsite.length === 0 : !consent, [consent, p.offsite]);
      const stored = await p.evaluate(() => [Object.keys(localStorage), Object.keys(sessionStorage), document.cookie]);
      check(`${pg.route} ${tz} banner stores nothing`, JSON.stringify(stored) === JSON.stringify([[], [], '']), stored);
      // The existing click tracking is delegated, so it covers the banner link exactly like the page's own.
      await p.evaluate(() => { window.fbq && (window.fbq.queue.length = 0); addEventListener('click', e => e.preventDefault()); });
      await p.locator('.cp-holiday a').click();
      const sent = await p.evaluate(() => window.fbq ? [...window.fbq.queue].map(a => [a[0], a[1], a[2] && a[2].content_ids]) : null);
      check(`${pg.route} ${tz} banner click: ${cc === 'GB' ? 'no pixel before consent' : 'one ViewContent for this app'}`, cc === 'GB' ? sent === null : JSON.stringify(sent) === JSON.stringify([['track', 'ViewContent', [pg.id]]]), sent);
      await p.context().close();
    });

    // Layout: phone, phone on its side, tablet, desktop; light and dark; the longest copy.
    for (const [width, height] of [[320, 568], [375, 667], [812, 375], [768, 1024], [1280, 800]]) for (const zone of [ZONES[0], ZONES[5], ZONES[6]]) for (const dark of [false, true]) jobs.push(async () => {
      const [tz, cc] = zone;
      const p = await open(browser, pg.route, tz, at(cc, '2026-12-26') + 60000, { width, height, dark });
      const m = await p.evaluate(() => {
        const r = e => e ? e.getBoundingClientRect() : null, b = document.querySelector('.cp-holiday');
        const box = r(b), a = r(b.querySelector('a')), c = r(document.getElementById('cp-consent-banner'));
        const price = document.querySelectorAll('.price-split li')[1]; const pr = r(price);
        return { n: document.querySelectorAll('.cp-holiday').length, top: box.top, h: box.height, over: document.documentElement.scrollWidth - innerWidth, vw: innerWidth,
          link: [a.left, a.right, a.height], consentTop: c && c.height ? c.top : null, bottom: box.bottom,
          priceOver: price.scrollWidth - Math.ceil(pr.width), fg: getComputedStyle(b).color, bg: getComputedStyle(b).backgroundColor };
      });
      const name = `${pg.route} ${tz} ${width}x${height} ${dark ? 'dark' : 'light'}`;
      check(`${name}: one banner at the top, no sideways scroll`, m.n === 1 && m.top === 0 && m.over <= 0 && m.priceOver <= 0, m);
      heights.push(Math.round(m.h));
      check(`${name}: banner under 230px tall (the limit the original PR's test used)`, m.h < 230, m);
      check(`${name}: banner link inside the screen and tappable`, m.link[0] >= 0 && m.link[1] <= m.vw && m.link[2] >= 17, m.link);
      check(`${name}: cookie banner does not cover it`, m.consentTop === null || m.consentTop >= m.bottom, m);
      check(`${name}: banner text has a background and a different text colour`, m.bg !== 'rgba(0, 0, 0, 0)' && m.fg !== m.bg, [m.fg, m.bg]);
      if (SHOTS && !dark) {
        const n = `${ENGINE}-${pg.route === '/' ? 'home' : 'produce'}-${cc}-${width}x${height}`;
        await p.screenshot({ path: `${SHOTS}/${n}-top.png` });
        await p.locator('.price-card').scrollIntoViewIfNeeded(); await p.clock.runFor(1500);
        await p.screenshot({ path: `${SHOTS}/${n}-price.png` });
      }
      await p.context().close();
    });
  }
  for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(j => j().catch(e => check('crashed', false, String(e.message).split('\n')[0]))));
  await browser.close();
  console.log(`banner height across ${heights.length} layouts: min ${Math.min(...heights)}px, max ${Math.max(...heights)}px`);
  console.log(fails ? `RED: ${fails} failure(s) of ${checks} checks (${ENGINE})` : `GREEN: ${checks} checks (${ENGINE})`);
  process.exit(fails ? 1 : 0);
})();
