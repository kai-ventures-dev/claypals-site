/* Holiday Sale 2026 on / and /produce/: shows the sale price in each sale country, then puts
   the page back. US, Canada and UK to Jan 3, with a 24-hour flash on Dec 26. Every other country
   always sees the normal page. Does nothing after 2027-01-04T04:00Z; safe to remove with its tags. */
(() => {
  "use strict";

  // Visitor country, guessed from the browser's time zone. No IP lookup, nothing stored or sent.
  const ZONES = {
    US: "America/New_York America/Detroit America/Chicago America/Denver America/Boise America/Phoenix America/Los_Angeles America/Anchorage America/Juneau America/Sitka America/Metlakatla America/Yakutat America/Nome America/Adak Pacific/Honolulu America/Puerto_Rico America/Menominee America/Indianapolis America/Fort_Wayne America/Louisville US/Eastern US/Central US/Mountain US/Pacific US/Alaska US/Hawaii US/Arizona US/Michigan",
    CA: "America/Toronto America/Montreal America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Moncton America/Glace_Bay America/Goose_Bay America/Iqaluit America/Rankin_Inlet America/Resolute America/Cambridge_Bay America/Inuvik America/Yellowknife America/Whitehorse America/Dawson America/Dawson_Creek America/Fort_Nelson America/Creston America/Swift_Current America/Thunder_Bay America/Nipigon America/Rainy_River America/Pangnirtung America/Atikokan America/Blanc-Sablon",
    GB: "Europe/London Europe/Belfast GB"
  };
  function countryOf(zone) {
    // US states with their own zones: America/Indiana/*, America/Kentucky/*, America/North_Dakota/*.
    if (/^America\/(Indiana|Kentucky|North_Dakota)\//.test(zone)) return "US";
    if (/^Canada\//.test(zone)) return "CA";
    return Object.keys(ZONES).find(code => ZONES[code].split(" ").includes(zone)) || null;
  }

  // Apple switches US and Canada prices at 04:00Z (11 PM Eastern), UK prices at midnight UK time.
  const schedule = (sale, flash, hour, flashUntil) => {
    const day = (date) => Date.parse(`${date}T${hour}:00:00Z`);
    return [
      { kind: "sale", price: sale, from: day("2026-12-23"), to: day("2026-12-26"), until: "until Jan 3" },
      { kind: "flash", price: flash, from: day("2026-12-26"), to: day("2026-12-27"), until: flashUntil },
      { kind: "sale", price: sale, from: day("2026-12-27"), to: day("2027-01-04"), until: "until Jan 3" },
    ];
  };
  const OFFERS = {
    US: { place: "the US", was: "$4.99", windows: schedule("$1.99", "$0.99", "04", "until 11 PM ET on Dec 26") },
    CA: { place: "Canada", was: "CA$6.99", windows: schedule("CA$2.99", "CA$0.99", "04", "until 11 PM ET on Dec 26") },
    GB: { place: "the UK", was: "£4.99", windows: schedule("£1.99", "£0.99", "00", "today only, Dec 26") },
  };
  const PRODUCTS = {
    "6794948298": "all 23 animals in ClayPals: Toddler Puzzles",
    "6798962112": "all 28 foods in ClayPals: Fruits & Veggies",
  };

  function selectPromo(country, now) {
    const offer = OFFERS[country] || null;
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
      const banner = make("aside", "", "cp-holiday");
      banner.setAttribute("aria-label", label);
      const copy = make("p");
      copy.append(
        make("strong", `${label}: ${product} for ${promo.price} (was ${offer.was})`),
        ` in ${offer.place}, ${promo.until}. One purchase, no subscription. Prices vary by App Store country.`,
      );
      const link = make("a", "Get it on the App Store");
      link.href = storeUrl.href;
      link.dataset.cta = "holiday-banner";
      banner.append(copy, link);

      const style = make("style", `
        .cp-holiday{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.35rem 1rem;padding:.7rem max(var(--gutter,20px),12px);text-align:center;background:var(--bg-sunk);color:var(--ink);border-bottom:1px solid var(--rim);font-size:.95rem}
        .cp-holiday p,.price-split p.cp-holiday-note{margin:0}
        .price-split p.cp-holiday-note{text-wrap:balance}
        .cp-holiday a{color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:.15em}
        @media(max-height:450px){.cp-holiday{padding-block:.3rem;font-size:.8rem;line-height:1.35}}
        .price-split .cp-holiday-original{color:var(--ink-soft);font-size:.8em}
      `);
      const original = make("s", offer.was, "cp-holiday-original");
      original.setAttribute("aria-label", `Regular price ${offer.was}`);
      const note = make("p", `${label} price in ${offer.place}, ${promo.until}`, "cp-holiday-note");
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
      if (boundary) timer = window.setTimeout(update, Math.min(boundary - now, 2147483647));
    }

    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    update();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
