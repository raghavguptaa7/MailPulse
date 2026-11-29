'use strict';
const $ = id => document.getElementById(id);
let items = [];
let connected = null;
let busy = false;
const message = text => { $('status').textContent = text; };
const save = () => chrome.storage.local.set({ mailpulseItems: items });
function origin() {
  const u = new URL($('url').value.trim());
  if (u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw new Error('Enter the backend origin only.');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) throw new Error('Use HTTPS or local test URL.');
  return u.origin;
}
async function api(base, route, options = {}) {
  const res = await fetch(base + route, { cache: 'no-store', ...options });
  if (!res.ok) { const detail = await res.json().catch(() => ({})); const error = new Error(detail.error || `HTTP ${res.status}`); error.status = res.status; throw error; }
  return res.status === 204 ? null : res.json();
}
const auth = r => ({ Authorization: `Bearer ${r.secret}` });
function syncControls() { $('create').disabled = busy || !$('consent').checked || !connected; $('refresh').disabled = busy; $('connect').disabled = busy; }
async function run(fn) {
  if (busy) return;
  busy = true; syncControls(); render();
  try { await fn(); } catch (e) { message(e.message); }
  finally { busy = false; syncControls(); render(); }
}
function button(parent, label, fn, secondary = false) {
  const b = document.createElement('button'); b.textContent = label; b.disabled = busy;
  if (secondary) b.className = 'secondary';
  b.onclick = () => run(fn); parent.append(b);
}
function line(card, value, cls = '') { const p = document.createElement('p'); p.textContent = value; p.className = cls; card.append(p); }
function render() {
  $('list').replaceChildren();
  for (const r of items) {
    const card = document.createElement('article'); const label = document.createElement('strong'); label.textContent = r.label; card.append(label);
    if (r.error) line(card, r.error);
    else if (!r.sentAt) line(card, 'Draft — not marked sent');
    else if (r.first) line(card, '✓✓ Image fetched after marked sent', 'signal');
    else line(card, '✓ Marked sent — no later image fetch');
    if (!r.error && r.first) line(card, `First later fetch: ${new Date(r.first).toLocaleString()} · ${r.count} request(s)`, 'muted');
    if (!r.error) line(card, `Draft image requests: ${r.draftLoads || 0} (not counted as opens)`, 'muted');
    if (!r.sentAt && !r.error) {
      button(card, 'Copy disclosed image', async () => {
        const text = 'This email includes image-load tracking. Loading the image sends a signal to the sender; it is not proof of reading.';
        const html = `<p>${text}</p><img src="${r.base}/image/${r.id}" width="520" height="64" alt="Email image-load tracking enabled">`;
        await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})]);
        message('Copied. Keep the disclosure intact; paste for a consenting recipient.');
      });
      button(card, 'Mark sent', async () => {
        if (!confirm('Mark only after you actually sent the email. Later image fetches are not proof of a recipient open. Continue?')) return;
        Object.assign(r, await api(r.base, `/events/${r.id}/sent`, {method:'POST',headers:auth(r)})); await save(); message('Marked sent. Refresh to check later requests.');
      });
    }
    button(card, 'Delete', async () => {
      try { await api(r.base, `/events/${r.id}`, {method:'DELETE',headers:auth(r)}); }
      catch (e) { if (e.status !== 404) throw e; }
      items = items.filter(x => x !== r); await save(); message('Receipt removed.');
    }, true);
    $('list').append(card);
  }
}
async function refresh() {
  await Promise.all(items.map(async r => {
    try { Object.assign(r, await api(r.base, `/events/${r.id}`, {headers:auth(r)})); delete r.error; }
    catch (e) { r.error = `Status unavailable: ${e.message}`; }
  })); await save(); message('Status refreshed.');
}
$('url').oninput = () => { connected = null; syncControls(); };
$('consent').onchange = syncControls;
$('connect').onclick = async () => {
  if (busy) return;
  try {
    const base = origin();
    const granted = await chrome.permissions.request({origins:[base+'/*']});
    if (!granted) throw new Error('Backend permission denied.');
    await run(async () => { const health = await api(base, '/health'); if (health.version !== '4.0.0') throw new Error('Use the V4 backend.'); connected=base; await chrome.storage.local.set({mailpulseBase:base}); message('Connected to V4.'); });
  } catch (e) { message(e.message); }
};
$('create').onclick = () => run(async () => {
  if (!$('consent').checked || !connected || connected !== origin()) throw new Error('Connect and confirm recipient agreement first.');
  const key = $('key').value.trim();
  const data = await api(connected,'/events',{method:'POST',headers:key?{Authorization:`Bearer ${key}`}:{}});
  items.push({...data,base:connected,label:$('label').value.trim() || 'Email receipt'}); await save(); $('label').value=''; $('consent').checked=false; message('Draft created.');
});
$('refresh').onclick = () => run(refresh);
(async () => { const d = await chrome.storage.local.get(['mailpulseItems','mailpulseBase']); items = d.mailpulseItems || []; if (d.mailpulseBase) $('url').value=d.mailpulseBase; render(); syncControls(); await run(refresh); })().catch(e=>message(e.message));
