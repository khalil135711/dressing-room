const { app, BrowserWindow, ipcMain, net, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const storeFile = () => path.join(app.getPath('userData'), 'data.json');
const DEFAULT_STATE = { items: [], looks: [], settings: { city: 'Bonn', avatar: null } };

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#f6f1ea',
    title: "Cabine d'essayage virtuelle",
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ---------- Stockage local (JSON dans userData) ---------- */
ipcMain.handle('store:load', () => {
  try {
    const raw = JSON.parse(fs.readFileSync(storeFile(), 'utf8'));
    return { ...DEFAULT_STATE, ...raw, settings: { ...DEFAULT_STATE.settings, ...(raw.settings || {}) } };
  } catch {
    return DEFAULT_STATE;
  }
});

ipcMain.handle('store:save', (_e, data) => {
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
  const tmp = storeFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, storeFile());
  return true;
});

/* ---------- Import produit depuis un lien ---------- */
async function timedFetch(url, opts = {}, ms = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await net.fetch(url, { ...opts, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

function parseMeta(html) {
  const map = {};
  const tags = html.match(/<meta\s+[^>]*>/gi) || [];
  for (const tag of tags) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag);
    const val = /content\s*=\s*["']([^"']*)["']/i.exec(tag);
    if (key && val && !(key[1].toLowerCase() in map)) map[key[1].toLowerCase()] = val[1];
  }
  return map;
}

function decodeEntities(s = '') {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function findPrice(html, meta) {
  const cand =
    meta['product:price:amount'] || meta['og:price:amount'] || meta['twitter:data1'] || null;
  let raw = cand;
  if (!raw) {
    const ld = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
    for (const block of ld) {
      const m = /"price"\s*:\s*"?([\d.,]+)"?/i.exec(block);
      if (m) {
        raw = m[1];
        break;
      }
    }
  }
  if (!raw) return null;
  const n = parseFloat(String(raw).replace(/[^\d.,]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

ipcMain.handle('product:fetch', async (_e, url) => {
  try {
    if (!/^https?:\/\//i.test(url)) throw new Error('Lien invalide (http/https requis).');
    const res = await timedFetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr,en;q=0.8' } });
    if (!res.ok) throw new Error(`Le site a répondu ${res.status}. Certains shops bloquent les apps : télécharge l'image et importe-la manuellement.`);
    const html = (await res.text()).slice(0, 2_000_000);
    const meta = parseMeta(html);
    const title = decodeEntities(meta['og:title'] || (/<title[^>]*>([^<]*)<\/title>/i.exec(html) || [])[1] || '').trim();
    const imgRaw = meta['og:image'] || meta['og:image:secure_url'] || meta['twitter:image'];
    if (!imgRaw) throw new Error("Aucune image produit trouvée sur cette page. Importe l'image manuellement.");
    const imgUrl = new URL(decodeEntities(imgRaw), url).toString();
    const imgRes = await timedFetch(imgUrl, { headers: { 'User-Agent': UA, Referer: url } });
    if (!imgRes.ok) throw new Error(`Image inaccessible (${imgRes.status}).`);
    const type = imgRes.headers.get('content-type') || 'image/jpeg';
    if (!type.startsWith('image/')) throw new Error("Le lien d'image ne renvoie pas une image.");
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length > 10 * 1024 * 1024) throw new Error('Image trop grande (>10 Mo).');
    return {
      ok: true,
      title,
      price: findPrice(html, meta),
      shop: new URL(url).hostname.replace(/^www\./, ''),
      image: `data:${type};base64,${buf.toString('base64')}`,
    };
  } catch (err) {
    return { ok: false, error: err.name === 'AbortError' ? 'Délai dépassé.' : err.message };
  }
});

/* ---------- Météo (Open-Meteo, sans clé API) ---------- */
function describeCode(c) {
  if (c === 0) return 'Ciel dégagé';
  if (c <= 3) return 'Nuageux';
  if (c === 45 || c === 48) return 'Brouillard';
  if (c >= 51 && c <= 57) return 'Bruine';
  if (c >= 61 && c <= 67) return 'Pluie';
  if (c >= 71 && c <= 77) return 'Neige';
  if (c >= 80 && c <= 82) return 'Averses';
  if (c >= 95) return 'Orage';
  return 'Variable';
}

ipcMain.handle('weather:get', async (_e, city) => {
  try {
    const g = await (
      await timedFetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr`
      )
    ).json();
    const place = g.results && g.results[0];
    if (!place) throw new Error(`Ville introuvable : ${city}`);
    const w = await (
      await timedFetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
          `&current=temperature_2m,weather_code,precipitation&timezone=auto`
      )
    ).json();
    const cur = w.current;
    const code = cur.weather_code;
    const rain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 || cur.precipitation > 0;
    return {
      ok: true,
      city: `${place.name}${place.country ? ', ' + place.country : ''}`,
      temp: Math.round(cur.temperature_2m),
      label: describeCode(code),
      rain,
    };
  } catch (err) {
    return { ok: false, error: err.message || 'Météo indisponible (pas de connexion ?)' };
  }
});


/* ---------- Essayage IA (FASHN API) ---------- */
// La clé API reste dans le processus principal (chiffrée avec safeStorage si disponible).
const keyFile = () => path.join(app.getPath('userData'), 'fashn.key');
const FASHN = 'https://api.fashn.ai/v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readKey() {
  try {
    const buf = fs.readFileSync(keyFile());
    if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(buf);
    return buf.toString('utf8');
  } catch {
    return '';
  }
}

ipcMain.handle('key:set', (_e, key) => {
  key = String(key || '').trim();
  if (!key) {
    try { fs.unlinkSync(keyFile()); } catch {}
    return { ok: true, has: false };
  }
  fs.mkdirSync(path.dirname(keyFile()), { recursive: true });
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key) : Buffer.from(key, 'utf8');
  fs.writeFileSync(keyFile(), data, { mode: 0o600 });
  return { ok: true, has: true, encrypted: safeStorage.isEncryptionAvailable() };
});

ipcMain.handle('key:has', () => !!readKey());

ipcMain.handle('key:test', async () => {
  try {
    const key = readKey();
    if (!key) throw new Error('Aucune clé enregistrée.');
    const r = await timedFetch(`${FASHN}/credits`, { headers: { Authorization: `Bearer ${key}` } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(apiError(j) || `Clé refusée (${r.status}).`);
    return { ok: true, info: JSON.stringify(j.credits ?? j) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

function apiError(j) {
  const e = j && (j.error || j.message);
  if (!e) return '';
  return typeof e === 'string' ? e : e.message || JSON.stringify(e);
}

ipcMain.handle('tryon:run', async (_e, { model, garment, category }) => {
  try {
    const key = readKey();
    if (!key) throw new Error('Clé API manquante. Ouvre ⚙ Réglages.');
    const headers = { Authorization: `Bearer ${key}` };
    const r = await timedFetch(
      `${FASHN}/run`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_name: 'tryon-v1.6',
          inputs: { model_image: model, garment_image: garment, category },
        }),
      },
      60000
    );
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) throw new Error(apiError(j) || `Erreur API (${r.status}). Vérifie la clé et tes crédits.`);

    const deadline = Date.now() + 150000;
    while (Date.now() < deadline) {
      await sleep(3000);
      const sr = await timedFetch(`${FASHN}/status/${j.id}`, { headers });
      const s = await sr.json().catch(() => ({}));
      if (s.status === 'completed') {
        const out = Array.isArray(s.output) ? s.output[0] : s.output;
        if (!out) throw new Error('Résultat vide.');
        if (String(out).startsWith('data:')) return { ok: true, image: out };
        const ir = await timedFetch(out, {}, 30000);
        if (!ir.ok) throw new Error(`Image résultat inaccessible (${ir.status}).`);
        const type = ir.headers.get('content-type') || 'image/png';
        return { ok: true, image: `data:${type};base64,${Buffer.from(await ir.arrayBuffer()).toString('base64')}` };
      }
      if (s.status === 'failed') throw new Error(apiError(s) || 'Essayage échoué (essaie une photo plus nette, de face).');
    }
    throw new Error('Délai dépassé (150 s).');
  } catch (err) {
    return { ok: false, error: err.name === 'AbortError' ? 'Délai dépassé.' : err.message };
  }
});
