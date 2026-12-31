(() => {
  // Started again in an open tab after you allow a store's site access: run only once.
  if (window.__pointsHelperLoaded) return;
  window.__pointsHelperLoaded = true;
  const store = storeForHost(location.hostname);
  // Shared sites (Lululemon, Sephora): only the Canadian store's pages.
  if (!store || !inRegion(store, location.pathname, document.cookie)) return;

  const PROBLEM_KEY = 'pointsHelperDismissedProblem';
  // Set when you hide the pill with ×; it comes back when the status or the problem changes.
  const HIDE_KEY = 'pointsHelperHidden';
  const GREET_OPEN_KEY = 'pointsHelperGreetOpen';
  // Set when you close the card; it then stays closed in this tab.
  const PROMPT_CLOSED_KEY = 'pointsHelperPromptClosed';
  const ACT_SHOWN_KEY = 'pointsHelperActivationShown';
  const ACT_OPEN_KEY = 'pointsHelperActivationOpen'; // { path }: the activation card is open on this page
  const ACT_RETURN_KEY = 'pointsHelperReturnShown'; // the return (after activating) the card already opened for
  // Earlier versions kept the greeting open across pages with this flag; clear any leftover.
  sessionStorage.removeItem(GREET_OPEN_KEY);
  let greetChecked = false;
  let greeting = false;
  let host = null;
  let root = null;
  let expanded = false;
  let rulesOpen = false; // "What counts" stays open across redraws until you close it
  let reviewAsk = null; // POI-73 review note on the card: null not checked yet, 'show', or 'done'

  // Where the pill sits, if the user dragged it: { right, top } in px from the window's top-right.
  // Saved for all stores; double-click the pill to put it back.
  let pillPos = null;
  let dragging = false;
  let justDragged = false;
  chrome.storage.local.get('pillPos').then(o => { pillPos = o.pillPos || null; placeWrap(); });

  function clampPos(p) {
    // Keep the pill on screen and leave room for the 300px panel to open to its left.
    return {
      right: Math.round(Math.min(Math.max(p.right, 8), Math.max(8, innerWidth - 316))),
      top: Math.round(Math.min(Math.max(p.top, 8), Math.max(8, innerHeight - 60)))
    };
  }

  function placeWrap() {
    const wrap = root && root.querySelector('.wrap');
    if (!wrap) return;
    const p = pillPos ? clampPos(pillPos) : { right: 16, top: 120 };
    wrap.style.right = p.right + 'px';
    wrap.style.top = p.top + 'px';
    wrap.style.setProperty('--top', p.top + 'px');
  }

  function startDrag(e, wrap) {
    if (e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    const box = wrap.getBoundingClientRect();
    const from = { right: innerWidth - box.right, top: box.top };
    let moved = false;
    const move = ev => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      dragging = true;
      pillPos = clampPos({ right: from.right - dx, top: from.top + dy });
      placeWrap();
      ev.preventDefault();
    };
    const up = () => {
      removeEventListener('pointermove', move, true);
      removeEventListener('pointerup', up, true);
      if (!moved) return;
      dragging = false;
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 0);
      chrome.storage.local.set({ pillPos });
    };
    addEventListener('pointermove', move, true);
    addEventListener('pointerup', up, true);
  }
  let lastHref = null;
  let baitResult = null;
  const loggedOrders = new Map(); // confirmation URL -> what to show
  // POI-87: the first address of the confirmation page you're on. Stores tidy the address after
  // loading, which used to log the same order a second time; it's one order until you leave the page.
  let confirmKey = null;

  // ---- checks done in the page ---------------------------------------------

  function detectAdblockBait() {
    if (baitResult !== null) return Promise.resolve(baitResult);
    return new Promise(resolve => {
      const bait = document.createElement('div');
      bait.className = 'adsbox ad-banner ad-placement pub_300x250 textads';
      bait.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:10px;height:10px;';
      bait.innerHTML = '&nbsp;';
      document.body.appendChild(bait);
      setTimeout(() => {
        const cs = getComputedStyle(bait);
        baitResult = bait.offsetHeight === 0 || cs.display === 'none' || cs.visibility === 'hidden';
        bait.remove();
        resolve(baitResult);
      }, 300);
    });
  }

  // The page's category: its breadcrumb trail, or (Amazon devices have none) the department bar's name.
  function categoryText(doc) {
    // Read each crumb on its own: some stores (Best Buy) have no spaces between them, which
    // turned "Computers & Tablets" + "Laptops" into "TabletsLaptops" and hid the word "Laptops".
    const crumbText = el => {
      const items = [...el.querySelectorAll('li')]
        .map(li => li.textContent.replace(/\s+/g, ' ').trim())
        .filter(t => t && !/^[›>\/|]+$/.test(t));
      return items.length ? items.join(' › ') : el.textContent.replace(/\s+/g, ' ').trim();
    };
    const crumbs = store.breadcrumbs
      .map(sel => doc.querySelector(sel))
      .filter(Boolean)
      .map(crumbText)
      .join(' ')
      .trim();
    if (crumbs || store.key !== 'amazon') return crumbs;
    const dept = doc.querySelector('#nav-subnav a');
    return dept ? dept.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  // The product's brand, from Amazon's byline ("Visit the COACH Store", "Brand: Coach")
  // or the overview table's Brand row. Empty when the page doesn't say.
  function brandText(doc) {
    // Stores with a "Brand: Apple" line under the title (Best Buy).
    if (store.brandSelector) {
      for (const el of doc.querySelectorAll(store.brandSelector)) {
        const m = el.textContent.replace(/\s+/g, ' ').trim().match(/^brand:\s*(.+)$/i);
        if (m) return m[1].trim();
      }
    }
    const byline = doc.querySelector('#bylineInfo');
    if (byline) {
      const b = byline.textContent.replace(/\s+/g, ' ').trim()
        .replace(/^visit the\s+/i, '').replace(/\s+store$/i, '').replace(/^brand:\s*/i, '').trim();
      if (b) return b;
    }
    for (const row of doc.querySelectorAll('#productOverview_feature_div tr')) {
      const cells = row.querySelectorAll('td');
      if (cells.length >= 2 && /^\s*brand\s*$/i.test(cells[0].textContent)) {
        return cells[1].textContent.replace(/\s+/g, ' ').trim();
      }
    }
    return '';
  }

  // Label of the excluded brand this product belongs to ("Coach products"), or null.
  function excludedBrandLabel(brand) {
    if (!brand || !store.excludedBrands) return null;
    const hit = store.excludedBrands.find(([, re]) => re.test(brand.trim()));
    return hit ? hit[0] : null;
  }

  // Cart and checkout lines that would cancel the points on the whole order (store.orderRisk).
  // Only the line items are read, never the rest of the page: LEGO mentions Insiders everywhere.
  function orderRiskItems(page) {
    const risk = store.orderRisk;
    if (!risk || (page !== 'cart' && page !== 'checkout')) return [];
    return [...document.querySelectorAll(risk.lines)]
      .filter(line => risk.match.test(line.textContent.replace(/\s+/g, ' ')))
      .map(line => {
        const t = line.querySelector(risk.title);
        return (t ? t.textContent : line.textContent).replace(/\s+/g, ' ').trim().slice(0, 80);
      });
  }

  // Hotel bookings (Marriott, POI-96): the hotel, the points box, the special-rate code and the
  // chosen rate. Returns { bad: [...], notes: [...] }; bad means the stay won't earn.
  function stayCheck(page) {
    const sc = store.stayCheck;
    const out = { bad: [], notes: [] };
    if (!sc || (page !== 'product' && page !== 'checkout')) return out;
    const clean = t => (t || '').replace(/\s+/g, ' ').trim();
    // Hotel name: title, headings and the brand logo's alt text in the header.
    const names = [document.title];
    for (const e of document.querySelectorAll('h1, h2, [class*="hotel-name" i], [class*="property-name" i], header img[alt]')) {
      names.push(e.tagName === 'IMG' ? e.alt : e.textContent);
    }
    const nameText = clean(names.join(' | '));
    const hotel = sc.hotels.find(([, re]) => re.test(nameText));
    if (hotel) out.bad.push('This hotel doesn’t earn Aeroplan points. The eStore excludes ' + hotel[0] + ' (based on the hotel name).');
    // "Use Points/Awards" ticked, or a points search in the address.
    const box = [...document.querySelectorAll('input[type="checkbox"]')].find(i => {
      const lab = i.closest('label') || (i.id && [...document.querySelectorAll('label[for]')].find(l => l.htmlFor === i.id)) || i.parentElement;
      return lab && sc.pointsBox.test(lab.textContent);
    });
    if ((box && box.checked) || /[?&]useRewardsPoints=true/i.test(location.search)) out.bad.push(sc.pointsNote);
    // Special Rates: anything other than "Lowest Regular Rate" is a code (corporate, government, AAA…).
    const label = [...document.querySelectorAll('span, div, label, p, h3, h4, dt')]
      .find(e => e.children.length === 0 && sc.specialRates.test(clean(e.textContent)));
    if (label && label.parentElement) {
      const val = clean(label.parentElement.textContent).replace(/^special rates\s*/i, '');
      if (val && !sc.regularRate.test(val)) out.bad.push(sc.specialNote);
    }
    // The chosen rate is named on the guest-info page only (the rate list shows every rate).
    if (page === 'checkout') {
      const rates = [...document.querySelectorAll('a, button, span, p, div')]
        .filter(e => e.children.length === 0)
        .map(e => clean(e.textContent))
        .filter(t => t.length > 3 && t.length < 70 && /\b(rate|package|offer)\b/i.test(t) &&
          !sc.specialRates.test(t) && !sc.regularRate.test(t));
      // The rate-details button holds the chosen rate's name, whatever it is ("2K Everyday" has no
      // "rate" or "offer" in it). Seen on reviewguestinformation.mi, 2026-12-20.
      if (sc.rateName) {
        for (const e of document.querySelectorAll(sc.rateName)) {
          const t = clean(e.textContent);
          if (t && t.length < 90) rates.push(t);
        }
      }
      for (const [re, msg] of sc.rates) {
        if (rates.some(t => re.test(t)) && !out.bad.includes(msg)) out.bad.push(msg);
      }
      if (!out.bad.length && rates.some(t => sc.memberRate.test(t))) out.notes.push(sc.memberNote);
    }
    return out;
  }

  // Who sells the item, from its "Sold and shipped by …" line (store.seller, Best Buy, POI-99).
  // Returns the outside seller's name, '' when the store sells it itself, null when it doesn't say.
  // The first such line counts: the product's own comes before reviews and suggestions.
  function outsideSeller(scope) {
    const s = store.seller;
    if (!s || !scope) return null;
    const clean = t => (t || '').replace(/\s+/g, ' ').trim();
    const walker = (scope.ownerDocument || scope).createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!s.start.test(n.data.trim())) continue;
      let box = n.parentElement;
      if (!box || box.closest('script, style, noscript, template')) continue;
      // The name can sit in a sibling or a link, so look a little way up, but never at a whole section.
      for (let up = 0; box && up < 3; up++, box = box.parentElement) {
        const text = clean(box.textContent);
        if (text.length > 200 || !s.start.test(text)) break;
        const link = box.querySelector(s.link);
        if (link && clean(link.textContent)) return clean(link.textContent).slice(0, 60);
        const m = text.match(s.line);
        if (m) return s.own.test(m[1]) ? '' : m[1].slice(0, 60);
      }
    }
    return null;
  }

  function excludedCategory() {
    const seller = outsideSeller(document.body);
    if (seller) {
      return 'This is a Marketplace item sold by ' + seller + ', not by ' + store.name +
        '. Marketplace items don’t earn Aeroplan points.';
    }
    // Pages that never earn, known from the address alone (LEGO gift cards have no breadcrumb).
    const pathHit = (store.excludedPaths || []).find(([, re]) => re.test(location.pathname));
    if (pathHit) return pathHit[2] || pathHit[0] + ' don’t earn Aeroplan points at ' + store.name + '.';
    // Excluded collaborations and lines, named in the product title or breadcrumb (Gap).
    if (store.excludedTitles) {
      const h1 = document.querySelector('h1');
      const name = ((h1 ? h1.textContent : '') + ' ' + categoryText(document)).replace(/\s+/g, ' ');
      const hit = store.excludedTitles.find(([, re]) => re.test(name));
      if (hit) return hit[0] + ' don’t earn Aeroplan points at ' + store.name + ' (based on the product name).';
    }
    const brandHit = excludedBrandLabel(brandText(document));
    if (brandHit) {
      return brandHit + ' don’t earn Aeroplan points at ' + store.name + ' (based on the page’s brand).';
    }
    const text = categoryText(document);
    if (!text.trim()) return null;
    const hit = store.excluded.find(([, re]) => re.test(text));
    if (hit) {
      return 'This looks like ' + hit[0] + ', which doesn’t earn Aeroplan points at ' + store.name +
        ' (based on the page’s category).';
    }
    if (store.eligible && !store.eligible.some(re => re.test(text))) {
      const crumb = text.replace(/\s+/g, ' ').trim().split(/\s*[›>\/]\s*/).slice(0, 2).join(' › ');
      return crumb + ' isn’t on ' + store.name + '’s list of categories that earn Aeroplan points.';
    }
    return null;
  }

  function orderNumberOnPage() {
    const m = (document.body.innerText || '').match(store.orderNumber);
    if (m) return m[1];
    // Amazon often only puts the number in links ("Review or edit your order"): orderID=702-...
    for (const a of document.querySelectorAll('a[href*="order" i]')) {
      const hm = a.href.match(/order[-_]?id=([0-9][0-9-]{6,})/i);
      if (hm) return decodeURIComponent(hm[1]);
    }
    const input = document.querySelector('input[name*="orderId" i], input[name*="orderID" i]');
    if (input && /\d{5,}/.test(input.value)) return input.value;
    return null;
  }

  // ---- Amazon: items already in the cart when you activate don't earn ------

  // Amazon stamps every cart item with when it was added (data-addedtime, in ms).
  function cartItemsIn(doc) {
    return [...doc.querySelectorAll('#sc-active-cart .sc-list-item[data-asin]')]
      .filter(n => n.dataset.asin)
      .map(n => ({
        asin: n.dataset.asin,
        addedAt: Number(n.getAttribute('data-addedtime')) || null,
        title: (n.getAttribute('data-producttitle') ||
          (n.querySelector('.sc-product-title, .a-truncate-full') || {}).innerText || 'An item')
          .trim().replace(/\s+/g, ' ').slice(0, 70)
      }));
  }

  // Items added before you activated don't earn on Amazon.
  // The cart's items: from this page when it's the cart, otherwise from the cart page
  // (checkout doesn't list add times or product IDs). Re-read at most every 15 seconds.
  let amazonCartCache = null;
  async function amazonCartItems() {
    if (document.querySelector('#sc-active-cart')) return cartItemsIn(document);
    if (amazonCartCache && Date.now() - amazonCartCache.at < 15000) return amazonCartCache.items;
    try {
      const res = await fetch('/gp/cart/view.html', { credentials: 'include' });
      const items = cartItemsIn(new DOMParser().parseFromString(await res.text(), 'text/html'));
      amazonCartCache = { at: Date.now(), items };
      return items;
    } catch (e) {
      return [];
    }
  }

  async function itemsAddedBeforeActivation(activatedAt) {
    if (store.key !== 'amazon' || !activatedAt) return [];
    return (await amazonCartItems()).filter(i => i.addedAt && i.addedAt < activatedAt);
  }

  // ---- Amazon: which cart items are in categories that don't earn ----------

  // Each product page is read once in the background for its breadcrumb trail
  // ("Toys & Games › Building Sets") and brand, then judged with the same lists as product pages.
  // Saved as { c: crumb, b: brand }. Key bumped from Cats2 (crumb only) so items get their brand read.
  const AMZ_CATS_KEY = 'pointsHelperAmazonCats3';
  const amzFetches = new Map();

  function amazonLabelForCrumb(text) {
    if (!text) return null;
    const hit = store.excluded.find(([, re]) => re.test(text));
    if (hit) return hit[0];
    if (store.eligible && !store.eligible.some(re => re.test(text))) {
      return text.split(/\s*›\s*/)[0] || 'Not an earning category';
    }
    return null;
  }

  // An excluded brand wins over the category (a Coach bag is in Clothing, which earns).
  function amazonLabelFor(entry) {
    return excludedBrandLabel(entry.b) || amazonLabelForCrumb(entry.c);
  }

  function fetchAmazonCrumb(asin) {
    if (amzFetches.has(asin)) return amzFetches.get(asin);
    const job = fetch('/dp/' + asin, { credentials: 'include' })
      .then(r => r.text())
      .then(html => {
        const d = new DOMParser().parseFromString(html, 'text/html');
        const cats = readJSON(AMZ_CATS_KEY, {});
        cats[asin] = { c: categoryText(d), b: brandText(d) };
        writeJSON(AMZ_CATS_KEY, cats);
      })
      .catch(() => {});
    amzFetches.set(asin, job);
    return job;
  }

  async function amazonCartCheck(page) {
    if (store.key !== 'amazon' || (page !== 'cart' && page !== 'checkout')) return null;
    const items = await amazonCartItems();
    if (!items.length) return null;
    const cats = readJSON(AMZ_CATS_KEY, {});
    const missing = items.filter(i => !(i.asin in cats));
    if (missing.length) {
      (async () => {
        await inBatches(missing.map(i => i.asin), fetchAmazonCrumb, 2);
        refresh(true);
      })();
    }
    const known = items.filter(i => i.asin in cats);
    return {
      total: items.length,
      checking: missing.length,
      unknown: known.filter(i => !cats[i.asin].c && !excludedBrandLabel(cats[i.asin].b)).length,
      excluded: known
        .filter(i => amazonLabelFor(cats[i.asin]))
        .map(i => ({ id: i.asin, title: i.title.slice(0, 60), label: amazonLabelFor(cats[i.asin]) }))
    };
  }

  // ---- Walmart: which cart items are in categories that don't earn ---------

  // Walmart's cart doesn't show categories, so each product page is read once in the
  // background (its HTML has "categoryPathName":"Root/Grocery/...") and remembered.
  // Rows without a product link (folded groups, checkout) are matched by name with a search.
  const CATS_KEY = 'pointsHelperWalmartCats';
  const IDS_KEY = 'pointsHelperWalmartIds';
  const catFetches = new Map();
  const idFetches = new Map();

  function readJSON(key, fallback) {
    try { return JSON.parse(sessionStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* full */ }
  }
  const cleanTitle = t => (t || '').replace(/\s+/g, ' ').trim();
  const slug = t => cleanTitle(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // Cart rows are the product links that sit next to a "Remove" button
  // (recommendation carousels have "Add" buttons; "Saved for later" is skipped).
  function walmartCartItems() {
    const page = document.querySelector('[data-testid="cart-page"]') || document;
    const found = new Map();
    for (const a of page.querySelectorAll('a[href*="/ip/"]')) {
      if (a.closest('[data-testid="sfl-line-items"]')) continue;
      const href = a.getAttribute('href').split('?')[0];
      const id = href.split('/').pop();
      if (!id || found.has(id)) continue;
      let p = a;
      for (let k = 0; k < 10 && p; k++) {
        p = p.parentElement;
        if (!p) break;
        const ids = new Set([...p.querySelectorAll('a[href*="/ip/"]')]
          .map(x => x.getAttribute('href').split('?')[0].split('/').pop()));
        if (ids.size > 1) break;
        if ([...p.querySelectorAll('button')].some(b => /^\s*remove\s*$/i.test(b.innerText))) {
          const img = p.querySelector('img[alt]');
          const title = cleanTitle(a.innerText.trim() || (img && img.alt) || a.getAttribute('aria-label') || 'An item');
          found.set(id, { id, href, title });
          break;
        }
      }
    }
    return [...found.values()];
  }

  // Names of items listed without a product link:
  // folded groups (a row of thumbnails) on the cart, and every item on checkout.
  function walmartUnlinkedTitles(page) {
    const titles = new Set();
    if (page === 'cart') {
      const root = document.querySelector('[data-testid="cart-page"]');
      const sfl = root && root.querySelector('[data-testid="sfl-line-items"]');
      if (root) {
        for (const img of root.querySelectorAll('[data-testid="collapsedItemList"] img[alt]')) {
          if (!(sfl && sfl.contains(img))) titles.add(cleanTitle(img.alt));
        }
      }
    } else {
      const uuid = /^(.+)_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
      for (const scope of document.querySelectorAll('[data-testid$="fulfillment-items"]')) {
        for (const img of scope.querySelectorAll('[data-testid="collapsedItemList"] img[alt]')) {
          titles.add(cleanTitle(img.alt));
        }
        for (const row of scope.querySelectorAll('[data-testid]')) {
          const m = row.dataset.testid.match(uuid);
          if (m) titles.add(cleanTitle(m[1]));
        }
      }
    }
    titles.delete('');
    return [...titles];
  }

  // "Root/Household supplies/Paper Products" -> 'Household supplies' if that department doesn't earn.
  function excludedLabelForPath(path) {
    const dept = (path || '').split('/').slice(1, 3).join(' / ');
    if (!dept) return null;
    const hit = store.excluded.find(([, re]) => re.test(dept));
    return hit ? hit[0] : null;
  }

  function fetchCategory(item) {
    if (catFetches.has(item.id)) return catFetches.get(item.id);
    const job = fetch(item.href, { credentials: 'include' })
      .then(r => r.text())
      .then(html => {
        const m = html.match(/"categoryPathName":"([^"]*)"/);
        let path = '';
        try { path = m ? JSON.parse('"' + m[1] + '"') : ''; } catch (e) { path = m ? m[1] : ''; }
        const cats = readJSON(CATS_KEY, {});
        cats[item.id] = path;
        writeJSON(CATS_KEY, cats);
      })
      .catch(() => {});
    catFetches.set(item.id, job);
    return job;
  }

  // Search Walmart for the exact name and take the first result whose link matches it.
  function findProduct(title) {
    if (idFetches.has(title)) return idFetches.get(title);
    const want = slug(title).slice(0, 15);
    // Long names sometimes return nothing, so fall back to the first few words.
    const words = title.replace(/[^\w\s&'-]/g, ' ').split(/\s+/).filter(Boolean);
    const queries = [...new Set([title, words.slice(0, 6).join(' '), words.slice(0, 3).join(' ')])];
    const job = (async () => {
      let hit = null;
      for (const q of queries) {
        const html = await fetch('/en/search?q=' + encodeURIComponent(q), { credentials: 'include' }).then(r => r.text());
        for (const m of html.matchAll(/\/en\/ip\/([^\/"?#\\\s]+)\/([A-Za-z0-9]+)/g)) {
          if (m[1].toLowerCase().startsWith(want)) {
            hit = { id: m[2], href: '/en/ip/' + m[1] + '/' + m[2] };
            break;
          }
        }
        if (hit) break;
      }
      const ids = readJSON(IDS_KEY, {});
      ids[title] = hit;
      writeJSON(IDS_KEY, ids);
    })().catch(() => {});
    idFetches.set(title, job);
    return job;
  }

  async function inBatches(list, fn, size) {
    for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(fn));
  }

  // Returns what's known now; looks up the rest in the background and refreshes when done.
  function walmartCartCheck(page) {
    if (store.key !== 'walmart' || (page !== 'cart' && page !== 'checkout')) return null;
    const linked = page === 'cart' ? walmartCartItems() : [];
    const linkedNames = new Set(linked.map(i => slug(i.title)));
    const ids = readJSON(IDS_KEY, {});
    const byId = new Map(linked.map(i => [i.id, i]));
    const toFind = [];
    let unknown = 0;
    for (const title of walmartUnlinkedTitles(page)) {
      if (linkedNames.has(slug(title))) continue;
      if (!(title in ids)) toFind.push(title);
      else if (ids[title]) { if (!byId.has(ids[title].id)) byId.set(ids[title].id, { ...ids[title], title }); }
      else unknown++;
    }
    const items = [...byId.values()];
    if (!items.length && !toFind.length && !unknown) return null;
    const cats = readJSON(CATS_KEY, {});
    const missing = items.filter(i => !(i.id in cats));
    if (missing.length || toFind.length) {
      (async () => {
        await inBatches(toFind, findProduct, 3);
        const found = readJSON(IDS_KEY, {});
        const more = toFind.map(t => found[t] && { ...found[t], title: t }).filter(Boolean);
        await inBatches([...missing, ...more], fetchCategory, 4);
        refresh(true);
      })();
    }
    return {
      total: items.length + toFind.length + unknown,
      checking: missing.length + toFind.length,
      unknown,
      excluded: items
        .filter(i => i.id in cats && excludedLabelForPath(cats[i.id]))
        .map(i => ({ id: i.id, title: i.title.slice(0, 60), label: excludedLabelForPath(cats[i.id]) }))
    };
  }

  // ---- Stores whose product pages carry the breadcrumb and brand in their HTML (Best Buy) ----

  // store.cartLines = { link, id }: the cart's product-name links and how to read the product ID
  // from their address. Each product page is read once in the background and judged with the
  // same breadcrumb and brand rules as product pages. Saved per store as { c: crumb, b: brand }.
  const pageFetches = new Map();

  function linkedCartItems() {
    const found = new Map();
    for (const a of document.querySelectorAll(store.cartLines.link)) {
      const m = a.pathname.match(store.cartLines.id);
      if (m && !found.has(m[1])) {
        // The cart line may name the seller itself; the product page is checked either way.
        const seller = store.cartLines.line ? outsideSeller(a.closest(store.cartLines.line)) : null;
        found.set(m[1], { id: m[1], href: a.pathname, title: cleanTitle(a.innerText) || 'An item', seller });
      }
    }
    return [...found.values()];
  }

  // s: the outside seller's name from the product page ('' = sold by the store, null = not found).
  function labelForPage(entry, item) {
    if (store.seller && ((item && item.seller) || (entry && entry.s))) return store.seller.label;
    if (!entry) return null;
    if (excludedBrandLabel(entry.b)) return excludedBrandLabel(entry.b);
    const hit = entry.c && store.excluded.find(([, re]) => re.test(entry.c));
    return hit ? hit[0] : null;
  }

  function fetchProductPage(item, key) {
    if (pageFetches.has(item.id)) return pageFetches.get(item.id);
    const job = fetch(item.href, { credentials: 'include' })
      .then(r => r.text())
      .then(html => {
        const d = new DOMParser().parseFromString(html, 'text/html');
        const cats = readJSON(key, {});
        cats[item.id] = { c: categoryText(d), b: brandText(d), ...(store.seller ? { s: outsideSeller(d.body) } : {}) };
        writeJSON(key, cats);
      })
      .catch(() => {});
    pageFetches.set(item.id, job);
    return job;
  }

  // Best Buy redraws the cart now and then, and for a moment there are no lines on the page.
  // Keep the last items for a few seconds so the warning (and the toolbar "!") doesn't flicker off.
  let lastCartItems = null;
  function linkedCartCheck(page) {
    if (!store.cartLines || page !== 'cart') return null;
    let items = linkedCartItems();
    if (items.length) lastCartItems = { at: Date.now(), href: location.href, items };
    else if (lastCartItems && lastCartItems.href === location.href && Date.now() - lastCartItems.at < 8000) items = lastCartItems.items;
    if (!items.length) return null;
    const key = 'pointsHelperCats_' + store.key;
    const cats = readJSON(key, {});
    // Items saved before 0.2.10 have no seller yet: read those pages again.
    const isRead = i => i.id in cats && (!store.seller || 's' in cats[i.id]);
    const missing = items.filter(i => !isRead(i));
    if (missing.length) {
      (async () => {
        await inBatches(missing, i => fetchProductPage(i, key), 2);
        refresh(true);
      })();
    }
    const known = items.filter(isRead);
    return {
      total: items.length,
      checking: missing.length,
      unknown: known.filter(i => !cats[i.id].c && !labelForPage(cats[i.id], i)).length,
      excluded: known
        .filter(i => labelForPage(cats[i.id], i))
        .map(i => ({ id: i.id, title: i.title.slice(0, 60), label: labelForPage(cats[i.id], i) }))
    };
  }

  // "LEGO Friends Cat Birthday Party & Tree House Building Toy - ..." -> "LEGO Friends Cat Birthday Party & Tree…"
  function shortTitle(t, max = 42) {
    t = (t || '').replace(/\s+/g, ' ').trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max + 1);
    const at = cut.lastIndexOf(' ');
    return (at > 20 ? cut.slice(0, at) : t.slice(0, max)).replace(/[\s,;:–—&-]+$/, '') + '…';
  }

  // Which cart items won't earn, grouped by category, and what that means for the rest.
  // preCart: Amazon items added before activating, which don't earn either, so they aren't "the other items".
  function cartCheckNote(cc, preCart = []) {
    const notEarning = new Set([...cc.excluded.map(i => i.id), ...preCart.map(i => i.asin)]);
    const others = cc.total - notEarning.size - (cc.unknown || 0);
    const groups = new Map();
    for (const i of cc.excluded) {
      if (!groups.has(i.label)) groups.set(i.label, []);
      groups.get(i.label).push(i.title.replace(/\s*quantity\s*\d+\s*$/i, ''));
    }
    return el('div', { class: 'warn bad' },
      el('div', { class: 'items' }, [...groups].map(([label, names]) =>
        el('div', { class: 'group' },
          el('div', { class: 'item' },
            el('span', { class: 'name' }, label),
            el('span', { class: 'cat' }, names.length + ' item' + (names.length === 1 ? '' : 's'))
          ),
          el('div', { class: 'names', title: names.join('\n') },
            names.slice(0, 3).map(t => shortTitle(t, 30)).join(' · ') +
            (names.length > 3 ? ' · +' + (names.length - 3) + ' more' : ''))
        )
      )),
      el('div', { class: 'more' }, others > 0
        ? (others === 1 ? 'The other item earns as usual.' : 'The other ' + others + ' items earn as usual.')
        : 'Nothing in this cart earns Aeroplan points.')
    );
  }

  // Keep looking for up to 30 seconds, since parts of the confirmation page load late (POI-49:
  // Amazon's number sometimes shows up after 9 seconds). The order is saved first, so it's never lost.
  async function logOrder(status, adblock) {
    const url = location.href; // the store may tidy the address while we wait
    const send = orderNumber => chrome.runtime.sendMessage({
      type: 'order', storeKey: store.key, orderNumber, url,
      state: status.state, activatedAt: status.activatedAt, adblock
    });
    let orderNumber = orderNumberOnPage();
    // Saved straight away, so leaving the page early never loses the order.
    await send(orderNumber);
    for (let i = 0; !orderNumber && i < 20; i++) {
      await new Promise(r => setTimeout(r, 1500));
      orderNumber = orderNumberOnPage();
    }
    // Same address: the background fills the number into the order just saved.
    if (orderNumber) await send(orderNumber).catch(() => {});
    return orderNumber;
  }

  function ago(ts) {
    if (!ts) return '';
    const min = Math.round((Date.now() - ts) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min + ' min ago';
    const h = Math.floor(min / 60);
    if (h < 48) return h + ' h ago';
    return Math.floor(h / 24) + ' days ago';
  }

  // ---- UI --------------------------------------------------------------------

  const CSS = `
    :host { all: initial; }
    /* Top right, below the store's header (which holds its cart button). Same look as the popup. */
    .wrap { position: fixed; right: 16px; top: 120px; --top: 120px; z-index: 2147483647;
      display: flex; flex-direction: column; align-items: flex-end;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; }
    .pill { order: -1; display: flex; align-items: center; gap: 8px; padding: 7px 10px 7px 12px; border-radius: 999px;
      background: #fff; border: 1px solid #e3e5e8; box-shadow: 0 4px 14px rgba(0,0,0,.12);
      font-weight: 500; cursor: grab; user-select: none; touch-action: none; }
    .pill.alert { border-color: var(--c); }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--c); flex: none; box-shadow: 0 0 0 3px var(--ring); }
    .hide { margin-left: 2px; padding: 0 2px; color: #9aa0a6; font-size: 15px; line-height: 1; cursor: pointer; font-weight: 400; }
    .hide:hover { color: #111; }
    .panel { width: 300px; background: #fff; border-radius: 14px; border: 1px solid #eceef0; box-shadow: 0 10px 30px rgba(0,0,0,.16);
      padding: 14px; margin-top: 8px; max-height: calc(100vh - var(--top) - 70px); overflow-y: auto; box-sizing: border-box; }
    .top { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #6b7280; }
    .top .where { flex: 1; }
    .top { cursor: grab; touch-action: none; }
    .top .x { cursor: pointer; }
    .chip { font-size: 11px; padding: 3px 8px; border-radius: 999px; background: var(--chip-bg); color: var(--chip-fg); }
    .beta { margin-left: 6px; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 999px;
      background: #EEEDFE; color: #3C3489; vertical-align: 1px; }
    .x { border: 0; background: none; font-size: 18px; line-height: 1; cursor: pointer; color: #9aa0a6; padding: 0 2px; }
    .x:hover { color: #111; }
    .hero { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
    .badge { width: 36px; height: 36px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center;
      font-size: 17px; font-weight: 600; background: var(--chip-bg); color: var(--chip-fg); }
    .headline { font-size: 16px; font-weight: 600; }
    .sub { font-size: 12px; color: #6b7280; }
    .ok, .warn, .note, .checking { margin-top: 10px; padding: 9px 10px; border-radius: 8px; font-size: 12px; }
    .ok { background: #E1F5EE; color: #085041; }
    .checking { background: #F1EFE8; color: #444441; display: flex; align-items: center; gap: 8px; }
    .spin { width: 12px; height: 12px; flex: none; border-radius: 50%; border: 2px solid #C9C6BC; border-top-color: #0F6E56; animation: ph-spin .8s linear infinite; }
    @keyframes ph-spin { to { transform: rotate(360deg); } }
    .warn { background: #FAEEDA; color: #633806; }
    .warn.bad { background: #FCEBEB; color: #791F1F; }
    .small { margin-top: 10px; font-size: 11px; color: #6b7280; }
    .addr { border: 0; background: none; padding: 0; color: #0F6E56; cursor: copy;
      font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
    .addr:hover { text-decoration: underline; }
    .items { display: flex; flex-direction: column; gap: 6px; }
    .item { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
    .item .name { font-weight: 500; }
    .item .cat { flex: none; font-size: 11px; opacity: .8; }
    .more { margin-top: 8px; font-size: 11px; opacity: .85; }
    .names { margin-top: 2px; font-size: 11px; opacity: .85; }
    details { margin-top: 10px; border-radius: 8px; background: #f6f7f8; padding: 8px 10px; font-size: 12px; color: #444; }
    summary { cursor: pointer; color: #6b7280; }
    ul { margin: 6px 0 0; padding-left: 16px; }
    li { margin: 3px 0; }
    li.key { font-weight: 600; color: #111; }
    ul.keyrules { margin: 10px 0 0; padding: 8px 10px 8px 26px; border-radius: 8px; background: #FAEEDA; font-size: 12px; }
    ul.keyrules li.key { color: #633806; }
    .btn { display: block; margin-top: 12px; width: 100%; padding: 9px; border-radius: 8px; border: 1px solid #d9dce0;
      background: #fff; color: #111; font: inherit; font-weight: 500; cursor: pointer; }
    .btn:hover { background: #f6f7f8; }
    .btn.primary { background: #0F6E56; border-color: #0F6E56; color: #fff; }
    .btn.primary:hover { background: #0b5a46; }
    a { color: inherit; }
    .review { position: relative; margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: #E1F5EE; border: 1px solid #c6eadb;
      font-size: 12px; color: #085041; }
    .review b { display: block; font-weight: 600; margin-bottom: 2px; padding-right: 18px; } /* room for the × */
    .review .row { display: flex; align-items: center; gap: 12px; margin-top: 8px; }
    .review a { padding: 6px 10px; border-radius: 8px; background: #0F6E56; color: #fff; text-decoration: none; font-weight: 500; }
    .review a:hover { background: #0b5a46; }
    .review button { border: 0; background: none; padding: 0; color: #085041; font: inherit; font-size: 11px; cursor: pointer; }
    .review button:hover { text-decoration: underline; }
    .review .close { position: absolute; top: 6px; right: 8px; font-size: 16px; line-height: 1; color: #5c8f80; }
    .review .close:hover { color: #085041; text-decoration: none; }
  `;

  const LABEL = {
    active: ['#0F6E56', 'Aeroplan tracking active'],
    replaced: ['#A32D2D', 'Tracking replaced — activate again'],
    expired: ['#854F0B', 'Activation expired'],
    none: ['#6b7280', 'Not activated for Aeroplan']
  };
  // Card look per state, matching the popup.
  const LOOK = {
    active: { bg: '#E1F5EE', fg: '#085041', chip: 'Active', badge: '✓', head: 'You’re earning points' },
    replaced: { bg: '#FCEBEB', fg: '#791F1F', chip: 'Replaced', badge: '!', head: 'Tracking was replaced' },
    expired: { bg: '#FAEEDA', fg: '#633806', chip: 'Expired', badge: '!', head: 'Activation expired' },
    none: { bg: '#F1EFE8', fg: '#444441', chip: 'Off', badge: '–', head: 'Not activated yet' }
  };
  const RING = { '#0F6E56': '#E1F5EE', '#A32D2D': '#FCEBEB', '#c62828': '#FCEBEB', '#854F0B': '#FAEEDA', '#b26a00': '#FAEEDA', '#6b7280': '#F1EFE8' };

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'class') n.className = v;
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null) n.append(kid);
    return n;
  }

  function ensureHost() {
    if (host && document.documentElement.contains(host)) return;
    host = document.createElement('points-helper');
    root = host.attachShadow({ mode: 'closed' });
    document.documentElement.appendChild(host);
  }

  function removeHost() {
    if (host) host.remove();
    host = null;
    root = null;
  }

  // POI-73: the same review note as the popup, with the same rules: it shows once you qualify
  // (3 tracked orders, 14 days with one, or points marked arrived in the popup) and keeps showing
  // until you click "Leave a review" or close it with ×, here or in the popup.
  const REVIEW_URL = 'https://chromewebstore.google.com/detail/ekngfhnjmlapahlimppmandopdncagbg/reviews';
  const REVIEW_AFTER_DAYS = 14;
  async function checkReview() {
    try {
      const { review, installedAt } = await chrome.storage.local.get(['review', 'installedAt']);
      const r = review || {};
      let show = false;
      if (!r.answer) {
        const orders = (await chrome.runtime.sendMessage({ type: 'orders' })) || [];
        const tracked = orders.filter(o => o.state === 'active').length;
        const days = installedAt ? (Date.now() - installedAt) / 86400000 : 0;
        show = !!(r.eligible || tracked >= 3 || (tracked >= 1 && days >= REVIEW_AFTER_DAYS));
      }
      const was = reviewAsk;
      reviewAsk = show ? 'show' : 'done';
      if (was !== reviewAsk) refresh(true);
    } catch (e) { reviewAsk = 'done'; }
  }
  function reviewNote() {
    if (reviewAsk !== 'show') return null;
    const close = answer => {
      chrome.storage.local.set({ review: { eligible: true, answer, at: Date.now() } });
      reviewAsk = 'done';
      refresh(true);
    };
    return el('div', { class: 'review' },
      el('button', { class: 'close', title: 'Close', 'aria-label': 'Close', onclick: () => close('closed') }, '×'),
      el('b', {}, 'Enjoying Points Helper?'),
      'A short review on the Chrome Web Store helps other Aeroplan members find it.',
      el('div', { class: 'row' },
        el('a', { href: REVIEW_URL, target: '_blank', rel: 'noopener', onclick: () => close('reviewed') }, 'Leave a review')));
  }

  function activate() {
    chrome.runtime.sendMessage({ type: 'activate', storeKey: store.key, returnTo: location.href });
  }

  function render(status, ctx) {
    if (dragging) return;
    ensureHost();
    // Amazon can't confirm tracking (no cookie to read), so there "active" only means activated.
    const sure = confirmsTracking(store);
    // POI-48: after 2 hours, amber everywhere (pill, card, toolbar), not just a note in the card.
    // The pill never says "Tracking active" for an old activation, even next to another problem.
    const isOld = isStale(status);
    const onWord = isOld ? 'Activate again' : sure ? 'Tracking active' : 'Activated';
    const [color, stateLabel] = isOld ? ['#854F0B', 'Aeroplan: activate again before you buy'] : LABEL[status.state];
    const label = status.state === 'active' && !sure && !isOld ? 'Activated for Aeroplan' : stateLabel;
    const wrap = el('div', { class: 'wrap', style: '--c:' + color });

    const warnings = [];
    // An item that cancels the points on the whole order (LEGO Insiders/VIP rewards and perks).
    if (ctx.orderRisk.length) {
      const names = ctx.orderRisk;
      warnings.push(['bad', el('div', { class: 'warn bad' },
        el('div', { class: 'items' }, el('div', { class: 'group' },
          el('div', { class: 'item' },
            el('span', { class: 'name' }, store.orderRisk.label),
            el('span', { class: 'cat' }, names.length + ' item' + (names.length === 1 ? '' : 's'))
          ),
          el('div', { class: 'names', title: names.join('\n') }, names.slice(0, 3).map(t => shortTitle(t, 30)).join(' · '))
        )),
        el('div', { class: 'more' }, store.orderRisk.message)
      )]);
    }
    // POI-46: the eStore says declining the store's cookies means no points.
    if (ctx.consent === 'declined') {
      warnings.push(['bad', 'You turned off ' + store.name + '’s advertising cookies, so the sale can’t be reported to the eStore and won’t earn points. ' +
        'Turn them back on in the store’s cookie settings, then activate again.' +
        (ctx.gpc ? ' Your browser’s Global Privacy Control may have turned them off for you.' : '')]);
    } else if (ctx.consent === 'pending') {
      warnings.push(['', 'Accept ' + store.name + '’s cookie banner so the sale can be reported to the eStore. Declining its cookies stops the points.']);
    }
    if (status.state === 'replaced') {
      warnings.push(['bad', 'Another site or extension replaced the Aeroplan tracking. Activate again before you buy.']);
    }
    if (status.state === 'expired') {
      warnings.push(['bad', 'Your activation is older than 24 hours. Activate again, then add items to the cart.']);
    }
    if (status.linkBlocked) {
      warnings.push(['bad', 'Your last Activate didn’t reach ' + store.name + '. If you clicked “Shop and earn”, an ad blocker probably blocked the eStore link. Turn it off (don’t click “Proceed”), then activate again.']);
    }
    if (status.scriptBlocked) {
      warnings.push(['bad', 'Something on this page, likely an ad blocker, blocked ' + store.name + '’s tracking. Turn it off for this site, then activate again.']);
    } else if (status.adblockCookie || ctx.adblockBait) {
      warnings.push(['', 'An ad blocker looks active. Turn it off on ' + store.host + ' before you check out, or the sale may not be reported.']);
    }
    if (ctx.excluded) {
      warnings.push(['', ctx.excluded]);
    }
    for (const note of ctx.stay.notes) warnings.push(['', note]);
    // A store-wide rule worth seeing before paying (Apple's lifetime limits per model).
    if (store.cartNote && (ctx.page === 'cart' || ctx.page === 'checkout')) {
      warnings.push(['', store.cartNote]);
    }
    // A note the checkout's address calls for (Best Buy: store pickup doesn't earn, POI-83).
    if (ctx.page === 'checkout' || ctx.page === 'confirm') {
      const url = location.pathname + location.search + location.hash;
      const hit = (store.routeNotes || []).find(([re]) => re.test(url));
      if (hit) warnings.push(['', hit[1]]);
    }
    if (ctx.preCart.length) {
      // Same compact layout as the category box: a count, a few short names, then what to do.
      const n = ctx.preCart.length;
      const names = ctx.preCart.map(i => i.title);
      warnings.push(['bad', el('div', { class: 'warn bad' },
        el('div', { class: 'items' }, el('div', { class: 'group' },
          el('div', { class: 'item' },
            el('span', { class: 'name' }, 'Added before you activated'),
            el('span', { class: 'cat' }, n + ' item' + (n === 1 ? '' : 's'))
          ),
          el('div', { class: 'names', title: names.join('\n') },
            names.slice(0, 3).map(t => shortTitle(t, 30)).join(' · ') + (n > 3 ? ' · +' + (n - 3) + ' more' : ''))
        )),
        el('div', { class: 'more' }, (n === 1 ? 'It won’t earn. Remove it from the cart and add it again.'
          : 'They won’t earn. Remove them from the cart and add them again.'))
      )]);
    }
    // A reminder, not a problem: shown as a quiet line, not a coloured note.
    const reminder = !ctx.preCart.length && store.key === 'amazon' && ctx.page === 'cart' &&
      status.state === 'active' && cartItemsIn(document).length
      ? 'Only items added after you activated (' + ago(status.activatedAt) + ') earn points.' : null;
    const cc = ctx.cartCheck;
    if (cc && cc.excluded.length) {
      warnings.push(['bad', cartCheckNote(cc, ctx.preCart)]);
    }

    const close = el('button', { class: 'x', title: 'Close', onclick: e => {
      e.stopPropagation();
      sessionStorage.setItem(PROMPT_CLOSED_KEY, '1');
      expanded = false;
      greeting = false;
      sessionStorage.removeItem(GREET_OPEN_KEY);
      sessionStorage.removeItem(ACT_OPEN_KEY);
      // Don't pop open again for the same problem.
      if (ctx.problemKey) sessionStorage.setItem(PROBLEM_KEY, ctx.problemKey);
      refresh(true);
    } }, '×');

    const active = status.state === 'active';
    const stale = isStale(status);
    if (expanded) {
      let look = LOOK[status.state] || LOOK.none;
      if (active && !sure) look = { ...look, chip: 'Activated', head: 'Activated for Aeroplan' };
      if (stale) look = { bg: '#FAEEDA', fg: '#633806', chip: 'Check', badge: '!', head: 'Probably still earning' };
      let sub = status.state === 'replaced' ? 'Activate again before you buy.'
        : status.activatedAt && status.state !== 'none' ? 'Activated ' + ago(status.activatedAt)
        : 'Earn Aeroplan points on eligible items';
      // Tracking is fine but the item or cart won't earn: lead with that, not "You're earning points".
      if (active) {
        const onNote = (sure ? 'Tracking is on · activated ' : 'Activated ') + ago(status.activatedAt);
        const bad = { bg: '#FCEBEB', fg: '#791F1F', badge: '!' };
        const warn = { bg: '#FAEEDA', fg: '#633806', badge: '!' };
        if (ctx.consent === 'declined') {
          look = { ...bad, head: 'Cookies declined: no points' };
          // Not "Tracking is on": with the cookies off, the sale can't be reported.
          sub = 'Activated ' + ago(status.activatedAt);
        } else if (ctx.consent === 'pending') {
          // The store waits for your cookie answer before it tracks: not earning yet.
          look = { ...warn, head: 'Accept cookies to earn' };
          sub = 'Activated ' + ago(status.activatedAt);
        } else if (ctx.preCart.length) {
          look = { ...bad, head: 'Some cart items won’t earn' };
          sub = onNote;
        } else if (cc && cc.excluded.length) {
          look = { ...bad, head: cc.excluded.length === cc.total ? 'Nothing in your cart earns'
            : cc.excluded.length + ' of ' + cc.total + ' cart items won’t earn' };
          sub = onNote;
        } else if (ctx.excluded) {
          look = { ...warn, head: ctx.excludedHead || 'This item won’t earn' };
          sub = onNote;
        }
      }
      // An ad blocker stopped the eStore link or the store's tracking: never a green headline
      // over that red warning, even when an earlier activation still counts.
      if (status.linkBlocked || status.scriptBlocked) {
        look = { bg: '#FCEBEB', fg: '#791F1F', badge: '!', head: 'Turn off your ad blocker' };
      }
      // Cookie rules stay in view only where Points Helper can't read the store's cookie choice
      // (ctx.consent null). Where it can, the card already says it: a warning when not accepted,
      // nothing when accepted. Then they move into "What counts". The ad blocker rule shows only
      // before activating: once activated, a blocked link or script gets its own red warning, and
      // a reminder under a green card reads as if one was found (0.2.0).
      const blocked = status.linkBlocked || status.scriptBlocked;
      const isKeyRule = r => (/ad blocker/i.test(r) && !active && !blocked) || (/cookie/i.test(r) && ctx.consent == null);
      const keyRules = store.rules.filter(isKeyRule);
      const otherRules = store.rules.filter(r => !isKeyRule(r));
      wrap.append(el('div', { class: 'panel', style: '--chip-bg:' + look.bg + ';--chip-fg:' + look.fg },
        // The card's top row is a drag handle too: on pages with no pill (home, search) it's the only one.
        el('div', { class: 'top', onpointerdown: e => { if (!e.target.closest('.x')) startDrag(e, wrap); } },
          el('span', { class: 'where' }, store.site || store.host[0].toUpperCase() + store.host.slice(1),
            store.beta ? el('span', { class: 'beta', title: 'No one has confirmed an order here yet' }, 'Beta') : null),
          close
        ),
        el('div', { class: 'hero' },
          el('div', { class: 'badge' }, look.badge),
          el('div', {}, el('div', { class: 'headline' }, look.head), el('div', { class: 'sub' }, sub))
        ),
        active && !warnings.length && !(cc && cc.total) && !ctx.orderLogged
          ? (stale
            ? el('div', { class: 'warn' }, 'Activated ' + ago(status.activatedAt) + '. Activate again before you buy, to be safe.')
            : status.scriptChecking
              ? el('div', { class: 'checking' }, el('span', { class: 'spin' }), 'Checking that ' + store.name + ' saved your click…')
              : el('div', { class: 'ok' }, 'You’re set. Finish buying in this session.'))
          : null,
        // Only when nothing is wrong: if an item won't earn, that's what matters, not whether tracking is confirmed.
        active && !sure && !warnings.length ? el('div', { class: 'small' }, unconfirmedNote(store)) : null,
        warnings.map(([cls, text]) => text instanceof Element ? text : el('div', { class: 'warn ' + cls }, text)),
        // Cookies and ad blockers are what you can fix yourself, so those rules are always shown,
        // not folded into "What counts" (0.1.9).
        keyRules.length ? el('ul', { class: 'keyrules' }, keyRules.map(r => el('li', { class: 'key' }, r))) : null,
        // Category lists change (e.g. Black Friday), so always point to the eStore's current list:
        // an item marked as earning may have been dropped since this version was made.
        el('div', { class: 'small' }, 'The eStore updates its eligible categories and rates from time to time. ',
          el('a', { href: store.estoreUrl, target: '_blank', rel: 'noopener' }, 'See the current list')),
        reminder ? el('div', { class: 'small' }, reminder) : null,
        cc && cc.checking
          ? el('div', { class: 'small' }, 'Checking the categories of ' + cc.checking + ' cart item' + (cc.checking > 1 ? 's' : '') + '…')
          : null,
        cc && cc.unknown && !cc.checking
          ? el('div', { class: 'warn' }, cc.unknown + ' cart item' + (cc.unknown === 1 ? '' : 's') +
            ' couldn’t be matched to a product category, so ' + (cc.unknown === 1 ? 'it wasn’t' : 'they weren’t') + ' checked.')
          : null,
        cc && cc.total && !cc.checking && !cc.excluded.length && cc.total > cc.unknown
          ? el('div', { class: 'ok' }, cc.unknown
            ? 'The other ' + (cc.total - cc.unknown) + ' cart item' + (cc.total - cc.unknown > 1 ? 's are' : ' is') + ' in categories that earn.'
            : 'All ' + cc.total + ' cart item' + (cc.total > 1 ? 's are' : ' is') + ' in categories that earn.')
          : null,
        ctx.orderLogged ? el('div', { class: 'ok' },
          ctx.orderLogged.pending ? 'Order saved to your log. Looking for the order number…'
          : ctx.orderLogged.num ? 'Order ' + ctx.orderLogged.num + ' saved to your log.'
          : 'Order saved to your log. ' + (store.noNumberHint || 'Add the order number from your order email.')) : null,
        // POI-37: one real order confirms a beta store. Ask most clearly right after ordering.
        store.beta ? el('div', { class: 'small' },
          ctx.orderLogged
            ? 'You can help confirm ' + store.name + ': once the points show up (or show as processing on the eStore), email how it went to '
            : 'Beta: no one has confirmed an order at ' + store.name + ' yet. Ordered here? Email how it went to ',
          // The address, copied on click: not everyone has an email app, so a mailto link can open nothing.
          el('button', { class: 'addr', title: 'Copy address', onclick: e => {
            const b = e.currentTarget;
            navigator.clipboard.writeText(FEEDBACK_EMAIL).catch(() => {});
            b.textContent = 'Copied';
            setTimeout(() => { b.textContent = FEEDBACK_EMAIL; }, 1200);
          } }, FEEDBACK_EMAIL),
          '.') : null,
        // POI-44: the card is redrawn every few seconds on the cart page; keep this open if you opened it.
        otherRules.length ? el('details', { ...(rulesOpen ? { open: '' } : {}), ontoggle: e => { rulesOpen = e.currentTarget.open; } },
          el('summary', {}, 'What counts'),
          el('ul', {}, otherRules.map(r => el('li', {}, r)))
        ) : null,
        el('button', { class: 'btn' + (active && !stale ? '' : ' primary'), onclick: activate },
          active ? 'Activate again' : 'Activate on the eStore'),
        active ? null : el('div', { class: 'small' }, 'Opens the eStore page for ' + store.name +
          '. Click “Shop and earn” there and you’ll come back here.'),
        reviewNote()
      ));
    }

    if (ctx.page) {
      // Say the important thing on the pill itself; details stay one click away.
      let text = label;
      let pillColor = color;
      if (ctx.orderRisk.length) {
        text = (active ? onWord : label) + ' · ' + store.orderRisk.pill;
        pillColor = '#c62828';
      } else if (ctx.consent === 'declined') {
        text = (active ? onWord : label) + ' · Cookies declined: no points';
        pillColor = '#c62828';
      } else if (ctx.preCart.length) {
        const n = ctx.preCart.length;
        text = onWord + ' · ' + n + ' cart item' + (n === 1 ? '' : 's') + ' won’t earn';
        pillColor = '#c62828';
      } else if (cc && cc.excluded.length) {
        const n = cc.excluded.length;
        text = (active ? onWord : label) + ' · ' +
          (n === cc.total ? 'Nothing in your cart earns' : n + ' of ' + cc.total + ' cart items won’t earn');
        pillColor = '#c62828';
      } else if (cc && cc.unknown && !cc.checking) {
        text = (active ? onWord : label) + ' · ' + cc.unknown + ' cart item' + (cc.unknown === 1 ? '' : 's') + ' not checked';
        pillColor = '#b26a00';
      } else if (ctx.excluded) {
        text = (active ? onWord : label) + ' · ' + (ctx.excludedHead || 'This item won’t earn');
        pillColor = '#b26a00';
      } else if (warnings.length && active) {
        text = label + ' · ' + warnings.length + ' note' + (warnings.length > 1 ? 's' : '');
      }
      const pill = el('div', {
        class: 'pill' + (pillColor !== LABEL.active[0] ? ' alert' : ''),
        style: '--c:' + pillColor + ';--ring:' + (RING[pillColor] || '#F1EFE8'),
        title: (ctx.excluded ? ctx.excluded + '\n' : '') + 'Click for details · drag to move · double-click to reset',
        onpointerdown: e => startDrag(e, wrap),
        ondblclick: () => {
          pillPos = null;
          chrome.storage.local.remove('pillPos');
          placeWrap();
        },
        onclick: () => {
          if (justDragged) return;
          if (expanded && ctx.problemKey) sessionStorage.setItem(PROBLEM_KEY, ctx.problemKey);
          expanded = !expanded;
          if (!expanded) sessionStorage.setItem(PROMPT_CLOSED_KEY, '1');
          sessionStorage.removeItem(ACT_OPEN_KEY); // you opened or closed it yourself, so it stays the way you left it
          if (!expanded) { greeting = false; sessionStorage.removeItem(GREET_OPEN_KEY); }
          refresh(true);
        }
      },
        el('span', { class: 'dot' }),
        el('span', {}, text),
        el('span', {
          class: 'hide',
          title: 'Hide until something changes (the toolbar icon still shows the status)',
          onpointerdown: e => e.stopPropagation(),
          onclick: e => {
            e.stopPropagation();
            sessionStorage.setItem(HIDE_KEY, ctx.hideSig);
            sessionStorage.setItem(PROMPT_CLOSED_KEY, '1');
            sessionStorage.removeItem(GREET_OPEN_KEY);
            greeting = false;
            expanded = false;
            removeHost();
          }
        }, '×')
      );
      wrap.append(pill);
    }

    root.replaceChildren(el('style', {}, CSS), wrap);
    placeWrap();
  }

  // ---- main loop -------------------------------------------------------------

  // After the extension is reloaded or auto-updated, this copy of the script keeps running in open
  // tabs but can't reach the extension any more ("Extension context invalidated"). Stop it quietly:
  // clear the timers and remove the card; the page's next load gets the new version.
  const timers = [];
  let shutDown = false;

  // POI-84: the store's consent script can still be writing its cookie while a new page loads
  // (Old Navy's thank-you page flashed "Accept cookies to earn" before turning green). Each page
  // starts with no cookie verdict; "ok" shows at once, a "not accepted" reading only after it
  // holds for about a second (two reads by the 1 s check below).
  const consentGateRead = consentGate();
  const readConsent = () => consentGateRead(consentState(store.key, document.cookie), Date.now());
  function stale() {
    if (shutDown) return true;
    if (chrome.runtime && chrome.runtime.id) return false;
    shutDown = true;
    timers.forEach(clearInterval);
    if (host) host.remove();
    return true;
  }

  // After an eStore click, how long the store's own tracking script gets to leave its cookie.
  const SCRIPT_GRACE = 10 * 1000;
  let scriptTimer = null;
  // Whether the store's tracking script (Awin, Impact, H&M's own) saved the eStore click. Read from
  // document.cookie: Edge's chrome.cookies misses the non-Secure cookies these scripts set (2026-12-13).
  // Any such cookie counts, even from an earlier click (Best Buy keeps the first irclickid for 7 days):
  // a missed warning is better than a false one.
  function scriptCookieCheck(status) {
    const sc = store.scriptCookie;
    if (!sc || status.state !== 'active' || !status.activatedAt) return null;
    const age = Date.now() - status.activatedAt;
    const jar = {};
    for (const part of document.cookie.split('; ')) {
      const i = part.indexOf('=');
      if (i > 0) jar[part.slice(0, i)] = part.slice(i + 1);
    }
    const vals = sc.names.filter(n => n in jar).map(n => decodeScriptCookie(jar[n]));
    // Awin and Decathlon rewrite the cookie on every click, so an old click doesn't hide a blocker.
    const want = sc.ours || (sc.fresh && status.scriptRef);
    const saved = vals.length > 0 && (!want || vals.some(v => v.includes(want)));
    if (saved) return { blocked: false };
    // Not there yet: the card says "Checking…" and looks again every second until the grace is over
    // (0.2.0: don't say "You're set" before we know).
    if (age <= SCRIPT_GRACE) {
      if (!scriptTimer) scriptTimer = setTimeout(() => { scriptTimer = null; refresh(true); }, 1000);
      return { blocked: false, checking: true };
    }
    return { blocked: true };
  }

  // H&M's affiliateCookie is base64 JSON ({"ranEAID":"wdmEtJMuL1w",…}) between "##" marks (checked 2026-12-13).
  function decodeScriptCookie(v) {
    try { v = decodeURIComponent(v); } catch (e) { /* keep as is */ }
    if (v.startsWith('##')) {
      try { v = atob(v.replace(/^##|##$/g, '')); } catch (e) { /* not base64 */ }
    }
    return v;
  }

  function refresh(force) {
    if (stale()) return Promise.resolve();
    return refreshPage(force).catch(e => { if (!stale()) throw e; });
  }

  async function refreshPage(force) {
    if (!force && location.href === lastHref) return;
    lastHref = location.href;

    // Order details page: fill in the number of an order logged without one (Uniqlo).
    const detail = store.orderDetail && (location.pathname + location.search).match(store.orderDetail);
    if (detail) {
      chrome.runtime.sendMessage({ type: 'orderNumber', storeKey: store.key, orderNumber: detail[1] }).catch(() => {});
    }

    const page = pageType(store, location.pathname, location.search, location.hash);
    if (page !== 'confirm') confirmKey = null;

    let status;
    try {
      status = await chrome.runtime.sendMessage({ type: 'status', storeKey: store.key });
    } catch (e) {
      return; // extension was reloaded; this page's script is stale
    }
    if (!status) return;
    // The store's tracking script must save the click; checked here, not in the background.
    const sb = scriptCookieCheck(status);
    if (sb) {
      status = { ...status, scriptBlocked: sb.blocked, scriptChecking: !!sb.checking };
      if (!sb.checking) chrome.runtime.sendMessage({ type: 'scriptBlocked', storeKey: store.key, activatedAt: status.activatedAt, blocked: sb.blocked }).catch(() => {});
    }

    // The card stays open on every page of the store, activated or not, until you
    // close it (× or the pill). Closing it lasts for this tab; a new tab opens it again.
    const promptOpen = !sessionStorage.getItem(PROMPT_CLOSED_KEY);
    // Just came back from the eStore: open the card once for this activation, so you see
    // that you're activated even on pages with no pill (home, search).
    if (status.state === 'active' && status.activatedAt && Date.now() - status.activatedAt < 2 * 60 * 1000 &&
        sessionStorage.getItem(ACT_SHOWN_KEY) !== String(status.activatedAt)) {
      sessionStorage.setItem(ACT_SHOWN_KEY, String(status.activatedAt));
      sessionStorage.setItem(ACT_OPEN_KEY, JSON.stringify({ at: status.activatedAt, path: location.pathname }));
    }
    // The extension then sends you back to the page you started from: open it there too.
    if (status.returnedAt && Date.now() - status.returnedAt < 30 * 1000 &&
        location.pathname === status.returnedPath &&
        sessionStorage.getItem(ACT_RETURN_KEY) !== String(status.returnedAt)) {
      sessionStorage.setItem(ACT_RETURN_KEY, String(status.returnedAt));
      sessionStorage.setItem(ACT_OPEN_KEY, JSON.stringify({ path: location.pathname }));
    }
    // A card that opened by itself (greeting or activation) stays open only on that page,
    // and closes as soon as you go to another one.
    // Compares the path, not the full URL, since stores tidy their query strings after loading.
    const actOpen = readJSON(ACT_OPEN_KEY, null);
    if (actOpen) {
      if (location.pathname === actOpen.path) {
        expanded = true;
      } else {
        sessionStorage.removeItem(ACT_OPEN_KEY);
        if (!greeting) expanded = false;
      }
    }
    if (promptOpen) expanded = true;

    // Other pages (home, search) only show the card while it's open.
    if (!page && !expanded) {
      reportIssue(null);
      removeHost();
      return;
    }

    const ctx = {
      page,
      adblockBait: await detectAdblockBait(),
      excluded: page === 'product' ? excludedCategory() : null,
      stay: stayCheck(page),
      preCart: status.state === 'active' && (page === 'cart' || page === 'checkout')
        ? await itemsAddedBeforeActivation(status.activatedAt) : [],
      cartCheck: walmartCartCheck(page) || linkedCartCheck(page) || await amazonCartCheck(page),
      orderRisk: orderRiskItems(page),
      consent: readConsent(),
      gpc: gpcOn(document.cookie),
      orderLogged: null
    };

    // A hotel stay that won't earn reads like an item that won't earn, with its own words.
    if (ctx.stay.bad.length && !ctx.excluded) {
      ctx.excluded = ctx.stay.bad.join(' ');
      ctx.excludedHead = 'This booking won’t earn';
    }

    // Open the card by itself when cart items won't earn, unless you closed it for these same items.
    const cc = ctx.cartCheck;
    ctx.problemKey = ctx.orderRisk.length ? 'orderrisk:' + ctx.orderRisk.sort().join(',')
      : ctx.consent === 'declined' ? 'consent:declined'
      : ctx.preCart.length ? 'precart:' + ctx.preCart.map(i => i.asin).sort().join(',')
      : cc && cc.excluded.length ? 'walmartcart:' + cc.excluded.map(i => i.id).sort().join(',')
      : ctx.stay.bad.length ? 'stay:' + ctx.stay.bad.join('|')
      : null;
    if (ctx.problemKey && !expanded && sessionStorage.getItem(PROBLEM_KEY) !== ctx.problemKey) {
      expanded = true;
    }

    if (page === 'confirm') {
      const key = confirmKey || (confirmKey = location.href);
      if (!loggedOrders.has(key)) {
        loggedOrders.set(key, { pending: true });
        logOrder(status, status.adblockCookie || ctx.adblockBait).then(num => {
          loggedOrders.set(key, { num });
          refresh(true);
        });
      }
      ctx.orderLogged = loggedOrders.get(key);
      expanded = true;
    }

    // Hiding lasts for this kind of page only, so hiding it on products still shows it at cart and checkout.
    ctx.hideSig = status.state + '|' + (ctx.problemKey || '') + '|' + (page || '');
    const hidden = sessionStorage.getItem(HIDE_KEY);
    if (hidden !== null && hidden !== ctx.hideSig) sessionStorage.removeItem(HIDE_KEY);
    if (hidden === ctx.hideSig && page !== 'confirm') removeHost();
    else render(status, ctx);

    // Keep the toolbar badge in line with the page.
    if (ctx.orderRisk.length) {
      reportIssue('bad', store.orderRisk.pill.toLowerCase());
    } else if (ctx.consent === 'declined') {
      reportIssue('bad', 'its cookies are declined, so no points');
    } else if (ctx.preCart.length) {
      reportIssue('bad', ctx.preCart.length + ' cart item' + (ctx.preCart.length > 1 ? 's' : '') + ' won’t earn');
    } else if (cc && cc.excluded.length) {
      reportIssue('bad', cc.excluded.length === cc.total ? 'nothing in your cart earns'
        : cc.excluded.length + ' of ' + cc.total + ' cart items won’t earn');
    } else if (ctx.excluded) {
      reportIssue('warn', (ctx.excludedHead || 'This item won’t earn').toLowerCase());
    } else {
      reportIssue(null);
    }
  }

  // Sent on every refresh: the background forgets it when it restarts or the URL changes.
  let lastIssue = null;
  function reportIssue(level, message) {
    lastIssue = level ? { level, message } : null;
    if (stale()) return;
    chrome.runtime.sendMessage({ type: 'pageIssue', storeKey: store.key, level, message }).catch(() => {});
  }

  // The popup asks what this page found, and can bring the card back after it was hidden with ×.
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'pageState') {
      // shown: the card is open on the page, so the popup doesn't need to offer "Show details".
      sendResponse({ issue: lastIssue, hidden: !host, shown: !!host && expanded });
    } else if (msg.type === 'showOnPage') {
      sessionStorage.removeItem(HIDE_KEY);
      expanded = true;
      refresh(true);
      sendResponse({ ok: true });
    }
  });

  checkReview();
  // Store pages change without full reloads, so watch the URL.
  timers.push(setInterval(() => refresh(false), 1000));
  // Answering the store's cookie banner doesn't change the URL: re-check when the saved choice changes.
  // Read through the gate (POI-84), so a "not accepted" reading only counts once it holds.
  let lastConsent = readConsent();
  timers.push(setInterval(() => {
    const c = readConsent();
    if (c !== lastConsent) { lastConsent = c; refresh(true); }
  }, 1000));
  // Hotel pages change in place (points box, special rates, late-loading hotel name): re-check (POI-96).
  if (store.stayCheck) {
    let lastStay = '';
    timers.push(setInterval(() => {
      if (document.hidden) return;
      const st = stayCheck(pageType(store, location.pathname, location.search, location.hash));
      const sig = st.bad.join('|') + '#' + st.notes.join('|');
      if (sig !== lastStay) { lastStay = sig; refresh(true); }
    }, 1500));
  }
  // The seller line can load after the page, or change when you go from one product to the next (POI-99).
  if (store.seller) {
    let lastSeller = null;
    timers.push(setInterval(() => {
      if (document.hidden) return;
      const onProduct = pageType(store, location.pathname, location.search, location.hash) === 'product';
      const seller = onProduct ? outsideSeller(document.body) : null;
      if (seller !== lastSeller) { lastSeller = seller; refresh(true); }
    }, 1500));
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(true); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.track) refresh(true);
    // Answered or reset in the popup or another tab: check again.
    if (area === 'local' && changes.review) checkReview();
    // After Reset, this tab may prompt again.
    if (area === 'session' && changes.resetAt) {
      sessionStorage.removeItem(PROMPT_CLOSED_KEY);
      greetChecked = false;
      refresh(true);
    }
  });

  // The cart changes in place when you remove or add items; re-check it every few seconds.
  timers.push(setInterval(() => {
    if (!document.hidden && pageType(store, location.pathname, location.search, location.hash) === 'cart') refresh(true);
  }, 3000));

  // ---- A status line on each order in the store's order history (POI-33 Amazon, POI-39 Walmart) ----
  // Uses only the order log on this device: no extra requests, nothing sent anywhere.
  // Order cards appear after load (Amazon decrypts them in the browser; both load more on
  // "next page"), so watch for cards instead of reading the page once.
  const digits = s => (s || '').replace(/\D/g, '');
  const ORDER_PAGES = {
    amazon: {
      path: /^\/(gp\/css\/order-history|gp\/your-account\/order-history|your-orders\/orders)/,
      cards: '.js-order-card',
      number: card => {
        const e = card.querySelector('.yohtmlc-order-id'); // missing while the card is still encrypted
        const m = e && e.textContent.match(/\d{3}-\d{7}-\d{7}/);
        return m ? m[0] : null;
      },
      anchor: card => card.querySelector('.order-header'),
      fillsMissing: true // POI-65
    },
    // Walmart's class names are generated, so only its test ids are used. One order can have
    // several groups (one per delivery); the line goes on the first.
    walmart: {
      path: /^\/(en|fr)\/(orders|commandes)\/?$/,
      cards: '[data-testid^="orderGroup-"]',
      number: card => {
        const b = card.querySelector('[data-automation-id^="view-order-details-link-"]');
        return b ? b.getAttribute('data-automation-id').slice('view-order-details-link-'.length) : null;
      },
      anchor: card => card.firstElementChild,
      // At the top of the card: at the bottom it reads as if it belonged to the next card.
      top: true
    }
  };
  const ordersPage = ORDER_PAGES[store.key] || null;
  const ESTORE_ORDERS = 'https://aeroplan.rewardops.com/en-CA/order-history';
  const CLAIM_AFTER_DAYS = 14;
  const lineRoots = new WeakMap();
  let orderLog = null; // order number (digits only) → logged order
  let missingNumbers = []; // orders saved in the last day without a number (POI-65)
  let ordersObserver = null;
  let ordersTimer = null;

  async function loadOrderLog() {
    const list = (await chrome.runtime.sendMessage({ type: 'orders' }).catch(() => null)) || [];
    orderLog = new Map(list.filter(o => o.store === store.key && o.orderNumber).map(o => [digits(o.orderNumber), o]));
    missingNumbers = list.filter(o => o.store === store.key && !o.orderNumber && Date.now() - o.at < 24 * 60 * 60 * 1000);
  }

  // POI-65: Amazon's thank-you page doesn't always show the order number. On Your Orders, the top
  // order's number goes to the order saved without one, if both were placed the same day. Only the
  // top order is used, never a number already in the log, and nothing leaves the device.
  const sameDay = (text, at) => {
    const d = new Date(at);
    return ['en-CA', 'en-US', 'fr-CA'].some(loc =>
      text.includes(d.toLocaleDateString(loc, { month: 'long', day: 'numeric', year: 'numeric' })));
  };
  function fillMissingNumber() {
    if (!ordersPage || !ordersPage.fillsMissing || !missingNumbers.length || !orderLog) return;
    const card = document.querySelector(ordersPage.cards);
    const num = card && ordersPage.number(card);
    if (!num) return; // not loaded (or still encrypted) yet: the observer calls again
    if (orderLog.has(digits(num))) { missingNumbers = []; return; }
    const header = ordersPage.anchor(card);
    const text = ((header && header.innerText) || '').replace(/\s+/g, ' ');
    const o = missingNumbers.find(x => sameDay(text, x.at));
    missingNumbers = []; // one try per page load
    if (o) chrome.runtime.sendMessage({ type: 'orderNumber', storeKey: store.key, orderNumber: num, at: o.at }).catch(() => {});
  }

  // What we know about the order, in the same words as the popup: "Tracked" only where the store's
  // cookie could be read (Walmart), "Activated" where it can't (Amazon).
  function orderLine(o) {
    // Only you can say points arrived (Points Helper can't see your account), so say it's your mark.
    if (o.arrived) {
      return { text: 'You marked points arrived' + (o.arrived.points ? ' · ' + o.arrived.points.toLocaleString('en-CA') + ' pts' : ''), color: '#0F6E56', mark: '✓' };
    }
    const claim = o.state === 'active' && (Date.now() - o.at) / 86400000 >= CLAIM_AFTER_DAYS;
    if (o.state === 'active') {
      return { text: (confirmsTracking(store) ? 'Tracked' : 'Activated') + ' when ordered', color: '#0F6E56', mark: '●', claim };
    }
    if (o.state === 'replaced') return { text: 'Tracking was replaced before this order', color: '#A32D2D', mark: '●' };
    if (o.state === 'expired') return { text: 'Activation had expired when ordered', color: '#854F0B', mark: '●' };
    return { text: 'Not activated when ordered', color: '#6b7280', mark: '●' };
  }

  function annotateOrderCards() {
    if (stale()) { if (ordersObserver) ordersObserver.disconnect(); return; }
    if (!orderLog || !ordersPage) return;
    fillMissingNumber();
    const seen = new Set();
    for (const card of document.querySelectorAll(ordersPage.cards)) {
      const header = ordersPage.anchor(card);
      const num = digits(ordersPage.number(card));
      if (!header || !num) continue;
      let line = header.querySelector(':scope > points-helper-order');
      const o = seen.has(num) ? null : orderLog.get(num);
      seen.add(num);
      if (!o) { if (line) line.remove(); continue; } // not in the log (before install, other device), or a later group of the same order
      const info = orderLine(o);
      const sig = JSON.stringify(info);
      if (line && line.dataset.sig === sig) continue;
      if (!line) {
        line = document.createElement('points-helper-order');
        lineRoots.set(line, line.attachShadow({ mode: 'closed' }));
        if (ordersPage.top) header.prepend(line); else header.append(line);
      }
      line.dataset.sig = sig;
      const style = document.createElement('style');
      style.textContent = `
        :host { display: block; padding: 7px ${store.key === 'amazon' ? '18px 8px' : '16px 8px'};
          border-${ordersPage.top ? 'bottom' : 'top'}: 1px solid #d5d9d9;
          font-family: inherit; font-size: 12px; line-height: 1.4; color: #565959; }
        b { font-weight: 600; color: ${info.color}; }
        a { color: #854F0B; }
      `;
      const row = el('div', {},
        el('b', {}, info.mark + ' ' + info.text),
        ' · Points Helper',
        info.claim ? [' · ', el('a', { href: ESTORE_ORDERS, target: '_blank', rel: 'noopener',
          title: 'Orders usually show up as pending on the eStore within a few days. If it’s still missing, you can file a missing points claim 10 weeks after it shipped.' },
          'Not on your eStore orders yet?')] : null
      );
      lineRoots.get(line).replaceChildren(style, row);
    }
  }

  // Start or stop watching as you move to and from the order history (stores change pages without reloads).
  function watchOrdersPage() {
    if (!ordersPage || stale()) return;
    const on = ordersPage.path.test(location.pathname);
    if (on && !ordersObserver) {
      ordersObserver = new MutationObserver(() => {
        clearTimeout(ordersTimer);
        ordersTimer = setTimeout(annotateOrderCards, 300);
      });
      ordersObserver.observe(document.body, { childList: true, subtree: true });
      loadOrderLog().then(annotateOrderCards);
    } else if (!on && ordersObserver) {
      ordersObserver.disconnect();
      ordersObserver = null;
    }
  }
  watchOrdersPage();
  timers.push(setInterval(watchOrdersPage, 1000));
  // Marking "Points arrived" in the popup updates the lines straight away.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.orders && ordersObserver) loadOrderLog().then(annotateOrderCards);
  });

  // Product breadcrumbs can load late; check again shortly after.
  refresh(true);
  setTimeout(() => refresh(true), 2500);
})();
