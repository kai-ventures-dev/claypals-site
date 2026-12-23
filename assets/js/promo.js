/* Holiday Sale 2026 on / and /produce/: shows the sale price in each sale country, then puts
   the page back. US, Canada and UK to Jan 3, with a 24-hour flash on Dec 26. Every other country
   always sees the normal page. Does nothing after 2027-01-04T04:00Z; safe to remove with its tags. */
(() => {
  "use strict";

  // Visitor country, guessed from the browser's time zone. No IP lookup, nothing stored or sent.
  const ZONES = {
    US: "America/New_York America/Detroit America/Chicago America/Denver America/Boise America/Phoenix America/Los_Angeles America/Anchorage America/Juneau America/Sitka America/Metlakatla America/Yakutat America/Nome America/Adak Pacific/Honolulu America/Puerto_Rico America/Menominee America/Indianapolis America/Fort_Wayne America/Louisville US/Eastern US/Central US/Mountain US/Pacific US/Alaska US/Hawaii US/Arizona US/Michigan",
    CA: "America/Toronto America/Montreal America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Moncton America/Glace_Bay America/Goose_Bay America/Iqaluit America/Rankin_Inlet America/Resolute America/Cambridge_Bay America/Inuvik America/Yellowknife America/Whitehorse America/Dawson America/Dawson_Creek America/Fort_Nelson America/Creston America/Swift_Current America/Thunder_Bay America/Nipigon America/Rainy_River America/Pangnirtung America/Atikokan America/Coral_Harbour America/Blanc-Sablon",
    GB: "Europe/London Europe/Belfast GB"
  };
  function countryOf(zone) {
    // US states with their own zones: America/Indiana/*, America/Kentucky/*, America/North_Dakota/*.
    if (/^America\/(Indiana|Kentucky|North_Dakota)\//.test(zone)) return "US";
    if (/^Canada\//.test(zone)) return "CA";
    return Object.keys(ZONES).find(code => ZONES[code].split(" ").includes(zone)) || null;
  }

  // When a price change dated D starts in each App Store, in UTC: US and Canada 04:00, UK 00:00.
  // Read on 2026-12-23 for Dec 26, Dec 27 and Jan 4 from Apple's date selector on "App Store pricing
  // and availability start times by country or region". Not midnight Eastern, which is 05:00.
  const schedule = (sale, flash, hour) => {
    const day = (date) => Date.parse(`${date}T${hour}:00:00Z`);
    const end = day("2027-01-04");
    return [
      { kind: "sale", price: sale, from: day("2026-12-23"), to: day("2026-12-26"), ends: end },
      { kind: "flash", price: flash, from: day("2026-12-26"), to: day("2026-12-27"), ends: day("2026-12-27") },
      { kind: "sale", price: sale, from: day("2026-12-27"), to: end, ends: end },
    ];
  };
  const OFFERS = {
    US: { place: "the US", was: "$4.99", windows: schedule("$1.99", "$0.99", "04") },
    CA: { place: "Canada", was: "CA$6.99", windows: schedule("CA$2.99", "CA$0.99", "04") },
    GB: { place: "the UK", was: "£4.99", windows: schedule("£1.99", "£0.99", "00") },
  };
  const PRODUCTS = {
    "6794948298": "all 23 animals in ClayPals: Toddler Puzzles",
    "6798962112": "all 28 foods in ClayPals: Fruits & Veggies",
  };

  // When the offer ends on the visitor's own clock. Apple's US and Canada day turns over at 8 pm
  // Pacific and 11 pm Eastern, so "today only, Dec 26" is true only where it turns over at midnight.
  function untilText(promo) {
    const end = new Date(promo.ends);
    const date = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    if (!end.getHours() && !end.getMinutes()) {
      const last = date(new Date(promo.ends - 1));
      return promo.kind === "flash" ? `today only, ${last}` : `until ${last}`;
    }
    return `until ${end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} on ${date(end)}`;
  }

  function selectPromo(country, now) {
    // Own keys only, so "constructor" or "__proto__" is no offer. Not Object.hasOwn: Safari before 15.4 lacks it.
    const offer = Object.prototype.hasOwnProperty.call(OFFERS, country || "") ? OFFERS[country] : null;
    return offer?.windows.find((w) => now >= w.from && now < w.to) || null;
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { countryOf, selectPromo };
    return;
  }

  function start() {
    let country = null;
    try { country = countryOf(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* no zone, no banner */ }
    const offer = country && OFFERS[country];
    if (!offer || Date.now() >= offer.windows.at(-1).to) return;

    const storeLink = document.querySelector('a[data-cta="hero"]');
    if (!storeLink) return;
    const storeUrl = new URL(storeLink.href);
    const product = PRODUCTS[storeUrl.pathname.match(/\/id(\d+)$/)?.[1]];
    const amounts = [...document.querySelectorAll(".price-split .amount")]
      .filter((node) => node.textContent.trim() === "$4.99 once");
    if (storeUrl.origin !== "https://apps.apple.com" || !product || amounts.length !== 1) return;
    const [amount] = amounts;

    let active = null;
    let reset = null;
    let timer;

    function make(tag, text, className) {
      const element = document.createElement(tag);
      if (text) element.textContent = text;
      if (className) element.className = className;
      return element;
    }

    function mount(promo) {
      const label = promo.kind === "flash" ? "24-hour flash sale" : "Holiday Sale";
      const until = untilText(promo);
      const banner = make("aside", "", "cp-holiday");
      banner.setAttribute("aria-label", label);
      const copy = make("p");
      copy.append(
        make("strong", `${label}: ${product} for ${promo.price} (was ${offer.was})`),
        ` in ${offer.place}, ${until}. One purchase, no subscription. Prices vary by App Store country.`,
      );
      const link = make("a", "Get it on the App Store");
      // The page links to the US store; the banner quotes this visitor's country, so it links there.
      link.href = storeUrl.href.replace("apps.apple.com/us/", `apps.apple.com/${country.toLowerCase()}/`);
      link.dataset.cta = "holiday-banner";
      banner.append(copy, link);

      const style = make("style", `
        .cp-holiday{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.35rem 1rem;padding:.7rem max(var(--gutter,20px),12px);text-align:center;background:var(--bg-sunk);color:var(--ink);border-bottom:1px solid var(--rim);font-size:.95rem}
        .cp-holiday p,.price-split p.cp-holiday-note{margin:0}
        .price-split p.cp-holiday-note{text-wrap:balance}
        .cp-holiday a{color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:.15em}
        @media(max-height:450px){.cp-holiday{padding-block:.3rem;font-size:.8rem;line-height:1.35}}
        .price-split .cp-holiday-original{color:var(--ink-soft);font-size:.8em}
        .cp-holiday-original span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
      `);
      // aria-label on <s> is not read out, so the words are in the text, hidden from sight only.
      const original = make("s", "", "cp-holiday-original");
      original.append(make("span", "Regular price "), offer.was);
      const note = make("p", `${label} price in ${offer.place}, ${until}`, "cp-holiday-note");
      const amountWas = [...amount.childNodes];

      document.head.append(style);
      document.body.prepend(banner);
      amount.replaceChildren(original, ` ${promo.price} once`);
      amount.after(note);
      return () => {
        amount.replaceChildren(...amountWas);
        [banner, style, note].forEach((el) => el.remove());
      };
    }

    // Also switches a page that is already open when a window starts or ends.
    function update() {
      window.clearTimeout(timer);
      const now = Date.now();
      const next = selectPromo(country, now);
      if (next !== active) {
        if (reset) reset();
        reset = next ? mount(next) : null;
        active = next;
      }
      const boundary = offer.windows.flatMap(w => [w.from, w.to]).filter(t => t > now).sort((a, b) => a - b)[0];
      // At most a minute: timers stop while a laptop sleeps, so one long timer can fire hours late.
      if (boundary) timer = window.setTimeout(update, Math.min(boundary - now, 60000));
    }

    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    update();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
