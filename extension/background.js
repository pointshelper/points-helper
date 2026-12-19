importScripts('stores.js');

// Let content scripts hear session-storage changes (Reset clears the greeting).
chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });

const HOUR = 3600 * 1000;
const RETURN_WINDOW = 20 * 60 * 1000; // activation must happen within 20 min of pressing Activate

// ---- storage helpers -------------------------------------------------------

async function getAll(key, fallback) {
  const o = await chrome.storage.local.get(key);
  return o[key] ?? fallback;
}

async function patchTrack(storeKey, patch) {
  const track = await getAll('track', {});
  track[storeKey] = { ...(track[storeKey] || {}), ...patch };
  await chrome.storage.local.set({ track });
}

// Private (Incognito / InPrivate) windows have their own cookies, so an activation in a normal
// window says nothing about a private one, and the other way round: each keeps its own record.
async function recKey(store, tabId) {
  if (tabId == null) return store.key;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  return tab && tab.incognito ? store.key + '@private' : store.key;
}

async function getRec(store, tabId) {
  return (await getAll('track', {}))[await recKey(store, tabId)] || {};
}

function safeDecode(v) {
  try { return decodeURIComponent(v); } catch (e) { return v; }
}

// ---- status ----------------------------------------------------------------

// Incognito tabs have their own cookies. Without a storeId, chrome.cookies reads the normal
// window's, so look up the cookie store that holds the tab being checked.
async function cookieStoreFor(tabId) {
  if (tabId == null) return undefined;
  const stores = await chrome.cookies.getAllCookieStores().catch(() => []);
  const s = stores.find(c => c.tabIds.includes(tabId));
  return s ? s.id : undefined;
}

async function cookieState(store, tabId) {
  const result = { state: null, adblock: false };
  if (!store.trackingCookie && !store.adblockCookie && !store.clickRefCookie) return result;
  const storeId = await cookieStoreFor(tabId);
  const domain = store.cookieDomain || store.host;
  const cookies = await chrome.cookies.getAll(storeId ? { domain, storeId } : { domain });
  if (store.adblockCookie) {
    result.adblock = cookies.some(c => c.name === store.adblockCookie && c.value === 'true');
  }
  // Partnerize-style: the cookie holds a click reference; ours is the one seen on the eStore landing.
  if (store.clickRefCookie) {
    const rec = await getRec(store, tabId);
    // The same cookie can exist on both uniqlo.com and www.uniqlo.com (an old click and the new one), so any match counts.
    // Some stores keep the click in one of a few cookies (Lululemon: _aw_sn_… or _aw_m_…).
    const names = [].concat(store.clickRefCookie);
    const refs = cookies.filter(c => names.includes(c.name)).map(c => safeDecode(c.value));
    if (refs.length && rec.clickRef) result.state = refs.includes(rec.clickRef) ? 'active' : 'replaced';
  }
  if (store.trackingCookie) {
    const c = cookies.find(c => c.name === store.trackingCookie.name);
    if (c) {
      const v = safeDecode(c.value);
      if (v.includes(store.trackingCookie.ours)) result.state = 'active';
      else if ((store.trackingCookie.other || /rakuten|affiliate|siteid/i).test(v)) result.state = 'replaced';
    }
  }
  return result;
}

// How long after Activate the store page should have opened (sign-in on the eStore can take a while).
const LINK_GRACE = 90 * 1000;

// Whether the store's own tracking script saved the click, as the page found it (content.js reads
// document.cookie: Edge's chrome.cookies misses the non-Secure cookies these scripts set). Per tab.
const tabScriptBlocked = new Map();
chrome.tabs.onRemoved.addListener(tabId => tabScriptBlocked.delete(tabId));

// Ad blockers stop the eStore link (Rakuten, Partnerize) or the store's tracking script (Awin,
// Impact) (tested 2026-12-13). Clicking through a blocker's warning still leaves the sale untracked.
async function blockedSigns(store, tabId, rec) {
  const out = { linkBlocked: false, scriptBlocked: false };
  // Activate was pressed, but the eStore click never landed on the store.
  const pending = await getAll('returnTo', null);
  if (pending && pending.store === store.key && !!pending.incognito === ((await recKey(store, tabId)) !== store.key)) {
    const age = Date.now() - pending.at;
    if (age > LINK_GRACE && age < RETURN_WINDOW && !(rec.activatedAt && rec.activatedAt >= pending.at)) out.linkBlocked = true;
  }
  // Landed, but the store's tracking script never saved the click (reported by the page).
  const sb = tabScriptBlocked.get(tabId);
  if (store.scriptCookie && rec.activatedAt && sb && sb.store === store.key && sb.activatedAt === rec.activatedAt) out.scriptBlocked = sb.blocked;
  return out;
}

async function computeStatus(store, tabId) {
  await cookieActivation(store, tabId);
  const rec = await getRec(store, tabId);
  const now = Date.now();
  const cookie = await cookieState(store, tabId);
  const adblock = cookie.adblock;
  const act = rec.activatedAt || 0;
  const rep = rec.replacedAt || 0;
  // Reset (local copy only) can't clear the store's own cookie, so an "ours" cookie is ignored
  // until you activate again after the reset.
  const fromCookie = cookie.state === 'active' && rec.resetAt && act < rec.resetAt ? null : cookie.state;

  let state = 'none';

  // The store's own cookie naming Aeroplan is the best evidence there is: it beats an earlier
  // "replaced" guess made from a landing URL.
  if (rep && rep > act && fromCookie !== 'active') {
    state = 'replaced';
  } else if (fromCookie) {
    state = fromCookie;
  } else if (act) {
    state = store.windowHours && now - act > store.windowHours * HOUR ? 'expired' : 'active';
  }

  return {
    state,
    activatedAt: act || null,
    replacedAt: rep || null,
    returnedAt: rec.returnedAt || null,
    returnedPath: rec.returnedPath || null,
    cookieChecked: !!store.trackingCookie,
    adblockCookie: adblock,
    scriptRef: rec.scriptRef || null,
    ...(await blockedSigns(store, tabId, rec))
  };
}

const BADGE = {
  active: ['✓', '#1a7f37'],
  replaced: ['!', '#c62828'],
  expired: ['!', '#b26a00'],
  none: ['off', '#6b7280']
};

// Problems the page itself found (items that won't earn), per tab: { level, message }.
const tabIssues = new Map();

const TITLES = {
  active: 'Aeroplan tracking active',
  replaced: 'Aeroplan tracking was replaced — activate again',
  expired: 'Aeroplan activation expired — activate again',
  none: 'Not activated for Aeroplan'
};

// Grey everywhere (the manifest default); green only on a supported store's tabs,
// so the icon never suggests the extension is running on other sites.
const ICON_ON = { 16: 'icons/icon16.png', 32: 'icons/icon32.png' };
const ICON_OFF = { 16: 'icons/icon16-off.png', 32: 'icons/icon32-off.png' };

// Tabs this extension painted green. A tab's own icon outranks the browser's dot (syncNudgeRules),
// so grey is only painted back over our own green, never on every other site.
const greenTabs = new Set();
chrome.tabs.onRemoved.addListener(tabId => greenTabs.delete(tabId));

async function paintBadge(tabId, store) {
  if (store || greenTabs.has(tabId)) {
    // setIcon logs "Unchecked runtime.lastError" for a closed tab unless the error is read in a callback.
    await new Promise(resolve => chrome.action.setIcon({ tabId, path: store ? ICON_ON : ICON_OFF }, () => {
      void chrome.runtime.lastError;
      resolve();
    }));
    if (store) greenTabs.add(tabId); else greenTabs.delete(tabId);
  }
  if (!store) {
    await chrome.action.setBadgeText({ tabId, text: '' });
    await chrome.action.setTitle({ tabId, title: 'Points Helper' });
    return;
  }
  const status = await computeStatus(store, tabId);
  const { state } = status;
  let [text, color] = BADGE[state];
  // Amazon can't confirm tracking (no cookie to read), so there "active" only means activated.
  const sure = confirmsTracking(store);
  let title = state === 'active' && !sure ? 'Activated for Aeroplan' : TITLES[state];
  // POI-48: over 2 hours old, the icon turns amber too.
  if (isStale(status)) {
    [text, color] = ['!', '#b26a00'];
    title = 'Activated over 2 hours ago — activate again before you buy';
  }
  const issue = tabIssues.get(tabId);
  if (state === 'active' && issue) {
    text = '!';
    color = issue.level === 'bad' ? '#c62828' : '#b26a00';
    title = (sure ? 'Tracking active' : 'Activated') + ', but ' + issue.message;
  }
  await chrome.action.setBadgeText({ tabId, text });
  await chrome.action.setBadgeBackgroundColor({ tabId, color });
  await chrome.action.setTitle({ tabId, title: 'Points Helper — ' + title });
}

// The tab may close or navigate while the badge is being worked out; that's fine, skip it.
async function updateBadge(tabId, store) {
  try { await paintBadge(tabId, store); } catch (e) { /* tab gone */ }
}

chrome.tabs.onRemoved.addListener(tabId => tabIssues.delete(tabId));

// ---- optional stores (POI-36): site access you allow on first use -----------

// Run the page script on an optional store's pages only while you've allowed its site.
async function syncStoreScripts() {
  try {
    const ids = new Set((await chrome.scripting.getRegisteredContentScripts()).map(r => r.id));
    for (const s of optionalStores()) {
      const id = 'store-' + s.key;
      const ok = await hasAccess(s);
      if (ok && !ids.has(id)) {
        await chrome.scripting.registerContentScripts([{
          id, matches: s.matches, js: ['stores.js', 'content.js'], runAt: 'document_idle', persistAcrossSessions: true
        }]);
      } else if (!ok && ids.has(id)) {
        await chrome.scripting.unregisterContentScripts({ ids: [id] });
      }
    }
  } catch (e) { /* tried again on the next start or permission change */ }
}

// Pages already open when you allowed access don't have the script yet: start it there.
async function startInOpenTabs(store) {
  const tabs = await chrome.tabs.query({ url: store.matches }).catch(() => []);
  for (const tab of tabs) {
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => !!window.__pointsHelperLoaded });
      if (!r || !r.result) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['stores.js', 'content.js'] });
      updateBadge(tab.id, store);
    } catch (e) { /* tab closed or not a page we can reach */ }
  }
}

async function startActivation(store, returnTo, openerTabId) {
  const opener = openerTabId != null ? await chrome.tabs.get(openerTabId).catch(() => null)
    : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const pending = { store: store.key, url: cleanReturnUrl(store, returnTo), at: Date.now(), incognito: !!(opener && opener.incognito) };
  // The store's tracking cookie as it is now: a real eStore click rewrites it (see cookieActivation).
  if (store.cookieActivation) pending.cookieBefore = await trackingCookieValue(store, opener && opener.id);
  await chrome.storage.local.set({ returnTo: pending });
  const tab = await chrome.tabs.create({ url: store.estoreUrl, index: opener ? opener.index + 1 : undefined });
  // Remembered for stores that leave no mark on the landing (H&M): a store tab opened
  // from this eStore tab is the "Shop and earn" click.
  await chrome.storage.local.set({ returnTo: { ...pending, estoreTabId: tab.id } });
}

// activateByOpener stores: the store page was opened from the eStore tab Points Helper opened.
async function openedFromEstore(store, tab) {
  if (!store.activateByOpener || !tab || tab.openerTabId == null) return false;
  const pending = await getAll('returnTo', null);
  return !!(pending && pending.store === store.key && pending.estoreTabId === tab.openerTabId &&
    Date.now() - pending.at < RETURN_WINDOW);
}

async function trackingCookieValue(store, tabId) {
  const storeId = await cookieStoreFor(tabId);
  const domain = store.cookieDomain || store.host;
  const cookies = await chrome.cookies.getAll(storeId ? { domain, storeId } : { domain }).catch(() => []);
  const c = cookies.find(c => c.name === store.trackingCookie.name);
  return c ? safeDecode(c.value) : null;
}

// cookieActivation stores (Well.ca): the landing keeps no mark, but a real eStore click rewrites the
// store's tracking cookie. A new value naming Aeroplan since Activate was pressed is the activation;
// a visit you typed yourself leaves the cookie as it was.
async function cookieActivation(store, tabId) {
  if (!store.cookieActivation) return;
  const pending = await getAll('returnTo', null);
  if (!pending || pending.store !== store.key || Date.now() - pending.at > RETURN_WINDOW) return;
  const key = await recKey(store, tabId);
  if (!!pending.incognito !== (key !== store.key)) return;
  const rec = (await getAll('track', {}))[key] || {};
  if (rec.activatedAt && rec.activatedAt >= pending.at) return;
  const now = await trackingCookieValue(store, tabId);
  if (now && now !== pending.cookieBefore && now.includes(store.trackingCookie.ours)) {
    await patchTrack(key, { activatedAt: Date.now() });
  }
}

// The grey icon with an amber dot: "click me here to allow this store".
async function dotIcon() {
  const out = {};
  for (const size of [16, 32]) {
    const blob = await (await fetch(chrome.runtime.getURL('icons/icon' + size + '-off.png'))).blob();
    const bmp = await createImageBitmap(blob);
    const c = new OffscreenCanvas(size, size);
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0, size, size);
    const r = size * 0.22;
    const x = size - r - size * 0.04;
    const y = size - r - size * 0.04;
    ctx.beginPath();
    ctx.arc(x, y, r + size * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#F59E0B';
    ctx.fill();
    out[size] = ctx.getImageData(0, 0, size, size);
  }
  return out;
}

// Without site access the extension can't see a store's pages, but the browser can still
// swap the toolbar icon there (declarativeContent reads nothing and sends nothing back).
async function syncNudgeRules() {
  try {
    const waiting = [];
    for (const s of optionalStores()) if (!(await hasAccess(s))) waiting.push(s);
    await new Promise(r => chrome.declarativeContent.onPageChanged.removeRules(undefined, r));
    if (!waiting.length) return;
    const imageData = await dotIcon();
    chrome.declarativeContent.onPageChanged.addRules([{
      // Stores shared with another country (Lululemon, Sephora) only on their Canadian pages.
      conditions: waiting.flatMap(s => (s.region ? s.region.paths : [null]).map(p => new chrome.declarativeContent.PageStateMatcher({
        pageUrl: p ? { hostSuffix: s.host, pathPrefix: p, schemes: ['https'] } : { hostSuffix: s.host, schemes: ['https'] }
      }))),
      actions: [new chrome.declarativeContent.SetIcon({ imageData })]
    }]);
  } catch (e) { /* tried again on the next start or permission change */ }
}

async function syncOptionalStores() {
  await syncStoreScripts();
  await syncNudgeRules();
}

// After an update or reload, open store tabs need a refresh to get the new page script
// Restarting it in place could collide with the old one.
chrome.runtime.onInstalled.addListener(syncOptionalStores);

// POI-52: on a fresh install, a welcome page offers every store in one click.
// Not on updates or reloads: those never open a tab by themselves.
chrome.runtime.onInstalled.addListener(details => {
  if (details.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
});

// POI-73: when the review note's 14 days start. Saved on install, or on the first update that
// has this (0.1.9), so people who already had Points Helper start counting from then.
chrome.runtime.onInstalled.addListener(async details => {
  if (details.reason !== 'install' && details.reason !== 'update') return;
  const { installedAt } = await chrome.storage.local.get('installedAt');
  if (!installedAt) await chrome.storage.local.set({ installedAt: Date.now() });
});
chrome.runtime.onStartup.addListener(syncOptionalStores);
chrome.permissions.onRemoved.addListener(syncOptionalStores);

// Chrome's prompt can close the popup before it hears the answer, so what the popup
// wanted next ("Allow and activate") is saved first and finished here.
chrome.permissions.onAdded.addListener(async added => {
  await syncOptionalStores();
  const origins = added.origins || [];
  const intent = (await chrome.storage.session.get('afterGrant')).afterGrant;
  await chrome.storage.session.remove('afterGrant');
  for (const s of optionalStores()) {
    if (!s.origins.some(o => origins.includes(o))) continue;
    await startInOpenTabs(s);
    if (intent && intent.store === s.key && intent.activate && Date.now() - intent.at < 5 * 60 * 1000) {
      await startActivation(s, intent.returnTo, intent.tabId);
    }
  }
});

// ---- watch tabs: record activations, replacements, send user back ---------

// The page you activated from may have come from an ad or another affiliate link, and its URL still
// carries that tag. Going back to it unchanged would replace the eStore's tracking, so drop those params.
const TRACKING_PARAMS = ['linkCode', 'linkId', 'camp', 'creative', 'ascsubtag', 'ref', 'ref_',
  'gclid', 'gbraid', 'wbraid', 'gad_source', 'fbclid', 'msclkid', 'irclickid', 'clickref', 'hydadcr', 'mcid',
  'irgwc', 'afsrc', 'acmp', 'cmp', 'clickid', 'siteID', 'tid', 'afid', 'awc', 'sv1', 'sv_campaign_id'];
function cleanReturnUrl(store, href) {
  if (!href) return null;
  let url;
  try { url = new URL(href); } catch (e) { return null; }
  const drop = new Set([store.ourParam, ...store.otherParams, ...TRACKING_PARAMS]);
  for (const name of [...url.searchParams.keys()]) {
    if (drop.has(name) || /^(utm_|hv|ran)/i.test(name)) url.searchParams.delete(name);
  }
  return url.toString();
}

// Waits (up to 8 s) until the landing page has the store's tracking cookie. Reads document.cookie in
// the tab: Edge's chrome.cookies misses the non-Secure cookies these scripts set. Same rule as the
// card's check in content.js: any such cookie, and for H&M one naming us once decoded.
async function waitForScriptCookie(store, tabId, ref) {
  const sc = store.scriptCookie;
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    const res = await chrome.scripting.executeScript({
      target: { tabId },
      args: [sc.names, sc.ours || (sc.fresh && ref) || null],
      func: (names, ours) => {
        const jar = {};
        for (const part of document.cookie.split('; ')) {
          const i = part.indexOf('=');
          if (i > 0) jar[part.slice(0, i)] = part.slice(i + 1);
        }
        const vals = names.filter(n => n in jar).map(v => {
          v = jar[v];
          try { v = decodeURIComponent(v); } catch (e) { /* keep as is */ }
          if (v.startsWith('##')) { try { v = atob(v.replace(/^##|##$/g, '')); } catch (e) { /* not base64 */ } }
          return v;
        });
        return vals.length > 0 && (!ours || vals.some(v => v.includes(ours)));
      }
    }).catch(() => null);
    // The tab closed or left the store: nothing to wait for.
    if (!res) return true;
    if (res[0] && res[0].result) return true;
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}

async function maybeReturn(tabId, store) {
  const pending = await getAll('returnTo', null);
  if (!pending || pending.store !== store.key) return;
  if (Date.now() - pending.at > RETURN_WINDOW) {
    await chrome.storage.local.remove('returnTo');
    return;
  }
  await cookieActivation(store, tabId);
  const rec = await getRec(store, tabId);
  if (!rec.activatedAt || rec.activatedAt < pending.at) return;

  await chrome.storage.local.remove('returnTo');
  // Give the store a moment to save its tracking cookie before leaving the landing page.
  for (let i = 0; i < 10; i++) {
    const { state } = await cookieState(store, tabId);
    if (!store.trackingCookie || state === 'active') break;
    await new Promise(r => setTimeout(r, 500));
  }
  // Stores whose own tag manager saves the click (Best Buy, Decathlon, H&M, Lululemon, Samsung):
  // sending the tab back at once left Best Buy with no irclickid (tested 2026-12-14).
  const saved = store.scriptCookie ? await waitForScriptCookie(store, tabId, rec.scriptRef) : true;
  if (pending.url) {
    // Tell the page we sent you back to, so the activation card opens there (and only there).
    let path = null;
    try { path = new URL(pending.url).pathname; } catch (e) { /* no path */ }
    await patchTrack(await recKey(store, tabId), { returnedAt: Date.now(), returnedPath: path });
    // Don't reload the page you're already on (it jumped you back to the top, 2026-12-13), and
    // don't pull you away after a blocked tracking script: the card's red warning shows here instead.
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    let here = null;
    try { here = tab && new URL(tab.url).pathname; } catch (e) { /* no url */ }
    if (saved && here !== path) chrome.tabs.update(tabId, { url: pending.url }).catch(() => {});
  }
}

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  const urlStr = info.url || tab.url;
  // No URL means a site this extension has no access to: make sure the icon is grey there.
  if (!urlStr) {
    if (info.status === 'loading' || info.status === 'complete') updateBadge(tabId, null);
    return;
  }
  let url;
  try { url = new URL(urlStr); } catch (e) { return; }
  let store = await storeForPage(urlStr, tabId);
  // A store whose site you haven't allowed: nothing to read there yet.
  if (store && !(await hasAccess(store))) store = null;

  // A new page: forget the old page's problems until its script reports again.
  if (info.url) { tabIssues.delete(tabId); tabScriptBlocked.delete(tabId); }

  if (store && info.url) {
    const aff = affiliateInUrl(store, url);
    const key = tab.incognito ? store.key + '@private' : store.key;
    if (aff === 'ours') {
      const patch = { activatedAt: Date.now() };
      if (store.clickRefParam && url.searchParams.get(store.clickRefParam)) patch.clickRef = url.searchParams.get(store.clickRefParam);
      // The click value a "fresh" scriptCookie must hold (Awin, Decathlon rewrite it on every click).
      if (store.scriptCookie && store.scriptCookie.param) patch.scriptRef = url.searchParams.get(store.scriptCookie.param) || null;
      await patchTrack(key, patch);
    }
    else if (aff === 'other') {
      // The store can rewrite the landing URL and drop utm_source but keep our clickref: that's still ours.
      const ref = store.clickRefParam && url.searchParams.get(store.clickRefParam);
      const rec = (await getAll('track', {}))[key] || {};
      if (!(ref && ref === rec.clickRef)) await patchTrack(key, { replacedAt: Date.now() });
    }
    else if (await openedFromEstore(store, tab)) {
      const rec = (await getAll('track', {}))[key] || {};
      const pending = await getAll('returnTo', null);
      // Once per click: later pages in the same tab aren't new activations.
      if (!rec.activatedAt || rec.activatedAt < pending.at) await patchTrack(key, { activatedAt: Date.now() });
    }
  }

  if (info.status === 'complete') {
    if (store) await maybeReturn(tabId, store);
    updateBadge(tabId, store);
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || !tab.url) return updateBadge(tabId, null);
  let store = null;
  store = await storeForPage(tab.url, tabId);
  if (store && !(await hasAccess(store))) store = null;
  updateBadge(tabId, store);
});

// POI-87: which logged order a confirmation-page log belongs to, or null for a new order.
// The page logs straight away and again once the number shows, and the address can change in
// between (stores tidy it), so one order could come in as a row without a number plus one with it.
// - Same number: the same order. A different number: always a new order.
// - A log with a number fills a row of this store still without one, logged in the last 30 minutes
//   (the same address first). POI-70: Uniqlo uses one address for every order, so the address alone
//   never makes two orders the same after that.
// - A log without a number joins a recent row of this store (same address, or one still without a
//   number, or any logged in the last 5 minutes) instead of adding a second one.
const SAME_ORDER_MS = 30 * 60 * 1000;
const JUST_LOGGED_MS = 5 * 60 * 1000;
function sameOrder(orders, storeKey, msg, now) {
  const mine = orders.filter(o => o.store === storeKey);
  const recent = o => now - o.at < SAME_ORDER_MS;
  if (msg.orderNumber) {
    const same = mine.find(o => o.orderNumber === msg.orderNumber);
    if (same) return same;
    const open = mine.filter(o => !o.orderNumber && recent(o));
    return open.find(o => o.url === msg.url) || open[0] || null;
  }
  return mine.find(o => recent(o) && (o.url === msg.url || !o.orderNumber || now - o.at < JUST_LOGGED_MS)) || null;
}

// ---- apply updates sooner --------------------------------------------------

// Chrome downloads a new version in the background but only installs it once Points Helper is
// idle, which for many people means the next browser restart. When an update is waiting, restart
// Points Helper ourselves, but not in the middle of something: an Activate click still on its way
// back from the eStore, an order just logged, the popup open, or a store page in front of you.
const UPDATE_RETRY_MIN = 1;            // look again this often while busy
const UPDATE_MAX_WAIT = 2 * HOUR;      // after this, a store tab left open no longer holds it back
const RECENT_ORDER_MS = 3 * 60 * 1000; // the order page may still be sending its order number

async function updateBusy(waitingSince) {
  const pending = await getAll('returnTo', null);
  if (pending && Date.now() - pending.at < RETURN_WINDOW) return true;
  const orders = await getAll('orders', []);
  if (orders.some(o => Date.now() - o.at < RECENT_ORDER_MS)) return true;
  if (chrome.runtime.getContexts) {
    const popups = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] }).catch(() => []);
    if (popups.length) return true;
  }
  if (Date.now() - waitingSince < UPDATE_MAX_WAIT) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
    if (tab && tab.url && Object.values(STORES).some(s => s.matches.some(m => matchPattern(m, tab.url)))) return true;
  }
  return false;
}

// Enough of Chrome's match patterns for the store list: https://*.host/path*
function matchPattern(pattern, href) {
  let url;
  try { url = new URL(href); } catch (e) { return false; }
  const m = /^(\w+):\/\/([^/]+)(\/.*)$/.exec(pattern);
  if (!m || url.protocol !== m[1] + ':') return false;
  const host = m[2];
  const hostOk = host.startsWith('*.') ? (url.hostname === host.slice(2) || url.hostname.endsWith(host.slice(1)))
    : url.hostname === host;
  const path = new RegExp('^' + m[3].replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
  return hostOk && path.test(url.pathname + url.search);
}

async function applyUpdateWhenIdle() {
  const { updateWaitingSince } = await chrome.storage.session.get('updateWaitingSince');
  if (!updateWaitingSince) return;
  if (await updateBusy(updateWaitingSince)) {
    chrome.alarms.create('applyUpdate', { delayInMinutes: UPDATE_RETRY_MIN });
    return;
  }
  await chrome.storage.session.remove('updateWaitingSince');
  chrome.runtime.reload();
}

chrome.runtime.onUpdateAvailable.addListener(async () => {
  const { updateWaitingSince } = await chrome.storage.session.get('updateWaitingSince');
  if (!updateWaitingSince) await chrome.storage.session.set({ updateWaitingSince: Date.now() });
  applyUpdateWhenIdle();
});

// Chrome looks for new versions by itself every few hours; Points Helper doesn't ask it to.
// An "updateCheck" alarm from an early 0.2.6 test copy is cleared here.
chrome.runtime.onInstalled.addListener(() => chrome.alarms.clear('updateCheck'));

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'applyUpdate') applyUpdateWhenIdle();
});

// ---- messages from content script and popup --------------------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const store = msg.storeKey ? STORES[msg.storeKey] : null;

    if (msg.type === 'status' && store) {
      // The page's own tab, or (from the popup) the tab it's showing.
      sendResponse(await computeStatus(store, sender.tab ? sender.tab.id : msg.tabId));
      if (sender.tab) updateBadge(sender.tab.id, store);
    } else if (msg.type === 'activate' && store) {
      await startActivation(store, msg.returnTo, sender.tab ? sender.tab.id : null);
      sendResponse({ ok: true });
    } else if (msg.type === 'order' && store) {
      const orders = await getAll('orders', []);
      const existing = sameOrder(orders, store.key, msg, Date.now());
      if (existing) {
        if (!existing.orderNumber && msg.orderNumber) {
          existing.orderNumber = msg.orderNumber;
          await chrome.storage.local.set({ orders });
        }
      } else {
        orders.unshift({
          store: store.key,
          orderNumber: msg.orderNumber || null,
          url: msg.url,
          at: Date.now(),
          state: msg.state,
          activatedAt: msg.activatedAt,
          adblock: !!msg.adblock,
          excluded: msg.excluded || null
        });
        await chrome.storage.local.set({ orders: orders.slice(0, 200) });
      }
      sendResponse({ ok: true });
    } else if (msg.type === 'orderNumber' && store && msg.orderNumber) {
      // From the store's order details page: give the number to the latest order logged
      // without one in the last day. Viewing older orders never logs anything new.
      const orders = await getAll('orders', []);
      const known = orders.some(o => o.store === store.key && o.orderNumber === msg.orderNumber);
      const o = !known && orders.find(x => x.store === store.key && !x.orderNumber &&
        Date.now() - x.at < 24 * 60 * 60 * 1000 && (!msg.at || x.at === msg.at)); // at: POI-65 Your Orders
      if (o) {
        o.orderNumber = msg.orderNumber;
        await chrome.storage.local.set({ orders });
      }
      sendResponse({ ok: !!o });
    } else if (msg.type === 'setOrderNumber' && msg.orderNumber) {
      // POI-49: typed in the popup for an order logged without one.
      const orders = await getAll('orders', []);
      const o = orders.find(x => x.store === msg.store && x.at === msg.at);
      if (o) {
        o.orderNumber = String(msg.orderNumber).trim().slice(0, 40);
        await chrome.storage.local.set({ orders });
      }
      sendResponse({ ok: !!o });
    } else if (msg.type === 'orders') {
      sendResponse(await getAll('orders', []));
    } else if (msg.type === 'markArrived') {
      // You mark it yourself in the popup: stays on this device, nothing is read from Aeroplan.
      const orders = await getAll('orders', []);
      const o = orders.find(x => x.store === msg.store && x.at === msg.at);
      if (o) {
        if (msg.clear) delete o.arrived;
        else {
          const pts = Number(msg.points);
          o.arrived = { at: Date.now(), points: Number.isFinite(pts) && pts > 0 ? Math.round(pts) : null };
        }
        await chrome.storage.local.set({ orders });
      }
      sendResponse({ ok: !!o });
    } else if (msg.type === 'removeOrder') {
      // POI-68: one order out of the log (a canceled order, say). Stays on this device like the rest.
      const orders = await getAll('orders', []);
      const left = orders.filter(x => !(x.store === msg.store && x.at === msg.at));
      if (left.length !== orders.length) await chrome.storage.local.set({ orders: left });
      sendResponse({ ok: left.length !== orders.length });
    } else if (msg.type === 'importOrders' && Array.isArray(msg.orders)) {
      // POI-55: orders from an exported file, merged into the log on this device. Nothing is sent anywhere.
      // Only known fields are kept; an order already in the log (same store and time, or same number) is skipped.
      const orders = await getAll('orders', []);
      const str = (v, n) => typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null;
      const num = v => Number.isFinite(v) && v > 0 ? v : null;
      let added = 0, skipped = 0;
      for (const x of msg.orders.slice(0, 1000)) {
        const storeKey = x && str(x.store, 40);
        const at = x && num(x.at);
        if (!storeKey || !at) { skipped++; continue; }
        const orderNumber = str(x.orderNumber, 40);
        const dup = orders.some(o => o.store === storeKey &&
          (o.at === at || (orderNumber && o.orderNumber === orderNumber)));
        if (dup) { skipped++; continue; }
        const o = {
          store: storeKey, orderNumber, url: str(x.url, 2000), at,
          state: str(x.state, 20), activatedAt: num(x.activatedAt),
          adblock: !!x.adblock, excluded: str(x.excluded, 500)
        };
        if (x.arrived && num(x.arrived.at)) {
          const pts = Number(x.arrived.points);
          o.arrived = { at: x.arrived.at, points: Number.isFinite(pts) && pts > 0 ? Math.round(pts) : null };
        }
        orders.push(o);
        added++;
      }
      orders.sort((a, b) => b.at - a.at);
      await chrome.storage.local.set({ orders: orders.slice(0, 200) });
      sendResponse({ ok: true, added, skipped });
    } else if (msg.type === 'clearOrders') {
      await chrome.storage.local.set({ orders: [] });
      sendResponse({ ok: true });
    } else if (msg.type === 'scriptBlocked' && store && sender.tab) {
      tabScriptBlocked.set(sender.tab.id, { store: store.key, activatedAt: msg.activatedAt, blocked: !!msg.blocked });
      sendResponse({ ok: true });
    } else if (msg.type === 'pageIssue' && store && sender.tab) {
      if (msg.level) tabIssues.set(sender.tab.id, { level: msg.level, message: msg.message });
      else tabIssues.delete(sender.tab.id);
      await updateBadge(sender.tab.id, store);
      sendResponse({ ok: true });
    } else if (msg.type === 'resetTracking' && store) {
      await patchTrack(store.key, { activatedAt: null, replacedAt: null, clickRef: null, resetAt: Date.now() });
      await patchTrack(store.key + '@private', { activatedAt: null, replacedAt: null, clickRef: null, resetAt: Date.now() });
      // Also forget an Activate click still waiting for the eStore, or it shows as "didn't come back".
      const pending = await getAll('returnTo', null);
      if (pending && pending.store === store.key) await chrome.storage.local.remove('returnTo');
      // Tells open store tabs they may prompt to activate again.
      await chrome.storage.session.set({ resetAt: Date.now() });
      sendResponse({ ok: true });
    } else {
      sendResponse(null);
    }
  })();
  return true; // async response
});
