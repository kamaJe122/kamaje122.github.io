/** 線上版（GitHub Pages）才有；在 Claude 裡是 null */
const WEB = window.LYWEB || null;
// ───────── 小工具 ─────────
const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
const isTouch = matchMedia('(pointer:coarse)').matches;
const small = () => innerWidth <= 760;
function icon(n) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
  return t.content.firstChild;
}
/** 介面文字會換成英文（Tr 在 13-en.js）；使用者自己打的內容用 U() 包起來，或放在 own() 裡面，就不會被翻 */
let OWN = 0; const own = f => { OWN++; try { return f(); } finally { OWN--; } }, U = s => document.createTextNode(s ?? ''), txOf = v => v.nodeType ? v.data : OWN ? String(v) : Tr(String(v)), TXA = new Set(['title', 'aria-label', 'placeholder', 'alt']);
/** 建立 DOM。字串一律當純文字放進去，不會被當成 HTML。 */
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') typeof v === 'string' ? e.style.cssText = v : Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : TXA.has(k) ? txOf(v) : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : txOf(c));
  return e;
}
const svgEl = (tag, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
const safeUrl = u => /^https:\/\//i.test(u || '') ? u : null;
const fmtDate = t => { const d = new Date(t); return isNaN(d) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const COLORS = ['yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'teal', 'green', 'gray', 'white', 'black'];
const CNAME = { yellow: '黃', orange: '橘', red: '紅', pink: '粉', purple: '紫', blue: '藍', teal: '青', green: '綠', gray: '灰', white: '白', black: '黑' };

// ───────── 狀態 ─────────
const S = {
  bid: null, boards: new Map(), items: new Map(), sel: new Set(), cam: { x: 0, y: 0, z: 1 }, tool: 'select',
  pen: { c: 'black', sw: 4 }, hl: { c: 'yellow', sw: 22 }, shape: 'rect', shapeC: 'blue', noteC: 'yellow', secC: 'green', conn: { st: 'curve', c: 'gray', hb: 'arrow' },
  stamp: '👍', snap: true, gridSnap: false, sheet: true, penOnly: false, smart: false, eraseR: 14, filter: null, present: null, voting: false,
};
const get = id => S.items.get(id);
const els = new Map();
const LSP = 'lywb.' + (WEB ? WEB.ns + '.' : '');
const LS = { get(k, d) { try { const v = localStorage.getItem(LSP + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(LSP + k, JSON.stringify(v)); } catch { } } };
const savePrefs = () => LS.set('prefs', { pen: S.pen, hl: S.hl, shape: S.shape, shapeC: S.shapeC, noteC: S.noteC, secC: S.secC, conn: S.conn, snap: S.snap, gridSnap: S.gridSnap, sheet: S.sheet, penOnly: S.penOnly, smart: S.smart });
Object.assign(S, LS.get('prefs', {}));

// ───────── 外觀：淺色／深色、文字大小。每台裝置各自記，換帳號也不會跑掉 ─────────
const LOOK = (() => { try { return JSON.parse(localStorage.getItem('lywb.look')) || {}; } catch { return {}; } })(); let hostTheme = document.documentElement.dataset.theme;
function applyLook(p) {
  if (p) { Object.assign(LOOK, p); try { localStorage.setItem('lywb.look', JSON.stringify(LOOK)); } catch { } }
  const r = document.documentElement, t = LOOK.theme || hostTheme; if (t) { if (r.dataset.theme !== t) r.dataset.theme = t; } else delete r.dataset.theme;
  r.style.setProperty('--fs', LOOK.fs || 1); r.classList.toggle('big', LOOK.fs > 1); const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#11181a' : '#edf2ee');
}
applyLook(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => applyLook());

// ───────── 這台裝置的資料庫（IndexedDB，打不開時改放記憶體） ─────────
const mkIDB = name => {
  let dbp; const mem = {};
  const open = () => dbp ||= new Promise(res => {
    try {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => ['items', 'boards', 'dirty', 'blobs', 'cache'].forEach(s => r.result.createObjectStore(s));
      r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => res(null);
    } catch { res(null); }
  });
  const M = s => mem[s] ||= new Map();
  const run = async (s, mode, fn, alt) => {
    const db = await open(); if (!db) return alt(M(s));
    return new Promise((res) => { try { const t = db.transaction(s, mode), q = fn(t.objectStore(s)); t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => res(undefined); } catch { res(alt(M(s))); } });
  };
  return {
    get: (s, k) => run(s, 'readonly', o => o.get(k), m => m.get(k)),
    set: (s, k, v) => run(s, 'readwrite', o => { o.put(v, k); }, m => { m.set(k, v); }),
    del: (s, k) => run(s, 'readwrite', o => { o.delete(k); }, m => { m.delete(k); }),
    many: (s, list) => run(s, 'readwrite', o => { for (const [k, v] of list) v === undefined ? o.delete(k) : o.put(v, k); }, m => { for (const [k, v] of list) v === undefined ? m.delete(k) : m.set(k, v); }),
    range: async (s, pre) => {
      const db = await open(); if (!db) return [...M(s)].filter(([k]) => k.startsWith(pre));
      return new Promise(res => { const out = []; try { const q = db.transaction(s).objectStore(s).openCursor(IDBKeyRange.bound(pre, pre + '\uffff')); q.onsuccess = () => { const c = q.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); }; q.onerror = () => res(out); } catch { res(out); } });
    },
    clear: async () => { for (const s of ['items', 'boards', 'dirty', 'blobs', 'cache']) await run(s, 'readwrite', o => { o.clear(); }, m => m.clear()); },
  };
};
const IDB = mkIDB(WEB ? 'km-whiteboard-' + WEB.ns : 'lingyu-whiteboard');

// ───────── 交易、復原 ─────────
let txn = null, depth = 0; const undoS = [], redoS = [];
const touched = new Set(); let structural = true;
function raw(id, it) {
  const o = S.items.get(id);
  if (it) S.items.set(id, it); else S.items.delete(id);
  touched.add(id);
  if (!o || !it || o.p !== it.p || o.col !== it.col || o.fold !== it.fold || o.mp !== it.mp || o.mo !== it.mo) structural = true;
  wake();
}
/** ca＝什麼時候放上來，eu＝內容最後一次改的時間（只搬位置不算），給「今天改過的」用 */
function put(it) { const o = get(it.id); if (it.c?.[0] === '#') { it.hx = it.c.toLowerCase(); it.c = nearC(it.hx); } if (txn && !txn.has(it.id)) txn.set(it.id, o || null); it.u = Date.now(); if (txn && o && grows(it) && GROWK.some(k => o[k] !== it[k])) Grow.mark(it.id); if (!o) it.ca ||= it.eu = it.u; else if (changed(o, it)) it.eu = it.u; raw(it.id, it); return it; }
function upd(id, patch) { const o = get(id); if (o) return put({ ...o, ...patch }); }
function del(id) { const o = get(id); if (!o) return; if (txn && !txn.has(id)) txn.set(id, o); raw(id, null); S.sel.delete(id); }
function begin() { if (!depth++) { txn = new Map(); Hist.tick(); } }
function commit() {
  if (!depth || --depth) return;
  const ch = []; for (const [id, b] of txn) { const a = get(id) || null; if (a !== b) ch.push([id, b, a]); }
  const nb = ch.nb = txn.nb, lo = txn.lo; ch.re = txn.re; txn = null; if (!ch.length) return;
  if (S.ro) { if (!lo) { for (const [id, b] of ch) raw(id, b); roSay(); } return ui(); } // 只看不改：展開收合只在畫面上，其他改動一律退回
  if (!nb) Bin.add(ch.filter(c => !c[2]).map(c => c[1]));
  undoS.push(ch); if (undoS.length > 300) undoS.shift(); redoS.length = 0; persist(ch.map(c => c[0])); ui();
}
function rollback() { if (!txn) return; for (const [id, b] of txn) raw(id, b); txn = null; depth = 0; }
function act(fn, lo) { begin(); if (lo) txn.lo = 1; try { return fn(); } finally { commit(); } }
/** 跟著上一步一起復原（例如清單變長，把下面的東西往下推） */
function amend(list) { const L = undoS[undoS.length - 1]; for (const n of list) { const b = get(n.id); n.u = Date.now(); raw(n.id, n); const c = L?.find(c => c[0] === n.id); if (c) c[2] = n; else L?.push([n.id, b, n]); } persist(list.map(n => n.id)); }
/** 不進復原紀錄的更新（預覽圖、標題補抓等） */
function quiet(id, patch) {
  for (const H of [undoS, redoS]) for (const ch of H) for (const c of ch) if (c[0] === id) for (const i of [1, 2]) if (c[i]) c[i] = { ...c[i], ...patch };
  if (txn?.get(id)) txn.set(id, { ...txn.get(id), ...patch });
  const o = get(id); if (!o) return; const n = { ...o, ...patch, u: Date.now() }; if (txn?.has(id)) { put(n); return; } raw(id, n); persist([id]); }
function hist(from, to, i) {
  if (txn || S.ro) return; const ch = from.pop(); if (!ch) return;
  for (const c of ch) { const t = c[i]; raw(c[0], t ? { ...t, u: Date.now() } : null); if (!t) S.sel.delete(c[0]); }
  const gone = ch.filter(c => !c[i] && c[3 - i]).map(c => c[3 - i]), back = ch.filter(c => c[i] && !c[3 - i]).map(c => c[0]); if (from === redoS && !ch.nb || ch.re) Bin.add(gone); if (back.length) Bin.drop(back);
  to.push(ch); persist(ch.map(c => c[0])); ui();
}
const undo = () => { stopEdit(); hist(undoS, redoS, 1); }, redo = () => hist(redoS, undoS, 2);

// ───────── 儲存與跨裝置同步 ─────────
const Sync = { db: null, state: 'local', dirty: new Map(), busy: new Set(), unsub: [], ver: 0, err: '' };
const boardKey = b => `boards/${b}`, itemKey = (b, id) => `boards/${b}/items/${id}`;
/** 看別人分享的、或看以前的樣子時，什麼都不寫進去 */
const frozen = () => S.share || S.peek;
function persist(ids) {
  if (frozen()) return; const list = [], d = []; ensureBoard();
  for (const id of ids) { const it = get(id), k = itemKey(S.bid, id); list.push([k, it || undefined]); d.push([k, 1]); Sync.dirty.set(k, ++Sync.ver); }
  IDB.many('items', list); IDB.many('dirty', d); Tabs.post({ k: 'i', b: S.bid, l: list }); kick(); Share.soon();
}
function ensureBoard() {
  const b = S.boards.get(S.bid); if (!b) return;
  if (b.tmp) { delete b.tmp; saveBoard(b); }
}
function saveBoard(b) { if (frozen()) return; b.u = Date.now(); S.boards.set(b.id, b); Tabs.post({ k: 'b', b }); IDB.set('boards', b.id, b); const k = boardKey(b.id); Sync.dirty.set(k, ++Sync.ver); IDB.set('dirty', k, 1); kick(); }
let kickT; const kick = (ms = 500) => { clearTimeout(kickT); kickT = setTimeout(flush, ms); setSync(); };
async function bodyOf(k) {
  if (/^(bin|hist|histx)\//.test(k)) return (await IDB.get('items', k)) || null;
  const [, b, , id] = k.split('/');
  if (!id) { const o = S.boards.get(b); if (!o) return null; const { tmp, ...r } = o; return r; }
  return b === S.bid ? (get(id) || null) : (await IDB.get('items', k)) || null;
}
let fails = 0;
async function flush() {
  if (!Sync.db) return setSync();
  for (const [k, v] of Sync.dirty) {
    if (Sync.busy.size >= 6) break;
    if (Sync.busy.has(k)) continue;
    Sync.busy.add(k);
    (async () => {
      try {
        const o = await bodyOf(k), ref = Sync.db.doc(k);
        if (o) await ref.set(JSON.parse(JSON.stringify(o))); else await ref.delete();
        if (Sync.dirty.get(k) === v) { Sync.dirty.delete(k); IDB.del('dirty', k); }
        fails = 0; Sync.err = '';
      } catch (e) {
        if (/^(bin|hist|histx)\//.test(k) && !/unavail|network|offline|deadline|permission|resource/.test(e?.code || '')) { Sync.dirty.delete(k); IDB.del('dirty', k); return; } // 「最近刪除」存不上雲端就只留在這台，不要卡住其他同步
        fails++; Sync.err = e?.code || 'error'; if (WEB) webSyncErr(e);
        if (e?.code === 'quota_exceeded' && fails === 1) toast('雲端同步空間滿了。新的內容先存在這台裝置，刪掉不用的白板後會自動補上。');
        await new Promise(r => setTimeout(r, Math.min(60000, 2000 * 2 ** Math.min(fails, 5))));
      } finally { Sync.busy.delete(k); if (Sync.dirty.size) kick(60); else setSync(); }
    })();
  }
  setSync();
}
function setSync() { Sync.state = !Sync.db ? 'local' : Sync.err ? 'err' : Sync.dirty.size || Sync.busy.size ? 'busy' : 'ok'; drawSync(); }
function applyRemote(docs, cached) {
  if (frozen()) return;
  const seen = new Set(), wr = []; let again = false; const bid = S.bid;
  for (const d of docs) {
    const r = d.data(); if (!r?.t) continue; seen.add(d.id); const k = itemKey(S.bid, d.id), l = get(d.id);
    if (Sync.dirty.has(k) || txn?.has(d.id) || l?.u === r.u) continue; if (l && r.u < l.u && Date.now() - l.u < 3000) { again = true; continue; }
    raw(d.id, { ...r, id: d.id }); wr.push([k, { ...r, id: d.id }]);
  }
  if (!cached) for (const id of [...S.items.keys()]) { const k = itemKey(S.bid, id); if (!seen.has(id) && !Sync.dirty.has(k) && !txn?.has(id)) { if (Date.now() - get(id).u < 3000) { again = true; continue; } Preview.drop(id); raw(id, null); S.sel.delete(id); wr.push([k, undefined]); } }
  if (wr.length) { IDB.many('items', wr); ui(); } clearTimeout(applyRemote.t); if (again) applyRemote.t = setTimeout(() => S.bid === bid && applyRemote(docs, cached), 3200);
  if (S.goto && get(S.goto)) { const g = S.goto; S.goto = null; S.needFit = false; flyTo([g], 0); select([g]); } else if (S.needFit && S.items.size) { S.needFit = false; fitAll(0); }
}
function subItems() {
  Sync.unItems?.(); Sync.unItems = null; Sync.live = false; if (!Sync.db || frozen()) return; const bid = S.bid;
  Sync.unItems = Sync.db.collection(`boards/${bid}/items`).onSnapshot(s => { if (S.bid === bid) { applyRemote(s.docs, s.metadata.fromCache); Sync.live = !s.metadata.fromCache; S.loaded = true; hello(); } }, e => { Sync.err = e.code; setSync(); });
}
async function startSync() {
  const db = await cap('db'); if (!db) { S.noDb = S.loaded = true; hello(); setSync(); return; }
  Sync.db = db; setSync();
  setTimeout(() => { if (!S.loaded) { S.loaded = true; hello(); toast('雲端資料還沒回應，先顯示這台裝置上的內容。'); } }, 10000);
  db.collection('boards').onSnapshot(s => {
    const seen = new Set();
    for (const d of s.docs) {
      const r = d.data(); seen.add(d.id); const l = S.boards.get(d.id);
      if (Sync.dirty.has(boardKey(d.id)) || l?.u === r.u) continue;
      S.boards.set(d.id, { ...r, id: d.id }); IDB.set('boards', d.id, { ...r, id: d.id });
    }
    if (!s.metadata.fromCache) for (const [id, b] of S.boards) if (!seen.has(id) && !b.tmp && !Sync.dirty.has(boardKey(id))) { S.boards.delete(id); IDB.del('boards', id); }
    const real = [...S.boards.values()].filter(b => !b.tmp);
    if (S.boards.get(S.bid)?.tmp && real.length && !S.items.size) openBoard(real.sort((a, b) => (b.u || 0) - (a.u || 0))[0].id);
    else if (!S.boards.has(S.bid)) openBoard((real[0] || newBoard(Tr('我的白板'), true)).id);
    ui();
  }, e => { Sync.err = e.code; setSync(); if (WEB) webSyncErr(e); });
  db.doc('meta/settings').onSnapshot(s => { if (s.exists) S.settings = { ...s.data() }; if (WEB) WEB.relay.wake(); }, () => { });
  Recent.sync(); Brand.sync(); Bin.clean(); subItems(); flush();
}
function newBoard(name, tmp, parent) { const b = { id: tmp ? 'main' : uid(), name, parent: parent || null, bg: 'dots', u: Date.now() }; S.boards.set(b.id, b); if (tmp) b.tmp = true; else saveBoard(b); return b; }
async function openBoard(id, focus) {
  stopEdit(); if (S.bid) saveCam(); rollback(); if (S.peek) { S.peek = null; S.ro = !!LS.get('ro'); }
  S.bid = id; S.needFit = false; S.items = new Map(); S.sel.clear(); S.filter = null; undoS.length = redoS.length = 0; S.loaded = S.noDb || !window.claude;
  for (const e of els.values()) e.remove(); els.clear(); $('#edges').replaceChildren(); $('#L-lab').replaceChildren(); edgeEls.clear(); Preview.reset();
  LS.set('last', id);
  for (const [k, v] of await IDB.range('items', `boards/${id}/items/`)) { const i = k.split('/')[3]; S.items.set(i, v); touched.add(i); }
  if (S.bid !== id) return;
  structural = true; const c = LS.get('cam.' + id, null);
  S.goto = null; if (focus && get(focus)) { flyTo([focus], 0); select([focus]); } else if (focus) { S.goto = focus; if (c) S.cam = c; } else if (c) S.cam = c; else if (S.items.size) fitAll(0); else { S.needFit = true; S.cam = { x: innerWidth / 2 - 480, y: innerHeight / 2 - 480, z: 1 }; }
  camDirty = true; subItems(); hello(); ui(); wake(); roomJoin(); Hist.open(id);
}
const saveCam = () => S.bid && LS.set('cam.' + S.bid, S.cam);
async function boot() {
  trPage();
  if (WEB?.share) return shareBoot();
  if (LS.get('ro')) S.ro = true;
  if (WEB) await webAdopt();
  for (const [, b] of await IDB.range('boards', '')) S.boards.set(b.id, b);
  for (const [k] of await IDB.range('dirty', '')) Sync.dirty.set(k, ++Sync.ver);
  const last = LS.get('last'); if (!S.boards.size) newBoard(Tr('我的白板'), true);
  await openBoard(S.boards.has(last) ? last : [...S.boards.keys()][0]); draftBack(); timerBack();
  if (WEB) webReady();
  startSync();
}
addEventListener('pagehide', saveCam);

// ───────── Claude 能力（沒有就回 null，功能自動縮減） ─────────
const caps = {};
const cap = n => caps[n] ||= (async () => { try { return window.claude?.use ? await claude.use(n) : null; } catch { return null; } })();

// ───────── 提示、對話框、選單 ─────────
function toast(msg, act, ms = 5200) {
  const t = el('div', { class: 'tst' }, el('span', {}, msg)); for (const a of act ? Array.isArray(act[0]) ? act : [act] : []) t.append(el('button', { onclick() { t.remove(); a[1](); } }, a[0]));
  const box = $('#toast'); for (const o of [...box.children]) if (o.firstChild.textContent === Tr(msg)) o.remove(); while (box.children.length > 1) box.firstChild.remove(); box.append(t); const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body; if (box.parentNode !== host) host.append(box); toastSide(); setTimeout(() => t.remove(), ms); return t;
}
/** 選取時的工具列和訊息疊在一起，就把訊息改到畫面上方 */
function toastSide() { const b = $('#toast'), s = $('#sbar'); b.classList.remove('up'); if (!s || s.hidden || !b.children.length) return; const r = b.getBoundingClientRect(), q = s.getBoundingClientRect(); if (small() || r.left < q.right && r.right > q.left && r.top < q.bottom + 8 && r.bottom > q.top - 8) b.classList.add('up'); }
function dialog({ title, body, foot, wide, onclose, link }) {
  const d = el('dialog', { class: 'dlg' + (wide ? ' wide' : '') });
  const close = () => d.open && d.close();
  d.append(el('header', {}, el('h2', {}, title), link && el('a', { class: 'btn sm', href: link, target: '_blank', rel: 'noopener' }, icon('external-link'), '開啟原檔'), el('button', { class: 'ib', 'aria-label': '關閉', onclick: close }, icon('x'))), el('div', { class: 'bd' }, body));
  if (foot) d.append(el('footer', {}, foot));
  d.addEventListener('close', () => { if (d.contains($('#toast'))) document.body.append($('#toast')); d.remove(); onclose?.(); }); d.addEventListener('pointerdown', e => { if (e.target === d) close(); }); d.addEventListener('keydown', e => e.stopPropagation());
  document.body.append(d); d.showModal(); return { d, close, bd: $('.bd', d) };
}
const btn = (label, ic, fn, cls = '') => el('button', { class: 'btn ' + cls, type: 'button', onclick: fn }, ic && icon(ic), label);
function ask({ title, label, value = '', hint, ok = '確定', area, ph }) {
  return new Promise(res => {
    let out = null; const f = el(area ? 'textarea' : 'input', { class: 'fi', id: 'askf', value, placeholder: ph }); if (area) f.value = value;
    const go = () => { out = f.value.trim(); dl.close(); };
    f.addEventListener('keydown', e => { if (e.key === 'Enter' && (!area || e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); go(); } });
    const dl = dialog({ title, body: [label && el('label', { class: 'lb', for: 'askf' }, label), f, hint && el('p', { class: 'hint' }, hint)], foot: [btn('取消', null, () => dl.close()), btn(ok, null, go, 'pri')], onclose: () => res(out) });
    f.focus(); f.select?.();
  });
}
const confirmDlg = (title, text, ok, danger) => new Promise(res => { let r = false; const dl = dialog({ title, body: el('p', { style: 'margin:0' }, text), foot: [btn('取消', null, () => dl.close()), btn(ok, null, () => { r = true; dl.close(); }, danger ? 'dan' : 'pri')], onclose: () => res(r) }); });
let menuEl = null;
function closeMenu() { menuEl?.remove(); menuEl = null; }
/** 選單項目：{i 圖示, t 文字, s 說明, k 快捷鍵, f 動作, dan 危險, off 停用, on 勾選} 或 '-' 或 {h 標題} 或 {node} */
function menu(list, at, up) {
  closeMenu(); const m = el('div', { class: 'menu', role: 'menu' });
  for (const o of list) {
    if (!o) continue; if (o === '-') { m.append(el('hr')); continue; } if (o.h) { m.append(el('h4', {}, o.h)); continue; } if (o.node) { m.append(o.node); continue; }
    m.append(el('button', { class: 'mi' + (o.dan ? ' dan' : ''), role: 'menuitem', disabled: o.off, onclick() { closeMenu(); o.f(); } }, o.i ? icon(o.i) : el('i', { style: 'width:18px' }), el('span', {}, o.t, o.s && el('small', {}, o.s)), o.on && icon('check'), o.k && el('kbd', { class: 'dsk' }, o.k)));
  }
  document.body.append(m); menuEl = m; const r = m.getBoundingClientRect();
  let x, y; if (at.getBoundingClientRect) { const b = at.getBoundingClientRect(); x = b.left; y = up || b.bottom + r.height + 10 > innerHeight ? b.top - r.height - 8 : b.bottom + 8; } else { x = at.x; y = at.y; }
  m.style.left = clamp(x, 8, innerWidth - r.width - 8) + 'px'; m.style.top = clamp(y, 8, Math.max(8, innerHeight - r.height - 8)) + 'px';
  m.querySelector('button')?.focus({ preventScroll: true });
}
addEventListener('pointerdown', e => { if (menuEl && !menuEl.contains(e.target)) { closeMenu(); } }, true);
/** hx：現在用的自訂色碼；給了 hx（可以是 null）才會出現「常用色」和「自己輸入色碼」 */
const swatches = (cur, fn, line, list = COLORS, hx) => el('div', { class: 'pal' }, list.map(c => el('button', { class: `sw c-${c}` + (line ? ' l' : ''), 'aria-label': CNAME[c] + '色', 'aria-pressed': String(c === cur && !hx), onclick() { fn(c); } })),
  hx !== undefined && [...brands().map(h => el('button', { class: 'sw', style: `background:${h}`, 'aria-label': '常用色 ' + h, title: h, 'aria-pressed': String(h === hx), onclick() { fn(h); } })), el('button', { class: 'sw hexb', 'aria-label': '自己輸入色碼', title: '自己輸入色碼', onclick() { closeMenu(); closePop(); hexDlg(hx || brands()[0], fn); } }, icon('pipette'))]);
