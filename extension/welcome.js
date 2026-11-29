// POI-52: the page opened once on install, so every store can be allowed with one click.
// Asks only for the supported stores' sites (optional_host_permissions), never all websites.

const list = document.getElementById('stores');
const allowBtn = document.getElementById('allow');
const skipBtn = document.getElementById('skip');

function siteLabel(store) {
  return store.site || store.host[0].toUpperCase() + store.host.slice(1);
}

// The button click and Chrome's onAdded event both redraw at once, so the list is built
// off-page and swapped in whole, and only the latest redraw is allowed to finish.
let drawId = 0;

async function draw() {
  const id = ++drawId;
  const stores = optionalStores();
  const allowed = await Promise.all(stores.map(hasAccess));
  if (id !== drawId) return;
  let off = 0;
  const items = stores.map((s, i) => {
    const on = allowed[i];
    if (!on) off++;
    const li = document.createElement('li');
    li.textContent = (on ? '✓ ' : '') + s.name;
    li.title = siteLabel(s);
    if (on) li.className = 'on';
    return li;
  });
  list.replaceChildren(...items);
  allowBtn.textContent = off === stores.length ? 'Allow all ' + stores.length + ' stores' : 'Allow the other ' + off;
  const allDone = off === 0;
  allowBtn.hidden = allDone;
  skipBtn.hidden = allDone;
  document.getElementById('done').hidden = !allDone;
  if (allDone) document.getElementById('later').hidden = true;
}

// Chrome only shows the prompt during the click itself, so nothing is awaited before asking.
allowBtn.addEventListener('click', async () => {
  const origins = [...new Set(optionalStores().flatMap(s => s.origins))];
  await chrome.permissions.request({ origins }).catch(() => false);
  draw();
});

skipBtn.addEventListener('click', () => {
  document.getElementById('later').hidden = false;
  skipBtn.hidden = true;
});

// Allowed or removed from elsewhere (the popup, Chrome's menu) while this page is open.
chrome.permissions.onAdded.addListener(draw);
chrome.permissions.onRemoved.addListener(draw);

draw();
