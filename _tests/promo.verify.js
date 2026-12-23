// Holiday Sale banner checks for assets/js/promo.js. Real Chrome, faked clock and time zone, all external
// requests blocked. Not published: Jekyll skips _-prefixed folders.
// Run: python3 -m http.server 8713 --bind 127.0.0.1  (repo root), then
//      node _tests/promo.verify.js http://127.0.0.1:8713
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8713';
const SHOTS = process.env.PROMO_SHOTS;
const B = '.cp-holiday';
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  (' + detail + ')' : ''}`); };

async function open(browser, path, tz, time, { width = 1280, noPromo = false } = {}) {
  const ctx = await browser.newContext({ timezoneId: tz, locale: 'en-US', viewport: { width, height: 800 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.clock.install({ time: new Date(time) });
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname !== '127.0.0.1' || /\.mp4$/.test(u.pathname) || (noPromo && /promo\.js$/.test(u.pathname))) return r.abort();
    return r.continue();
  });
  await page.goto(BASE + path, { waitUntil: 'load' });
  return page;
}
const banner = p => p.evaluate(b => document.querySelector(b)?.innerText || null, B);
const price = p => p.evaluate(s => document.querySelector(s.sel).parentElement.innerText + ' ' + [...document.querySelectorAll(s.sel)].map(e => e.innerText).join(' '), { sel: '.price-split .amount' });
// Whole-page text plus structured data: what "back to normal" is measured against.
const snapshot = p => p.evaluate(() => document.body.textContent.replace(/\s+/g, ' ') + [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent).join());

const CASES = [
  ["America/Chicago", "2026-12-23T12:00:00Z", "$1.99", "until Jan 3"],
  ["America/Chicago", "2026-12-26T03:59:00Z", "$1.99", "until Jan 3"],
  ["America/Chicago", "2026-12-26T04:00:00Z", "$0.99", "until 11 PM ET on Dec 26"],
  ["America/Chicago", "2026-12-27T03:59:00Z", "$0.99", "until 11 PM ET on Dec 26"],
  ["America/Chicago", "2026-12-27T04:00:00Z", "$1.99", "until Jan 3"],
  ["America/Chicago", "2027-01-04T03:59:00Z", "$1.99", "until Jan 3"],
  ["America/Halifax", "2026-12-23T12:00:00Z", "CA$2.99", "until Jan 3"],
  ["America/Halifax", "2026-12-26T03:59:00Z", "CA$2.99", "until Jan 3"],
  ["America/Halifax", "2026-12-26T04:00:00Z", "CA$0.99", "until 11 PM ET on Dec 26"],
  ["America/Halifax", "2026-12-27T03:59:00Z", "CA$0.99", "until 11 PM ET on Dec 26"],
  ["America/Halifax", "2026-12-27T04:00:00Z", "CA$2.99", "until Jan 3"],
  ["America/Halifax", "2027-01-04T03:59:00Z", "CA$2.99", "until Jan 3"],
  ["Europe/London", "2026-12-25T23:59:00Z", "£1.99", "the UK"],
  ["Europe/London", "2026-12-26T00:00:00Z", "£0.99", "today only, Dec 26"],
  ["Europe/London", "2026-12-27T00:00:00Z", "£1.99", "until Jan 3"],
  ["Europe/London", "2027-01-03T23:59:00Z", "£1.99", "until Jan 3"]
];
const NONE = [
  ["America/Mexico_City", "2026-12-24T12:00:00Z"],
  ["Asia/Almaty", "2026-12-24T12:00:00Z"],
  ["Asia/Manila", "2026-12-24T12:00:00Z"],
  ["Europe/Paris", "2026-12-26T12:00:00Z"],
  ["America/New_York", "2027-01-04T04:00:00Z"],
  ["America/Toronto", "2027-01-04T04:00:00Z"],
  ["Europe/London", "2027-01-04T00:00:00Z"],
  ["America/New_York", "2027-03-01T12:00:00Z"]
];
const FLIPS = [
  ["America/New_York", "2026-12-26T03:00:00Z", 2, "$0.99"],
  ["America/New_York", "2026-12-27T03:00:00Z", 2, "$1.99"],
  ["America/New_York", "2027-01-04T03:00:00Z", 2, null],
  ["Europe/London", "2027-01-03T23:00:00Z", 2, null]
];

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  for (const path of [
  "/",
  "/produce/"
]) {
    const jobs = [];
    // Reference per time zone: the EEA/UK page also carries the cookie banner.
    const refs = {};
    const normal = tz => refs[tz] ||= (async () => {
      const p = await open(browser, path, tz, '2026-12-23T12:00:00Z', { noPromo: true });
      const text = await snapshot(p);
      await p.context().close();
      return text;
    })();
    for (const [tz, time, want, until] of CASES) jobs.push(async () => {
      const p = await open(browser, path, tz, time);
      const b = await banner(p), pr = await price(p);
      check(`${path} ${tz} ${time} shows ${want}, ${until}`, b && b.includes(want + ' (was ') && b.includes(until) && pr.includes(want) && !p.errors.length, `${b} | ${pr} | ${p.errors}`);
      await p.context().close();
    });
    for (const [tz, time] of NONE) jobs.push(async () => {
      const p = await open(browser, path, tz, time);
      check(`${path} ${tz} ${time} is the normal page`, !(await banner(p)) && (await snapshot(p)) === (await normal(tz)) && !p.errors.length);
      await p.context().close();
    });
    for (const [tz, from, hours, want] of FLIPS) jobs.push(async () => {
      const p = await open(browser, path, tz, from);
      const before = await banner(p);
      await p.clock.runFor(hours * 3600e3);
      const b = await banner(p);
      check(`${path} open tab ${tz} ${from} +${hours}h -> ${want || 'normal page'}`, before && (want ? b && b.includes(want + ' (was ') : !b && (await snapshot(p)) === (await normal(tz))), b);
      await p.context().close();
    });
    for (const width of [375, 1280]) jobs.push(async () => {
      const p = await open(browser, path, 'America/Los_Angeles', '2026-12-24T18:00:00Z', { width });
      const m = await p.evaluate(b => { const e = document.querySelector(b); const r = e.getBoundingClientRect(); return { top: r.top, h: r.height, over: document.documentElement.scrollWidth - innerWidth, n: document.querySelectorAll(b).length }; }, B);
      check(`${path} layout at ${width}px`, m.n === 1 && m.top === 0 && m.h < 230 && m.over <= 0, JSON.stringify(m));
      if (SHOTS) {
        const n = (path === '/' ? 'home' : 'produce') + '-' + width;
        await p.screenshot({ path: `${SHOTS}/${n}-top.png` });
        await p.locator('.price-split').first().scrollIntoViewIfNeeded(); await p.clock.runFor(1500);
        await p.screenshot({ path: `${SHOTS}/${n}-price.png` });
      }
      await p.context().close();
    });
    for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(j => j()));
  }
  await browser.close();
  console.log(fails ? `RED: ${fails} failure(s)` : 'GREEN');
  process.exit(fails ? 1 : 0);
})();
