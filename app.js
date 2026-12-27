'use strict';
if (window.top !== window.self) { document.body.textContent = ''; throw new Error('framed'); }
const $ = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = a => { let s = ''; for (const x of new Uint8Array(a)) s += String.fromCharCode(x); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let key = null, salt = null, notes = [], hiddenAt = 0;

async function derive(code, s) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: s, iterations: 600000, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function open(text, code) {
  const o = JSON.parse(text), s = un64(o.salt), k = await derive(code, s);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(o.iv) }, k, un64(o.data));
  return { k, s, list: JSON.parse(dec.decode(plain)) };
}
async function save() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(notes)));
  localStorage.setItem('ami-notes', JSON.stringify({ ami: 1, salt: b64(salt), iv: b64(iv), data: b64(data) }));
}
function render() {
  $('list').replaceChildren(...notes.map(n => {
    const card = document.createElement('div'); card.className = 'card';
    const h = document.createElement('h2'); h.textContent = n.title || 'Untitled';
    const p = document.createElement('p'); p.textContent = n.body || (n.checklist || []).map(i => (i.done ? '✓ ' : '○ ') + i.text).join(', ');
    const del = document.createElement('button'); del.textContent = 'Delete';
    del.onclick = async () => { if (del.textContent === 'Delete') { del.textContent = 'Tap again to delete'; return; }
      notes = notes.filter(x => x !== n); await save(); render(); };
    card.append(h, p, del); return card;
  }));
}
function lock() {
  key = null; notes = []; $('list').replaceChildren(); $('out').value = ''; $('out').hidden = true;
  $('vault').hidden = true; $('gate').hidden = false; gate();
}
function gate() {
  const first = !localStorage.getItem('ami-notes');
  $('again').hidden = !first;
  $('gateTitle').textContent = first ? 'Create your security code' : 'Unlock notes';
  $('unlock').textContent = first ? 'Create' : 'Unlock';
}
$('unlock').onclick = async () => {
  const code = $('code').value, pasted = $('paste').value.trim(), stored = localStorage.getItem('ami-notes');
  $('error').textContent = '';
  if (code.length < 8) return void ($('error').textContent = 'Use at least 8 characters.');
  if (!stored && code !== $('again').value) return void ($('error').textContent = 'The codes do not match.');
  $('unlock').disabled = true;
  try {
    const extra = pasted ? await open(pasted, code) : null;
    if (stored) { const v = await open(stored, code); key = v.k; salt = v.s; notes = v.list; }
    else if (extra) { key = extra.k; salt = extra.s; notes = []; }
    else { salt = crypto.getRandomValues(new Uint8Array(16)); key = await derive(code, salt); notes = []; }
    if (extra) { const ids = new Set(notes.map(n => n.id)); notes = extra.list.filter(n => !ids.has(n.id)).concat(notes); }
    await save(); $('code').value = $('again').value = $('paste').value = '';
    $('gate').hidden = true; $('vault').hidden = false; render();
  } catch (e) { key = null; $('error').textContent = 'Wrong code, or the backup is damaged.'; }
  $('unlock').disabled = false;
};
$('add').onclick = async () => {
  if (!$('nt').value && !$('nb').value) return;
  const now = Date.now();
  notes.unshift({ id: now, title: $('nt').value, body: $('nb').value, tag: '', colorIndex: 0, pinned: false, archived: false, isChecklist: false, checklist: [], createdAt: now, updatedAt: now });
  $('nt').value = $('nb').value = ''; await save(); render();
};
$('export').onclick = () => { $('out').hidden = false; $('out').value = localStorage.getItem('ami-notes'); $('out').select(); document.execCommand('copy'); };
$('lock').onclick = lock;
function show(tab) {
  for (const s of ['home', 'notes']) $(s).hidden = s !== tab;
  $('title').textContent = tab === 'home' ? 'Ami' : 'Notes';
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.tab));
$('openNotes').onclick = () => show('notes');
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now(); else if (key && Date.now() - hiddenAt > 60000) lock();
});
gate();
