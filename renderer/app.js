'use strict';

/* ============ Constantes ============ */
const CATS = {
  top: 'Haut', bottom: 'Bas', dress: 'Robe', outerwear: 'Veste / Manteau', shoes: 'Chaussures', accessory: 'Accessoire',
};
// Placement par défaut sur le mannequin (x,y = centre en % de la scène, w = largeur en %)
const PLACE = {
  top: { x: 50, y: 38, w: 44 },
  bottom: { x: 50, y: 70, w: 36 },
  dress: { x: 50, y: 54, w: 44 },
  outerwear: { x: 50, y: 40, w: 54 },
  shoes: { x: 50, y: 93, w: 32 },
  accessory: { x: 50, y: 14, w: 24 },
};
// Placement par défaut sur une photo plein pied (vue de face)
const PLACE_PHOTO = {
  top: { x: 49, y: 38, w: 60 },
  bottom: { x: 50, y: 67, w: 42 },
  dress: { x: 50, y: 52, w: 56 },
  outerwear: { x: 49, y: 38, w: 68 },
  shoes: { x: 50, y: 95, w: 42 },
  accessory: { x: 50, y: 8, w: 24 },
};
const Z = { bottom: 1, shoes: 2, top: 3, dress: 3, outerwear: 4, accessory: 5 };
const EVENTS = [
  { id: 'sport', label: 'Sport', style: 'sport' },
  { id: 'work', label: 'Travail', style: 'formal' },
  { id: 'out', label: 'Sortie', style: 'formal' },
  { id: 'casual', label: 'Décontracté', style: 'casual' },
];
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/* ============ État ============ */
let state = { items: [], looks: [], settings: { city: 'Bonn', avatar: null } };
let layers = []; // { id, itemId, x, y, w, rot, flip }
let selected = null;
let weather = null;
let eventId = 'casual';
let draft = { orig: null, canvas: null, url: '', shop: '' };
let mode = '2d'; // '2d' | 'ai'
let busy = null;
let tryon = { current: null, history: [] }; // image IA courante (photo habillée) + historique
const AI_CAT = { top: 'tops', outerwear: 'tops', bottom: 'bottoms', dress: 'one-pieces' };

const $ = (s) => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10);
const itemById = (id) => state.items.find((i) => i.id === id);
const persist = () => window.api.save(state);

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

/* ============ Avatar (mannequin SVG ou photo) ============ */
const MANNEQUIN =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400">
  <defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f5446"/><stop offset="1" stop-color="#234236"/></linearGradient></defs>
  <rect width="300" height="400" fill="url(#w)"/>
  <g fill="none" stroke="#3d6a58" stroke-width="2"><rect x="14" y="30" width="86" height="300" rx="3"/><rect x="200" y="30" width="86" height="300" rx="3"/></g>
  <g fill="#d9b66a"><rect x="94" y="170" width="3" height="40" rx="1.5"/><rect x="203" y="170" width="3" height="40" rx="1.5"/></g>
  <path d="M0 0H300V14H0Z" fill="#e9dfcc"/>
  <rect y="372" width="300" height="28" fill="#b88a5a"/>
  <g fill="#e6d8c4" stroke="#cdbb9f" stroke-width="1.5">
    <circle cx="150" cy="48" r="26"/>
    <rect x="139" y="70" width="22" height="22" rx="6"/>
    <path d="M104 96 Q150 84 196 96 L204 140 L196 218 Q150 228 104 218 L96 140 Z"/>
    <path d="M104 98 L84 200 L98 204 L116 112 Z"/>
    <path d="M196 98 L216 200 L202 204 L184 112 Z"/>
    <path d="M108 216 L128 372 L148 372 L150 230 L152 372 L172 372 L192 216 Z"/>
  </g></svg>`);

function avatarSrc() {
  return tryon.current || state.settings.avatar || MANNEQUIN;
}

/* ============ Scène ============ */
const stage = $('#stage');

function placeLayer(el, l) {
  el.style.left = l.x + '%';
  el.style.top = l.y + '%';
  el.style.width = l.w + '%';
  el.style.transform = `translate(-50%, -50%) rotate(${l.rot}deg) scaleX(${l.flip ? -1 : 1})`;
}

function renderStage() {
  stage.innerHTML = '';
  const bg = h('img', { class: 'bg', src: avatarSrc(), alt: '' });
  const fit = () => { if (bg.naturalWidth) stage.style.aspectRatio = `${bg.naturalWidth} / ${bg.naturalHeight}`; };
  if (bg.complete) fit(); else bg.addEventListener('load', fit);
  stage.append(bg);
  layers.forEach((l, idx) => {
    const item = itemById(l.itemId);
    if (!item) return;
    const el = h('img', { class: 'layer' + (l.id === selected ? ' sel' : ''), src: item.png, alt: item.name, draggable: 'false' });
    el.style.zIndex = String((Z[item.category] || 3) * 10 + idx);
    placeLayer(el, l);
    el.addEventListener('pointerdown', (e) => {
      selected = l.id;
      stage.querySelectorAll('.layer').forEach((n) => n.classList.remove('sel'));
      el.classList.add('sel');
      syncControls();
      const rect = stage.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY, ox = l.x, oy = l.y;
      el.setPointerCapture(e.pointerId);
      const move = (ev) => {
        l.x = ox + ((ev.clientX - sx) / rect.width) * 100;
        l.y = oy + ((ev.clientY - sy) / rect.height) * 100;
        placeLayer(el, l);
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      e.preventDefault();
    });
    stage.append(el);
  });
  if (busy) stage.append(h('div', { class: 'busy' }, h('div', { class: 'spin' }), h('div', {}, busy)));
  syncControls();
  updateTotal();
}

function selectedLayer() {
  return layers.find((l) => l.id === selected) || null;
}

function syncControls() {
  const l = selectedLayer();
  $('#rngSize').value = l ? l.w : 40;
  $('#rngRot').value = l ? l.rot : 0;
  for (const id of ['rngSize', 'rngRot', 'btnFlip', 'btnFront', 'btnBack', 'btnDel']) $('#' + id).disabled = !l;
}

function updateTotal() {
  const total = layers.reduce((s, l) => s + (Number(itemById(l.itemId)?.price) || 0), 0);
  $('#lookTotal').textContent = 'Total : ' + eur.format(total);
}

function addLayer(item) {
  const cat = item.category;
  layers = layers.filter((l) => {
    const c = itemById(l.itemId)?.category;
    if (!c) return false;
    if (cat === 'accessory') return true;
    if (cat === 'dress') return c !== 'top' && c !== 'bottom' && c !== 'dress';
    if (cat === 'top' || cat === 'bottom') return c !== cat && c !== 'dress';
    return c !== cat;
  });
  const set = state.settings.avatar ? PLACE_PHOTO : PLACE;
  const p = set[cat] || set.top;
  const l = { id: uid(), itemId: item.id, x: p.x, y: p.y, w: p.w, rot: 0, flip: false };
  layers.push(l);
  selected = l.id;
  renderStage();
}

$('#rngSize').addEventListener('input', (e) => {
  const l = selectedLayer();
  if (!l) return;
  l.w = Number(e.target.value);
  renderStage();
});
$('#rngRot').addEventListener('input', (e) => {
  const l = selectedLayer();
  if (!l) return;
  l.rot = Number(e.target.value);
  renderStage();
});
$('#btnFlip').addEventListener('click', () => {
  const l = selectedLayer();
  if (l) { l.flip = !l.flip; renderStage(); }
});
$('#btnFront').addEventListener('click', () => {
  const l = selectedLayer();
  if (!l) return;
  layers = layers.filter((x) => x !== l).concat(l);
  renderStage();
});
$('#btnBack').addEventListener('click', () => {
  const l = selectedLayer();
  if (!l) return;
  layers = [l].concat(layers.filter((x) => x !== l));
  renderStage();
});
$('#btnDel').addEventListener('click', () => {
  layers = layers.filter((l) => l.id !== selected);
  selected = null;
  renderStage();
});
$('#btnClear').addEventListener('click', () => {
  layers = [];
  selected = null;
  renderStage();
});
stage.addEventListener('wheel', (e) => {
  const l = selectedLayer();
  if (!l) return;
  e.preventDefault();
  l.w = Math.min(95, Math.max(8, l.w * (e.deltaY < 0 ? 1.05 : 0.95)));
  renderStage();
}, { passive: false });
stage.addEventListener('pointerdown', (e) => {
  if (e.target === stage || e.target.classList.contains('bg')) {
    selected = null;
    renderStage();
  }
});

/* ---- Avatar photo ---- */
$('#btnAvatar').addEventListener('click', () => $('#avatarFile').click());
$('#btnMannequin').addEventListener('click', async () => {
  tryon = { current: null, history: [] };
  state.settings.avatar = null;
  state.settings.useMannequin = true;
  await persist();
  renderStage();
});
$('#avatarFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const img = await loadImage(await readFile(file));
  const s = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  tryon = { current: null, history: [] };
  state.settings.avatar = c.toDataURL('image/jpeg', 0.88);
  state.settings.useMannequin = false;
  await persist();
  renderStage();
});

/* ============ Garde-robe ============ */
function fillCatSelect(sel, withAll) {
  sel.innerHTML = '';
  if (withAll) sel.append(h('option', { value: '' }, 'Toutes les catégories'));
  for (const [k, v] of Object.entries(CATS)) sel.append(h('option', { value: k }, v));
}

function renderWardrobe() {
  const f = $('#filterCat').value;
  const grid = $('#itemGrid');
  grid.innerHTML = '';
  const list = state.items.filter((i) => !f || i.category === f);
  $('#emptyHint').style.display = state.items.length ? 'none' : 'block';
  for (const item of list) {
    const card = h('div', { class: 'item', title: 'Cliquer pour essayer' },
      item.url ? h('button', { class: 'lnk', title: 'Ouvrir la page du produit', onclick: (e) => { e.stopPropagation(); window.open(item.url); } }, '↗') : null,
      h('button', { class: 'x', title: 'Supprimer', onclick: async (e) => {
        e.stopPropagation();
        if (!confirm(`Supprimer « ${item.name} » ?`)) return;
        state.items = state.items.filter((i) => i.id !== item.id);
        layers = layers.filter((l) => l.itemId !== item.id);
        await persist();
        renderWardrobe();
        renderStage();
      } }, '×'),
      h('img', { src: item.png, alt: item.name }),
      h('div', { class: 'nm' }, item.name),
      h('div', { class: 'pr' }, CATS[item.category] + (item.price ? ' · ' + eur.format(item.price) : ''))
    );
    card.addEventListener('click', () => (mode === 'ai' ? aiTryOn(item) : addLayer(item)));
    grid.append(card);
  }
}
$('#filterCat').addEventListener('change', renderWardrobe);

/* ============ Import / découpe du fond ============ */
function readFile(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(new Error('Lecture impossible'));
    r.readAsDataURL(file);
  });
}
function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Image illisible'));
    img.src = src;
  });
}

// Supprime le fond uni (typique des photos produit) par remplissage depuis les bords.
function removeBackground(ctx, w, h, tol) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  let r = 0, g = 0, b = 0;
  for (const p of corners) {
    if (d[p * 4 + 3] < 10) return; // déjà transparent
    r += d[p * 4]; g += d[p * 4 + 1]; b += d[p * 4 + 2];
  }
  r /= 4; g /= 4; b /= 4;
  const close = (p) => {
    const i = p * 4;
    const dr = d[i] - r, dg = d[i + 1] - g, db = d[i + 2] - b;
    return Math.sqrt(dr * dr + dg * dg + db * db) <= tol;
  };
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;
  const push = (p) => {
    if (!seen[p] && close(p)) { seen[p] = 1; stack[sp++] = p; }
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp > 0) {
    const p = stack[--sp];
    d[p * 4 + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  // léger adoucissement du bord
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (d[p * 4 + 3] === 255 && (d[(p - 1) * 4 + 3] === 0 || d[(p + 1) * 4 + 3] === 0 || d[(p - w) * 4 + 3] === 0 || d[(p + w) * 4 + 3] === 0)) {
        d[p * 4 + 3] = 170;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function cropToContent(c) {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = c;
  const d = ctx.getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return c;
  const pad = 2;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d').drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function buildCutout(img, remove, tol) {
  const s = Math.min(1, 700 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s));
  c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  if (remove) removeBackground(ctx, c.width, c.height, tol);
  return cropToContent(c);
}

function renderPreview() {
  const pv = $('#preview');
  const ctx = pv.getContext('2d');
  ctx.clearRect(0, 0, pv.width, pv.height);
  if (!draft.orig) { draft.canvas = null; return; }
  draft.canvas = buildCutout(draft.orig, $('#fRemoveBg').checked, Number($('#fTol').value));
  const s = Math.min(pv.width / draft.canvas.width, pv.height / draft.canvas.height);
  const w = draft.canvas.width * s, hh = draft.canvas.height * s;
  ctx.drawImage(draft.canvas, (pv.width - w) / 2, (pv.height - hh) / 2, w, hh);
}

function guessCategory(t = '') {
  t = t.toLowerCase();
  if (/robe|dress|kleid/.test(t)) return 'dress';
  if (/veste|manteau|blouson|jacket|coat|parka|doudoune|blazer|jacke|mantel/.test(t)) return 'outerwear';
  if (/chaussure|basket|sneaker|botte|boot|sandale|shoe|schuh/.test(t)) return 'shoes';
  if (/jean|pantalon|short|jupe|skirt|jogging|legging|hose|trouser|pants/.test(t)) return 'bottom';
  if (/sac|bonnet|chapeau|écharpe|echarpe|ceinture|lunettes|bag|hat|scarf|belt/.test(t)) return 'accessory';
  return 'top';
}

function openDialog() {
  draft = { orig: null, canvas: null, url: '', shop: '' };
  for (const id of ['urlInput', 'fName', 'fPrice']) $('#' + id).value = '';
  $('#fCat').value = 'top';
  $('#fStyle').value = 'casual';
  $('#fWarm').value = '2';
  $('#fRemoveBg').checked = true;
  $('#fTol').value = 40;
  $('#dlgStatus').textContent = '';
  renderPreview();
  $('#dlg').showModal();
}

async function setDraftImage(src) {
  draft.orig = await loadImage(src);
  renderPreview();
}

$('#btnAdd').addEventListener('click', openDialog);
$('#btnCancel').addEventListener('click', () => $('#dlg').close());
$('#fileInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    await setDraftImage(await readFile(file));
    if (!$('#fName').value) $('#fName').value = file.name.replace(/\.[^.]+$/, '');
    $('#dlgStatus').textContent = 'Image chargée.';
  } catch (err) { $('#dlgStatus').textContent = err.message; }
});
$('#btnFetch').addEventListener('click', async () => {
  const url = $('#urlInput').value.trim();
  if (!url) return;
  $('#dlgStatus').textContent = 'Import en cours…';
  const res = await window.api.fetchProduct(url);
  if (!res.ok) { $('#dlgStatus').textContent = res.error; return; }
  try {
    await setDraftImage(res.image);
    draft.url = url;
    draft.shop = res.shop;
    $('#fName').value = (res.title || '').slice(0, 80);
    if (res.price != null) $('#fPrice').value = res.price;
    $('#fCat').value = guessCategory(res.title);
    $('#dlgStatus').textContent = `Importé depuis ${res.shop}. Vérifie la découpe.`;
  } catch (err) { $('#dlgStatus').textContent = err.message; }
});
let tolTimer;
$('#fTol').addEventListener('input', () => { clearTimeout(tolTimer); tolTimer = setTimeout(renderPreview, 120); });
$('#fRemoveBg').addEventListener('change', renderPreview);

$('#btnSaveItem').addEventListener('click', async () => {
  if (!draft.canvas) { $('#dlgStatus').textContent = 'Choisis d\'abord une image.'; return; }
  const item = {
    id: uid(),
    name: $('#fName').value.trim() || 'Vêtement',
    category: $('#fCat').value,
    style: $('#fStyle').value,
    warmth: Number($('#fWarm').value),
    price: $('#fPrice').value === '' ? null : Number($('#fPrice').value),
    url: draft.url,
    shop: draft.shop,
    png: draft.canvas.toDataURL('image/png'),
    orig: toJpeg(draft.orig, 1024),
  };
  state.items.push(item);
  await persist();
  $('#dlg').close();
  renderWardrobe();
  addLayer(item);
});

/* ============ Style Assistant ============ */
function renderEventChips() {
  const box = $('#eventChips');
  box.innerHTML = '';
  for (const ev of EVENTS) {
    box.append(h('button', { class: 'chip' + (ev.id === eventId ? ' on' : ''), onclick: () => { eventId = ev.id; renderEventChips(); } }, ev.label));
  }
}

function renderWeather() {
  const box = $('#weatherCard');
  if (!weather) { box.textContent = 'Clique sur « Météo » pour charger la météo.'; return; }
  box.innerHTML = '';
  box.append(h('b', {}, `${weather.temp} °C`), ' · ', weather.label + (weather.rain ? ' (pluie)' : ''), h('div', { class: 'hint small' }, weather.city));
}

$('#btnWeather').addEventListener('click', async () => {
  const city = $('#city').value.trim() || 'Bonn';
  state.settings.city = city;
  $('#weatherCard').textContent = 'Chargement…';
  const res = await window.api.weather(city);
  if (!res.ok) { $('#weatherCard').textContent = res.error; weather = null; return; }
  weather = res;
  renderWeather();
  persist();
});

const targetWarmth = (t) => (t <= 8 ? 3 : t <= 16 ? 2 : 1);
function scoreItem(item, ev, tw) {
  let s = 0;
  if (item.style === ev.style) s += 3;
  else if (item.style === 'casual' && (ev.id === 'out' || ev.id === 'work')) s += 0.5;
  s -= Math.abs((item.warmth || 2) - tw) * 1.5;
  return s;
}

function buildOutfits() {
  const ev = EVENTS.find((e) => e.id === eventId);
  const temp = weather ? weather.temp : 18;
  const rain = weather ? weather.rain : false;
  const tw = targetWarmth(temp);
  const by = {};
  for (const cat of Object.keys(CATS)) {
    by[cat] = state.items.filter((i) => i.category === cat).sort((a, b) => scoreItem(b, ev, tw) - scoreItem(a, ev, tw));
  }
  const cold = temp <= 16 || rain;
  const outfits = [];
  const seen = new Set();
  for (let i = 0; i < 3; i++) {
    const parts = [];
    const useDress = by.dress.length && (!by.top.length || !by.bottom.length || i === 2);
    if (useDress) parts.push(by.dress[i % by.dress.length]);
    else if (by.top.length && by.bottom.length) parts.push(by.top[i % by.top.length], by.bottom[i % by.bottom.length]);
    if (!parts.length) continue;
    if (by.shoes.length) parts.push(by.shoes[i % by.shoes.length]);
    if (cold && by.outerwear.length) parts.push(by.outerwear[i % by.outerwear.length]);
    const key = parts.map((p) => p.id).sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    outfits.push(parts);
  }
  const notes = [];
  if (!by.top.length && !by.dress.length) notes.push('Ajoute au moins un haut ou une robe.');
  else if (!by.dress.length && !by.bottom.length) notes.push('Ajoute un bas pour compléter les tenues.');
  if (cold && !by.outerwear.length) notes.push(rain ? 'Il te manque une veste imperméable.' : `À ${temp} °C, il te manque une veste ou un manteau.`);
  if (!by.shoes.length && outfits.length) notes.push('Aucune paire de chaussures dans le panier.');
  return { outfits, notes, ev, temp, rain };
}

$('#btnSuggest').addEventListener('click', () => {
  const box = $('#suggestions');
  box.innerHTML = '';
  const { outfits, notes, ev, temp, rain } = buildOutfits();
  if (!weather) box.append(h('p', { class: 'hint small' }, 'Météo non chargée : je pars sur 18 °C.'));
  outfits.forEach((parts, i) => {
    const total = parts.reduce((s, p) => s + (Number(p.price) || 0), 0);
    box.append(h('div', { class: 'suggest' },
      h('div', { class: 'thumbs' }, parts.map((p) => h('img', { src: p.png, alt: p.name, title: p.name }))),
      h('div', { class: 'why' }, `Tenue ${i + 1} · ${ev.label}, ${temp} °C${rain ? ', pluie' : ''}${total ? ' · ' + eur.format(total) : ''}`),
      h('button', { class: 'btn', onclick: () => wearOutfit(parts) }, 'Essayer')
    ));
  });
  for (const n of notes) box.append(h('p', { class: 'hint small' }, '• ' + n));
  if (!outfits.length && !notes.length) box.append(h('p', { class: 'hint small' }, 'Pas assez de vêtements dans le panier.'));
});

/* ============ Looks ============ */
function renderLooks() {
  const box = $('#looksList');
  box.innerHTML = '';
  if (!state.looks.length) { box.append(h('p', { class: 'hint small' }, 'Aucun look enregistré.')); return; }
  for (const look of state.looks) {
    box.append(h('div', { class: 'look' },
      h('div', {}, look.name, h('small', {}, `${look.layers.length} pièces${look.total ? ' · ' + eur.format(look.total) : ''}`)),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => {
          layers = look.layers.filter((l) => itemById(l.itemId)).map((l) => ({ ...l, id: uid() }));
          selected = null;
          renderStage();
        } }, 'Ouvrir'),
        h('button', { class: 'btn danger', onclick: async () => {
          state.looks = state.looks.filter((x) => x.id !== look.id);
          await persist();
          renderLooks();
        } }, '×'))
    ));
  }
}

$('#btnSaveLook').addEventListener('click', async () => {
  if (!layers.length) return;
  const total = layers.reduce((s, l) => s + (Number(itemById(l.itemId)?.price) || 0), 0);
  state.looks.push({ id: uid(), name: $('#lookName').value.trim() || `Look ${state.looks.length + 1}`, layers: layers.map((l) => ({ ...l })), total });
  $('#lookName').value = '';
  await persist();
  renderLooks();
});

$('#btnExport').addEventListener('click', async () => {
  const bg = await loadImage(avatarSrc());
  const W = 600, H = Math.round(600 * (bg.naturalHeight / bg.naturalWidth));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const s = Math.max(W / bg.naturalWidth, H / bg.naturalHeight); // cover
  ctx.drawImage(bg, (W - bg.naturalWidth * s) / 2, (H - bg.naturalHeight * s) / 2, bg.naturalWidth * s, bg.naturalHeight * s);
  const order = layers.map((l, idx) => ({ l, idx, item: itemById(l.itemId) })).filter((o) => o.item)
    .sort((a, b) => (Z[a.item.category] || 3) * 10 + a.idx - ((Z[b.item.category] || 3) * 10 + b.idx));
  for (const { l, item } of order) {
    const img = await loadImage(item.png);
    const w = (l.w / 100) * W;
    const hh = w * (img.naturalHeight / img.naturalWidth);
    ctx.save();
    ctx.translate((l.x / 100) * W, (l.y / 100) * H);
    ctx.rotate((l.rot * Math.PI) / 180);
    ctx.scale(l.flip ? -1 : 1, 1);
    ctx.drawImage(img, -w / 2, -hh / 2, w, hh);
    ctx.restore();
  }
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = ($('#lookName').value.trim() || 'look') + '.png';
  a.click();
});

/* ============ Démarrage ============ */
(async function init() {
  state = await window.api.load();
  if (!state.settings.avatar && !state.settings.useMannequin && window.DEFAULT_AVATAR) {
    state.settings.avatar = window.DEFAULT_AVATAR;
    persist();
  }
  fillCatSelect($('#filterCat'), true);
  fillCatSelect($('#fCat'), false);
  $('#city').value = state.settings.city || 'Bonn';
  renderEventChips();
  renderWardrobe();
  renderLooks();
  renderWeather();
  renderStage();
})();


/* ============ Essayage IA ============ */
function toJpeg(img, max) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s));
  c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}

async function garmentImage(item) {
  if (item.orig) return item.orig;
  return toJpeg(await loadImage(item.png), 1024); // anciens articles : PNG sur fond blanc
}

async function aiTryOn(item, quiet = false) {
  if (busy) return false;
  const category = AI_CAT[item.category];
  if (!category) {
    if (!quiet) alert("L'essayage IA ne gère pas les chaussures/accessoires : ils sont ajoutés en aperçu 2D.");
    addLayer(item);
    return true;
  }
  if (!(await window.api.hasKey())) { openSettings(); return false; }
  const base = tryon.current || state.settings.avatar;
  if (!base) { alert("Ajoute d'abord ta photo (bouton « Ma photo »), de face, bras le long du corps."); return false; }
  busy = `Essayage IA : « ${item.name} »… (10 à 40 s)`;
  renderStage();
  let res;
  try {
    res = await window.api.tryOn({ model: base, garment: await garmentImage(item), category });
  } catch (err) {
    res = { ok: false, error: err.message };
  }
  busy = null;
  if (!res.ok) { renderStage(); alert(res.error); return false; }
  tryon.history.push(tryon.current);
  tryon.current = res.image;
  layers = [];
  selected = null;
  renderStage();
  return true;
}

async function wearOutfit(parts) {
  if (mode !== 'ai') { layers = []; selected = null; parts.forEach(addLayer); return; }
  const order = ['dress', 'top', 'bottom', 'outerwear'];
  const ai = order.map((c) => parts.find((p) => p.category === c)).filter(Boolean);
  for (const p of ai) if (!(await aiTryOn(p, true))) return;
  for (const p of parts.filter((p) => !AI_CAT[p.category])) addLayer(p); // chaussures/accessoires en 2D
}

$('#mode').addEventListener('change', async (e) => {
  mode = e.target.value;
  if (mode === 'ai' && !(await window.api.hasKey())) openSettings();
});
$('#btnUndoAI').addEventListener('click', () => {
  if (!tryon.history.length) { tryon.current = null; renderStage(); return; }
  tryon.current = tryon.history.pop();
  renderStage();
});

/* ---- Réglages (clé API) ---- */
function openSettings() {
  $('#keyInput').value = '';
  $('#keyStatus').textContent = '';
  window.api.hasKey().then((has) => { $('#keyStatus').textContent = has ? 'Une clé est déjà enregistrée.' : 'Aucune clé enregistrée.'; });
  $('#dlgSettings').showModal();
}
$('#btnSettings').addEventListener('click', openSettings);
$('#btnKeyClose').addEventListener('click', () => $('#dlgSettings').close());
$('#btnKeySave').addEventListener('click', async () => {
  const v = $('#keyInput').value.trim();
  if (!v) { $('#keyStatus').textContent = 'Colle ta clé API.'; return; }
  const r = await window.api.setKey(v);
  $('#keyInput').value = '';
  $('#keyStatus').textContent = r.encrypted ? 'Clé enregistrée (chiffrée).' : 'Clé enregistrée (non chiffrée : chiffrement système indisponible).';
});
$('#btnKeyClear').addEventListener('click', async () => {
  await window.api.setKey('');
  $('#keyStatus').textContent = 'Clé supprimée.';
});
$('#btnKeyTest').addEventListener('click', async () => {
  $('#keyStatus').textContent = 'Test…';
  const r = await window.api.testKey();
  $('#keyStatus').textContent = r.ok ? `Clé valide. Crédits : ${r.info}` : r.error;
});
