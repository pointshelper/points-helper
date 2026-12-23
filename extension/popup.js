// Each state: chip colours, chip word, headline, and whether "Activate" is the main button.
const STATE = {
  active: { bg: '#E1F5EE', fg: '#085041', chip: 'Active', badge: '✓', head: 'You’re earning points', primary: false },
  replaced: { bg: '#FCEBEB', fg: '#791F1F', chip: 'Replaced', badge: '!', head: 'Tracking was replaced', primary: true },
  expired: { bg: '#FAEEDA', fg: '#633806', chip: 'Expired', badge: '!', head: 'Activation expired', primary: true },
  none: { bg: '#F1EFE8', fg: '#444441', chip: 'Off', badge: '–', head: 'Not activated yet', primary: true }
};
const ORDER_WORD = { active: 'Tracked', replaced: 'Replaced', expired: 'Expired', none: 'Not tracked' };
// Stores whose tracking can't be confirmed (Amazon): say what we know, that you activated.
const ORDER_WORD_UNCONFIRMED = { active: 'Activated', none: 'Not activated' };
const ORDER_COLOR = { active: '#0F6E56', replaced: '#A32D2D', expired: '#854F0B', none: '#6b7280' };
const ORDERS_URL = { amazon: 'https://www.amazon.ca/gp/css/order-history', walmart: 'https://www.walmart.ca/en/orders',
  bestbuy: 'https://www.bestbuy.ca/order/en-ca' };
const SHORT_NOTE = {
  walmart: 'Grocery, electronics and video games don’t earn.',
  amazon: 'Most departments earn, and the cart reminder shows items added before activating.',
  uniqlo: 'Everything earns except gift cards. Pause your ad blocker before clicking “Shop and earn”.',
  bestbuy: 'Only some categories earn: no computers, phones, TVs, games, Apple or Bose. Accept Best Buy’s cookies.',
  decathlon: 'Everything earns except gift cards. Accept Decathlon’s cookies, or the points won’t track.',
  lego: 'An Insiders (VIP) reward or perk in the order cancels all the points. Accept LEGO’s cookies.',
  marriott: 'Book a regular rate: member offers, packages, negotiated rates and Autograph Collection hotels don’t earn. Points come after check-out.',
  samsung: 'Memory cards, SSDs, USB drives and EPP orders don’t earn. Pause your ad blocker before clicking “Shop and earn”.',
  gap: 'Everything earns except gift cards and a few collaborations (Dapper Dan, LoveShackFancy, Hill City).',
  oldnavy: 'Everything earns except gift cards. The part paid with Navyist Rewards points doesn’t earn.',
  apple: 'Some models don’t earn, and going over Apple’s lifetime limit for a model voids the whole order.',
  hm: 'Everything earns except gift cards. Start from the Activate button so Points Helper sees you came from the eStore.',
  wellca: 'Everything earns except gift cards.',
  lululemon: 'Don’t use any promo or discount code: it cancels the points. Gift cards and lululemon Studio don’t earn.',
  sephora: 'Everything earns except gift cards. Choose “Accept All” on Sephora’s cookie banner.'
};
const SHOWN = 3;
let showAll = false;

function h(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}

function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const hrs = Math.round(m / 60);
  if (hrs < 24) return hrs + (hrs === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(hrs / 24);
  return d + (d === 1 ? ' day ago' : ' days ago');
}

function shortDate(ts) {
  return new Date(ts).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

function fullDate(ts) {
  return new Date(ts).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' });
}

let currentStore = null;
let currentTab = null;
let currentState = null;
// Optional stores you've allowed, read before any click (the menu can't wait inside one).
const allowed = new Set();

async function showCurrent() {
  const box = document.getElementById('current');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab;
  let store = null;
  if (tab && tab.url) store = await storeForPage(tab.url, tab.id);
  currentStore = store;
  buildMenu();

  if (!store) {
    box.replaceChildren(h('div', { className: 'card', style: '--chip-bg:#F1EFE8;--chip-fg:#444441' },
      h('div', { className: 'hero', style: 'margin-top:0' },
        h('div', { className: 'badge' }, '–'),
        h('div', {}, h('b', {}, 'Off on this site'),
          h('span', {}, 'Points Helper only runs on ' + storeSites() + '.'))
      ),
      // POI-52: so the card shows up by itself on every store.
      missingStores().length
        ? [h('div', { className: 'note' }, missingStores().length + ' stores are still off until you allow them, so Points Helper stays quiet there. ' +
            'Allow them all at once and it shows up on each by itself.'), allowAllButton('btn primary')]
        : null
    ));
    return;
  }

  if (!(await hasAccess(store))) {
    showAccessCard(box, store, tab);
    return;
  }

  const s = await chrome.runtime.sendMessage({ type: 'status', storeKey: store.key, tabId: tab.id });
  currentState = s.state;
  const sure = confirmsTracking(store);
  let st = STATE[s.state] || STATE.none;
  if (s.state === 'active' && !sure) st = { ...st, chip: 'Activated', head: 'Activated for Aeroplan' };
  const replaced = s.replacedAt && s.replacedAt > (s.activatedAt || 0);
  let sub = replaced ? 'Another link took over ' + ago(s.replacedAt) + '. Activate again before you buy.'
    : s.state === 'expired' ? 'Last activated ' + ago(s.activatedAt) + '. Activate again before you buy.'
    : s.activatedAt ? 'Activated ' + ago(s.activatedAt)
    : 'Activate on the eStore before you shop.';
  const stale = isStale(s);
  // POI-48: amber, not a green check, once the activation is over 2 hours old.
  if (stale) st = { ...st, bg: '#FAEEDA', fg: '#633806', badge: '!', head: 'Probably still earning', primary: true };
  let note = stale ? 'Activated ' + ago(s.activatedAt) + '. Activate again before you buy, to be safe.'
    : s.state === 'active' ? 'Finish buying in this session. ' + (SHORT_NOTE[store.key] || '')
    : SHORT_NOTE[store.key] || '';

  // What the page itself found (items that won't earn), so the toolbar "!" is explained here too.
  const page = await chrome.tabs.sendMessage(tab.id, { type: 'pageState' }).catch(() => null);
  let look = st;
  const issue = s.state === 'active' && page && page.issue;
  if (issue) {
    const msg = page.issue.message;
    look = page.issue.level === 'bad'
      ? { bg: '#FCEBEB', fg: '#791F1F', badge: '!' }
      : { bg: '#FAEEDA', fg: '#633806', badge: '!' };
    look.head = msg[0].toUpperCase() + msg.slice(1);
    const cookiesOff = /cookies are declined/.test(msg);
    sub = (sure && !cookiesOff ? 'Tracking is on · activated ' : 'Activated ') + ago(s.activatedAt);
    // The store's notes stay: they still apply when something in the cart won't earn.
  }
  // An ad blocker stopped the eStore link or the store's tracking: red, like the card on the page.
  if (s.linkBlocked || s.scriptBlocked) {
    look = { bg: '#FCEBEB', fg: '#791F1F', badge: '!', head: 'Turn off your ad blocker' };
  }
  // Only offer to open the details when they aren't already open on the page.
  const detailsOnPage = !!(page && page.shown);
  const showOnPage = async () => {
    await chrome.tabs.sendMessage(tab.id, { type: 'showOnPage' }).catch(() => {});
    window.close();
  };

  box.replaceChildren(h('div', { className: 'card', style: '--chip-bg:' + look.bg + ';--chip-fg:' + look.fg },
    h('div', { className: 'top' },
      h('span', {}, siteName(store), betaTag(store)),
      // Rates change with promotions, so link to the eStore instead of showing a fixed rate.
      h('a', { href: store.estoreUrl, target: '_blank', textContent: 'Current rates', style: 'font-size:11px;color:var(--brand)' })
    ),
    h('div', { className: 'hero' },
      h('div', { className: 'badge' }, look.badge),
      h('div', {}, h('b', {}, look.head), h('span', { title: s.activatedAt ? fullDate(s.activatedAt) : '' }, sub))
    ),
    s.linkBlocked ? h('div', { className: 'note' }, 'Your last Activate didn’t reach ' + store.name + '. An ad blocker may have blocked the eStore link: turn it off, then activate again.') : null,
    s.scriptBlocked ? h('div', { className: 'note' }, 'Something, likely an ad blocker, blocked ' + store.name + '’s tracking. Turn it off for this site, then activate again.') : null,
    s.adblockCookie && !s.scriptBlocked ? h('div', { className: 'note' }, store.name + ' reports an ad blocker. Turn it off for this site so points track.') : null,
    note ? h('div', { className: 'note' }, note) : null,
    s.state === 'active' && !sure && !issue ? h('div', { className: 'note' }, unconfirmedNote(store)) : null,
    issue && !detailsOnPage ? h('button', { className: 'btn primary', textContent: 'Show details on the page', onclick: showOnPage }) : null,
    issue && detailsOnPage ? h('div', { className: 'note' }, 'The details are open on the page.') : null,
    h('button', {
      className: 'btn' + (st.primary ? ' primary' : ''),
      textContent: st.primary && !stale ? 'Activate on the eStore' : 'Activate again',
      onclick: async () => {
        await chrome.runtime.sendMessage({ type: 'activate', storeKey: store.key, returnTo: tab.url });
        window.close();
      }
    }),
    !issue && page && page.hidden
      ? h('button', { className: 'link', style: 'display:block;margin:8px auto 0', textContent: 'Show the helper on this page', onclick: showOnPage })
      : null,
    store.beta ? h('div', { className: 'note' }, 'Beta: no one has confirmed an order at ' + store.name + ' yet. Ordered here? Email how it went to ',
      addrButton(), '.') : null
  ));
}

// POI-37: stores no real order has confirmed yet.
function betaTag(store) {
  return store && store.beta ? h('span', { className: 'beta', title: 'No one has confirmed an order here yet' }, 'Beta') : null;
}

// The feedback address, copied on click: not everyone has an email app, so a mailto link can open nothing.
function addrButton() {
  return h('button', {
    className: 'num', textContent: FEEDBACK_EMAIL, title: 'Copy address', style: 'color:var(--brand);cursor:copy',
    onclick: e => {
      const b = e.currentTarget;
      navigator.clipboard.writeText(FEEDBACK_EMAIL).catch(() => {});
      b.textContent = 'Copied';
      setTimeout(() => { b.textContent = FEEDBACK_EMAIL; }, 1200);
    }
  });
}

// "Tell us" on a beta store's order: shows the address in its place (and copies it).
function tellUs() {
  const b = h('button', { textContent: 'Tell us', title: 'Show and copy the address to email how it went' });
  b.onclick = () => {
    navigator.clipboard.writeText(FEEDBACK_EMAIL).catch(() => {});
    b.replaceWith(h('span', {}, 'Copied: ', addrButton()));
  };
  return b;
}

function siteName(store) {
  return store.site || store.host[0].toUpperCase() + store.host.slice(1);
}

// "Amazon.ca, Walmart.ca and Uniqlo.com"
function storeSites() {
  const names = Object.values(STORES).map(siteName);
  return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
}

// Ask Chrome for one store's site access. What to do once it's allowed is saved first and
// done by the background, since Chrome's prompt can close this popup before it answers.
// Chrome only shows the prompt during the click itself, so nothing is awaited before asking.
// (The saved intent lands long before you answer the prompt.)
async function requestAccess(store, intent) {
  chrome.storage.session.set({ afterGrant: { store: store.key, at: Date.now(), ...intent } });
  const ok = await chrome.permissions.request({ origins: store.origins }).catch(() => false);
  if (!ok) await chrome.storage.session.remove('afterGrant');
  return ok;
}

// POI-52: every supported store's site in one browser prompt (only those sites, never all websites).
function missingStores() {
  return optionalStores().filter(s => !allowed.has(s.key));
}

function requestAll(intent) {
  const origins = [...new Set(optionalStores().flatMap(s => s.origins))];
  // Saved before asking, like requestAccess: the prompt can close this popup.
  if (intent) chrome.storage.session.set({ afterGrant: { at: Date.now(), ...intent } });
  return chrome.permissions.request({ origins }).catch(() => false);
}

async function refreshAllowed() {
  for (const s of optionalStores()) if (await hasAccess(s)) allowed.add(s.key); else allowed.delete(s.key);
}

function allowAllButton(className, intent) {
  const n = missingStores().length;
  return h('button', {
    className, textContent: 'Allow all ' + optionalStores().length + ' stores',
    title: 'One prompt for every store Points Helper supports (' + n + ' still off). Only those sites, never all websites.',
    onclick: async () => {
      const ok = await requestAll(intent);
      if (!ok) { await chrome.storage.session.remove('afterGrant'); return; }
      if (intent && intent.activate) return window.close();
      await refreshAllowed();
      showCurrent();
    }
  });
}

// POI-36: a store whose site you haven't allowed yet.
function showAccessCard(box, store, tab, denied) {
  const allow = async activate => {
    const ok = await requestAccess(store, { activate, returnTo: tab.url, tabId: tab.id });
    if (!ok) return showAccessCard(box, store, tab, true);
    if (activate) window.close();
    else showCurrent();
  };
  box.replaceChildren(h('div', { className: 'card', style: '--chip-bg:#F1EFE8;--chip-fg:#444441' },
    h('div', { className: 'top' },
      h('span', {}, siteName(store)),
      h('a', { href: store.estoreUrl, target: '_blank', textContent: 'Current rates', style: 'font-size:11px;color:var(--brand)' })
    ),
    h('div', { className: 'hero' },
      h('div', { className: 'badge' }, '–'),
      h('div', {}, h('b', {}, 'Allow access to ' + store.name),
        h('span', {}, 'Needed to check your Aeroplan tracking here.'))
    ),
    h('div', { className: 'note' }, denied
      ? 'Without access, Points Helper can’t check ' + store.name + '. You can allow it any time here.'
      : 'Your browser asks once. Points Helper only reads ' + siteName(store) + ' pages, and sends nothing anywhere.'),
    h('button', { className: 'btn primary', textContent: 'Allow and activate', onclick: () => allow(true) }),
    // POI-52: allows this store too, and activates it, so it's the same next step with every store done at once.
    missingStores().length > 1
      ? allowAllButton('btn', { store: store.key, activate: true, returnTo: tab.url, tabId: tab.id })
      : null,
    missingStores().length > 1
      ? h('div', { className: 'note' }, 'Allowing all stores lets Points Helper show up on each of them by itself. Only those stores’ sites, never other websites.')
      : null,
    h('button', { className: 'link', style: 'display:block;margin:8px auto 0', textContent: 'Just allow access', onclick: () => allow(false) })
  ));
}

async function showOrders() {
  const box = document.getElementById('orders');
  const count = document.getElementById('count');
  const orders = (await chrome.runtime.sendMessage({ type: 'orders' })) || [];
  count.textContent = orders.length ? orders.length + ' logged' : '';
  if (!orders.length) {
    box.replaceChildren(h('div', { className: 'empty' }, 'No orders yet. They’re saved when you reach a store’s order confirmation page.'));
    return;
  }
  const list = showAll ? orders : orders.slice(0, SHOWN);
  const rows = list.map(orderRow);
  // replaceChildren prints "null" for an empty slot, so only add the toggle when it's needed.
  if (orders.length > SHOWN) {
    rows.push(h('button', {
      className: 'link',
      textContent: showAll ? 'Show fewer' : 'Show all ' + orders.length + ' orders',
      onclick: () => { showAll = !showAll; showOrders(); }
    }));
  }
  box.replaceChildren(...rows);
}

function orderRow(o) {
  const store = STORES[o.store];
  const name = store ? store.name : o.store;
  const num = o.orderNumber
    ? h('button', {
      className: 'num',
      textContent: o.orderNumber,
      title: 'Copy order number',
      onclick: async e => {
        // Read the button before awaiting: the event's currentTarget is null once the click has finished.
        const b = e.currentTarget;
        await navigator.clipboard.writeText(o.orderNumber).catch(() => {});
        b.textContent = 'Copied';
        setTimeout(() => { b.textContent = o.orderNumber; }, 1200);
      }
    })
    : noNumber(o);
  // The store's own favicon from Chrome's cache (like the bookmarks bar); the letter tile if there isn't one.
  const tile = h('div', { className: 'tile ' + o.store }, name[0]);
  if (store) {
    const icon = h('img', { className: 'logo', alt: '' });
    icon.onload = () => { if (icon.naturalWidth > 1) tile.replaceChildren(icon), tile.classList.add('has-logo'); };
    icon.src = chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(store.homeUrl || 'https://www.' + store.host + '/') + '&size=32');
  }
  const word = o.arrived ? 'Marked arrived'
    : (store && !confirmsTracking(store) && ORDER_WORD_UNCONFIRMED[o.state]) || ORDER_WORD[o.state] || o.state;
  const color = o.arrived ? 'var(--brand)' : ORDER_COLOR[o.state] || '#6b7280';
  const row = h('div', { className: 'order', title: fullDate(o.at) },
    tile,
    h('div', { className: 'mid' }, h('div', {}, name), num, arrivedLine(o)),
    h('div', { className: 'side' },
      h('div', { style: 'color:' + color }, '● ' + word + (o.adblock && !o.arrived ? ' · ad blocker' : '')),
      h('div', {}, shortDate(o.at))
    ),
    h('button', { className: 'remove', textContent: '×', title: 'Remove from log', ariaLabel: 'Remove ' + name + ' order from log', onclick: () => askRemove(row, o, name, tile) })
  );
  return row;
}

// POI-68: take one order out of the log (a canceled order, say). Asks in the row itself, no browser pop-up.
function askRemove(row, o, name, tile) {
  const keep = h('button', { className: 'undo', textContent: 'Keep', onclick: () => showOrders() });
  row.replaceChildren(tile,
    h('div', { className: 'mid' },
      h('div', {}, 'Remove this ' + name + ' order?'),
      h('div', { className: 'act' },
        h('button', { className: 'save', textContent: 'Remove', onclick: async () => {
          await chrome.runtime.sendMessage({ type: 'removeOrder', store: o.store, at: o.at });
          showOrders();
        } }),
        keep)));
  row.onkeydown = e => { if (e.key === 'Escape') showOrders(); };
  keep.focus();
}

// POI-49: an order logged without a number. Type or paste it yourself; it stays on this device.
function noNumber(o) {
  const wrap = h('span', { className: 'num' });
  // replaceChildren doesn't take arrays or skip empty slots, so build the list first.
  const show = () => wrap.replaceChildren(...[
    h('button', { className: 'num', textContent: 'Add order number', title: 'Type or paste the number from your order email or the store’s order page', onclick: edit }),
    ...(ORDERS_URL[o.store] ? [' · ', h('a', { className: 'num', href: ORDERS_URL[o.store], target: '_blank', textContent: 'see orders' })] : [])
  ]);
  function edit() {
    const input = h('input', { type: 'text', placeholder: 'Order number', title: 'Order number', style: 'width:150px;font:inherit;font-size:11px;padding:2px 6px;border:1px solid #d9dce0;border-radius:6px' });
    const save = async () => {
      const v = input.value.trim();
      if (!v) return show();
      await chrome.runtime.sendMessage({ type: 'setOrderNumber', store: o.store, at: o.at, orderNumber: v });
      showOrders();
    };
    input.onkeydown = e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') show(); };
    wrap.replaceChildren(input, ' ', h('button', { className: 'num', textContent: 'Save', onclick: save }));
    input.focus();
  }
  show();
  return wrap;
}

// POI-34: you mark when an order's points land (optionally how many). It stays on this device;
// Points Helper never reads your Aeroplan or eStore account.
const CLAIM_AFTER_DAYS = 14;
const ESTORE_ORDERS = 'https://aeroplan.rewardops.com/en-CA/order-history';

async function markArrived(o, points, clear) {
  await chrome.runtime.sendMessage({ type: 'markArrived', store: o.store, at: o.at, points, clear: !!clear });
  showOrders();
  if (!clear) maybeAskReview(true);
}

// POI-73: a small note asking for a Chrome Web Store review. It shows (here and on the store card)
// once you've marked points arrived, have 3 tracked orders, or 14 days after install with at least one
// tracked order, and keeps showing until you click "Leave a review" or close it with ×.
// A plain link: no reward, and no asking for a particular rating.
// Saved as review: { eligible } once marking points arrived (or the testing button) qualifies you,
// and { answer: 'reviewed' | 'closed' } once answered.
const REVIEW_URL = 'https://chromewebstore.google.com/detail/ekngfhnjmlapahlimppmandopdncagbg/reviews';
const REVIEW_AFTER_DAYS = 14;

async function maybeAskReview(justArrived) {
  const box = document.getElementById('review');
  if (box.childElementCount) return;
  let { review, installedAt } = await chrome.storage.local.get(['review', 'installedAt']);
  review = review || {};
  if (review.answer) return;
  if (justArrived && !review.eligible) {
    review = { eligible: true };
    await chrome.storage.local.set({ review });
  }
  const orders = (await chrome.runtime.sendMessage({ type: 'orders' })) || [];
  const tracked = orders.filter(o => o.state === 'active').length;
  const days = installedAt ? (Date.now() - installedAt) / 86400000 : 0;
  if (!(review.eligible || tracked >= 3 || (tracked >= 1 && days >= REVIEW_AFTER_DAYS))) return;
  const close = answer => {
    chrome.storage.local.set({ review: { eligible: true, answer, at: Date.now() } });
    box.replaceChildren();
  };
  box.replaceChildren(h('div', { className: 'review' },
    h('button', { className: 'close', textContent: '×', title: 'Close', ariaLabel: 'Close', onclick: () => close('closed') }),
    h('b', {}, 'Enjoying Points Helper?'),
    'A short review on the Chrome Web Store helps other Aeroplan members find it.',
    h('div', { className: 'row' },
      h('a', { href: REVIEW_URL, target: '_blank', rel: 'noopener', textContent: 'Leave a review', onclick: () => close('reviewed') }))
  ));
  // It sits at the top: after "Points arrived?" lower down, scroll up so it's seen.
  if (justArrived) window.scrollTo({ top: 0, behavior: 'smooth' });
}

function arrivedLine(o) {
  const line = h('div', { className: 'act' });
  if (o.arrived) {
    line.append(...[
      h('span', { className: 'done', title: 'You marked this on ' + fullDate(o.arrived.at) + '. Points Helper can’t see your Aeroplan account.' },
        '✓ ' + (o.arrived.points ? o.arrived.points.toLocaleString('en-CA') + ' pts' : 'Points') + ' arrived'),
      h('button', { className: 'undo', textContent: 'Undo', onclick: () => markArrived(o, null, true) }),
      // A beta store's first confirmed order is what takes it out of beta.
      STORES[o.store] && STORES[o.store].beta ? tellUs() : null
    ].filter(Boolean));
    return line;
  }
  const ask = h('button', { textContent: 'Points arrived?', title: 'Mark this order once its points show up in Aeroplan' });
  ask.onclick = () => {
    const input = h('input', { type: 'number', min: '1', step: '1', inputMode: 'numeric', placeholder: 'Points', title: 'How many points (optional)' });
    const save = () => markArrived(o, input.value ? Number(input.value) : null);
    input.onkeydown = e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') showOrders(); };
    line.replaceChildren(input,
      h('button', { className: 'save', textContent: 'Save', onclick: save }),
      h('button', { className: 'undo', textContent: 'Cancel', onclick: () => showOrders() }));
    input.focus();
  };
  line.append(ask);
  // Activated orders with nothing marked after two weeks: check the eStore orders (claims open 10 weeks after shipping).
  const days = (Date.now() - o.at) / 86400000;
  if (o.state === 'active' && days >= CLAIM_AFTER_DAYS) {
    line.append(h('a', { href: ESTORE_ORDERS, target: '_blank', title: 'Orders usually show up as pending on the eStore within a few days. If it’s still missing, you can file a missing points claim 10 weeks after it shipped.' },
      'Not on your eStore orders yet?'));
  }
  return line;
}

function buildMenu() {
  const menu = document.getElementById('menu');
  // replaceChildren prints "null" for an empty slot, so the optional items are filtered out.
  menu.replaceChildren(...[
    h('div', { className: 'label' }, 'Supported stores'),
    // Going to an optional store's eStore page without access would miss the landing, so ask first.
    // Two columns, A to Z, with logos and the Beta tag (0.2.9, POI-98). The logos ship with the extension: the
    // browser's own favicon cache only has stores this person has already visited.
    h('div', { className: 'storegrid' }, ...Object.values(STORES).sort((a, b) => a.name.localeCompare(b.name)).map(s => h('a', {
      href: s.estoreUrl, target: '_blank', title: 'Open ' + s.name + ' on the Aeroplan eStore',
      onclick: e => {
        if (!s.optional || allowed.has(s.key)) return;
        e.preventDefault();
        requestAccess(s, { activate: true }).then(ok => {
          if (ok) window.close();
          else chrome.tabs.create({ url: s.estoreUrl });
        });
      }
    },
      h('span', { className: 'tile has-logo ' + s.key }, h('img', { className: 'logo', alt: '', src: 'icons/stores/' + s.key + '.png' })),
      h('span', { className: 'name' }, s.name),
      betaTag(s)
    ))),
    h('hr'),
    missingStores().length ? allowAllButton('') : null,
    // Testing tool: only in a locally loaded copy. The Chrome Web Store adds update_url to the manifest, unpacked copies don't have it.
    currentStore && !('update_url' in chrome.runtime.getManifest()) ? h('button', {
      textContent: 'Reset ' + currentStore.name + ' activation',
      title: 'For testing: forget this store’s activation',
      onclick: async () => {
        await chrome.runtime.sendMessage({ type: 'resetTracking', storeKey: currentStore.key });
        menu.hidden = true;
        showCurrent();
      }
    }) : null,
    // Testing tool, unpacked copy only (like Reset): once answered the review note is gone, so bring it back to check it.
    !('update_url' in chrome.runtime.getManifest()) ? h('button', {
      textContent: 'Show review note again',
      title: 'For testing: forget your answer and show the review note again, skipping the order and day rules',
      onclick: async () => {
        menu.hidden = true;
        await chrome.storage.local.set({ review: { eligible: true } });
        document.getElementById('review').replaceChildren();
        maybeAskReview(false);
      }
    }) : null,
    // POI-55: a copy of the order log as a file, to bring back after a reinstall or on another computer.
    h('button', { textContent: 'Download my order log', title: 'Download your order log as a file. It stays on your computer.', onclick: async () => {
      menu.hidden = true;
      const orders = (await chrome.runtime.sendMessage({ type: 'orders' })) || [];
      const file = { app: 'Points Helper', kind: 'order-log', version: VERSION, exportedAt: new Date().toISOString(), orders };
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
      const a = h('a', { href: url, download: 'points-helper-orders-' + new Date().toISOString().slice(0, 10) + '.json' });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } }),
    // A file picker closes the popup on some systems, so importing happens in its own tab.
    h('button', { textContent: 'Import order log', title: 'Add orders from an exported file', onclick: () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('import.html') });
      window.close();
    } }),
    h('button', {
      textContent: 'Clear order log',
      onclick: async () => {
        menu.hidden = true;
        if (!confirm('Clear the order log?')) return;
        await chrome.runtime.sendMessage({ type: 'clearOrders' });
        showOrders();
      }
    })
  ].filter(Boolean));
}

document.getElementById('more').addEventListener('click', e => {
  e.stopPropagation();
  const menu = document.getElementById('menu');
  menu.hidden = !menu.hidden;
});
document.addEventListener('click', e => {
  const menu = document.getElementById('menu');
  if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true;
});

const VERSION = chrome.runtime.getManifest().version;
document.getElementById('version').textContent = 'v' + VERSION;

// The address, shown and copied on click: not everyone has an email app, so a mailto link may open nothing.
const addr = document.getElementById('addr');
if (FEEDBACK_EMAIL && !FEEDBACK_URL) {
  addr.hidden = false;
  addr.textContent = FEEDBACK_EMAIL;
  addr.addEventListener('click', async () => {
    await navigator.clipboard.writeText(FEEDBACK_EMAIL).catch(() => {});
    addr.textContent = 'Copied';
    setTimeout(() => { addr.textContent = FEEDBACK_EMAIL; }, 1200);
  });
}

(async () => {
  for (const s of optionalStores()) if (await hasAccess(s)) allowed.add(s.key);
  showCurrent();
})();
showOrders();
maybeAskReview(false);
