'use strict';

const CATEGORIES = ['Schnittblume', 'Gemüse', 'Kräuter', 'Obst'];
const ICONS = { 'Schnittblume': '💐', 'Gemüse': '🥕', 'Kräuter': '🌿', 'Obst': '🍓' };
const STATUS = ['Gesät', 'Gekeimt', 'Pikiert', 'Abgehärtet', 'Ausgepflanzt', 'Blüht', 'Erntereif', 'Abgeschlossen', 'Fehlgeschlagen'];
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const UNITS = ['Gramm', 'Stück', 'Stiele', 'Bund', 'kg'];

/* ---------- Speicher (IndexedDB) ---------- */
const STORES = ['seeds', 'plants', 'harvests', 'saves'];
const data = { seeds: [], plants: [], harvests: [], saves: [] };
let db;

const done = tx => new Promise((ok, fail) => {
  tx.oncomplete = () => ok();
  tx.onerror = tx.onabort = () => fail(tx.error);
});

async function openDb() {
  const req = indexedDB.open('garten', 1);
  req.onupgradeneeded = () => STORES.forEach(s => req.result.createObjectStore(s, { keyPath: 'id' }));
  db = await new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error); });
  const tx = db.transaction(STORES);
  STORES.forEach(s => { const r = tx.objectStore(s).getAll(); r.onsuccess = () => { data[s] = r.result; }; });
  await done(tx);
}

async function put(store, item) {
  item.id ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(item);
  await done(tx);
  const i = data[store].findIndex(x => x.id === item.id);
  if (i < 0) data[store].push(item); else data[store][i] = item;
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
function field(f, value) {
  const [name, label, type = 'text', options] = f;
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
  $('#view').innerHTML = `<form>${fields.map(f => field(f, item[f[0]])).join('')}<div class="actions"><button>Speichern</button></div></form>`;
  window.scrollTo(0, 0);
  $('#view form').onsubmit = async e => {
    e.preventDefault();
    const button = e.target.querySelector('button');
    button.disabled = true;
    try {
      const fd = new FormData(e.target);
      const out = { ...item };
      for (const [name, , type] of fields) {
        if (type === 'months') out[name] = fd.getAll(name).map(Number);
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
  ['depth', 'Saattiefe in cm (0 = Lichtkeimer, nicht bedecken)', 'number'],
  ['germDays', 'Tage bis zur Keimung – von', 'number'],
  ['germDaysMax', 'Tage bis zur Keimung – bis', 'number'],
  ['harvestDays', 'Tage von Aussaat bis Ernte – von', 'number'],
  ['harvestDaysMax', 'Tage von Aussaat bis Ernte – bis', 'number'],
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

const editPlant = plant =>
  form(plant.id ? 'Pflanze bearbeiten' : 'Neue Pflanze', plantFields(), plant, async p => go('#pflanzen/' + (await put('plants', p)).id));

const newPlant = (seed) => editPlant({
  name: seed?.name || '', category: seed?.category || 'Gemüse', seedId: seed?.id || '', perennial: seed?.cycle === 'Mehrjährig', status: 'Gesät', sowDate: today(),
  method: seed && !seed.indoor?.length && seed.direct?.length ? 'Direktsaat' : 'Vorgezogen',
});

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

/* ---------- Ansichten ---------- */
let filter = 'Alle';
const chips = () => `<div class="chips">${['Alle', ...CATEGORIES].map(c =>
  `<button class="${c === filter ? '' : 'secondary'}" data-filter="${c}">${c}</button>`).join('')}</div>`;
const filtered = list => list.filter(x => filter === 'Alle' || x.category === filter).sort((a, b) => a.name.localeCompare(b.name, 'de'));

const seedCard = s => card('#saatgut/' + s.id, s.name,
  [s.quantity && `${s.quantity} ${s.unit}`, s.source, s.reorder && 'nachbestellen'].filter(Boolean).join(' · '), s.photo, ICONS[s.category]);
const plantCard = (p, sub) => card('#pflanzen/' + p.id, p.name,
  sub || [p.status, p.location, p.health !== 'Gesund' && p.health].filter(Boolean).join(' · '), p.photo, ICONS[p.category]);

const views = {
  heute() {
    const now = new Date(), month = now.getMonth(), t = today();
    const sections = [];
    const add = (title, items) => { if (items.length) sections.push(`<h2>${title}</h2>${items.join('')}`); };
    const active = data.plants.filter(isActive);
    add('Braucht Aufmerksamkeit', active.filter(p => ['Krank', 'Braucht Aufmerksamkeit'].includes(p.health)).map(p => plantCard(p, p.health)));
    add('Keimung prüfen', active.filter(p => {
      const seed = byId('seeds', p.seedId);
      const days = seed?.germDays || seed?.germDaysMax;
      return p.status === 'Gesät' && days && p.sowDate && addDays(p.sowDate, days) <= t;
    }).map(p => plantCard(p, 'Gesät am ' + fmt(p.sowDate))));
    add('Ernte möglich', active.filter(p => {
      if (p.status === 'Erntereif') return true;
      const seed = byId('seeds', p.seedId);
      const days = seed?.harvestDays || seed?.harvestDaysMax;
      return !p.perennial && days && p.sowDate && addDays(p.sowDate, days) <= t;
    }).map(p => plantCard(p)));
    add('Jetzt vorziehen', data.seeds.filter(s => s.indoor?.includes(month)).map(seedCard));
    add('Jetzt direkt säen', data.seeds.filter(s => s.direct?.includes(month)).map(seedCard));
    add('Nachbestellen oder bald abgelaufen', data.seeds.filter(s => s.reorder || (s.expiry && s.expiry <= addDays(t, 60))).map(seedCard));
    return ['Heute', sections.join('') || empty(data.seeds.length || data.plants.length
      ? 'Gerade steht nichts an.' : 'Willkommen! Lege zuerst unter „Saatgut“ deine Samen an.')];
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

  backup() {
    return ['Backup', `<p>Deine Daten liegen nur auf diesem Gerät. Sichere sie regelmäßig, z. B. in „Dateien“ / iCloud Drive.</p>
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
        ['Saattiefe', s.depth && (Number(s.depth) === 0 ? 'Lichtkeimer (nicht bedecken)' : s.depth.replace('.', ',') + ' cm')],
        ['Keimdauer', dayRange(s.germDays, s.germDaysMax)], ['Bis zur Ernte', dayRange(s.harvestDays, s.harvestDaysMax)],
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
    const rate = Number(p.sown) > 0 && p.germinated !== '' && p.germinated != null ? Math.round(p.germinated / p.sown * 100) + ' %' : '';
    return [p.name, (p.photo ? `<img class="photo" src="${esc(p.photo)}" alt="">` : '') +
      details([['Phase', p.status], ['Zustand', p.health], ['Kategorie', p.category], ['Mehrjährig', p.perennial ? 'Ja' : ''],
        ['Anzucht', p.method], ['Gesät / gepflanzt', fmt(p.sowDate)], ['Keimung', fmt(p.germDate)], ['Keimrate', rate],
        ['Ausgepflanzt', fmt(p.plantOut)], ['Standort', p.location], ['Gegossen', fmt(p.watered)], ['Gedüngt', fmt(p.fertilised)],
        ['Fehlschlag', p.failure], ['Notizen', p.notes]]) +
      (seed ? card('#saatgut/' + seed.id, 'Saatgut: ' + seed.name, seed.source, '', '📦') : '') +
      `<div class="actions"><button data-action="harvest">+ Ernte</button><button data-action="saveSeeds">+ Samen sammeln</button>
       <button class="secondary" data-action="water">💧 Gegossen</button><button class="secondary" data-action="fertilise">Gedüngt</button>
       <button class="secondary" data-action="editPlant">Bearbeiten</button><button class="danger" data-action="delPlant">Löschen</button></div>
       <h2>Ernten</h2>` +
      Object.entries(totals).sort().reverse().map(([key, sum]) => {
        const [year, unit] = key.split('|');
        return `<p class="muted">${esc(year)} gesamt: ${Math.round(sum * 100) / 100} ${esc(unit)}</p>`;
      }).join('') +
      (harvests.map(h => card('#ernte/' + h.id, `${fmt(h.date)}: ${h.quantity} ${h.unit}`,
        [h.quality, h.use, h.stemLength && h.stemLength + ' cm', h.vaseDays && h.vaseDays + ' Tage Vase', h.notes].filter(Boolean).join(' · '), h.photo, '🧺')).join('') || empty('Noch keine Ernte.')) +
      '<h2>Gesammelte Samen</h2>' +
      (saves.map(s => card('#saatgut/' + s.seedId, `${fmt(s.date)}: ${s.quantity} ${s.unit}`, s.notes, '', '♻️')).join('') || empty('Noch keine.'))];
  },
};

function render() {
  const [page = 'heute', id] = location.hash.slice(1).split('/');
  if (page === 'ernte') {
    const h = byId('harvests', id);
    if (!h) return go('#pflanzen');
    editHarvest(byId('plants', h.plantId), h);
    $('#view').insertAdjacentHTML('beforeend', '<button class="danger" data-action="delHarvest">Ernte löschen</button>');
    return;
  }
  const name = id ? { saatgut: 'seed', pflanzen: 'plant' }[page] : page;
  const result = (views[name] || views.heute)(id);
  if (!result) return go('#' + page);
  $('#title').textContent = result[0];
  $('#view').innerHTML = result[1];
  $('#back').hidden = !id;
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('active', a.hash === '#' + (views[page] ? page : 'heute')));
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

const actions = {
  newSeed: () => editSeed(),
  newPlant: () => newPlant(),
  editSeed: id => editSeed(byId('seeds', id)),
  sow: id => newPlant(byId('seeds', id)),
  editPlant: id => editPlant(byId('plants', id)),
  harvest: id => editHarvest(byId('plants', id)),
  saveSeeds: id => saveSeeds(byId('plants', id)),
  water: async id => { await put('plants', { ...byId('plants', id), watered: today() }); render(); },
  fertilise: async id => { await put('plants', { ...byId('plants', id), fertilised: today() }); render(); },
  delSeed: async id => { if (confirm('Saatgut löschen?')) { await remove('seeds', id); go('#saatgut'); } },
  delPlant: async id => {
    if (!confirm('Pflanze samt Ernten löschen? Gesammeltes Saatgut bleibt erhalten.')) return;
    for (const store of ['harvests', 'saves']) {
      for (const x of data[store].filter(x => x.plantId === id)) await remove(store, x.id);
    }
    await remove('plants', id);
    go('#pflanzen');
  },
  delHarvest: async id => {
    if (!confirm('Ernte löschen?')) return;
    const { plantId } = byId('harvests', id);
    await remove('harvests', id);
    go('#pflanzen/' + plantId);
  },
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
  if (button.dataset.filter) { filter = button.dataset.filter; render(); }
  else if (button.id === 'back') {
    // Aus einem Formular zurück zur Ansicht, sonst eine Ebene höher
    const [page, id] = location.hash.slice(1).split('/');
    if ($('#view form') && page !== 'ernte') render();
    else if (page === 'ernte') go('#pflanzen/' + byId('harvests', id).plantId);
    else go('#' + page);
  } else if (button.dataset.action) {
    try { await actions[button.dataset.action](location.hash.split('/')[1]); }
    catch (err) { alert('Das hat nicht geklappt: ' + err.message); }
  }
});

document.addEventListener('change', async e => {
  if (e.target.id !== 'import' || !e.target.files[0]) return;
  try { await importBackup(e.target.files[0]); }
  catch (err) { alert('Wiederherstellen fehlgeschlagen: ' + err.message); }
  e.target.value = '';
});

window.addEventListener('hashchange', render);

openDb().then(() => {
  render();
  navigator.storage?.persist?.();
  navigator.serviceWorker?.register('sw.js');
}).catch(err => { $('#view').textContent = 'Die Datenbank konnte nicht geöffnet werden: ' + err.message; });
