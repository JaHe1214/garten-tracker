'use strict';

const CATEGORIES = ['Schnittblume', 'Gemüse', 'Kräuter', 'Obst', 'Strauch', 'Baum'];
const WOODY = ['Strauch', 'Baum'];
const ICONS = { 'Schnittblume': '💐', 'Gemüse': '🥕', 'Kräuter': '🌿', 'Obst': '🍓', 'Strauch': '🍃', 'Baum': '🌳' };
const STATUS = ['Gesät', 'Gekeimt', 'Pikiert', 'Abgehärtet', 'Ausgepflanzt', 'Blüht', 'Erntereif', 'Abgeschlossen', 'Fehlgeschlagen'];
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const THEMES = [
  ['', 'Gartengrün', ['#f4f5ef', '#2f6b3a', '#7fc58a']],
  ['altrosa', 'Altrosa', ['#f8f0ef', '#a65a68', '#e3a1ad']],
  ['mint', 'Mint', ['#eef7f3', '#2a7d65', '#7fd1b3']],
  ['mix', 'Altrosa & Mint', ['#f7f1ee', '#a65a68', '#6fbfa3']],
];
const UNITS = ['Gramm', 'Stück', 'Stiele', 'Bund', 'kg'];

/* ---------- Speicher (IndexedDB) ---------- */
const STORES = ['seeds', 'plants', 'harvests', 'saves', 'areas', 'settings', 'tasks', 'events'];
const data = { seeds: [], plants: [], harvests: [], saves: [], areas: [], settings: [], tasks: [], events: [] };
let db;
let ready = false;

const done = tx => new Promise((ok, fail) => {
  tx.oncomplete = () => ok();
  tx.onerror = tx.onabort = () => fail(tx.error);
});

async function openDb() {
  const req = indexedDB.open('garten', 4);
  req.onupgradeneeded = () => STORES.filter(s => !req.result.objectStoreNames.contains(s))
    .forEach(s => req.result.createObjectStore(s, { keyPath: 'id' }));
  req.onblocked = () => {
    $('#view').textContent = 'Bitte schließe alle anderen Tabs und Fenster mit der Garten-App. Danach geht es hier automatisch weiter.';
  };
  db = await new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error); });
  // Eine neuere App-Version in einem anderen Tab darf nicht blockiert werden
  db.onversionchange = () => { db.close(); location.reload(); };
  const tx = db.transaction(STORES);
  STORES.forEach(s => { const r = tx.objectStore(s).getAll(); r.onsuccess = () => { data[s] = r.result; }; });
  await done(tx);
}

async function put(store, item) {
  item.id ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  // Erst im Speicher, dann auf die Platte: so bauen schnell aufeinanderfolgende Änderungen immer auf dem neuesten Stand auf
  const list = data[store], i = list.findIndex(x => x.id === item.id), previous = list[i];
  if (i < 0) list.push(item); else list[i] = item;
  try {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(item);
    await done(tx);
  } catch (err) {
    const j = list.indexOf(item);
    if (previous) list[j] = previous; else list.splice(j, 1);
    throw err;
  }
  return item;
}

async function remove(store, id) {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await done(tx);
  data[store] = data[store].filter(x => x.id !== id);
}

const byId = (store, id) => data[store].find(x => x.id === id);

/* ---------- Helfer ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const fmt = s => s ? s.split('-').reverse().join('.') : '';
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + Number(n)); return iso(d); };
const monthNames = list => (list || []).map(m => MONTHS[m]).join(', ');
const dayRange = (from, to) => {
  const values = [...new Set([from, to].filter(Boolean))].sort((a, b) => a - b);
  return values.length ? values.join('–') + ' Tage' : '';
};
const isActive = p => !['Abgeschlossen', 'Fehlgeschlagen'].includes(p.status);

const card = (href, title, sub, photo, icon) =>
  `<a class="card" href="${esc(href)}">${photo ? `<img src="${esc(photo)}" alt="">` : `<span>${icon || ''}</span>`}<div>${esc(title)}<small>${esc(sub)}</small></div></a>`;
const details = rows => '<dl>' + rows.filter(r => r[1] || r[1] === 0).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('') + '</dl>';
const empty = text => `<p class="muted">${text}</p>`;

/* ---------- Formulare ---------- */
function field(f, value, item = {}) {
  const [name, label, type = 'text', options] = f;
  if (type === 'range') { // zwei Zahlenfelder nebeneinander: [von, bis]
    const [to] = [options];
    return `<fieldset>${label}<div class="pair"><label>von<input type="number" name="${name}" value="${esc(value)}" step="any" min="0" inputmode="decimal"></label><label>bis<input type="number" name="${to}" value="${esc(item[to])}" step="any" min="0" inputmode="decimal"></label></div></fieldset>`;
  }
  if (type === 'months') {
    return `<fieldset>${label}<div class="months">${MONTHS.map((m, i) =>
      `<label><input type="checkbox" name="${name}" value="${i}" ${(value || []).includes(i) ? 'checked' : ''}>${m}</label>`).join('')}</div></fieldset>`;
  }
  if (type === 'checkbox') return `<label><input type="checkbox" name="${name}" ${value ? 'checked' : ''}>${label}</label>`;
  let input;
  if (type === 'select') {
    input = `<select name="${name}">${options.map(o => {
      const [v, text] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(text)}</option>`;
    }).join('')}</select>`;
  } else if (type === 'textarea') input = `<textarea name="${name}" rows="3">${esc(value)}</textarea>`;
  else if (type === 'photo') input = `<input type="file" name="${name}" accept="image/*">`;
  else input = `<input type="${type}" name="${name}" value="${esc(value)}" ${type === 'number' ? 'step="any" min="0" inputmode="decimal"' : ''} ${name === 'name' ? 'required' : ''}>`;
  return `<label>${label}${input}</label>`;
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  return canvas.toDataURL('image/jpeg', 0.75);
}

function form(title, fields, item, save) {
  $('#title').textContent = title;
  $('#back').hidden = false;
  $('#view').innerHTML = `<form>${fields.map(f => field(f, item[f[0]], item)).join('')}<div class="actions"><button>Speichern</button></div></form>`;
  window.scrollTo(0, 0);
  $('#view form').onsubmit = async e => {
    e.preventDefault();
    const button = e.target.querySelector('button');
    button.disabled = true;
    try {
      const fd = new FormData(e.target);
      const out = { ...item };
      for (const [name, , type, options] of fields) {
        if (type === 'range') { out[name] = fd.get(name).trim(); out[options] = fd.get(options).trim(); }
        else if (type === 'months') out[name] = fd.getAll(name).map(Number);
        else if (type === 'checkbox') out[name] = fd.has(name);
        else if (type === 'photo') { const file = fd.get(name); if (file && file.size) out[name] = await shrink(file); }
        else out[name] = fd.get(name).trim();
      }
      await save(out);
    } catch (err) {
      button.disabled = false;
      alert('Speichern fehlgeschlagen: ' + (err?.message || err));
    }
  };
}

const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };

const seedFields = [
  ['name', 'Name / Sorte'],
  ['category', 'Kategorie', 'select', CATEGORIES],
  ['source', 'Herkunft', 'select', ['Gekauft', 'Selbst gesammelt', 'Geschenkt']],
  ['brand', 'Händler / Marke'],
  ['hybrid', 'F1-Hybride (nicht sortenecht)', 'checkbox'],
  ['cycle', 'Lebenszyklus', 'select', [['', '– nicht angegeben –'], 'Einjährig', 'Zweijährig', 'Mehrjährig']],
  ['quantity', 'Bestand', 'number'],
  ['unit', 'Einheit', 'select', ['Tütchen', 'Stück', 'Gramm']],
  ['expiry', 'Keimfähig bis', 'date'],
  ['indoor', 'Vorziehen im', 'months'],
  ['direct', 'Direktsaat im', 'months'],
  ['light', 'Standort', 'select', [['', '– nicht angegeben –'], 'Sonnig', 'Halbschatten', 'Schatten']],
  ['soil', 'Boden'],
  ['depth', 'Saattiefe in cm (0 = Lichtkeimer, nicht bedecken)', 'number'],
  ['germDays', 'Tage bis zur Keimung', 'range', 'germDaysMax'],
  ['harvest', 'Ernte / Blüte im', 'months'],
  ['storage', 'Lagerort'],
  ['reorder', 'Nachbestellen', 'checkbox'],
  ['notes', 'Notizen', 'textarea'],
  ['photo', 'Foto der Blüte / Frucht', 'photo'],
];

const plantFields = () => [
  ['name', 'Name'],
  ['category', 'Kategorie', 'select', CATEGORIES],
  ['seedId', 'Saatgut', 'select', [['', '– keines (z. B. gekaufte Pflanze) –'], ...data.seeds.map(s => [s.id, s.name])]],
  ['status', 'Phase', 'select', STATUS],
  ['health', 'Zustand', 'select', ['Gesund', 'Braucht Aufmerksamkeit', 'Krank', 'Erholt']],
  ['perennial', 'Mehrjährig', 'checkbox'],
  ['method', 'Anzucht', 'select', ['Vorgezogen', 'Direktsaat', 'Gekauft / Steckling']],
  ['sowDate', 'Aussaat- / Pflanzdatum', 'date'],
  ['sown', 'Gesäte Samen', 'number'],
  ['germinated', 'Gekeimte Samen', 'number'],
  ['germDate', 'Keimdatum', 'date'],
  ['plantOut', 'Ausgepflanzt am', 'date'],
  ['plantedCount', 'Anzahl ausgepflanzt', 'number'],
  ['matureCount', 'Anzahl ausgewachsen (blühen oder tragen)', 'number'],
  ['location', 'Standort'],
  ['failure', 'Grund bei Fehlschlag'],
  ['notes', 'Notizen (auch Schädlinge, Pflege)', 'textarea'],
  ['photo', 'Foto', 'photo'],
];

const harvestFields = [
  ['date', 'Datum', 'date'],
  ['quantity', 'Menge', 'number'],
  ['unit', 'Einheit', 'select', UNITS],
  ['quality', 'Qualität', 'select', ['Sehr gut', 'Gut', 'Mittel', 'Schlecht']],
  ['use', 'Verwendung', 'select', ['Gegessen', 'Vase', 'Getrocknet', 'Eingemacht', 'Verschenkt', 'Verkauft', 'Kompost']],
  ['stemLength', 'Stiellänge in cm (Schnittblumen)', 'number'],
  ['vaseDays', 'Haltbarkeit in der Vase in Tagen', 'number'],
  ['notes', 'Notizen / Geschmack', 'textarea'],
  ['photo', 'Foto', 'photo'],
];

const editSeed = (seed = { category: 'Gemüse', unit: 'Tütchen' }) =>
  form(seed.id ? 'Saatgut bearbeiten' : 'Neues Saatgut', seedFields, seed, async s => go('#saatgut/' + (await put('seeds', s)).id));

// Es können nie mehr Pflanzen in einer späteren Stufe sein als in der davor
function checkCounts(p) {
  const steps = [['gesät', p.sown], ['gekeimt', p.germinated], ['ausgepflanzt', p.plantedCount], ['ausgewachsen', p.matureCount]]
    .filter(([, n]) => n !== '' && n != null).map(([label, n]) => [label, Number(n)]);
  for (let i = 1; i < steps.length; i++) {
    if (steps[i][1] > steps[i - 1][1]) throw new Error(`Es können nicht mehr ${steps[i][0]} (${steps[i][1]}) sein als ${steps[i - 1][0]} (${steps[i - 1][1]}).`);
  }
}

const EARLY = ['Gesät', 'Gekeimt', 'Pikiert', 'Abgehärtet'];

// Geerntet werden kann erst, wenn die Pflanze ausgepflanzt ist (und die Anzahl feststeht)
function harvestBlock(p) {
  if (EARLY.includes(p.status)) return 'Diese Pflanze ist noch nicht ausgepflanzt. Tippe zuerst auf „Ausgepflanzt“. (Auch Töpfe auf der Fensterbank zählen: Wähle dort als Standort den Topf.)';
  if (!(Number(p.plantedCount) > 0) && (p.sown || p.germinated)) return 'Trage zuerst ein, wie viele Pflanzen ausgepflanzt sind.';
  return '';
}

const editPlant = plant =>
  form(plant.id ? 'Pflanze bearbeiten' : 'Neue Pflanze', plantFields(), plant, async p => {
    checkCounts(p);
    if (['Ausgepflanzt', 'Blüht', 'Erntereif'].includes(p.status) && (p.sown || p.germinated) && !(Number(p.plantedCount) > 0)) {
      throw new Error('Bei dieser Phase muss „Anzahl ausgepflanzt“ eingetragen sein.');
    }
    go('#pflanzen/' + (await put('plants', p)).id);
  });

const newPlant = (seed) => editPlant({
  name: seed?.name || '', category: seed?.category || 'Gemüse', seedId: seed?.id || '', perennial: seed?.cycle === 'Mehrjährig' || WOODY.includes(seed?.category), status: 'Gesät', sowDate: today(),
  method: seed && !seed.indoor?.length && seed.direct?.length ? 'Direktsaat' : 'Vorgezogen',
});

const EVENT_TYPES = ['Rückschnitt', 'Blüte', 'Fruchtansatz', 'Düngung', 'Sonstiges'];
const EVENT_ICONS = { 'Rückschnitt': '✂️', 'Blüte': '🌸', 'Fruchtansatz': '🍒', 'Düngung': '🧪', 'Sonstiges': '📝' };
const editEvent = (plant, e) => form('Ereignis', [
  ['type', 'Was ist passiert?', 'select', EVENT_TYPES],
  ['date', 'Datum', 'date'],
  ['notes', 'Notizen (z. B. wie stark geschnitten, Fruchtmenge)', 'textarea'],
  ['photo', 'Foto', 'photo'],
], e || { plantId: plant.id, type: 'Rückschnitt', date: today() }, async out => { await put('events', out); go('#pflanzen/' + plant.id); });

const editTask = (t = { due: '' }) => form(t.id ? 'Aufgabe bearbeiten' : 'Neue Aufgabe', [
  ['name', 'Aufgabe'],
  ['due', 'Fällig am (optional)', 'date'],
  ['plantId', 'Zu Pflanze (optional)', 'select', [['', '– keine –'], ...[...data.plants].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(p => [p.id, p.name])]],
  ['notes', 'Notizen', 'textarea'],
], t, async out => { await put('tasks', out); go(location.hash.startsWith('#aufgabe') ? '#aufgaben' : location.hash.startsWith('#pflanzen/') ? location.hash : '#heute'); });

const editHarvest = (plant, h) => form('Ernte', harvestFields,
  h || { plantId: plant.id, date: today(), unit: plant.category === 'Schnittblume' ? 'Stiele' : 'Gramm', use: plant.category === 'Schnittblume' ? 'Vase' : 'Gegessen', quality: 'Gut' },
  async out => { await put('harvests', out); go('#pflanzen/' + plant.id); });

function saveSeeds(plant) {
  const parent = byId('seeds', plant.seedId);
  const own = data.seeds.filter(s => s.source === 'Selbst gesammelt');
  form('Samen sammeln', [
    ['date', 'Datum', 'date'],
    ['quantity', 'Menge', 'number'],
    ['unit', 'Einheit', 'select', ['Gramm', 'Stück', 'Tütchen']],
    ['target', 'Ins Saatgut übernehmen', 'select', [['', 'Als neuen Eintrag anlegen'], ...own.map(s => [s.id, `Zu „${s.name}“ addieren (${s.unit})`])]],
    ['notes', 'Notizen', 'textarea'],
  ], { date: today(), unit: 'Gramm' }, async out => {
    let seed = byId('seeds', out.target);
    if (seed && seed.unit !== out.unit) throw new Error(`Der Eintrag wird in ${seed.unit} geführt.`);
    if (seed) {
      await put('seeds', { ...seed, quantity: String(Number(seed.quantity || 0) + Number(out.quantity || 0)) });
    } else {
      const base = parent || { name: plant.name, category: plant.category };
      const { id, expiry, brand, reorder, ...copy } = base;
      seed = await put('seeds', {
        ...copy, name: `${plant.name} (Ernte ${out.date.slice(0, 4)})`, source: 'Selbst gesammelt',
        quantity: out.quantity, unit: out.unit, notes: out.notes,
      });
    }
    await put('saves', { plantId: plant.id, seedId: seed.id, date: out.date, quantity: out.quantity, unit: out.unit, notes: out.notes });
    go('#pflanzen/' + plant.id);
  });
}

/* ---------- Beetplan ---------- */
const AREA_TYPES = ['Beet', 'Hochbeet', 'Vorsaat / Fensterbank', 'Gewächshaus', 'Töpfe / Kübel'];
const AREA_ICONS = { 'Beet': '🌷', 'Hochbeet': '🪵', 'Vorsaat / Fensterbank': '🪟', 'Gewächshaus': '🏡', 'Töpfe / Kübel': '🪴' };
let year = new Date().getFullYear();
let brush = ''; // 'p:<id>' Pflanze, 's:<id>' geplante Sorte, 'x' leeren, '' nur ansehen

const gridSize = a => {
  const count = side => Math.min(40, Math.max(1, Math.round(side / a.cell) || 1));
  return { cols: count(a.width), rows: count(a.length) };
};

function lookup(ref) {
  if (!ref) return null;
  const [kind, id] = ref.split(':');
  const item = byId(kind === 'p' ? 'plants' : 'seeds', id);
  return item && { item, planned: kind === 's', href: (kind === 'p' ? '#pflanzen/' : '#saatgut/') + id };
}

const editArea = (area = { type: 'Hochbeet', width: '100', length: '200', cell: '25' }) =>
  form(area.id ? 'Bereich bearbeiten' : 'Neuer Bereich', [
    ['name', 'Name (z. B. Hochbeet 1)'],
    ['type', 'Art', 'select', AREA_TYPES],
    ['width', 'Breite in cm (im Raster nach rechts)', 'number'],
    ['length', 'Länge in cm (im Raster nach unten)', 'number'],
    ['cell', 'Größe eines Feldes in cm', 'number'],
    ['notes', 'Notizen', 'textarea'],
  ], area, async a => {
    if (!(a.width > 0 && a.length > 0 && a.cell > 0)) throw new Error('Bitte Breite, Länge und Feldgröße angeben.');
    go('#beete/' + (await put('areas', a)).id);
  });

async function paint(areaId, key) {
  const area = byId('areas', areaId);
  const cells = { ...area.years?.[year] };
  if (!brush) return pickCell(areaId, key, cells[key]);
  await setCell(areaId, key, brush);
}

const placedCells = (ref, yr) => data.areas.reduce((n, a) => n + Object.values(a.years?.[yr] || {}).filter(v => v === ref).length, 0);

async function setCell(areaId, key, value) {
  const area = byId('areas', areaId);
  const cells = { ...area.years?.[year] };
  const plant = value.startsWith('p:') && cells[key] !== value ? byId('plants', value.slice(2)) : null;
  const limit = Number(plant?.plantedCount);
  if (limit > 0 && placedCells(value, year) >= limit) {
    throw new Error(`Von „${plant.name}“ sind nur ${limit} ausgepflanzt, und alle ${limit} haben schon ein Feld. Nimm zuerst ein Feld weg oder erhöhe die Anzahl.`);
  }
  if (value === 'x') delete cells[key]; else cells[key] = value;
  area.years = { ...area.years, [year]: cells };
  await put('areas', area);
  const left = $('.grid-wrap').scrollLeft, top = window.scrollY;
  render();
  $('.grid-wrap').scrollLeft = left;
  window.scrollTo(0, top);
}

// Auswahlfenster für ein einzelnes Feld
function pickCell(areaId, key, current) {
  const sorted = list => [...list].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const item = (value, text) => `<button class="secondary" data-pick="${esc(value)}">${esc(text)}</button>`;
  const group = (title, entries) => entries.length ? `<h2>${title}</h2>${entries.join('')}` : '';
  const hit = lookup(current);
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<h2>${hit ? esc(hit.item.name) : 'Was kommt in dieses Feld?'}</h2>` +
    (hit ? `<a class="btn" href="${esc(hit.href)}">Eintrag öffnen</a>${item('x', 'Feld leeren')}` : '') +
    group('Aus dem Saatgut (geplant)', sorted(data.seeds).map(s => item('s:' + s.id, `${ICONS[s.category] || ''} ${s.name}`))) +
    group('Gesät / gepflanzt', sorted(data.plants.filter(isActive)).map(p => item('p:' + p.id, `${ICONS[p.category] || ''} ${p.name} (${p.status})`))) +
    (data.seeds.length || data.plants.some(isActive) ? '' : empty('Lege zuerst unter „Saatgut“ oder „Pflanzen“ etwas an.')) +
    '<button data-pick="">Abbrechen</button>';
  dialog.onclick = async e => {
    if (e.target === dialog || e.target.closest('a')) return dialog.close();
    const button = e.target.closest('[data-pick]');
    if (!button) return;
    dialog.close();
    if (!button.dataset.pick) return;
    try { await setCell(areaId, key, button.dataset.pick); }
    catch (err) { alert('Das hat nicht geklappt: ' + err.message); }
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

/* ---------- Wetter (Open-Meteo, nur Koordinaten werden gesendet) ---------- */
const garden = () => byId('settings', 'garden');
const WEATHER_KEY = 'garten-wetter';
const WEATHER_CODES = [
  [0, '☀️', 'Klar'], [2, '🌤️', 'Heiter'], [3, '☁️', 'Bedeckt'], [48, '🌫️', 'Nebel'], [57, '🌦️', 'Nieselregen'],
  [67, '🌧️', 'Regen'], [77, '🌨️', 'Schnee'], [82, '🌦️', 'Schauer'], [86, '🌨️', 'Schneeschauer'], [99, '⛈️', 'Gewitter'],
];
const weatherIcon = code => WEATHER_CODES.find(([max]) => code <= max) || WEATHER_CODES.at(-1);

function readWeather(g) {
  try {
    const c = JSON.parse(localStorage.getItem(WEATHER_KEY));
    return c && c.lat === g.lat && c.lon === g.lon && c.data?.daily ? c : null;
  } catch { return null; }
}

const sum = (list, from, to) => list.slice(Math.max(0, from), to + 1).reduce((a, b) => a + (b || 0), 0);

// Regen der letzten zwei Tage samt heute (aus dem zwischengespeicherten Wetter)
function recentRain() {
  const g = garden(), c = g && readWeather(g);
  const i = c?.data.daily.time.indexOf(today());
  return i >= 0 ? sum(c.data.daily.precipitation_sum, i - 2, i) : 0;
}

function weatherHtml(g, w, at) {
  const d = w.daily, i = d.time.indexOf(today());
  if (i < 0) return '<p class="muted">Das Wetter ist veraltet. Bitte mit Internet neu laden.</p>';
  const [, icon, text] = weatherIcon(w.current.weather_code);
  const next3 = (key, fn) => fn(...d[key].slice(i, i + 3));
  const min = next3('temperature_2m_min', Math.min), max = next3('temperature_2m_max', Math.max);
  const rainAhead = sum(d.precipitation_sum, i, i + 2), rainBefore = sum(d.precipitation_sum, i - 2, i - 1);
  const hints = [];
  if (min <= 2) hints.push(`❄️ Frost oder Bodenfrost möglich (tiefster Wert ${Math.round(min)}°) – empfindliche Pflanzen schützen.`);
  if (max >= 30) hints.push(`🥵 Sehr heiß (bis ${Math.round(max)}°) – Töpfe und Jungpflanzen im Blick behalten.`);
  if (rainBefore + rainAhead < 2 && d.temperature_2m_max[i] >= 20) hints.push('💧 Seit Tagen kaum Regen und keiner in Sicht – gießen.');
  const days = d.time.slice(i, i + 7).map((t, k) => {
    const j = i + k, day = k ? new Date(t + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short' }) : 'Heute';
    return `<div><b>${day}</b><br>${weatherIcon(d.weather_code[j])[1]}<br>${Math.round(d.temperature_2m_max[j])}° <span class="muted">${Math.round(d.temperature_2m_min[j])}°</span><br><small class="muted">${d.precipitation_sum[j] >= 0.5 ? Math.round(d.precipitation_sum[j] * 10) / 10 + ' mm' : '–'}</small></div>`;
  }).join('');
  const time = new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `<div class="weather"><div class="now"><span>${icon}</span><div><b>${Math.round(w.current.temperature_2m)}°</b> ${text}
    <small class="muted">${esc(g.name)} · Stand ${time} · <a href="#ort">Ort ändern</a></small></div></div>
    ${hints.map(h => `<p class="hint">${h}</p>`).join('')}<div class="days">${days}</div></div>`;
}

async function loadWeather() {
  const box = () => $('#weather'), g = garden();
  if (!box()) return;
  if (!g) { box().innerHTML = '<a class="card" href="#ort">📍<div>Standort des Gartens festlegen<small>Für Wetter und Vorhersage</small></div></a>'; return; }
  const cached = readWeather(g);
  if (cached) box().innerHTML = weatherHtml(g, cached.data, cached.at);
  if (cached && Date.now() - cached.at < 30 * 60e3) return;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&current=temperature_2m,weather_code`
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&past_days=3&forecast_days=7&timezone=auto';
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    const res = await fetch(url, { signal: abort.signal });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    const entry = { lat: g.lat, lon: g.lon, at: Date.now(), data };
    try { localStorage.setItem(WEATHER_KEY, JSON.stringify(entry)); } catch {}
    if (box()) box().innerHTML = weatherHtml(g, data, entry.at);
    if (!cached && location.hash.slice(1).split('/')[0] in { '': 1, heute: 1 }) render(); // Gießen-Hinweis mit Regen aktualisieren
  } catch {
    if (!cached && box()) box().innerHTML = '<p class="muted">Das Wetter konnte nicht geladen werden (keine Verbindung?).</p>';
  } finally { clearTimeout(timer); }
}

let placeResults = [];
async function searchPlaces(q) {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=de&format=json`);
  if (!res.ok) throw new Error('Suche nicht erreichbar');
  placeResults = (await res.json()).results || [];
  $('#places').innerHTML = placeResults.map((p, i) =>
    `<button class="secondary" data-place="${i}">${esc([p.name, p.admin1, p.country].filter(Boolean).join(', '))}</button>`).join('')
    || '<p class="muted">Nichts gefunden. Versuche den Ortsnamen oder eine Postleitzahl.</p>';
}

// Karte mit einem Schnellknopf daneben (Gießen, Gekeimt)
const actionCard = (p, sub, action, label, text) =>
  `<div class="card"><a class="grow" href="#pflanzen/${esc(p.id)}">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : `<span>${ICONS[p.category] || ''}</span>`}
    <div>${esc(p.name)}<small>${esc(sub)}</small></div></a>
    <button data-action="${action}" data-id="${esc(p.id)}" aria-label="${label}">${text}</button></div>`;

const taskCard = t => {
  const plant = byId('plants', t.plantId), late = t.due && t.due < today();
  const sub = [t.due && (late ? '⚠️ fällig seit ' : 'fällig ') + fmt(t.due), plant && plant.name, t.notes].filter(Boolean).join(' · ');
  return `<div class="card"><a class="grow" href="#aufgabe/${esc(t.id)}"><span>${t.done ? '✅' : '☐'}</span><div>${esc(t.name)}<small>${esc(sub)}</small></div></a>
    <button data-action="${t.done ? 'undone' : 'done'}" data-id="${esc(t.id)}" aria-label="${t.done ? 'Wieder öffnen' : 'Erledigt'}">${t.done ? '↩︎' : '✓'}</button></div>`;
};
const openTasks = () => data.tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));

function germinated(plant) {
  const again = plant.germinated !== '' && plant.germinated != null;
  form(again ? 'Gekeimte ändern' : 'Gekeimt', [
    ['germDate', again ? 'Erstes Keimen am' : 'Keimdatum', 'date'],
    ['germinated', `Wie viele Samen sind ${again ? 'insgesamt ' : ''}gekeimt?${plant.sown ? ` (gesät: ${plant.sown})` : ''}`, 'number'],
  ], { germDate: plant.germDate || today(), germinated: plant.germinated || '' }, async out => {
    // Eine spätere Phase (z. B. Pikiert) bleibt erhalten
    const status = plant.status === 'Gesät' ? 'Gekeimt' : plant.status;
    const updated = { ...plant, status, germDate: out.germDate, germinated: out.germinated };
    checkCounts(updated);
    await put('plants', updated);
    go(location.hash.startsWith('#pflanzen/') ? location.hash : '#heute');
  });
}

let placing = null; // Auswahl im Raster innerhalb des Ausgepflanzt-Formulars

function plantedOut(plant) {
  const again = plant.plantedCount !== '' && plant.plantedCount != null;
  const base = plant.germinated || plant.sown;
  const areas = [...data.areas].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  const ref = 'p:' + plant.id;
  const yearOf = v => Number(String(v).slice(0, 4)) || new Date().getFullYear();
  const placedIn = areas.find(a => Object.values(a.years?.[new Date().getFullYear()] || {}).includes(ref));
  form(again ? 'Ausgepflanzte ändern' : 'Ausgepflanzt', [
    ['plantOut', again ? 'Erstes Auspflanzen am' : 'Ausgepflanzt am', 'date'],
    ['plantedCount', `Wie viele Pflanzen sind ${again ? 'insgesamt ' : ''}ausgepflanzt?${base ? ` (höchstens ${base})` : ''}`, 'number'],
    ['areaId', 'Wohin?', 'select', [['', areas.length ? '– kein Bereich –' : '– noch kein Bereich angelegt –'], ...areas.map(a => [a.id, a.name])]],
    ['location', 'Oder anderer Standort (ohne Raster)'],
  ], { plantOut: plant.plantOut || today(), plantedCount: plant.plantedCount || '', areaId: plant.areaId || placedIn?.id || '', location: plant.areaId ? '' : plant.location || '' }, async out => {
    const area = byId('areas', out.areaId);
    const yr = yearOf(out.plantOut);
    // Eine spätere Phase (Blüht, Erntereif …) bleibt erhalten
    const status = ['Gesät', 'Gekeimt', 'Pikiert', 'Abgehärtet'].includes(plant.status) ? 'Ausgepflanzt' : plant.status;
    const updated = { ...plant, status, plantOut: out.plantOut, plantedCount: out.plantedCount, areaId: area ? area.id : '', location: area ? area.name : out.location };
    checkCounts(updated);
    const chosen = area ? placing.selected.size : 0;
    if (chosen && !(Number(out.plantedCount) > 0)) throw new Error('Trage ein, wie viele Pflanzen ausgepflanzt sind.');
    if (chosen > Number(out.plantedCount)) throw new Error(`Du hast ${chosen} Felder gewählt, aber nur ${out.plantedCount} Pflanzen ausgepflanzt.`);
    await put('plants', updated);
    // Raster: alte Plätze dieser Pflanze entfernen, gewählte eintragen
    for (const a of data.areas) {
      const cells = { ...a.years?.[yr] };
      let changed = false;
      for (const k of Object.keys(cells)) {
        if (cells[k] === ref && !(a.id === area?.id && placing.selected.has(k))) { delete cells[k]; changed = true; }
      }
      if (a.id === area?.id) placing.selected.forEach(k => { if (cells[k] !== ref) { cells[k] = ref; changed = true; } });
      if (changed) await put('areas', { ...a, years: { ...a.years, [yr]: cells } });
    }
    go(location.hash);
  });

  // Raster direkt unter der Auswahl
  const select = $('#view [name=areaId]'), dateInput = $('#view [name=plantOut]');
  select.closest('label').insertAdjacentHTML('afterend', '<div id="plant-grid"></div>');
  placing = { selected: new Set(), key: '' };
  const draw = () => {
    const a = byId('areas', select.value), yr = yearOf(dateInput.value), box = $('#plant-grid');
    if (!a) { box.innerHTML = ''; placing.key = ''; return; }
    const cells = a.years?.[yr] || {};
    if (placing.key !== a.id + yr) { // Bereich oder Jahr gewechselt: Auswahl neu aus dem Plan laden
      placing.key = a.id + yr;
      placing.selected = new Set(Object.keys(cells).filter(k => cells[k] === ref));
    }
    const { cols, rows } = gridSize(a);
    let grid = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const k = `${r},${c}`, other = cells[k] !== ref && lookup(cells[k]);
      const blocked = other && !other.planned;
      grid += `<button type="button" class="cell ${placing.selected.has(k) ? 'filled mine' : other ? (other.planned ? 'planned' : 'taken') : ''}" data-pcell="${k}" ${blocked ? 'disabled' : ''}>${
        placing.selected.has(k) ? '✓' : other ? `${ICONS[other.item.category] || ''}<span>${esc(other.item.name)}</span>` : ''}</button>`;
    }
    const limit = Number($('#view [name=plantedCount]').value) || 0;
    box.innerHTML = `<p class="muted">Ein Feld je Pflanze (${esc(a.cell)} × ${esc(a.cell)} cm, ${yr}). Gestrichelte Felder sind nur geplant und werden ersetzt.
      <b class="${limit && placing.selected.size > limit ? 'warn' : ''}">${placing.selected.size} von ${limit || '?'} Feldern gewählt</b></p><p class="warn" id="grid-msg"></p>
      <div class="grid-wrap"><div class="grid" style="grid-template-columns:repeat(${cols},minmax(48px,1fr))">${grid}</div></div>`;
  };
  placing.redraw = draw;
  placing.limit = () => Number($('#view [name=plantedCount]').value) || 0;
  $('#view [name=plantedCount]').addEventListener('input', draw);
  select.addEventListener('change', draw);
  dateInput.addEventListener('change', draw);
  draw();
}

/* ---------- Ansichten ---------- */
let filter = 'Alle';
const chips = () => `<div class="chips">${['Alle', ...CATEGORIES].map(c =>
  `<button class="${c === filter ? '' : 'secondary'}" data-filter="${c}">${c}</button>`).join('')}</div>`;
const filtered = list => list.filter(x => filter === 'Alle' || x.category === filter).sort((a, b) => a.name.localeCompare(b.name, 'de'));

const seedCard = s => card('#saatgut/' + s.id, s.name,
  [s.quantity && `${s.quantity} ${s.unit}`, s.source, s.reorder && 'nachbestellen'].filter(Boolean).join(' · '), s.photo, ICONS[s.category]);
const stageCounts = p => [
  ['sown', 'gesät', p.sown], ['germinated', 'gekeimt', p.germinated], ['planted', 'ausgepflanzt', p.plantedCount], ['mature', 'ausgewachsen', p.matureCount],
].filter(x => x[2] !== '' && x[2] != null);
const countText = p => { const c = stageCounts(p).filter(x => x[0] !== 'sown').at(-1); return c ? `${c[2]} ${c[1]}${p.sown ? ' von ' + p.sown : ''}` : ''; };
const plantCard = (p, sub) => card('#pflanzen/' + p.id, p.name,
  sub || [p.status, countText(p), p.location, p.health !== 'Gesund' && p.health].filter(Boolean).join(' · '), p.photo, ICONS[p.category]);

const views = {
  heute() {
    const now = new Date(), month = now.getMonth(), t = today();
    const sections = [];
    const add = (title, items) => { if (items.length) sections.push(`<h2>${title}</h2>${items.join('')}`); };
    const active = data.plants.filter(isActive);
    const daysAgo = d => Math.round((new Date(t + 'T12:00') - new Date(d + 'T12:00')) / 864e5);

    const thirsty = active.map(p => ({ p, last: p.watered || p.sowDate })).filter(x => x.last && daysAgo(x.last) >= 3)
      .sort((x, y) => x.last.localeCompare(y.last));
    const rain = Math.round(recentRain() * 10) / 10;
    if (thirsty.length) {
      sections.push('<h2>Gießen</h2>' + (rain >= 5 ? `<p class="muted">🌧️ In den letzten Tagen fielen ${rain} mm Regen – draußen evtl. nicht nötig.</p>` : '') +
        thirsty.map(({ p, last }) => actionCard(p, `${p.watered ? 'Gegossen vor' : 'Gesät vor'} ${daysAgo(last)} Tagen${p.location ? ' · ' + p.location : ''}`, 'water', 'Gegossen', '💧')).join(''));
    }
    sections.push(`<h2>Aufgaben</h2>${openTasks().map(taskCard).join('') || empty('Keine offenen Aufgaben.')}
      <div class="actions"><button class="secondary" data-action="newTask">+ Aufgabe</button><button class="secondary" data-action="allTasks">Alle ansehen</button></div>`);
    add('Braucht Aufmerksamkeit', active.filter(p => ['Krank', 'Braucht Aufmerksamkeit'].includes(p.health)).map(p => plantCard(p, p.health)));
    add('Keimung prüfen', active.filter(p => {
      const seed = byId('seeds', p.seedId);
      const days = seed?.germDays || seed?.germDaysMax;
      return p.status === 'Gesät' && days && p.sowDate && addDays(p.sowDate, days) <= t;
    }).map(p => actionCard(p, 'Gesät am ' + fmt(p.sowDate), 'germinated', 'Gekeimt', '🌱 Gekeimt')));
    add('Ernte / Blüte', active.filter(p => {
      if (p.status === 'Erntereif') return true;
      // Erst wenn die Pflanze draußen steht, nicht schon bei frischer Aussaat
      const outside = ['Ausgepflanzt', 'Blüht'].includes(p.status) || (p.method === 'Direktsaat' && p.status === 'Gekeimt');
      return outside && byId('seeds', p.seedId)?.harvest?.includes(month);
    }).map(p => plantCard(p)));
    add('Jetzt vorziehen', data.seeds.filter(s => s.indoor?.includes(month)).map(seedCard));
    add('Jetzt direkt säen', data.seeds.filter(s => s.direct?.includes(month)).map(seedCard));
    add('Nachbestellen oder bald abgelaufen', data.seeds.filter(s => s.reorder || (s.expiry && s.expiry <= addDays(t, 60))).map(seedCard));

    const y = String(now.getFullYear());
    const perCategory = CATEGORIES.map(c => [c, active.filter(p => p.category === c).length]).filter(x => x[1]);
    const yield_ = {};
    const harvestsThisYear = data.harvests.filter(h => h.date?.startsWith(y));
    harvestsThisYear.forEach(h => { yield_[h.unit] = (yield_[h.unit] || 0) + Number(h.quantity || 0); });
    const savedThisYear = data.saves.filter(x => x.date?.startsWith(y));
    const overview = (data.plants.length || harvestsThisYear.length) ? `<h2>Überblick</h2><div class="tiles">
      <a class="tile" href="#pflanzen"><b>${active.length}</b>Pflanzen wachsen<small>${perCategory.map(([c, n]) => `${ICONS[c]} ${n}`).join(' · ') || '&nbsp;'}</small></a>
      <div class="tile"><b>${harvestsThisYear.length}</b>Ernten ${y}<small>${Object.entries(yield_).map(([u, n]) => `${Math.round(n * 100) / 100} ${esc(u)}`).join(' · ') || '&nbsp;'}</small></div>
      ${savedThisYear.length ? `<div class="tile"><b>${savedThisYear.length}</b>Mal Samen gesammelt<small>${y}</small></div>` : ''}
      <a class="tile" href="#saatgut"><b>${data.seeds.length}</b>Sorten im Saatgut<small>&nbsp;</small></a></div>` : '';

    return ['Heute', '<div id="weather"></div>' + overview + (sections.join('') +
      (data.seeds.length || data.plants.length ? '' : empty('Willkommen! Lege zuerst unter „Saatgut“ deine Samen an.')))];
  },

  aufgaben() {
    const doneList = data.tasks.filter(t => t.done).sort((a, b) => (b.doneDate || '').localeCompare(a.doneDate || ''));
    return ['Aufgaben', '<div class="actions"><button data-action="newTask">+ Aufgabe</button></div>' +
      (openTasks().map(taskCard).join('') || empty('Keine offenen Aufgaben.')) +
      (doneList.length ? '<h2>Erledigt</h2>' + doneList.map(taskCard).join('') +
        '<div class="actions"><button class="secondary" data-action="clearDone">Erledigte löschen</button></div>' : '')];
  },

  ort() {
    const g = garden();
    return ['Standort des Gartens', `<p class="muted">Für Wetter und Vorhersage. Es werden nur die Koordinaten des Ortes an Open-Meteo gesendet, keine Gartendaten.</p>
      ${g ? `<p>Aktuell: <b>${esc(g.name)}</b></p>` : ''}
      <form id="place-form"><label>Ort oder Postleitzahl<input name="q" required autocomplete="off"></label><button>Suchen</button></form>
      <div id="places"></div>`];
  },

  saatgut() {
    return ['Saatgut', `<div class="actions"><button data-action="newSeed">+ Saatgut</button></div>${chips()}` +
      (filtered(data.seeds).map(seedCard).join('') || empty('Noch kein Saatgut.'))];
  },

  pflanzen() {
    const list = filtered(data.plants);
    const old = list.filter(p => !isActive(p));
    return ['Pflanzen', `<div class="actions"><button data-action="newPlant">+ Pflanze</button></div>${chips()}` +
      (list.filter(isActive).map(p => plantCard(p)).join('') || empty('Keine aktiven Pflanzen.')) +
      (old.length ? '<h2>Abgeschlossen</h2>' + old.map(p => plantCard(p)).join('') : '')];
  },

  beete() {
    return ['Beetplan', '<div class="actions"><button data-action="newArea">+ Bereich</button></div>' +
      ([...data.areas].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }))
        .map(a => card('#beete/' + a.id, a.name, `${a.type} · ${a.width} × ${a.length} cm`, '', AREA_ICONS[a.type])).join('') ||
        empty('Lege zuerst einen Bereich an, z. B. „Fensterbank“ oder „Hochbeet 1“.'))];
  },

  area(id) {
    const a = byId('areas', id);
    if (!a) return null;
    const { cols, rows } = gridSize(a);
    const cells = a.years?.[year] || {};
    const now = new Date().getFullYear();
    const years = [...new Set([now - 1, now, now + 1, year, ...Object.keys(a.years || {}).map(Number)])].sort();
    const option = (value, text) => `<option value="${esc(value)}" ${value === brush ? 'selected' : ''}>${esc(text)}</option>`;
    const sorted = list => [...list].sort((x, y) => x.name.localeCompare(y.name, 'de'));
    const used = new Map();
    let grid = '';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ref = cells[`${r},${c}`];
        const hit = lookup(ref);
        if (hit) used.set(ref, (used.get(ref) || 0) + 1);
        grid += `<button class="cell ${hit ? (hit.planned ? 'planned' : 'filled') : ''}" data-cell="${r},${c}">${
          hit ? `${ICONS[hit.item.category] || ''}<span>${esc(hit.item.name)}</span>` : ''}</button>`;
      }
    }
    return [a.name, `<label class="muted">Jahr<select id="year">${years.map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
      <label class="muted">Mehrere Felder auf einmal füllen<select id="brush">${option('', '– aus (jedes Feld einzeln wählen) –')}${option('x', 'Feld leeren')}
        <optgroup label="Gesät / gepflanzt">${sorted(data.plants.filter(isActive)).map(p => option('p:' + p.id, `${p.name} (${p.status}${p.sowDate ? ', ' + fmt(p.sowDate) : ''})`)).join('')}</optgroup>
        <optgroup label="Nur geplant (aus Saatgut)">${sorted(data.seeds).map(s => option('s:' + s.id, s.name)).join('')}</optgroup></select></label>
      <p class="muted">1 Feld = ${esc(a.cell)} × ${esc(a.cell)} cm · gestrichelt = nur geplant</p>
      <div class="grid-wrap"><div class="grid" style="grid-template-columns:repeat(${cols},minmax(48px,1fr))">${grid}</div></div>` +
      (used.size ? `<h2>In diesem Bereich ${year}</h2>` + [...used].map(([ref, n]) => {
        const hit = lookup(ref);
        return card(hit.href, hit.item.name, `${n} ${n === 1 ? 'Feld' : 'Felder'} · ${hit.planned ? 'geplant' : hit.item.status}`, hit.item.photo, ICONS[hit.item.category]);
      }).join('') : '') +
      (a.notes ? details([['Notizen', a.notes]]) : '') +
      '<div class="actions"><button class="secondary" data-action="editArea">Bereich bearbeiten</button><button class="danger" data-action="delArea">Löschen</button></div>'];
  },

  backup() {
    const current = document.documentElement.dataset.theme || '';
    return ['Mehr', `<h2>Farben</h2><div class="swatches">${THEMES.map(([id, name, colors]) =>
      `<button class="${id === current ? 'on' : ''}" data-theme="${id}">${name}<i>${colors.map(c => `<b style="background:${c}"></b>`).join('')}</i></button>`).join('')}</div>
      <p class="muted">Im Dunkelmodus des iPhones wird automatisch die dunkle Variante verwendet.</p>
      <h2>Backup</h2><p>Deine Daten liegen nur auf diesem Gerät. Sichere sie regelmäßig, z. B. in „Dateien“ / iCloud Drive.</p>
      <div class="actions"><button data-action="export">Backup speichern</button></div>
      <label class="muted">Backup wiederherstellen (ersetzt alle Daten)<input type="file" id="import" accept=".json,application/json"></label>`];
  },

  seed(id) {
    const s = byId('seeds', id);
    if (!s) return null;
    const plants = data.plants.filter(p => p.seedId === id);
    return [s.name, (s.photo ? `<img class="photo" src="${esc(s.photo)}" alt="">` : '') + (s.hybrid ? '<p class="warn">F1-Hybride: selbst gesammelte Samen sind nicht sortenecht.</p>' : '') +
      details([['Kategorie', s.category], ['Herkunft', s.source], ['Lebenszyklus', s.cycle], ['Händler', s.brand], ['Bestand', s.quantity && `${s.quantity} ${s.unit}`],
        ['Keimfähig bis', fmt(s.expiry)], ['Vorziehen', monthNames(s.indoor)], ['Direktsaat', monthNames(s.direct)],
        ['Standort', s.light], ['Boden', s.soil],
        ['Saattiefe', s.depth && (Number(s.depth) === 0 ? 'Lichtkeimer (nicht bedecken)' : s.depth.replace('.', ',') + ' cm')],
        ['Keimdauer', dayRange(s.germDays, s.germDaysMax)], ['Ernte / Blüte', monthNames(s.harvest)],
        ['Lagerort', s.storage], ['Notizen', s.notes]]) +
      `<div class="actions"><button data-action="sow">Aussäen</button><button class="secondary" data-action="editSeed">Bearbeiten</button>
       <button class="danger" data-action="delSeed">Löschen</button></div>` +
      (plants.length ? '<h2>Aussaaten</h2>' + plants.map(p => plantCard(p, `${fmt(p.sowDate)} · ${p.status}`)).join('') : '')];
  },

  plant(id) {
    const p = byId('plants', id);
    if (!p) return null;
    const seed = byId('seeds', p.seedId);
    const newest = (a, b) => b.date.localeCompare(a.date);
    const harvests = data.harvests.filter(h => h.plantId === id).sort(newest);
    const saves = data.saves.filter(s => s.plantId === id).sort(newest);
    const totals = {};
    harvests.forEach(h => {
      const key = h.date.slice(0, 4) + '|' + h.unit;
      totals[key] = (totals[key] || 0) + Number(h.quantity || 0);
    });
    const woody = WOODY.includes(p.category);
    const events = data.events.filter(e => e.plantId === id).sort(newest);
    const lastOf = type => fmt(events.find(e => e.type === type)?.date);
    const stages = stageCounts(p);
    const base = Number(stages[0]?.[2]) || 0;
    const funnel = stages.length > 1 || stages.length && p.status !== 'Gesät' ? `<h2>Von der Aussaat bis zur Pflanze</h2><div class="funnel">${stages.map(([, label, n]) => {
      const pct = base ? Math.round(n / base * 100) : 0;
      return `<div><span>${n} ${label}</span><span class="bar"><i style="width:${Math.min(100, pct)}%"></i></span><span class="pct muted">${base && n !== stages[0][2] ? pct + ' %' : ''}</span></div>`;
    }).join('')}</div>` : '';
    return [p.name, (p.photo ? `<img class="photo" src="${esc(p.photo)}" alt="">` : '') +
      details([['Phase', p.status], ['Zustand', p.health], ['Kategorie', p.category], ['Mehrjährig', p.perennial ? 'Ja' : ''],
        ['Anzucht', p.method], ['Gesät / gepflanzt', fmt(p.sowDate)], ['Keimung', fmt(p.germDate)],
        ['Ausgepflanzt', fmt(p.plantOut)], ['Standort', p.location], ['Gegossen', fmt(p.watered)], ['Gedüngt', fmt(p.fertilised)],
        ...(woody ? [['Letzter Rückschnitt', lastOf('Rückschnitt')], ['Letzte Blüte', lastOf('Blüte')], ['Letzter Fruchtansatz', lastOf('Fruchtansatz')]] : []),
        ['Fehlschlag', p.failure], ['Notizen', p.notes]]) +
      funnel + (seed ? card('#saatgut/' + seed.id, 'Saatgut: ' + seed.name, seed.source, '', '📦') : '') +
      `<div class="actions">${['Gesät', 'Gekeimt', 'Pikiert'].includes(p.status) ? `<button data-action="germinated">🌱 ${p.germinated ? 'Gekeimte ändern' : 'Gekeimt'}</button>` : ''}${['Gesät', 'Gekeimt', 'Pikiert', 'Abgehärtet', 'Ausgepflanzt'].includes(p.status) ? `<button data-action="plantedOut">🪴 ${p.plantedCount ? 'Ausgepflanzte ändern' : 'Ausgepflanzt'}</button>` : ''}<button data-action="harvest">+ Ernte</button><button data-action="saveSeeds">+ Samen sammeln</button>
       ${woody ? '<button data-action="event" data-type="Rückschnitt">✂️ Rückschnitt</button><button data-action="event" data-type="Blüte">🌸 Blüte</button><button data-action="event" data-type="Fruchtansatz">🍒 Früchte</button>' : ''}<button class="secondary" data-action="water">💧 Gegossen</button><button class="secondary" data-action="fertilise">Gedüngt</button></div>
       <button class="secondary" data-action="newTaskFor">+ Aufgabe zu dieser Pflanze</button>
       ${woody ? `<h2>Verlauf (Schnitt, Blüte, Früchte)</h2>${events.map(e => card('#ereignis/' + e.id, `${fmt(e.date)}: ${e.type}`, e.notes, e.photo, EVENT_ICONS[e.type])).join('') || empty('Noch nichts eingetragen.')}` : ''}
       ${data.tasks.some(t => t.plantId === id && !t.done) ? '<h2>Offene Aufgaben</h2>' + data.tasks.filter(t => t.plantId === id && !t.done).map(taskCard).join('') : ''}
       <h2>Ernten</h2>` +
      Object.entries(totals).sort().reverse().map(([key, sum]) => {
        const [year, unit] = key.split('|');
        return `<p class="muted">${esc(year)} gesamt: ${Math.round(sum * 100) / 100} ${esc(unit)}</p>`;
      }).join('') +
      (harvests.map(h => card('#ernte/' + h.id, `${fmt(h.date)}: ${h.quantity} ${h.unit}`,
        [h.quality, h.use, h.stemLength && h.stemLength + ' cm', h.vaseDays && h.vaseDays + ' Tage Vase', h.notes].filter(Boolean).join(' · '), h.photo, '🧺')).join('') || empty('Noch keine Ernte.')) +
      '<h2>Gesammelte Samen</h2>' +
      (saves.map(s => card('#saatgut/' + s.seedId, `${fmt(s.date)}: ${s.quantity} ${s.unit}`, s.notes, '', '♻️')).join('') || empty('Noch keine.')) +
      '<div class="actions"><button class="secondary" data-action="editPlant">Bearbeiten</button><button class="danger" data-action="delPlant">Löschen</button></div>'];
  },
};

function render() {
  placing = null;
  if (!ready) return; // sonst ließen sich Formulare öffnen, die nicht speichern können
  const [page = 'heute', id] = location.hash.slice(1).split('/');
  if (page === 'ernte') {
    const h = byId('harvests', id);
    if (!h) return go('#pflanzen');
    editHarvest(byId('plants', h.plantId), h);
    $('#view').insertAdjacentHTML('beforeend', '<button class="danger" data-action="delHarvest">Ernte löschen</button>');
    return;
  }
  if (page === 'ereignis' || page === 'aufgabe') {
    const isEvent = page === 'ereignis', item = byId(isEvent ? 'events' : 'tasks', id);
    if (!item) return go(isEvent ? '#pflanzen' : '#aufgaben');
    if (isEvent) editEvent(byId('plants', item.plantId), item); else editTask(item);
    $('#view').insertAdjacentHTML('beforeend', `<button class="danger" data-action="${isEvent ? 'delEvent' : 'delTask'}">Löschen</button>`);
    return;
  }
  const name = id ? { saatgut: 'seed', pflanzen: 'plant', beete: 'area' }[page] : page;
  const result = (views[name] || views.heute)(id);
  if (!result) return go('#' + page);
  $('#title').textContent = result[0];
  $('#view').innerHTML = result[1];
  $('#back').hidden = !id && !['ort', 'aufgaben'].includes(page);
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('active', a.hash === '#' + (views[page] && !['ort', 'aufgaben'].includes(page) ? page : 'heute')));
  if (name === 'heute') loadWeather();
  window.scrollTo(0, 0);
}

/* ---------- Aktionen ---------- */
async function exportBackup() {
  const name = `garten-backup-${today()}.json`;
  const file = new File([JSON.stringify({ app: 'garten', version: 1, ...data })], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') throw e; }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
  }
}

async function importBackup(file) {
  const backup = JSON.parse(await file.text());
  backup.areas ??= [];
  backup.settings ??= [];
  backup.tasks ??= [];
  backup.events ??= [];
  if (backup.app !== 'garten' || !STORES.every(s => Array.isArray(backup[s]))) throw new Error('Das ist kein Garten-Backup.');
  if (!confirm('Alle aktuellen Daten durch das Backup ersetzen?')) return;
  const tx = db.transaction(STORES, 'readwrite'); // eine Transaktion: alles oder nichts
  STORES.forEach(s => {
    tx.objectStore(s).clear();
    backup[s].forEach(item => tx.objectStore(s).put(item));
  });
  await done(tx);
  STORES.forEach(s => { data[s] = backup[s]; });
  go('#heute');
}

function guardedHarvest(plant, next) {
  const message = harvestBlock(plant);
  if (!message) return next(plant);
  alert(message);
  if (!EARLY.includes(plant.status)) plantedOut(plant); // es fehlt nur die Anzahl
}

const actions = {
  newSeed: () => editSeed(),
  newPlant: () => newPlant(),
  editSeed: id => editSeed(byId('seeds', id)),
  sow: id => newPlant(byId('seeds', id)),
  editPlant: id => editPlant(byId('plants', id)),
  harvest: id => guardedHarvest(byId('plants', id), editHarvest),
  saveSeeds: id => guardedHarvest(byId('plants', id), saveSeeds),
  germinated: id => germinated(byId('plants', id)),
  plantedOut: id => plantedOut(byId('plants', id)),
  water: async id => { await put('plants', { ...byId('plants', id), watered: today() }); render(); },
  fertilise: async id => { await put('plants', { ...byId('plants', id), fertilised: today() }); render(); },
  event: (id, type) => editEvent(byId('plants', id), { plantId: id, type, date: today() }),
  newTask: () => editTask(),
  newTaskFor: id => editTask({ plantId: id, due: '' }),
  allTasks: () => go('#aufgaben'),
  done: async id => { await put('tasks', { ...byId('tasks', id), done: true, doneDate: today() }); render(); },
  undone: async id => { await put('tasks', { ...byId('tasks', id), done: false, doneDate: '' }); render(); },
  clearDone: async () => { if (confirm('Alle erledigten Aufgaben löschen?')) { for (const t of data.tasks.filter(t => t.done)) await remove('tasks', t.id); render(); } },
  delTask: async id => { if (confirm('Aufgabe löschen?')) { await remove('tasks', id); go('#aufgaben'); } },
  delEvent: async id => { if (confirm('Eintrag löschen?')) { const { plantId } = byId('events', id); await remove('events', id); go('#pflanzen/' + plantId); } },
  delSeed: async id => { if (confirm('Saatgut löschen?')) { await remove('seeds', id); go('#saatgut'); } },
  delPlant: async id => {
    if (!confirm('Pflanze samt Ernten löschen? Gesammeltes Saatgut bleibt erhalten.')) return;
    for (const store of ['harvests', 'saves', 'events']) {
      for (const x of data[store].filter(x => x.plantId === id)) await remove(store, x.id);
    }
    for (const t of data.tasks.filter(t => t.plantId === id)) await put('tasks', { ...t, plantId: '' });
    await remove('plants', id);
    go('#pflanzen');
  },
  delHarvest: async id => {
    if (!confirm('Ernte löschen?')) return;
    const { plantId } = byId('harvests', id);
    await remove('harvests', id);
    go('#pflanzen/' + plantId);
  },
  newArea: () => editArea(),
  editArea: id => editArea(byId('areas', id)),
  delArea: async id => { if (confirm('Bereich samt Beetplänen aller Jahre löschen?')) { await remove('areas', id); go('#beete'); } },
  export: exportBackup,
};

document.addEventListener('click', async e => {
  const button = e.target.closest('button');
  if (!button) {
    // Tipp auf den aktiven Tab schließt ein offenes Formular
    const link = e.target.closest('nav a');
    if (link && link.hash === location.hash) render();
    return;
  }
  if (button.dataset.theme !== undefined) {
    document.documentElement.dataset.theme = button.dataset.theme;
    try { localStorage.setItem('garten-farbe', button.dataset.theme); } catch {}
    render();
  } else if (button.dataset.pcell && placing) {
    const k = button.dataset.pcell, limit = placing.limit();
    let message = '';
    if (placing.selected.has(k)) placing.selected.delete(k);
    else if (!limit) message = 'Trage zuerst oben ein, wie viele Pflanzen ausgepflanzt sind.';
    else if (placing.selected.size >= limit) message = `Es sind nur ${limit} Pflanzen ausgepflanzt, mehr Felder gehen nicht. Erhöhe oben die Anzahl oder nimm ein Feld weg.`;
    else placing.selected.add(k);
    const left = $('#plant-grid .grid-wrap').scrollLeft;
    placing.redraw();
    $('#plant-grid .grid-wrap').scrollLeft = left;
    $('#grid-msg').textContent = message;
  } else if (button.dataset.place) {
    const p = placeResults[button.dataset.place];
    await put('settings', { id: 'garden', name: [p.name, p.admin1].filter(Boolean).join(', '), lat: p.latitude, lon: p.longitude });
    go('#heute');
  } else if (button.dataset.cell) {
    try { await paint(location.hash.split('/')[1], button.dataset.cell); }
    catch (err) { alert('Das hat nicht geklappt: ' + err.message); }
  } else if (button.dataset.filter) { filter = button.dataset.filter; render(); }
  else if (button.id === 'back') {
    // Aus einem Formular zurück zur Ansicht, sonst eine Ebene höher
    const [page, id] = location.hash.slice(1).split('/');
    if (page === 'ort' || page === 'aufgaben') go('#heute');
    else if ($('#view form') && !['ernte', 'ereignis', 'aufgabe'].includes(page)) render();
    else if (page === 'ernte') go('#pflanzen/' + byId('harvests', id).plantId);
    else if (page === 'ereignis') go('#pflanzen/' + byId('events', id).plantId);
    else if (page === 'aufgabe') go('#aufgaben');
    else go('#' + page);
  } else if (button.dataset.action) {
    try { await actions[button.dataset.action](button.dataset.id || location.hash.split('/')[1], button.dataset.type); }
    catch (err) { alert('Das hat nicht geklappt: ' + err.message); }
  }
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'place-form') return;
  e.preventDefault();
  try { await searchPlaces(new FormData(e.target).get('q').trim()); }
  catch (err) { $('#places').textContent = 'Die Suche hat nicht geklappt: ' + err.message + ' (Internet nötig).'; }
});

document.addEventListener('change', async e => {
  if (e.target.id === 'brush') { brush = e.target.value; return; }
  if (e.target.id === 'year') { year = Number(e.target.value); render(); return; }
  if (e.target.id !== 'import' || !e.target.files[0]) return;
  try { await importBackup(e.target.files[0]); }
  catch (err) { alert('Wiederherstellen fehlgeschlagen: ' + err.message); }
  e.target.value = '';
});

window.addEventListener('hashchange', render);

openDb().then(() => {
  ready = true;
  render();
  navigator.storage?.persist?.();
  navigator.serviceWorker?.register('sw.js');
}).catch(err => { $('#view').textContent = 'Die Datenbank konnte nicht geöffnet werden: ' + err.message; });
