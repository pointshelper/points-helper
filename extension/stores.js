// Store rules, shared by background.js (importScripts), content.js and popup.js.
// Earn rates and rules copied from the Aeroplan eStore pages on 2026-11-11.

const ESTORE = 'https://aeroplan.rewardops.com/en-CA';

// Beta feedback form (Tally or Google Forms). The popup adds ?version=…&store=…&status=… so
// reports say which build and store they're about. Nothing else (no cart, no URLs) is sent.
const FEEDBACK_URL = '';
// Used when there's no form: opens an email with the same details in the body.
const FEEDBACK_EMAIL = 'pointshelper.support@gmail.com';

// POI-37: stores marked beta: true haven't had a real order confirm them yet. They work like any store,
// with a "Beta" tag and the feedback address to email how it went (shown and copied, not a mailto link: 0.1.9).

const STORES = {
  amazon: {
    key: 'amazon',
    name: 'Amazon',
    host: 'amazon.ca',
    // POI-60: optional like every other store, so a new install shows no site-access warning.
    // People who had it before 0.1.7 keep the access they already granted.
    optional: true,
    origins: ['https://*.amazon.ca/*'],
    matches: ['https://*.amazon.ca/*'],
    estoreUrl: ESTORE + '/affiliate-details/amazon',
    // Aeroplan's Amazon Associates tag (seen on the eStore click-through).
    ourParam: 'tag',
    ourValue: 'aeropestor02-20',
    otherParams: ['tag'],
    // Amazon keeps the click on its servers, so the only signal is the landing URL.
    trackingCookie: null,
    adblockCookie: null,
    windowHours: 24,
    pages: {
      confirm: /thankyou|thank-you|order-confirmation/i,
      checkout: /^\/(checkout|gp\/buy)\b/,
      cart: /^\/(gp\/cart|cart)\b/,
      product: /\/(dp|gp\/product)\//
    },
    breadcrumbs: ['#wayfinding-breadcrumbs_feature_div'],
    // Checked first: these never earn, even inside an eligible department.
    // Collectibles only as the top department ("Collectibles & Fine Art"): toys like
    // "Toys & Games › Collectible Figures" do earn.
    excluded: [
      ['Collectibles & fine art', /^\s*collectibles/i],
      ['Grocery', /\bgrocery\b|gourmet food/i],
      ['Digital music & video', /digital (music|video)|prime video/i],
      ['Gift cards', /gift cards?/i]
    ],
    // Brands that never earn, whatever the category (eStore exclusions, re-checked 2026-11-23).
    // Matched against the product's brand line only, never the title (a "bag for Coach purses" is fine).
    excludedBrands: [
      ['Coach products', /^coach(\s+new york)?$/i]
    ],
    // Amazon only pays on these (eStore "eligible categories", re-checked 2026-11-22:
    // toys, video games, automotive, movies & music and computers were added since 2026-11-11).
    // Anything else gets a "not on the list" note.
    eligible: [
      /clothing|fashion|\bshoes\b|handbags|wallets|sunglasses|jewel|watches|luggage/i,
      /\bhome\b|kitchen|dining|furniture|home improvement|\btools\b|appliances|patio|lawn|garden/i,
      /beauty|grooming|\bhealth\b|household|personal care|\bbaby\b|nursery|\bpets?\b/i,
      /sports|fitness|outdoor|musical instruments|\bbooks\b|textbooks|handmade|arts|crafts|sewing/i,
      /office|school|industrial|scientific|software/i,
      /cell phones|camera|\bphoto\b|computers?|tablets?|electronic components|home audio|home entertainment/i,
      /\btoys\b|\bgames\b|automotive|\btires?\b|\bwheels\b|blu-ray|\bdvds?\b|\bcds?\b|\bvinyl\b|movies/i,
      /amazon devices|\becho\b|alexa|fire tv|fire tablets?|kindle|\bring\b|\beero\b|cloud cam/i
    ],
    orderNumber: /\b(\d{3}-\d{7}-\d{7})\b/,
    // POI-49: Your Orders › Order details (…order-details?orderID=702-…) fills in a number the
    // confirmation page didn't show in time. (purchaseId on the thank-you page is not the order number.)
    orderDetail: /order-details\b[^#]*[?&]orderI[Dd]=(\d{3}-\d{7}-\d{7})/,
    rules: [
      'Most departments earn. Grocery, gift cards and Coach products don’t.',
      'Only items added to the cart after activating earn points.',
      'Buy within 24 hours of adding to the cart.',
      'Don’t visit other sites or use outside coupons before buying.'
    ]
  },

  walmart: {
    key: 'walmart',
    name: 'Walmart',
    host: 'walmart.ca',
    optional: true, // POI-60, as Amazon
    origins: ['https://*.walmart.ca/*'],
    matches: ['https://*.walmart.ca/*'],
    estoreUrl: ESTORE + '/affiliate-details/walmart',
    // The eStore's Rakuten publisher ID (siteID / wmlspartner on the landing URL).
    ourParam: 'wmlspartner',
    ourValue: 'wdmEtJMuL1w',
    otherParams: ['wmlspartner', 'siteID'],
    // Walmart saves the Rakuten click in this cookie (checked 2026-11-11).
    trackingCookie: { name: 'utmContent', ours: 'wdmEtJMuL1w' },
    adblockCookie: 'adblocked',
    windowHours: null,
    pages: {
      confirm: /thank-?you|order-confirmation|\/confirmation/i,
      checkout: /\/checkout/,
      cart: /\/cart\b/,
      product: /\/ip\//
    },
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]', '[data-automation*="breadcrumb" i]', '[data-testid*="breadcrumb" i]'],
    // eStore exclusions, re-checked 2026-11-22: only Grocery, Electronics and Video Games
    // (baby, household, personal care, health, pets and beauty were dropped since 2026-11-11).
    excluded: [
      ['Grocery & food', /\bgrocery\b|(?<!pet )\bfood\b|pantry|snacks|beverages/i],
      ['Electronics', /\belectronics\b/i],
      ['Video games', /video games/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([0-9][0-9-]{6,})/i,
    rules: [
      'Finish buying in the same session you started from the eStore.',
      'Don’t visit other sites, use other extensions’ coupons, or block cookies.',
      'Grocery, electronics and video games don’t earn.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  uniqlo: {
    key: 'uniqlo',
    name: 'Uniqlo',
    host: 'uniqlo.com',
    // Out of beta in 0.1.7: a real order (2026-12-10) tracked on the eStore with points.
    // Optional site access (POI-36): Chrome asks the first time you use this store,
    // so adding it never turns the extension off for anyone.
    optional: true,
    origins: ['https://*.uniqlo.com/*'],
    matches: ['https://www.uniqlo.com/ca/*'],
    estoreUrl: ESTORE + '/affiliate-details/uniqlo',
    // Partnerize lands on ?clickref=…&utm_source=aeroplan_estore&utm_medium=affiliate (checked 2026-11-21).
    ourParam: 'utm_source',
    ourValue: 'aeroplan_estore',
    otherParams: ['clickref'],
    // Uniqlo keeps the Partnerize click in this cookie. It has no source, so the click
    // reference seen on the eStore landing is remembered and compared.
    trackingCookie: null,
    clickRefParam: 'clickref',
    clickRefCookie: 'partnerizeClickReference',
    adblockCookie: null,
    windowHours: null,
    pages: {
      // After paying: /ca/en/checkout/payment/status?…&paymentStatus=success (seen 2026-11-24).
      confirm: /\/checkout\/payment\/status/,
      checkout: /\/checkout/,
      cart: /\/cart\b/,
      product: /\/products\//
    },
    confirmQuery: /[?&]paymentStatus=success\b/i,
    // The "Payment completed" page has no order number. "Go to order details" opens
    // /ca/en/member/orders/online-store/<number>, which fills it in for the order just logged.
    orderDetail: /\/member\/orders\/online-store\/([0-9][0-9-]{6,})/,
    noNumberHint: 'Click “Go to order details” to add the order number.',
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]', '[class*="breadcrumb" i]'],
    excluded: [
      ['Gift cards', /gift ?cards?/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{6,})/i,
    rules: [
      'Finish buying in the same session you started from the eStore.',
      'Don’t visit other sites, use other extensions’ coupons, or block cookies.',
      'Gift cards don’t earn.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  // Rakuten, same Aeroplan ID as Walmart (POI-2). Checked 2026-11-24: lands on
  // /en-ca/…?CMP=AFC-AffiliateCA-wdmEtJMuL1w-2128561-1202966-4 (our ID inside CMP).
  lego: {
    key: 'lego',
    name: 'LEGO',
    host: 'lego.com',
    // Out of beta in 0.2.4: a real order (2026-12-18) shows "Points pending" on the eStore.
    site: 'LEGO.com',
    estoreUrl: ESTORE + '/affiliate-details/lego',
    optional: true,
    origins: ['https://*.lego.com/*'],
    matches: ['https://www.lego.com/en-ca/*'],
    ourParam: 'CMP',
    ourValue: 'wdmEtJMuL1w',
    ourMatch: /-wdmEtJMuL1w-/,
    otherParams: [],
    otherMatch: { param: 'CMP', re: /^AFC-/i },
    // The rakuten cookie is JSON with ranEAID (the publisher); another ID means another link took over.
    trackingCookie: { name: 'rakuten', ours: 'wdmEtJMuL1w', other: /ranEAID/i },
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /order-?confirm|thank-?you|\/confirmation/i,
      checkout: /\/checkout/,
      cart: /\/cart\b/,
      // Gift cards are sold on /en-ca/gift-cards, which has no breadcrumb: matched by address (excludedPaths).
      product: /\/product\/|\/gift-cards\b/
    },
    excludedPaths: [
      ['Gift cards', /\/gift-cards\b/]
    ],
    // div[data-test="breadcrumbs-wrapper"] with li items (checked 2026-11-24).
    breadcrumbs: ['[data-test="breadcrumbs-wrapper"]'],
    excluded: [
      ['BrickLink sets', /bricklink/i],
      ['Gift cards', /gift cards?/i]
    ],
    // Cart lines [data-test="cart-item"], checkout lines [data-test="lineItem-content"] (checked 2026-11-24).
    // VIP is now "LEGO Insiders"; "Insiders Points" on a line is just the points you'd earn, not a reward.
    orderRisk: {
      lines: '[data-test="cart-item"], [data-test="lineItem-content"]',
      title: '[data-test="product-title"]',
      match: /\b(insiders|vip)\b(?!®?\s*points)|\breward\b|\bperk\b/i,
      label: 'Insiders reward or perk',
      pill: 'Whole order won’t earn',
      message: 'An order with a LEGO Insiders (VIP) reward or perk earns no Aeroplan points at all. Remove it, or buy it in a separate order.'
    },
    // Not warned on product pages: Insiders-only gifts with purchase show sitewide but only reach
    // signed-in members' bags, where orderRisk catches them ("LEGO® Insiders only" on the line).
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{5,})/i,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'An order with any LEGO Insiders (VIP) reward or perk earns nothing, not just that item. That includes Insiders-only gifts with purchase.',
      'Gift cards, BrickLink sets and LEGOLAND tickets don’t earn.',
      'Accept LEGO’s cookie banner: declining cookies stops the points.',
      'Finish buying in the same session. If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  // Partnerize, like Uniqlo (POI-43). Landing and cookies checked 2026-11-24:
  // /default.mi?clickref=…&aff=MARWW&affname=1100l36397&… (1100l36397 = Aeroplan's publisher).
  marriott: {
    key: 'marriott',
    name: 'Marriott',
    host: 'marriott.com',
    beta: true,
    site: 'Marriott.com',
    estoreUrl: ESTORE + '/affiliate-details/marriott_international',
    optional: true,
    origins: ['https://*.marriott.com/*'],
    matches: ['https://www.marriott.com/*'],
    ourParam: 'affname',
    ourValue: '1100l36397',
    otherParams: ['affname'],
    // The Affiliate cookie names the publisher: "Optional[1100l36397]|aff=MARWW|…" (checked 2026-11-24).
    // Not affMonitorValues: its clickref didn't match a fresh click's in Edge, so it isn't the latest click.
    // Another publisher's ID inside Optional[…] means another link took over.
    trackingCookie: { name: 'Affiliate', ours: '1100l36397', other: /Optional\[[^\]]+\]/ },
    clickRefParam: 'clickref',
    adblockCookie: null,
    windowHours: null,
    pages: {
      // Confirmation page not seen yet (needs a real booking).
      confirm: /\/reservation\/[^/]*confirm/i,
      checkout: /\/reservation\/(reviewguestinformation|guestinfo|payment)/i,
      cart: /(?!)/,
      product: /\/reservation\/rateListMenu/i
    },
    breadcrumbs: [],
    excluded: [],
    orderNumber: /confirmation\s*(?:#|number|no\.?)\s*:?\s*([0-9]{6,})/i,
    // Rate, points and hotel checks on the rate list and guest-info pages (POI-96). The exclusions
    // are the eStore's Marriott list as of 2026-12-20. Page details seen on a real search that day:
    // the header shows the hotel name, "Special Rates" reads "Lowest Regular Rate" unless a code is
    // picked, a "Use Points/Awards" box, and the guest-info page names the chosen rate
    // ("Flexible Rate", "Member Flexible Rate").
    stayCheck: {
      hotels: [
        ['Autograph Collection hotels', /autograph collection/i],
        ['Royalton resorts', /royalton/i],
        ['Planet Hollywood resorts', /planet hollywood/i],
        ['Atlantis', /\batlantis\b/i],
        ['Bulgari Hotel London', /bulgari hotel,?\s*london/i],
        ['The Ritz London', /\bthe ritz london\b/i],
        ['The Cosmopolitan of Las Vegas', /\bcosmopolitan\b.*las vegas/i],
        ['Grand Lido Negril', /grand lido negril/i],
        ['Mystique Holbox', /mystique holbox/i],
        ['Moxy Rust', /\bmoxy rust\b/i],
        ['Jesse Jones Rotary Conference Center', /jesse jones rotary/i],
        ['two Protea hotels in Zanzibar', /protea hotel (amani beach|mbweni)/i],
        ['some Fairfield Inn & Suites hotels', /fairfield inn.*(chillicothe|great barrington|ukiah|west monroe)/i],
        ['some Residence Inn hotels', /residence inn.*(gulfport|tuscaloosa)/i],
        ['some SpringHill Suites hotels', /springhill suites.*bridgeport/i],
        ['some TownePlace Suites hotels', /towneplace suites.*(bangor|laredo|sumter|altoona|bridgeport)/i]
      ],
      // The chosen rate's name on the guest-info page sits in this button ("Flexible Rate", "2K Everyday").
      rateName: '[data-tracking-description="Rate Details Link"]',
      // Chosen rate names on the guest-info page.
      rates: [
        [/corporate|government|\bgov\b|employee|associate/i, 'Corporate, government and employee rates don’t earn Aeroplan points.'],
        [/package|bonus points|points per day|\b\d+k everyday\b|exclusive.*offer|offer (package|discount)/i,'Marriott Bonvoy offer and package rates don’t earn Aeroplan points. Pick a plain rate, like the Non-Member Flexible Rate.']
      ],
      memberRate: /^member\b/i,
      memberNote: 'You picked a Bonvoy member rate. The eStore excludes member offers, so it’s unclear whether this earns. The Non-Member rate is the safe choice.',
      pointsBox: /use points/i,
      pointsNote: 'Rooms paid for or upgraded with Bonvoy points don’t earn Aeroplan points. Untick “Use Points/Awards”.',
      specialRates: /^special rates$/i,
      regularRate: /lowest regular rate/i,
      specialNote: 'Corporate, government and other negotiated rates don’t earn Aeroplan points. Choose “Lowest Regular Rate” under Special Rates.'
    },
    rules: [
      'Book in the same session you started from the eStore, and accept Marriott’s cookies.',
      'Book a regular rate. Corporate, government, employee and other negotiated rates don’t earn.',
      'Bonvoy member offers and packages, and rooms paid or upgraded with Bonvoy points, don’t earn. The Non-Member rate is the safe choice.',
      'All Autograph Collection hotels (including Royalton and Planet Hollywood resorts) and a few others, like The Cosmopolitan Las Vegas and The Ritz London, don’t earn.',
      'Promo codes not listed on the eStore, gift cards, and bookings through Concur don’t earn.',
      'Points come up to 90 days after check-out. Taxes, fees, cancellations and no-shows don’t earn.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  // Impact stores (Aeroplan's Impact publisher ID is 58665). Landing URLs checked 2026-11-24.
  // Neither shows a page-readable Impact cookie, so these say "Activated", not "Tracked".
  // Cart, checkout and confirmation pages, and Best Buy's breadcrumbs, aren't verified yet.
  bestbuy: {
    key: 'bestbuy',
    name: 'Best Buy',
    host: 'bestbuy.ca',
    // Out of beta in 0.2.6: a real order (2026-12-18) shows "Points pending" on the eStore.
    site: 'BestBuy.ca',
    estoreUrl: ESTORE + '/affiliate-details/best_buy',
    optional: true,
    origins: ['https://*.bestbuy.ca/*'],
    matches: ['https://www.bestbuy.ca/*'],
    // Lands on /en-ca?irclickid=…&utm_content=58665&acmp=Aeroplan%20Inc.&utm_source=IR&…
    ourParam: 'utm_content',
    ourValue: '58665',
    // Impact's script saves the click here; an ad blocker stops it (checked 2026-12-13).
    scriptCookie: { names: ['irclickid'], param: 'irclickid' },
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    otherParams: ['irclickid'],
    trackingCookie: null,
    adblockCookie: null,
    windowHours: null,
    // Checkout is one app at /checkout/ whose steps are in the hash: the thank-you page is
    // /checkout/?qit=1#/en-ca/prepaid-pickup/confirmation (POI-83), so the hash is tested too.
    pagesInHash: true,
    pages: {
      confirm: /#\/(?:en|fr)-ca\/(?:[\w-]+\/)*confirmation\b|\/(?:thank-?you|order-?confirm(?:ation)?|confirmation)(?:[/?#]|$)/i,
      checkout: /\/checkout/,
      cart: /\/basket\b|\/cart\b/,
      product: /\/product\//
    },
    // Store pickup doesn't earn; the checkout's hash names it (#/en-ca/prepaid-pickup/…).
    routeNotes: [
      [/#.*pickup/i, 'Store pickup doesn’t earn Aeroplan points at Best Buy. Choose shipping to earn.']
    ],
    // nav[aria-label="Breadcrumbs"] > ol[data-automation="breadcrumb-container"] (checked 2026-11-24).
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]'],
    // Cart: each item is section[data-automation="lineitem-parentproduct"] with a product-name link
    // (free included items are separate child sections). Product pages have the breadcrumb and
    // brand in their HTML, so each is read in the background (checked 2026-11-24).
    cartLines: {
      line: 'section[data-automation="lineitem-parentproduct"]',
      link: 'section[data-automation="lineitem-parentproduct"] a[data-automation="product-name"]',
      id: /\/(\d{6,})(?:$|[/?#])/
    },
    // Marketplace items don't earn. The line under the price reads "Sold and shipped by Best Buy"
    // ("Vendu et expédié par Best Buy"), or names the seller with a link to /en-ca/seller/<id>
    // (checked 2026-12-31). The word "Marketplace" alone proves nothing: Best Buy's own items
    // have it too, in a Quebec disclosure.
    seller: {
      start: /^(?:sold|vendu)\b/i,
      line: /^(?:sold and shipped by|vendu et expédié par)\s*(.+)$/i,
      link: 'a[href*="/seller/"]',
      own: /^best\s*buy/i,
      label: 'Marketplace items'
    },
    // "Brand: Apple" sits in a div inside [class*="modelInformationContainer"] (checked 2026-11-24).
    brandSelector: '[class*="modelInformationContainer"] div',
    excludedBrands: [
      ['Apple products', /^apple$/i],
      ['Bose products', /^bose$/i]
    ],
    // eStore exclusions, 2026-11-24. Only clear-cut ones: eligible neighbours (computer and
    // phone accessories, DJI drones and action cameras, office supplies and ink) must never match.
    excluded: [
      ['Video games', /video games|gaming consoles?/i],
      ['TVs and home theatre', /\btvs?\b|home theatre|sound ?bars/i],
      ['Laptops, desktops and monitors', /\blaptops\b|desktop computers|\bmonitors\b/i],
      ['Printers', /\bprinters\b/i],
      ['Headphones and speakers', /headphones|bluetooth speakers|portable audio/i],
      ['Gift cards', /gift cards?/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([0-9][0-9-]{6,})/i,
    rules: [
      'Only some categories earn: appliances, smart home, home living, health and fitness, toys, computer and phone accessories, and a few more.',
      'Computers, tablets, phones, TVs, video games, cameras, headphones, Apple and Bose don’t earn.',
      'Marketplace items, gift cards and in-store pickup don’t earn.',
      'Accept cookies on Best Buy’s site, and finish buying in the same session.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  decathlon: {
    key: 'decathlon',
    name: 'Decathlon',
    host: 'decathlon.ca',
    // Out of beta in 0.2.6: a real order (2026-12-18) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/decathlon',
    optional: true,
    origins: ['https://*.decathlon.ca/*'],
    matches: ['https://www.decathlon.ca/*'],
    // Lands on /en?irclickid=…&utm_source=impactradius&utm_term=58665-642729&…
    ourParam: 'utm_term',
    ourValue: '58665',
    scriptCookie: { names: ['_gtm_ir_irclickid'], param: 'irclickid', fresh: true },
    ourMatch: /^58665-/,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    otherParams: ['irclickid'],
    trackingCookie: null,
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /thank-?you|order-?confirm|\/confirmation|\/success/i,
      checkout: /\/checkout\/(?!cart)/,
      cart: /\/checkout\/cart\b/,
      product: /\/p\//
    },
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]'],
    excluded: [
      ['Gift cards', /gift cards?/i]
    ],
    // Real order (2026-12-18, POI-88): /en/checkout/confirmation?…&paymentStatus=PAID, text
    // "We have received your order n°CA…". French pages say "commande n°".
    orderNumber: /(?:order|commande)\s*(?:#|number|num[ée]ro|n\s*[°º]|no\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{5,})/i,
    rules: [
      'Everything earns except gift cards.',
      'Accept cookies on Decathlon’s banner: declining them stops the points.',
      'Finish buying in the same session you started from the eStore.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  // ---- 0.1.5 stores (POI-37 beta). eStore rules and landings checked 2026-11-28. ----

  // Awin (Aeroplan's awinaffid 275969), POI-20. Lands on /ca/?cid=…Aeroplan+Inc.…&sv_campaign_id=275969&awc=18530_…
  // awin_awc holds the latest Awin click (the same awc as the landing) on www. and shop.samsung.com.
  samsung: {
    key: 'samsung',
    name: 'Samsung',
    host: 'samsung.com',
    site: 'Samsung.com',
    // Out of beta in 0.2.4: a real order (2026-12-18) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/samsung',
    optional: true,
    origins: ['https://*.samsung.com/*'],
    matches: ['https://www.samsung.com/ca/*', 'https://shop.samsung.com/ca/*'],
    // Samsung names the affiliate in its own campaign code, in the landing URL (cid) and in the
    // awin_cid cookie: ca_paid_affiliate_awin_…_Aeroplan Inc._… (checked 2026-11-28).
    ourParam: 'cid',
    ourMatch: /aeroplan/i,
    otherParams: [],
    otherMatch: { param: 'cid', re: /affiliate/i },
    trackingCookie: { name: 'awin_cid', ours: 'Aeroplan', other: /affiliate/i },
    clickRefParam: 'awc',
    clickRefCookie: 'awin_awc',
    // Set by Awin's MasterTag, which only runs after "Accept All" and which ad blockers stop.
    scriptCookie: { names: ['_aw_sn_18530'], param: 'awc', fresh: true },
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /order-?confirm|thank-?you|\/confirmation|\/order-?complete/i,
      checkout: /^\/ca\/checkout/,
      cart: /^\/ca\/cart/,
      // Product pages are /ca/<category>/<type>/<product>/ and phones' /…/buy/.
      product: /^\/ca\/[^/]+\/[^/]+\/[^/]+\/?$|\/buy\/?$/
    },
    // Memory cards, SSDs and USB drives all live under /ca/memory-storage/ (checked 2026-11-28).
    excludedPaths: [
      ['Memory cards, SSDs and USB drives', /^\/ca\/memory-storage\//]
    ],
    breadcrumbs: ['nav.breadcrumb', 'nav[aria-label*="breadcrumb" i]'],
    excluded: [
      ['Memory and storage', /memory\s*&\s*storage/i],
      ['Gift cards', /gift cards?/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{6,})/i,
    creditNote: 'The eStore says points can take a few days to show up.',
    rules: [
      'Memory cards, SSDs, USB drives and RAM don’t earn, and neither do app installs.',
      'Employee (EPP) and other members-only discount orders don’t earn.',
      'Accept Samsung’s cookies, and finish buying in the same session.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  // Gap Inc. on Impact. Lands on /?clickid=…&tid=goafca3010858&siteID=gocacid660841&irgwc=1 (POI-16).
  // tid ends in the eStore's Gap Inc. partner code (3010858, same for Old Navy: onafca3010858),
  // and the PARTNER cookie keeps it, so tracking can be checked.
  gap: {
    key: 'gap',
    name: 'Gap',
    host: 'gapcanada.ca',
    hostMatch: /^(www|secure-www)\.gapcanada\.ca$/,
    site: 'GapCanada.ca',
    homeUrl: 'https://www.gapcanada.ca/',
    // Out of beta in 0.2.6: a real order (2026-12-18) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/gap',
    optional: true,
    origins: ['https://*.gapcanada.ca/*'],
    matches: ['https://www.gapcanada.ca/*', 'https://secure-www.gapcanada.ca/*'],
    ourParam: 'tid',
    ourValue: 'goafca3010858',
    ourMatch: /afca3010858$/,
    otherParams: ['clickid', 'irclickid'],
    otherMatch: { param: 'tid', re: /af/i },
    trackingCookie: { name: 'PARTNER', ours: 'afca3010858', other: /\|\|\|[a-z]{2}af/i },
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /order-?confirm|thank-?you|\/confirmation/i,
      checkout: /\/checkout/,
      cart: /\/shopping-bag/,
      product: /\/browse\/product\.do/
    },
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]'],
    // Collaborations the eStore excludes: matched on the product name and breadcrumb.
    excludedTitles: [
      ['Dapper Dan collaboration items', /dapper\s*dan/i],
      ['LoveShackFancy products', /loveshack\s*fancy/i],
      ['Hill City products', /hill\s*city/i],
      // The gift card page has no breadcrumb, only its name ("Gap Canada Gift Card", eGift Cards).
      ['Gift cards', /\be?-?gift\s*cards?\b/i]
    ],
    excluded: [
      ['Gift cards', /gift cards?/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{5,})/i,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'Gift cards, the Dapper Dan collaboration, LoveShackFancy and Hill City don’t earn.',
      'The part of an order paid with Gap Good Rewards points doesn’t earn.',
      'Accept Gap’s cookies, and finish buying in the same session you started from the eStore.'
    ]
  },

  // Same setup as Gap (POI-17): /?clickid=…&tid=onafca3010858&siteID=oncacid660846&irgwc=1.
  oldnavy: {
    key: 'oldnavy',
    name: 'Old Navy',
    host: 'oldnavy.gapcanada.ca',
    hostMatch: /^(secure-)?oldnavy\.gapcanada\.ca$/,
    // Gap Inc. keeps one set of cookies for all its stores.
    cookieDomain: 'gapcanada.ca',
    site: 'OldNavy.ca',
    homeUrl: 'https://oldnavy.gapcanada.ca/',
    // Out of beta in 0.2.6: a real order (2026-12-18) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/old_navy',
    optional: true,
    origins: ['https://*.gapcanada.ca/*'],
    matches: ['https://oldnavy.gapcanada.ca/*', 'https://secure-oldnavy.gapcanada.ca/*'],
    ourParam: 'tid',
    ourValue: 'onafca3010858',
    ourMatch: /afca3010858$/,
    otherParams: ['clickid', 'irclickid'],
    otherMatch: { param: 'tid', re: /af/i },
    trackingCookie: { name: 'PARTNER', ours: 'afca3010858', other: /\|\|\|[a-z]{2}af/i },
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /order-?confirm|thank-?you|\/confirmation/i,
      checkout: /\/checkout/,
      cart: /\/shopping-bag/,
      product: /\/browse\/product\.do/
    },
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]'],
    // Same as Gap: the gift card page has no breadcrumb, only its name.
    excludedTitles: [
      ['Gift cards', /\be?-?gift\s*cards?\b/i]
    ],
    excluded: [
      ['Gift cards', /gift cards?/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{5,})/i,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'Everything earns except gift cards.',
      'The part of an order paid with Navyist Rewards points doesn’t earn.',
      'Accept Old Navy’s cookies, and finish buying in the same session you started from the eStore.'
    ]
  },

  // Impact (POI-9). Lands on /ca/store?afid=p239|58665&cid=aos-ca-aff-points-58665-Aeroplan (Air Canada);
  // the s_afc cookie keeps afid, so tracking can be checked.
  apple: {
    key: 'apple',
    name: 'Apple',
    host: 'apple.com',
    // Only the store, not support.apple.com, developer.apple.com and the like.
    hostMatch: /^(www|[a-z0-9-]+\.store)\.apple\.com$/,
    site: 'Apple.com',
    // Out of beta in 0.2.9: a real order (2026-12-18) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/apple',
    optional: true,
    origins: ['https://*.apple.com/*'],
    matches: ['https://www.apple.com/ca/*', 'https://*.store.apple.com/ca/*'],
    ourParam: 'afid',
    ourValue: 'p239|58665',
    ourMatch: /\|58665$/,
    otherParams: ['afid'],
    trackingCookie: { name: 's_afc', ours: '58665', other: /\|/ },
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /\/checkout\/thank-?you|\/order\/thank-?you|thank-?you|order-?confirm/i,
      checkout: /\/shop\/checkout/,
      cart: /\/shop\/bag/,
      product: /\/shop\/(buy-[a-z]+|product|goto\/buy_[a-z]+|vision|gift-?cards|goto\/giftcards)\b/
    },
    // Models the eStore excludes, by their product page address (checked 2026-11-28).
    // A third entry is the whole message, for pages where only some versions are excluded.
    excludedPaths: [
      ['MacBook Pro PROLED XDR', /\/buy-mac\/macbook-pro-proled-xdr/],
      ['MacBook Pro', /\/buy-mac\/macbook-pro\/?$/, 'The 14-inch MacBook Pro (M6) doesn’t earn Aeroplan points at Apple. Other MacBook Pro models do.'],
      ['iMacs', /\/buy-mac\/imac\b/],
      ['Mac Studio', /\/buy-mac\/mac-studio\b/],
      ['MacBook Neo', /\/buy-mac\/macbook-neo\b/],
      ['Studio Displays', /\/buy-mac\/studio-display/],
      ['Pro Display XDR', /pro-display-xdr/],
      ['iPad mini', /\/buy-ipad\/ipad-mini\b/],
      ['iPhone Duo', /\/buy-iphone\/iphone-duo\b/],
      ['iPhone 18 Pro and Pro Max', /\/buy-iphone\/iphone-18-pro\b/],
      ['Apple TV 4K', /\/apple-tv-4k\b/],
      ['Apple HomeView', /\/apple-homeview\b/],
      ['Apple Vision Pro and its accessories', /\/(buy-vision|goto\/buy_vision|vision\/accessories|goto\/vision)\b/],
      ['Gift cards', /\/(gift-?cards|goto\/giftcards)\b/]
    ],
    breadcrumbs: [],
    excluded: [],
    // Shown on the bag and checkout: the eStore can't see past orders, and neither can Points Helper.
    cartNote: 'Apple’s lifetime limits: more than 6 of the same iPhone, Mac, iPad, Watch, Vision, Apple TV or HomePod model, ' +
      'or 10 AirPods, across all your Apple orders, voids the points on this whole order.',
    orderNumber: /\b(W\d{9,11})\b/,
    orderDetail: /\/order\/(?:detail|guest)\/[^/]+\/(W\d{9,11})/,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'Some models don’t earn: iMac, Mac Studio, MacBook Neo, 14-inch MacBook Pro (M6), Studio Displays, iPad mini, iPhone Duo, iPhone 18 Pro and Pro Max, Apple TV 4K, HomeView and Vision Pro.',
      'Going over Apple’s lifetime limit for a model (6 per iPhone, Mac, iPad or Watch model; 10 AirPods) voids the points on the whole order.',
      'Gift cards, monthly AppleCare+, shipping and the Government or Military stores don’t earn.',
      'Finish buying in the same session you started from the eStore.'
    ]
  },

  // Rakuten (POI-18). H&M drops the landing's address details and keeps no cookie a page can read,
  // so the extension counts the visit only when it opened the eStore for you (activateByOpener).
  hm: {
    key: 'hm',
    name: 'H&M',
    host: 'hm.com',
    site: 'HM.com',
    homeUrl: 'https://www2.hm.com/en_ca/index.html',
    // Out of beta in 0.2.7: a real order (2026-12-19) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/hm',
    optional: true,
    origins: ['https://*.hm.com/*'],
    matches: ['https://www2.hm.com/en_ca/*'],
    ourParam: 'ranEAID',
    ourValue: 'wdmEtJMuL1w',
    otherParams: ['ranEAID', 'ranSiteID'],
    activateByOpener: true,
    // H&M's affiliateCookie names Aeroplan's Rakuten ID; an ad blocker stops it (checked 2026-12-13).
    scriptCookie: { names: ['affiliateCookie'], ours: 'wdmEtJMuL1w' },
    trackingCookie: null,
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /order-?confirm|thank-?you|\/confirmation/i,
      checkout: /\/checkout/,
      cart: /\/cart\b/,
      product: /\/productpage\./
    },
    excludedPaths: [
      ['Gift cards', /\/gift-?card/]
    ],
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]'],
    excluded: [
      ['Gift cards', /gift cards?/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([0-9][0-9-]{6,})/i,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'Everything earns except gift cards.',
      'Start from Points Helper’s Activate button: it’s how Points Helper knows you came from the eStore.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.',
      'Accept H&M’s cookies, and finish buying in the same session.'
    ]
  },

  // Rakuten (POI-5). Lands on /?utm_source=Aeroplan+eStore&utm_medium=affiliate&ranMID=53166&ranEAID=wdmEtJMuL1w&ranSiteID=…
  // The rmStoreGateway cookie keeps the click: "amid:53166|…|atrv:wdmEtJMuL1w-…".
  wellca: {
    key: 'wellca',
    name: 'Well.ca',
    host: 'well.ca',
    site: 'Well.ca',
    homeUrl: 'https://well.ca/',
    // Out of beta in 0.2.5: a real order (2026-12-18) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/wellca',
    optional: true,
    origins: ['https://*.well.ca/*'],
    matches: ['https://well.ca/*', 'https://*.well.ca/*'],
    ourParam: 'ranEAID',
    ourValue: 'wdmEtJMuL1w',
    otherParams: ['ranEAID', 'ranSiteID'],
    // The landing's ranEAID didn't reach the extension when tested (2026-11-28). A real eStore
    // click rewrites rmStoreGateway, so a new Aeroplan value since Activate counts as the activation.
    cookieActivation: true,
    trackingCookie: { name: 'rmStoreGateway', ours: 'wdmEtJMuL1w', other: /atrv:/ },
    adblockCookie: null,
    windowHours: null,
    // Well.ca serves its cart, checkout and thank-you pages from /index.php?main_page=… (POI-82),
    // so these patterns are tested against the path plus the query string.
    pagesInQuery: true,
    pages: {
      confirm: /main_page=checkout_success|checkout_?success|order-?confirm|thank-?you|\/confirmation/i,
      checkout: /main_page=checkout|\/checkout/,
      cart: /main_page=shopping_cart|\/shopping_cart/,
      product: /^\/products\//
    },
    excludedPaths: [
      ['Gift cards', /^\/giftcard/]
    ],
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]', '[class*="breadcrumb" i]'],
    excluded: [
      ['Gift cards', /gift cards?/i]
    ],
    // Well.ca's numbers mix letters and digits ("Your order number is …").
    orderNumber: /order\s*(?:#|number|no\.?)\s*(?:is\s*)?:?\s*([0-9][0-9A-Z-]{5,})/i,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'Everything earns except gift cards.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.',
      'Accept Well.ca’s cookies, and finish buying in the same session.'
    ]
  },

  // ---- 0.1.9 stores (beta). ----

  // Awin, like Samsung (POI-71). eStore -> awin1.com (mid 30945, awinaffid 275969) -> lands on
  // /en-ca/?locale=en_CA&sl=CA&cid=aff_aff&sv1=affiliate&sv_campaign_id=275969&awc=30945_…&sn=1 (checked 2026-12-12).
  // cid is generic here, so Aeroplan is matched on sv_campaign_id. The Awin MasterTag keeps the click
  // (the landing's awc) in _aw_sn_30945 (with sn=1) or _aw_m_30945.
  // shop.lululemon.com is shared with the US store: only /en-ca/ and /fr-ca/ pages count (region).
  // Confirmation page seen on a real order (2026-12-17, POI-80): checkout/review -> /en-ca/order/c<digits>,
  // titled "Order Confirmation", text "Your lululemon order #c… has been placed".
  lululemon: {
    key: 'lululemon',
    name: 'Lululemon',
    host: 'lululemon.com',
    hostMatch: /^shop\.lululemon\.com$/,
    region: { paths: ['/en-ca/', '/fr-ca/'] },
    site: 'Lululemon.com',
    homeUrl: 'https://shop.lululemon.com/en-ca/',
    // Out of beta in 0.2.2: a real order (2026-12-17) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/lululemon',
    optional: true,
    origins: ['https://*.lululemon.com/*'],
    matches: ['https://shop.lululemon.com/en-ca/*', 'https://shop.lululemon.com/fr-ca/*'],
    ourParam: 'sv_campaign_id',
    ourValue: '275969',
    otherParams: ['sv_campaign_id', 'awc'],
    trackingCookie: null,
    clickRefParam: 'awc',
    clickRefCookie: ['_aw_sn_30945', '_aw_m_30945'],
    scriptCookie: { names: ['_aw_sn_30945', '_aw_m_30945'], param: 'awc', fresh: true },
    adblockCookie: null,
    windowHours: null,
    pages: {
      // Checkout is /en-ca/shop/checkout(/shipping|/payment|/review); after "Place order" the
      // confirmation is /en-ca/order/c<digits> (seen on a real order, POI-80).
      confirm: /^\/(en|fr)-ca\/order\/c?\d{6,}\/?$|order-?confirm|thank-?you|\/confirmation|\/order-?complete/i,
      checkout: /\/shop\/checkout/,
      cart: /\/shop\/mybag/,
      product: /^\/(en|fr)-ca\/p\//
    },
    // Gift cards are ordinary product pages: /en-ca/p/…/giftcard-60003.
    excludedPaths: [
      ['Gift cards', /giftcard/i]
    ],
    breadcrumbs: ['nav[aria-label="Breadcrumb navigation"]', 'nav[aria-label*="breadcrumb" i]'],
    excluded: [
      ['Gift cards', /gift cards?/i],
      ['lululemon Studio', /lululemon studio/i]
    ],
    // Any code at checkout voids the points (eStore exclusions, checked 2026-12-12).
    cartNote: 'Any promo or discount code (Sweat Collective, employee, healthcare, first responder, military…) cancels the points on this order.',
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{6,})/i,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'Don’t use any promo or discount code (Sweat Collective, employee, healthcare, first responder, military…): it cancels the points.',
      'Gift cards, lululemon Studio (Mirror) and team, studio or bulk orders don’t earn.',
      // No banner: OneTrust consent is implied (all on). Only turning targeting cookies off stops the points.
      'Lululemon has no cookie banner, but the switch in “Your Privacy Choices” (page footer) must stay on. Turning it off, or a browser privacy signal (GPC), stops the points.',
      'Finish buying in the same session you started from the eStore.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.'
    ]
  },

  // Rakuten, Aeroplan ID wdmEtJMuL1w like Well.ca (POI-74). Lands (via /affiliatesgateway) on
  // /ca/en/?country_switch=ca&om_mmc=aff-linkshare-redirect-wdmEtJMuL1w&ranEAID=wdmEtJMuL1w&ranMID=41046&ranSiteID=…
  // The siteId cookie keeps the click: "wdmEtJMuL1w-…" for 14 days (checked 2026-12-13).
  // sephora.com is shared with the US store. Canadian pages are under /ca/, but the bag (/basket) and
  // checkout aren't, so there the site_locale=ca / current_country=CA cookie says it's the Canadian store.
  // Checkout and confirmation pages not seen yet (needs a real order): best guesses.
  sephora: {
    key: 'sephora',
    name: 'Sephora',
    host: 'sephora.com',
    region: { paths: ['/ca/'], cookie: /(?:^|;\s*)(?:site_locale=ca|current_country=ca)(?:;|$)/i },
    site: 'Sephora.com/ca',
    homeUrl: 'https://www.sephora.com/ca/en/',
    // Out of beta in 0.2.2: a real order (2026-12-15) shows "Points pending" on the eStore.
    estoreUrl: ESTORE + '/affiliate-details/sephora',
    optional: true,
    origins: ['https://*.sephora.com/*'],
    matches: ['https://www.sephora.com/*'],
    ourParam: 'ranEAID',
    ourValue: 'wdmEtJMuL1w',
    otherParams: ['ranEAID', 'ranSiteID'],
    trackingCookie: { name: 'siteId', ours: 'wdmEtJMuL1w', other: /-/ },
    adblockCookie: null,
    windowHours: null,
    pages: {
      confirm: /order-?confirm|thank-?you|\/confirmation/i,
      checkout: /\/checkout/,
      cart: /\/basket\b/,
      product: /\/product\//
    },
    excludedPaths: [
      ['Gift cards', /gift-?cards?/i]
    ],
    breadcrumbs: ['nav[aria-label*="breadcrumb" i]', '[data-at*="breadcrumb" i]'],
    excluded: [
      ['Gift cards', /gift cards?/i]
    ],
    orderNumber: /order\s*(?:#|number|no\.?)\s*:?\s*([0-9][0-9-]{6,})/i,
    creditNote: 'The eStore says points can take 6–8 weeks to show up.',
    rules: [
      'Everything earns except gift cards.',
      'Choose “Accept All” on Sephora’s cookie banner: declining cookies stops the points.',
      'If you use an ad blocker, turn it off before you click “Shop and earn”, and keep it off until you’ve checked out. If it blocks the eStore link, don’t click through: turn it off and activate again.',
      'Finish buying in the same session you started from the eStore.'
    ]
  }
};

// POI-46: the eStore says declining a store's cookies means no points. Which cookie choice matters,
// per store (checked 2026-11-28): OneTrust group, Didomi vendor, TrustArc category, LEGO's own setting,
// a JSON cookie's flag (Well.ca) or a Clarip category (Sephora). Apple, Walmart and Amazon show no banner in
// Canada (checked 2026-12-14; Walmart has a "Manage cookie settings" footer link, not read).
const CONSENT = {
  marriott: { type: 'onetrust', group: '4' },
  bestbuy: { type: 'onetrust', group: 'C0004' },
  uniqlo: { type: 'onetrust', group: 'C0004' },
  gap: { type: 'onetrust', group: 'C0004' },
  // No banner: advertising is on unless you (or your browser's GPC signal) turn it off in
  // "Your Privacy Choices" in the footer. Off with no banner to accept means opted out.
  lululemon: { type: 'onetrust', group: 'C0004', noBanner: true },
  oldnavy: { type: 'onetrust', group: 'C0004' },
  decathlon: { type: 'didomi', vendor: /^c:impactrad/ },
  // TrustArc (tested 2026-12-13): Awin's MasterTag only runs when advertising is allowed. Samsung's
  // categories: Essential=1, Analytical=2, Functionality=3, Advertising and Targeting=4. "Accept All"
  // saves cmapi_cookie_privacy=permit 1,2,3,4; turning off only advertising saves permit 1,2,3;
  // "Continue without accepting" saves permit 1 required. No answer yet saves no cmapi_cookie_privacy.
  samsung: { type: 'trustarc', category: '4' },
  lego: { type: 'lego', key: 'thirdparty' },
  // H&M's own banner saves OneTrust-style cookies (tested 2026-12-14, fresh private contexts):
  // no OptanonConsent at all until you choose, and never an OptanonAlertBoxClosed. C0004 is
  // "Marketing cookies and server to server data". "Accept all" saves groups=C0001:1,C0002:1,C0003:1,C0004:1;
  // "Only required cookies" saves C0002:0,C0003:0,C0004:0; marketing off in settings saves C0004:0.
  hm: { type: 'onetrust', group: 'C0004', savedOnChoice: true },
  // Well.ca's own banner (tested 2026-12-14, fresh private contexts): no cookie until you answer;
  // "Accept" saves cookie_consent={"essential":true,...,"marketing":true}, "Decline" saves marketing:false.
  wellca: { type: 'json', cookie: 'cookie_consent', key: 'marketing' },
  // Sephora uses Clarip, opt-in (tested 2026-12-14, fresh private contexts): before you answer,
  // sephora_clarip_consent=0,1 and no explicit_cookie_consent_provided. "Accept All" keeps 0,1 and saves
  // explicit_cookie_consent_provided=1; "Accept Only Necessary Cookies" saves 0 (and ccpaConsentCookie=1).
  sephora: { type: 'clarip', cookie: 'sephora_clarip_consent', answered: 'explicit_cookie_consent_provided', category: '1' }
};

// 'ok' | 'declined' | 'pending' (no choice yet, and off until you accept) | null (can't tell).
// Reads only the store's own consent cookie, in the page; nothing is sent anywhere.
function consentState(storeKey, cookieString) {
  const rule = CONSENT[storeKey];
  if (!rule) return null;
  const jar = {};
  for (const part of (cookieString || '').split('; ')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try { jar[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1)); } catch (e) { jar[part.slice(0, i)] = part.slice(i + 1); }
    }
  }
  if (rule.type === 'onetrust') {
    const c = jar.OptanonConsent;
    // savedOnChoice: the store writes the cookie only once you answer, so no cookie means no answer yet.
    if (!c) return rule.savedOnChoice ? 'pending' : null;
    const m = c.match(/(?:^|&)groups=([^&]*)/);
    const g = m && m[1].split(',').map(x => x.split(':')).find(([id]) => id === rule.group);
    if (!g) return null;
    if (g[1] === '1') return 'ok';
    return jar.OptanonAlertBoxClosed || rule.noBanner || rule.savedOnChoice ? 'declined' : 'pending';
  }
  if (rule.type === 'didomi') {
    if (!jar.didomi_token) return 'pending';
    let t = null;
    try { t = JSON.parse(atob(jar.didomi_token.replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { return null; }
    const v = t.vendors || {};
    if ((v.enabled || []).some(id => rule.vendor.test(id))) return 'ok';
    if ((v.disabled || []).some(id => rule.vendor.test(id))) return 'declined';
    return null;
  }
  if (rule.type === 'trustarc') {
    const c = jar.cmapi_cookie_privacy;
    if (!c) return 'pending';
    const m = c.match(/permit\s+([\d,\s]+)/i);
    if (!m) return null;
    return m[1].split(/[,\s]+/).includes(rule.category) ? 'ok' : 'declined';
  }
  if (rule.type === 'json') {
    if (!jar[rule.cookie]) return 'pending';
    let s = null;
    try { s = JSON.parse(jar[rule.cookie]); } catch (e) { return null; }
    return typeof s[rule.key] === 'boolean' ? (s[rule.key] ? 'ok' : 'declined') : null;
  }
  if (rule.type === 'clarip') {
    if (!jar[rule.answered]) return 'pending';
    if (jar[rule.cookie] == null) return null;
    return jar[rule.cookie].split(',').includes(rule.category) ? 'ok' : 'declined';
  }
  if (rule.type === 'lego') {
    if (!jar.LEGO_COOKIE_SETTINGS) return 'pending';
    let s = null;
    try { s = JSON.parse(jar.LEGO_COOKIE_SETTINGS); } catch (e) { return null; }
    const p = (s.preferences || []).find(x => x.key === rule.key);
    return p ? (p.value ? 'ok' : 'declined') : null;
  }
  return null;
}

// Global Privacy Control (Brave turns it on) can switch advertising cookies off by itself.
function gpcOn(cookieString) {
  return /OptanonConsent=[^;]*isGpcEnabled%3D1|OptanonConsent=[^;]*isGpcEnabled=1/.test(cookieString || '');
}

// Whether the extension can read the store's own record of the eStore click (a cookie).
// Amazon keeps it on its servers, so there "active" only means you activated: say "Activated", not "Tracked".
function confirmsTracking(store) {
  return !!(store && (store.trackingCookie || store.clickRefCookie));
}

function unconfirmedNote(store) {
  return store.name + ' doesn’t let Points Helper confirm tracking, so this only means you activated. ' +
    (store.creditNote || 'Points usually show up within a week or two.');
}

// POI-41: the eStore asks you to buy in the same session as the click. After this long,
// "You're set" turns into a nudge to activate again (the tracking may still be there).
const STALE_AFTER = 2 * 3600 * 1000;
function isStale(status) {
  return status.state === 'active' && !!status.activatedAt && Date.now() - status.activatedAt > STALE_AFTER;
}

// Stores whose site access you grant when you first use them (background.js and popup.js only).
function optionalStores() {
  return Object.values(STORES).filter(s => s.optional);
}

async function hasAccess(store) {
  if (!store.optional) return true;
  return chrome.permissions.contains({ origins: store.origins }).catch(() => false);
}

// Stores that share a domain (Gap and Old Navy on gapcanada.ca) say exactly which hosts are theirs.
function storeForHost(hostname) {
  const all = Object.values(STORES);
  return all.find(s => s.hostMatch && s.hostMatch.test(hostname)) ||
    all.find(s => !s.hostMatch && (hostname === s.host || hostname.endsWith('.' + s.host))) || null;
}

// Stores whose site is shared with another country (Lululemon, Sephora): only the Canadian
// store's pages count. By the address, or for pages with no country in it (Sephora's bag), by
// the store's own country cookie. Stores without a region count everywhere on their host.
function inRegion(store, pathname, cookieString) {
  const r = store && store.region;
  if (!r) return true;
  if (r.paths.some(p => (pathname + '/').startsWith(p))) return true;
  return !!(r.cookie && r.cookie.test(cookieString || ''));
}

// The store for a tab's page, region included (background.js and popup.js: they read the
// country cookie with chrome.cookies, which needs the store's site access).
async function storeForPage(urlStr, tabId) {
  let url;
  try { url = new URL(urlStr); } catch (e) { return null; }
  const store = storeForHost(url.hostname);
  if (!store || inRegion(store, url.pathname, '')) return store;
  if (!store.region.cookie || !chrome.cookies) return null;
  const q = { domain: store.cookieDomain || store.host };
  if (tabId != null) {
    const all = await chrome.cookies.getAllCookieStores().catch(() => []);
    const cs = all.find(c => c.tabIds.includes(tabId));
    if (cs) q.storeId = cs.id;
  }
  const jar = await chrome.cookies.getAll(q).catch(() => []);
  return inRegion(store, url.pathname, jar.map(c => c.name + '=' + c.value).join('; ')) ? store : null;
}

// 'ours' | 'other' | null, from a landing URL's query string.
function affiliateInUrl(store, url) {
  const p = url.searchParams;
  if (p.get(store.ourParam) === store.ourValue) return 'ours';
  // Some networks add more to our ID (Decathlon: utm_term=58665-642729).
  if (store.ourMatch && store.ourMatch.test(p.get(store.ourParam) || '')) return 'ours';
  // A param the store also uses for its own campaigns: only affiliate values count as another link (LEGO CMP=AFC-…).
  if (store.otherMatch && store.otherMatch.re.test(p.get(store.otherMatch.param) || '')) return 'other';
  if (store.key === 'walmart' && (p.get('siteID') || '').startsWith(store.ourValue + '-')) return 'ours';
  if (store.otherParams.some(name => p.has(name))) return 'other';
  if (p.get('utm_medium') === 'affiliate') return 'other';
  return null;
}

// POI-84: smooths consentState readings for the card. The store's consent script can write or
// rewrite its cookie a moment after the page loads (Old Navy's OneTrust showed "pending" for a
// beat, then "ok"), so a not-accepted reading counts only once the same value has held for
// minMs. "ok" and null (can't tell) show at once. Until a not-accepted value is confirmed, the
// card keeps the last confirmed value: null on a fresh page, so no warning flashes.
function consentGate(minMs = 900) {
  let shown = null;   // what the card uses
  let cand = null;    // a not-accepted reading waiting to be confirmed
  let since = 0;      // when cand was first read
  return function read(value, now) {
    if (value !== 'pending' && value !== 'declined') {
      cand = null;
      shown = value;
    } else if (value === shown) {
      cand = null;
    } else {
      if (value !== cand) { cand = value; since = now; }
      if (now - since >= minMs) { shown = value; cand = null; }
    }
    return shown;
  };
}

function pageType(store, pathname, search, hash) {
  // Stores that name the page in the query string (Well.ca's index.php?main_page=…) or in the
  // hash (Best Buy's /checkout/#/en-ca/…/confirmation) test those too.
  const target = pathname + (store.pagesInQuery ? search || '' : '') + (store.pagesInHash ? hash || '' : '');
  for (const type of ['confirm', 'checkout', 'cart', 'product']) {
    if (!store.pages[type].test(target)) continue;
    // Some stores use one URL for every payment result: only a successful one counts.
    if (type === 'confirm' && store.confirmQuery && !store.confirmQuery.test(search || '')) continue;
    return type;
  }
  return null;
}
