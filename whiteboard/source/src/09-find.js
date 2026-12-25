// ───────── 最近刪除：刪掉的東西留 30 天，跟著帳號同步 ─────────
//   每個被刪的物件存成一份 bin/{白板}_{物件}，同一次刪的有同樣的 g，放回去時一起回來
const onceDocs = path => new Promise(res => { if (!Sync.db) return res(null); let un, got = null; const end = v => { clearTimeout(T); setTimeout(() => un?.(), 0); res(v); }, T = setTimeout(() => end(got), 7000); try { un = Sync.db.collection(path).onSnapshot(s => { got = s.docs; if (!s.metadata.fromCache) end(got); }, () => end(null), true); } catch { end(null); } });
const Bin = (() => {
  const DAYS = 30, LIFE = DAYS * 864e5, key = (b, id) => `bin/${b}_${id}`; let last = '', join = false;
  const blank = i => ['note', 'text', 'mind'].includes(i.t) ? !(i.tx || '').trim() : i.t === 'doc' ? !(i.ti || i.md) : i.t === 'cmt' ? !i.th?.length : false;
  function write(l) { if (!l.length) return; const d = []; for (const [k] of l) { Sync.dirty.set(k, ++Sync.ver); d.push([k, 1]); } IDB.many('dirty', d); const p = IDB.many('items', l); kick(); return p; }
  function add(items, b = S.bid, board) {
    if (!board && !items.some(i => !blank(i))) return; const g = join && last || uid(), at = Date.now(), bn = S.boards.get(b)?.name || board?.name || '白板'; last = g; join = false;
    write([...items.map(i => [key(b, i.id), { g, b, bn, at, i }]), ...(board ? [[key(b, 'board'), { g, b, bn, at, bd: board }]] : [])]); return g;
  }
  /** 又回到白板上了（按了復原），就不用再留 */
  async function drop(ids, b = S.bid) { const l = []; for (const id of ids) { const k = key(b, id); if (Sync.dirty.has(k) || await IDB.get('items', k)) l.push([k, undefined]); } write(l); }
  async function all() {
    const m = new Map(await IDB.range('items', 'bin/')), docs = await onceDocs('bin'); if (docs) { const seen = new Set(); for (const d of docs) { const k = 'bin/' + d.id; seen.add(k); if (!Sync.dirty.has(k)) m.set(k, d.data()); } for (const k of m.keys()) if (!seen.has(k) && !Sync.dirty.has(k)) { m.delete(k); IDB.del('items', k); } }
    const old = [...m].filter(([, v]) => !(Date.now() - v.at < LIFE)).map(([k, v]) => { if (v.bd) Hist.drop(v.b); return k; }); write(old.map(k => [k, undefined])); for (const k of old) m.delete(k); return m;
  }
  const clean = () => { if (Date.now() - LS.get('binAt', 0) > 864e5) { LS.set('binAt', Date.now()); setTimeout(() => all().catch(() => { }), 9000); } };
  const groups = m => { const G = new Map(); for (const [k, v] of m) { const g = G.get(v.g) || G.set(v.g, { g: v.g, b: v.b, bn: v.bn, at: v.at, keys: [], items: [] }).get(v.g); g.keys.push(k); if (v.bd) g.bd = v.bd; else if (v.i?.t) g.items.push(v.i); g.at = Math.max(g.at, v.at); } return [...G.values()].filter(g => g.bd || g.items.length).sort((a, b) => b.at - a.at); };
  async function back(g) {
    const ids = g.items.map(i => i.id);
    if (g.bd) { // 整塊白板
      const { tmp, ...b } = g.bd, wr = [], d = []; for (const i of g.items) { const k = itemKey(b.id, i.id); wr.push([k, { ...i, u: Date.now() }]); d.push([k, 1]); Sync.dirty.set(k, ++Sync.ver); } await IDB.many('items', wr); await IDB.many('dirty', d); if (b.parent && !S.boards.has(b.parent)) b.parent = null;
      saveBoard(b); await openBoard(b.id); fitAll(0); write(g.keys.map(k => [k, undefined])); return toast(`白板「${b.name}」放回來了。`);
    }
    if (g.b !== S.bid && S.boards.has(g.b)) await openBoard(g.b); const away = g.b !== S.bid;
    act(() => { txn.re = true; const set = new Set(ids); for (const i of g.items) put({ ...i, p: set.has(i.p) || get(i.p) ? i.p : null, ...(i.mp && !set.has(i.mp) && !get(i.mp) ? { mp: null } : 0) }); computeVis(); for (const i of g.items) { if (set.has(i.p) || i.t === 'conn') continue; if (i.t === 'section') adopt(i.id); else { const s = sectionAt(center(itemBox(get(i.id))), set); if (s && !s.col) setP(i.id, s.id); } } });
    write(g.keys.map(k => [k, undefined])); hello(); const top = ids.filter(i => get(i) && !(get(i).p && ids.includes(get(i).p))); select(top); flyTo(top); toast(away ? `原本的白板「${g.bn}」已經刪掉了，先放在這塊白板上。` : '放回原位了。', ['復原', undo]);
  }
  async function open() {
    const box = el('div', {}, el('p', { class: 'hint' }, '讀取中…')), foot = btn('全部清掉', 'trash-2', async () => { if (!await confirmDlg('全部清掉？', '清掉之後就真的救不回來了。', '全部清掉', true)) return; for (const v of m.values()) if (v.bd) Hist.drop(v.b); write([...m.keys()].map(k => [k, undefined])); m = new Map(); draw(); }, 'dan'), D = dialog({ title: '最近刪除', body: box, foot: [foot] }); let m = new Map(); foot.hidden = true;
    const draw = () => { const L = groups(m); foot.hidden = !L.length; if (!L.length) return box.replaceChildren(el('div', { class: 'none' }, icon('archive-restore'), el('b', {}, '這裡是空的'), el('p', {}, `刪掉的東西會在這裡留 ${DAYS} 天。`)));
      box.replaceChildren(el('p', { class: 'hint', style: 'margin-top:0' }, `留 ${DAYS} 天，按「放回去」就回到原本的位置。`), el('ul', { class: 'fnd' }, L.map(g => { const main = [...g.items].sort((a, b) => (b.t === 'section') - (a.t === 'section') || (b.w || 0) * (b.h || 0) - (a.w || 0) * (a.h || 0))[0], n = g.items.length, day = Math.max(1, Math.ceil((g.at + LIFE - Date.now()) / 864e5));
        return el('li', {}, g.bd || n > 1 ? mapThumb(g.items) : thumb(main, g.b), el('div', { class: 'tx' }, el('b', {}, g.bd ? `白板「${g.bd.name}」` : U(nameOf(main))), el('small', {}, `${n > 1 ? `共 ${n} 個・` : ''}${g.bd ? '' : g.bn + '・'}${fmtDate(g.at)} 刪除・剩 ${day} 天`)), btn('放回去', 'archive-restore', async e => { e.currentTarget.disabled = true; D.close(); await back(g); }, 'sm pri')); }))); };
    m = await all(); draw();
  }
  return { add, drop, clean, open, all, groups, back, set join(v) { join = v; }, get last() { return last; }, restore: async g => { const G = groups(await all()).find(x => x.g === g); if (G) await back(G); } };
})();

// ───────── 小圖：讓搜尋結果和清單一眼就認得 ─────────
const thCache = new Map();
const thSee = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { thSee.unobserve(e.target); e.target._draw?.(); } }, { rootMargin: '200px' });
/** 一群東西的縮小地圖 */
function mapThumb(list) { const c = el('canvas'), d = el('div', { class: 'th' }, c); d._draw = () => { c.width = (d.clientWidth || 94) * 2; c.height = (d.clientHeight || 66) * 2; const m = miniDraw(c, list, null), g = c.getContext('2d'); if (!m) return; // 有圖的卡片直接畫上小圖
    for (const i of list.filter(i => (i.thumb || i.img)).slice(0, 24)) blobUrl(i.thumb || i.img).then(u => { if (!u) return; const p = new Image(); p.onload = () => { const w = i.w * m.k, h = i.h * m.k, s = Math.max(w / p.naturalWidth, h / p.naturalHeight), sw = w / s, sh = h / s; g.globalAlpha = 1; g.drawImage(p, (p.naturalWidth - sw) / 2, 0, sw, sh, i.x * m.k + m.ox, i.y * m.k + m.oy, w, h); }; p.src = u; }, () => { }); }; thSee.observe(d); return d; }
/** 一個物件的小圖。bid 是它所在的白板，list 是那塊白板的全部物件（算領域裡有什麼） */
function thumb(it, bid = S.bid, list, big) {
  const live = bid === S.bid ? Preview.data(it.id) : it.snap?.d, k = bid + '/' + it.id + (big ? '+' : ''), c = thCache.get(k); if (c && c._it === it && c._live === live) return c;
  let d; if (it.t === 'section') { const L = list || (bid === S.bid ? [...S.items.values()] : []), by = new Map(L.map(i => [i.id, i])), inside = i => { for (let p = i.p, n = 0; p && n++ < 20; p = by.get(p)?.p) if (p === it.id) return true; return false; }; d = mapThumb(L.filter(i => i.id === it.id || inside(i)).map(i => ({ ...i, col: false }))); }
  else { d = el('div', { class: 'th' }); d._draw = () => thDraw(it, d, live).catch(() => d.replaceChildren(thIcon(it))); thSee.observe(d); }
  d._it = it; d._live = live; thCache.set(k, d); if (thCache.size > 400) thCache.delete(thCache.keys().next().value); return d;
}
const thIcon = it => { if (it.t !== 'card') return el('i', { class: 'thi c-' + (it.c || 'gray') }, icon(icOf(it))); const [, c, m] = KIND[it.kind] || KIND.web; return el('i', { class: 'thi', style: `background:${c};color:#fff` }, m.length === 1 ? m : icon(m)); };
async function thDraw(it, d, live) {
  const img = (u, bad) => { const m = el('img', { src: u, alt: '', referrerpolicy: 'no-referrer', draggable: 'false' }); m.onerror = bad || (() => d.replaceChildren(thIcon(it))); d.replaceChildren(m); };
  const TW = d.clientWidth || 94, TH = d.clientHeight || 66, small = (node, w, h) => { const z = Math.min(TW / w, h ? TH / h : 9), b = el('div', { class: 'thm', inert: true, style: `width:${w}px;` + (h ? `height:${h}px;left:${(TW - w * z) / 2}px;top:${(TH - h * z) / 2}px;` : '') + `transform:scale(${z})` }, node); d.replaceChildren(b); };
  const ref = it.thumb || it.img, u = ref && await blobUrl(ref); if (u) return img(u); if (live?.iu) return img(live.iu);
  if (it.t === 'card') {
    if (live?.md != null && it.kind === 'npg') return small(Preview.pageView(live, 14), 300); if (live?.schema) return small(Preview.dbView(it, live), 330); if (live?.files) return small(el('ul', { class: 'fl' }, live.files.slice(0, 6).map(f => el('li', {}, el('a', {}, icon('file-text'), el('span', {}, U(f.n)))))), 220); if (live?.rows) return small(Preview.sheet(live.rows.slice(0, 8), 8), 330); if (live?.text) return small(el('div', { class: 'doc' }, mdView(live.text, 12)), 300);
    const t = WEB?.thumbUrl(it); return t ? img(t) : d.replaceChildren(thIcon(it));
  }
  if (!Render[it.t] || it.t === 'cmt') return d.replaceChildren(thIcon(it)); const w = it.w || 200, h = it.h || 60, e = el('div', { class: 'it' }); e.style.cssText = `position:relative;width:${w}px;` + (autoH(it) ? '' : `height:${h}px`); Render[it.t](it, e); for (const x of e.querySelectorAll('.foldb,.addl')) x.remove(); small(e, w, Math.max(h, 20)); if (it.t === 'note') { const ed = $('.ed', e); if (ed) fitNote(it, ed); }
}

// ───────── 最近打開、釘選 ─────────
const Recent = {
  l: LS.get('recent', []), t: 0,
  add(id, bid = S.bid) { if (!id) return; this.l = [{ b: bid, id, at: Date.now() }, ...this.l.filter(r => r.id !== id || r.b !== bid)].slice(0, 24); this.keep(); if (!$('#side').hidden) ui(); },
  keep() { LS.set('recent', this.l); clearTimeout(this.t); this.t = setTimeout(() => Sync.db?.doc('meta/recent').set({ u: Date.now(), l: this.l }).catch(() => { }), 2500); },
  /** 手機打開過的，電腦上也看得到 */
  sync() { Sync.db.doc('meta/recent').onSnapshot(s => { const r = s.exists && s.data().l; if (!Array.isArray(r)) return; const m = new Map(); for (const x of [...r, ...this.l]) { const k = x.b + '/' + x.id; if (!(m.get(k)?.at >= x.at)) m.set(k, x); } const l = [...m.values()].sort((a, b) => b.at - a.at).slice(0, 24); if (JSON.stringify(l) !== JSON.stringify(this.l)) { this.l = l; LS.set('recent', l); if (!$('#side').hidden) ui(); } }, () => { }); },
};
stage.addEventListener('click', e => { const a = e.target.closest('a[href]'); if (a && !moved && S.tool === 'select' && idAt(a)) Recent.add(idAt(a)); });
function togglePin(id) { const it = get(id); act(() => upd(id, { pin: it.pin ? undefined : Date.now() })); selDraw(); toast(it.pin ? '已取消釘選' : '已釘選。按右上角的放大鏡，第一排就是它。', null, 3200); }

// ───────── 尋找 ─────────
const nameOf = i => (i.ti || i.tx || i.name || (i.t === 'board' && (S.boards.get(i.ref)?.name || Tr('子白板'))) || (i.t === 'card' && i.url) || (i.t === 'cmt' && i.th?.[0]?.tx) || i.md || Tr({ ink: '手寫', image: '圖片', section: '未命名領域', conn: '連線', table: '表格', kanban: '看板', todo: '待辦清單', shape: '圖形', stamp: '圖章', note: '空白便利貼', mind: '空白節點', card: '連結' }[i.t] || '物件')).replace(/\s+/g, ' ').slice(0, 80);
const icOf = i => ({ section: 'map', note: 'sticky-note', text: 'type', shape: 'shapes', ink: 'pen-line', image: 'image', card: 'link', mind: 'network', doc: 'notebook-text', todo: 'list-checks', table: 'table', kanban: 'square-kanban', cmt: 'message-circle', board: 'layers', conn: 'spline', stamp: 'smile' }[i.t]);
const norm = s => String(s).normalize('NFKC').toLowerCase();
const flat = v => v == null ? '' : typeof v === 'object' ? Object.values(v).map(flat).join(' ') : /^(https?:|__)/.test(v) ? '' : String(v);
/** 卡片裡面的內容：Notion 的欄位和內文、試算表、資料夾裡的檔名、文件文字 */
const insideOf = d => !d ? '' : [d.md, d.text, d.rows && d.rows.map(r => Array.isArray(r) ? r.join(' ') : Object.entries(r).filter(([k]) => k !== 'url').map(([, v]) => flat(v)).join(' ')).join('\n'), d.props && flat(d.props), d.files && d.files.map(f => f.n).join('\n')].filter(Boolean).join('\n');
const hay = new WeakMap();
function hayOf(i, d) { const c = hay.get(i); if (c && c.d === d) return c; const own = [i.ti, i.tx, i.name, i.md, i.ds, ...(i.tags || []), ...(i.li || []).map(l => l.t), ...(i.rows || []).flat(), ...(i.cols || []).flatMap(c => [c.ti, ...c.cards.map(k => k.tx)]), ...(i.th || []).map(t => t.tx), i.cap, i.t === 'board' ? S.boards.get(i.ref)?.name : '', i.kind && KIND[i.kind]?.[0]].filter(Boolean).join('\n'), ins = [insideOf(d), i.ocr].filter(Boolean).join('\n'), h = { d, own, ins, n: norm(nameOf(i)), a: norm(own + '\n' + (i.url || '')), b: norm(ins) }; hay.set(i, h); return h; }
/** 其他白板的內容：先用這台裝置存的，再在背景跟雲端要一次最新的 */
const Others = {
  m: new Map(), at: 0, p: null,
  load() { if (S.share) return Promise.resolve(); if (this.p && Date.now() - this.at < 12e4) return this.p; this.at = Date.now(); return this.p = (async () => {
    const m = new Map(); for (const [k, v] of await IDB.range('items', 'boards/')) { const b = k.split('/')[1]; (m.get(b) || m.set(b, new Map()).get(b)).set(v.id, v); } this.m = m; ui();
    const todo = [...S.boards.keys()].filter(b => b !== S.bid); for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(async b => { const docs = await onceDocs(`boards/${b}/items`); if (!docs) return; const n = new Map(docs.map(d => [d.id, { ...d.data(), id: d.id }])), o = this.m.get(b); for (const [id, v] of o || []) if (Sync.dirty.has(itemKey(b, id)) || n.get(id)?.u === v.u) n.set(id, v); this.m.set(b, n); })); if (todo.length) ui();
  })().catch(e => console.warn('others', e)); },
  of(b) { return b === S.bid ? S.items : this.m.get(b) || new Map(); },
};
let findN = 40;
function openSide() {
  const s = $('#side'); if (!s.hidden) return $('#q')?.focus(); findN = 40; s.replaceChildren(el('header', {}, el('h2', {}, '尋找'), el('button', { class: 'ib', 'aria-label': '關閉', onclick: closeSide }, icon('x'))), el('div', { class: 'bd' }, el('input', { class: 'fi', id: 'q', type: 'search', enterkeyhint: 'search', placeholder: '找名稱、內容、標籤', 'aria-label': '搜尋全部白板', oninput() { findN = 40; clearTimeout(openSide.t); openSide.t = setTimeout(sideBody, 120); }, onkeydown(e) { if (e.key === 'Escape') closeSide(); if (e.key === 'Enter' && !e.isComposing) { clearTimeout(openSide.t); sideBody(); isTouch ? e.target.blur() : $('#sres .fnd .go1')?.click(); } } }), el('div', { id: 'sres' })));
  s.hidden = false; Others.load(); sideBody(); if (!isTouch) $('#q').focus();
}
function closeSide() { clearTimeout(openSide.t); $('#side').hidden = true; if (S.filter) { S.filter = null; reCls(); } }
const reCls = () => { for (const [id, e] of els) { const it = get(id); if (it) cls(it, e); } };
function goItem(b, id) { if (S.peek) return; if (small()) closeSide(); if (b !== S.bid) return openBoard(b, id); if (!get(id)) return; flyTo([id]); setTimeout(() => select([id]), 30); }
const openLink = (it, b, cls = 'ib') => safeUrl(it.url) && el('a', { class: cls + ' op', href: it.url, target: '_blank', rel: 'noopener', 'aria-label': '開啟原檔：' + nameOf(it), title: '開啟原檔', onclick: () => Recent.add(it.id, b) }, icon('external-link'));
/** 標出找到的字，前後各留一點 */
function snippet(text, q) { const t = text.replace(/\s+/g, ' '), i = norm(t).indexOf(q); if (i < 0) return null; const a = Math.max(0, i - 14); return [a ? '…' : '', U(t.slice(a, i)), el('mark', {}, U(t.slice(i, i + q.length))), U(t.slice(i + q.length, i + q.length + 40))]; }
function sideBody() {
  const q = norm($('#q')?.value.trim() || ''), R = $('#sres'); if (!R) return; const h3 = (t, x) => el('h3', {}, t, x && el('span', {}, x)), T = q.split(/\s+/).filter(Boolean);
  const pathOf = (i, m) => { const o = []; for (let p = i.p, n = 0; p && m.get(p) && n++ < 6; p = m.get(p).p) o.push(m.get(p).ti || Tr('未命名領域')); return o.join(' ‹ '); };
  if (T.length) {
    const all = T.every(Boolean), blocks = []; let total = 0, left = findN;
    for (const b of [S.bid, ...[...S.boards.keys()].filter(b => b !== S.bid)]) {
      const M = Others.of(b), L = [...M.values()], res = [], used = new Set(), put1 = (i, why, k) => { if (used.has(i.id) || i.t === 'conn') return; used.add(i.id); res.push([i, why, k]); };
      const hit = L.map(i => [i, hayOf(i, b === S.bid ? Preview.data(i.id) : i.snap?.d)]), kids = id => L.filter(i => { for (let p = i.p, n = 0; p && n++ < 20; p = M.get(p)?.p) if (p === id) return true; return false; });
      const byName = hit.filter(([, h]) => T.every(t => h.n.includes(t))); for (const [i] of byName.filter(([i]) => i.t === 'section')) { put1(i, null, 0); for (const k of kids(i.id).sort((a, b) => a.y - b.y || a.x - b.x)) put1(k, null, 1); } for (const [i] of byName) put1(i, null, 0);
      for (const [i, h] of hit) if (T.every(t => h.a.includes(t) || h.b.includes(t))) put1(i, h, 0); const bname = b !== S.bid && T.every(t => norm(S.boards.get(b).name).includes(t)); if (!res.length && !bname) continue; total += res.length;
      const show = res.slice(0, Math.max(0, left)); left -= show.length; if (b !== S.bid) blocks.push(el('h3', {}, el('button', { class: 'bl', onclick: () => { if (small()) closeSide(); openBoard(b); } }, icon('layers'), '白板「' + S.boards.get(b).name + '」', icon('chevron-right'))));
      if (show.length) blocks.push(el('ul', { class: 'fnd' }, show.map(([i, h, k]) => { const s = h && (snippet(h.own, T[0]) || snippet(h.ins, T[0])), p = pathOf(i, M); return el('li', { class: k ? 'k' : '' }, el('button', { class: 'go1', onclick: () => goItem(b, i.id) }, thumb(i, b, L), el('span', { class: 'tx' }, el('b', {}, U(nameOf(i))), el('small', {}, s || (i.t === 'section' ? Tr('領域') + (p ? Tr('・在「' + p + '」') : '') : p ? U(p) : '不在領域裡')))), openLink(i, b)); })));
    }
    const wait = !Others.m.size && S.boards.size > 1; R.replaceChildren(el('p', { class: 'hint' }, total ? `找到 ${total} 個` : wait ? '正在找其他白板…' : '沒有找到。換個比較短的字試試看。'), ...blocks, total > findN ? btn(`再看 ${Math.min(40, total - findN)} 個`, 'chevron-down', () => { findN += 40; sideBody(); }) : '', ocrHint(total) || ''); return;
  }
  const tile = (b, i) => el('div', { class: 'tl1' }, el('button', { onclick: () => goItem(b, i.id), title: U(nameOf(i)) }, thumb(i, b, [...Others.of(b).values()], true), el('b', {}, U(nameOf(i)))), openLink(i, b, '')), pins = []; for (const b of S.boards.keys()) for (const i of Others.of(b).values()) if (i.pin) pins.push([b, i]); pins.sort((a, b) => b[1].pin - a[1].pin);
  const rec = Recent.l.map(r => [r.b, S.boards.has(r.b) && Others.of(r.b).get(r.id)]).filter(r => r[1] && !r[1].pin).slice(0, 6), row = (i, d) => { const n = closure([i.id]).size - 1; return el('li', { class: 'c-' + (i.c || 'gray'), style: `padding-left:${d * 18}px` }, el('button', { onclick: () => goItem(S.bid, i.id) }, icon('map'), el('span', {}, U(nameOf(i))), n > 0 && el('small', {}, n))); };
  const secs = [], go = (p, d) => { for (const i of [...S.items.values()].filter(i => i.t === 'section' && (get(i.p) ? i.p : null) === p).sort((a, b) => a.y - b.y || a.x - b.x)) { secs.push(row(i, d)); go(i.id, d + 1); } }; go(null, 0); const tags = [...new Set([...S.items.values()].flatMap(i => i.tags || []))].sort();
  R.replaceChildren(...[pins.length > 0 && h3('釘選'), pins.length > 0 && el('div', { class: 'tls' }, pins.slice(0, 12).map(p => tile(...p))), ...todayRow(tile, h3), h3('最近打開'), rec.length ? el('div', { class: 'tls' }, rec.map(p => tile(...p))) : el('p', { class: 'hint' }, '打開過的檔案會出現在這裡。常用的可以長按卡片（電腦按右鍵），選「釘選」。'),
  h3('領域'), secs.length ? el('ul', { class: 'lst' }, secs) : el('p', { class: 'hint' }, '還沒有領域。選幾個物件按「圈成一個領域」，或用工具列的「領域」拉一塊。'), secs.length > 0 && el('div', { class: 'row', style: 'margin-top:8px' }, btn('全部收起', 'minimize-2', () => collapseAll(true), 'sm'), btn('全部展開', 'maximize-2', () => collapseAll(false), 'sm')), tags.length > 0 && h3('標籤'), tags.length > 0 && el('div', { class: 'row' }, tags.map(t => el('button', { class: 'chip', 'aria-pressed': String(S.filter === t), onclick() { S.filter = S.filter === t ? null : t; reCls(); sideBody(); } }, '#' + t)))].filter(Boolean));
}

// ───────── 外觀與文字大小 ─────────
function lookBody() {
  const box = el('div', { class: 'look' }), draw = () => box.replaceChildren(el('div', { class: 'lb' }, '顏色'), el('div', { class: 'seg' }, [['light', '淺色'], ['dark', '深色'], ['', isTouch ? '跟手機' : '跟電腦']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String((LOOK.theme || '') === k), onclick() { applyLook({ theme: k || undefined }); draw(); } }, el('i', { class: 'pv ' + (k || 'auto') }, el('i')), t))),
    el('div', { class: 'lb' }, '文字大小'), el('div', { class: 'seg' }, [[1, '標準'], [1.15, '大'], [1.3, '特大']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String((LOOK.fs || 1) === k), onclick() { applyLook({ fs: k === 1 ? undefined : k }); placeBar(); draw(); ui(); } }, el('b', { style: `font-size:${20 * k}px` }, '字'), t))), el('p', { class: 'hint', style: 'margin:0' }, '按鈕、選單、搜尋和卡片名稱會跟著變大。只影響這台裝置，手機和電腦可以選不一樣的。'),
    el('div', { class: 'lb', style: 'margin-top:16px' }, '語言'), el('div', { class: 'seg two' }, [['', '中文'], ['en', 'English']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String((LOOK.lang || '') === k), onclick() { if ((LOOK.lang || '') !== k) { applyLook({ lang: k || undefined }); stopEdit(); saveCam(); setTimeout(() => location.reload(), 250); } } }, U(t))))); draw(); return box;
}
const openLook = () => dialog({ title: '外觀與文字大小', body: lookBody() });

// ───────── 加東西、更多工具 ─────────
const addAt = (w, h) => { const q = freeSpot(w, h, toWorld(innerWidth / 2, innerHeight / 2 - 30)); return { x: q.x + w / 2, y: q.y + h / 2 }; };
const pickImages = () => { const p = toWorld(innerWidth / 2, innerHeight / 2 - 30), i = $('#pickimg'); i.multiple = true; i.onchange = e => { const f = [...e.target.files]; e.target.value = ''; i.multiple = false; if (f.length) addFiles(f, p, true); }; i.click(); };
const TILE = {
  link: ['link', '網址', 'blue', () => linkDlg()], file: ['upload', '檔案', 'green', () => pickFiles()], image: ['image', '圖片', 'pink', () => pickImages()], cam: ['camera', '拍照', 'red', () => takePhoto()], scan: ['scan-line', '掃條碼', 'gray', () => scanDlg()],
  notion: ['database', 'Notion', 'black', () => openPicker('notion')], drive: ['folder', '雲端硬碟', 'green', () => openPicker('drive')], canva: ['palette', 'Canva', 'purple', () => openPicker('canva')],
  text: ['type', '文字', 'black', () => setTool('text')], shape: ['shapes', '圖形', 'blue', () => setTool('shape')], conn: ['spline', '連線', 'gray', () => setTool('conn')], mind: ['network', '樹狀圖', 'teal', () => setTool('mind')], section: ['map', '領域', 'orange', () => setTool('section')],
  doc: ['notebook-text', '卡片', 'teal', () => { const p = addAt(300, 200), it = addItem({ t: 'doc', ti: '', md: '', c: 'teal', x: p.x - 150, y: p.y - 100, w: 300, h: 200 }); openDoc(it.id); }],
  todo: ['list-checks', '待辦', 'green', () => { const p = addAt(280, 150), it = addItem({ t: 'todo', ti: Tr('待辦清單'), li: [{ t: '', d: false }], x: p.x - 140, y: p.y - 90, w: 280, h: 150 }); startEdit(it.id, 'li.0.t'); }],
  table: ['table', '表格', 'blue', () => { const p = addAt(440, 120); addItem({ t: 'table', c: 'blue', rows: [['', '', ''], ['', '', ''], ['', '', '']], x: p.x - 220, y: p.y - 70, w: 440, h: 120 }); }],
  kanban: ['square-kanban', '看板', 'orange', () => { const p = addAt(700, 160); addItem({ t: 'kanban', ti: Tr('看板'), cols: [{ ti: Tr('要做'), c: 'red', cards: [] }, { ti: Tr('進行中'), c: 'yellow', cards: [] }, { ti: Tr('完成'), c: 'green', cards: [] }], x: p.x - 350, y: p.y - 80, w: 700, h: 160 }); }],
  board: ['layers', '子白板', 'blue', async () => { const n = await ask({ title: '新增子白板', label: '名稱', hint: '子白板是放在這塊白板裡的另一塊白板，點兩下就能進去。' }); if (n) { const p = addAt(320, 230), b = newBoard(n, false, S.bid); addItem({ t: 'board', ref: b.id, x: p.x - 160, y: p.y - 115, w: 320, h: 230 }); } }],
  tpl: ['layout-template', '範本', 'purple', () => openTemplates()], stamp: ['smile', '圖章', 'yellow', () => setTool('stamp')], cmt: ['message-circle', '留言', 'orange', () => setTool('cmt')],
  hand: ['hand', '移動畫面', 'gray', () => setTool('hand')], lasso: ['lasso', '套索圈選', 'black', () => setTool('lasso')], laser: ['zap', '雷射筆', 'red', () => setTool('laser')], timer: ['timer', '計時器', 'teal', () => timerDlg()], vote: ['vote', '投票', 'blue', () => setTool('vote')], pres: ['presentation', '簡報', 'green', () => startPresent()], ai: ['sparkles', 'AI 幫忙', 'purple', () => aiDlg()],
};
const tiles = (...k) => ({ node: el('div', { class: 'tiles' }, k.filter(Boolean).map(n => { const [i, t, c, f] = TILE[n]; return el('button', { class: 'ib c-' + c, onclick() { closeMenu(); f(); } }, icon(i), t); })) });
/** 電腦的「更多」 */
const insertMenu = at => menu([!WEB && { h: '從你的帳號帶進來' }, !WEB && tiles('notion', 'drive', 'canva'), { h: '物件' }, tiles('doc', 'todo', 'table', 'kanban', 'board', 'image', 'cam', 'scan', 'tpl', 'stamp', 'cmt'), { h: '工具' }, tiles('lasso', 'laser', 'timer', 'vote', 'pres', !WEB && 'ai')], at);
/** 手機的「加入」和「更多」：全部的工具都在這兩格裡 */
const addMenu = at => menu([{ h: '放進來' }, tiles('link', 'image', 'cam', 'file', 'scan', ...(WEB ? [] : ['notion', 'drive', 'canva'])), { h: '畫出來' }, tiles('section', 'text', 'shape', 'conn', 'mind'), { h: '做一個' }, tiles('doc', 'todo', 'table', 'kanban', 'board', 'tpl', 'stamp', 'cmt')], at);
const toolMenu = at => menu([tiles('hand', 'lasso', 'laser', 'timer', 'vote', 'pres', !WEB && 'ai'), '-', { i: 'redo-2', t: '重做', off: !redoS.length, f: redo }, { i: 'archive-restore', t: '最近刪除', s: '刪掉的東西留 30 天', f: () => Bin.open() }, { i: 'sun-moon', t: '外觀與文字大小', f: openLook }], at);
