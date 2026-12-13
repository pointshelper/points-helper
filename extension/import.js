// POI-55: bring back an order log saved with "Download my order log" (after a reinstall or on
// another computer). The file is read here and merged by the background; nothing leaves the browser.

const input = document.getElementById('file');
const result = document.getElementById('result');

function show(ok, text) {
  result.className = 'result ' + (ok ? 'ok' : 'err');
  result.textContent = text;
  result.hidden = false;
}

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

document.getElementById('choose').addEventListener('click', () => input.click());

input.addEventListener('change', async () => {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  if (f.size > 5 * 1024 * 1024) return show(false, 'That file is too big to be an order log.');
  let data;
  try {
    data = JSON.parse(await f.text());
  } catch (e) {
    return show(false, 'That file couldn’t be read. Choose a file saved with “Download my order log”.');
  }
  // The exported file, or a bare list of orders.
  const orders = Array.isArray(data) ? data : data && Array.isArray(data.orders) ? data.orders : null;
  if (!orders) return show(false, 'That file has no orders in it. Choose a file saved with “Download my order log”.');
  const res = await chrome.runtime.sendMessage({ type: 'importOrders', orders });
  if (!res || !res.ok) return show(false, 'Something went wrong. Nothing was imported.');
  if (!res.added) return show(true, 'Nothing new: every order in that file is already in your log.');
  show(true, plural(res.added, 'order') + ' added to your log' +
    (res.skipped ? ' (' + res.skipped + ' already there or unreadable, skipped)' : '') +
    '. Open Points Helper to see them. You can close this tab.');
});
