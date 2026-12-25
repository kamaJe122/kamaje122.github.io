// ───────── 幾何 ─────────
const CELL = 960, DOT = 24;
const stage = $('#stage'), world = $('#world');
const toWorld = (x, y) => ({ x: (x - S.cam.x) / S.cam.z, y: (y - S.cam.y) / S.cam.z });
const toScreen = (x, y) => ({ x: x * S.cam.z + S.cam.x, y: y * S.cam.z + S.cam.y });
const viewRect = (m = 0) => { const a = toWorld(-m, -m), b = toWorld(innerWidth + m, innerHeight + m); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; };
const box = it => it.t === 'section' && it.col ? { x: it.x, y: it.y, w: clamp(it.w, 230, 330), h: 84 } : { x: it.x, y: it.y, w: it.w || 0, h: it.h || 0 };
function rbox(it) { // 含旋轉的外框
  const b = box(it); if (!it.r) return b; const a = it.r * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), w = b.w * c + b.h * s, h = b.w * s + b.h * c;
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
}
const hits = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const inside = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const center = b => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
function union(bs) { let x = 1 / 0, y = 1 / 0, X = -1 / 0, Y = -1 / 0; for (const b of bs) { x = Math.min(x, b.x); y = Math.min(y, b.y); X = Math.max(X, b.x + b.w); Y = Math.max(Y, b.y + b.h); } return X < x ? null : { x, y, w: X - x, h: Y - y }; }
const cellName = (x, y) => { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); return (i >= 0 ? '東' + (i + 1) : '西' + -i) + (j >= 0 ? '南' + (j + 1) : '北' + -j); };
/** 圖片下面的說明不算在圖片大小裡，但是看全部、匯出時要包進來 */
function itemBox(it) { if (it.t !== 'conn') { const b = rbox(it), c = it.cap && it.ch || 0; return c ? it.r ? { x: b.x - c, y: b.y - c, w: b.w + c * 2, h: b.h + c * 2 } : { ...b, h: b.h + c } : b; } const g = connGeo(it); return g ? union(g.pts.map(p => ({ x: p[0], y: p[1], w: 0, h: 0 }))) : { x: 0, y: 0, w: 0, h: 0 }; }

// ───────── 階層：領域、樹狀圖、收合後的替身 ─────────
let hid = new Map(), secKids = new Map(), treeKids = new Map(), inkOn = new Map();
function computeVis() {
  secKids = new Map(); treeKids = new Map(); hid = new Map(); inkOn = new Map();
  for (const it of S.items.values()) {
    if (it.p && get(it.p)) (secKids.get(it.p) || secKids.set(it.p, []).get(it.p)).push(it.id);
    if (it.on && get(it.on)) (inkOn.get(it.on) || inkOn.set(it.on, []).get(it.on)).push(it.id);
    if (it.mp && get(it.mp)) (treeKids.get(it.mp) || treeKids.set(it.mp, []).get(it.mp)).push(it.id);
  }
  for (const l of treeKids.values()) l.sort((a, b) => (get(a).mo || 0) - (get(b).mo || 0));
  const f = id => {
    if (hid.has(id)) return hid.get(id); hid.set(id, null); const it = get(id); if (!it) return null; let r = null;
    const p = it.p && get(it.p); if (p) r = f(it.p) || (p.col ? it.p : null);
    const m = !r && it.mp && get(it.mp); if (m) r = f(it.mp) || (m.fold ? it.mp : null); if (!r && it.on && get(it.on)) r = f(it.on);
    hid.set(id, r); return r;
  };
  for (const id of S.items.keys()) f(id);
  for (const it of S.items.values()) if (it.t === 'section' || treeKids.has(it.id) || els.get(it.id)?._kids) touched.add(it.id), els.get(it.id) && (els.get(it.id)._it = null);
}
const depthOf = it => { let d = 0, s = new Set(); while (it.p && get(it.p) && !s.has(it.p)) { s.add(it.p); it = get(it.p); d++; } return d; };
/** 連同領域裡的東西、樹狀圖的下層、畫在照片上的筆跡一起算 */
function closure(ids) {
  const out = new Set(), go = id => { if (out.has(id) || !get(id)) return; out.add(id); secKids.get(id)?.forEach(go); treeKids.get(id)?.forEach(go); inkOn.get(id)?.forEach(go); };
  for (const i of ids) go(i); return out;
}
const rootOf = id => { const s = new Set(); let it = get(id); while (it?.mp && get(it.mp) && !s.has(it.id)) { s.add(it.id); it = get(it.mp); } return it; };
const inTree = it => it && (it.t === 'mind' || (it.mp && get(it.mp)) || treeKids.has(it.id));
const maxZ = () => { let m = 0; for (const i of S.items.values()) if ((i.z || 0) > m) m = i.z; return m; };

// ───────── 繪圖迴圈 ─────────
let rafId = 0, camDirty = true, selDirty = true;
const wake = () => { rafId ||= requestAnimationFrame(frame); };
function frame() {
  rafId = 0;
  if (structural) { computeVis(); structural = false; }
  if (camDirty) { world.style.transform = `translate(${S.cam.x}px,${S.cam.y}px) scale(${S.cam.z})`; world.style.setProperty('--z', S.cam.z); nearNames(S.cam.z); drawGrid(); const p = $('#zoom .pc'); if (p) p.textContent = Math.round(S.cam.z * 100) + '%'; }
  const had = touched.size; for (const id of [...touched]) { const it = get(id); if (it) renderItem(it); else { els.get(id)?.remove(); els.delete(id); } } touched.clear();
  if (had) { drawEdges(); zlOld = true; } if (S.cam.z < FAR && (zlOld || camDirty && zlMode() !== zlKey)) zlabels(); cull(); if (had || camDirty || selDirty) { drawOver(); placeBar(); mini(); } camDirty = selDirty = false;
  if (touched.size) wake();
}
// 縮小到看不清卡片時，把領域名稱放大浮在上面；點一下飛進去
let FAR = small() ? .28 : .36, zlOld = true, nameZ = 0; addEventListener('resize', () => { FAR = small() ? .28 : .36; });
/** 縮小時名稱跟著放大，在螢幕上一直維持看得清楚的大小。一格一格換，縮放時才不會一直重排 */
function nearNames(z) { const c = stage.classList, on = !S.present; c.toggle('far', on && z < FAR); c.toggle('mid', on && z < .86); c.toggle('sm', on && z < .62); const k = Math.max(.16, 1.07 ** Math.round(Math.log(z) / Math.log(1.07))); if (k !== nameZ) { nameZ = k; world.style.setProperty('--nz', k.toFixed(3)); } }
/** 地圖模式的名稱：一個大領域裡的小領域名稱全都放得下才顯示，放不下就只顯示大領域，點一下再飛進去 */
let zlFit = [], zlKey = '';
const zlMode = () => zlFit.map(f => S.cam.z >= f.z ? 1 : 0).join('');
function zlabels() {
  zlOld = false; const L = [...S.items.values()].filter(i => i.t === 'section' && !i.col && !hid.get(i.id)), kids = new Map(); for (const i of L) if (i.p && get(i.p)?.t === 'section') kids.set(i.p, [...(kids.get(i.p) || []), i]);
  zlFit = [...kids].map(([id, k]) => ({ id, z: Math.max(...k.map(c => Math.max(88 / c.w, 42 / c.h))) })); zlKey = zlMode(); const small = new Map(zlFit.filter(f => S.cam.z < f.z).map(f => [f.id, f.z])), cut = i => { for (let p = i.p; p; p = get(p)?.p) if (small.has(p)) return true; return false; };
  $('#L-zl').replaceChildren(...L.filter(i => !cut(i)).map(i => {
    const zt = small.get(i.id), top = !zt && (kids.has(i.id) || !(secKids.get(i.id) || []).length); let d;
    return el('div', { class: `zl c-${i.c || 'green'} ` + (top ? 'top' : zt ? 'in big' : 'in'), style: `left:${top ? i.x : i.x + i.w / 2}px;top:${top ? i.y : i.y + i.h / 2}px;--w:${i.w}` }, el('button', { tabindex: '-1', 'data-zs': i.id, onpointerdown(e) { d = [e.clientX, e.clientY]; }, onclick(e) {
      if (S.tool !== 'select' || !d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return; const fit = (innerWidth - 2 * Math.min(70, innerWidth * .08)) / i.w; if (!zt || fit >= zt) return flyTo([i.id]);
      const z = Math.min(zt * 1.08, FAR * .98), w = innerWidth / z, h = (innerHeight - 176) / z; flyBox({ x: i.w > w ? i.x - 24 / z : i.x + (i.w - w) / 2, y: i.h > h ? i.y - 50 / z : i.y + (i.h - h) / 2, w, h }, 380, 0);
    } }, U(i.ti || Tr('未命名領域'))))
  }));
}
function drawGrid() {
  const c = $('#grid'), d = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight; if (c.width !== W * d || c.height !== H * d) { c.width = W * d; c.height = H * d; }
  const g = c.getContext('2d'), st = getComputedStyle(document.documentElement), z = S.cam.z; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
  const bg = S.boards.get(S.bid)?.bg || 'dots';
  if (bg !== 'none') {
    let sp = DOT * z; while (sp < 16) sp *= 2; const ox = ((S.cam.x % sp) + sp) % sp, oy = ((S.cam.y % sp) + sp) % sp;
    g.fillStyle = g.strokeStyle = st.getPropertyValue('--dot'); g.lineWidth = 1;
    if (bg === 'dots') { const r = clamp(z * 1.3, .9, 1.7); for (let x = ox; x < W; x += sp) for (let y = oy; y < H; y += sp) g.fillRect(x - r / 2, y - r / 2, r, r); }
    else { g.globalAlpha = .45; g.beginPath(); if (bg === 'grid') for (let x = ox; x < W; x += sp) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = oy; y < H; y += sp) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke(); g.globalAlpha = 1; }
  }
  if (S.sheet && !S.present) { // 圖幅格：像地圖一樣給每一區一個名字
    const s = CELL * z; if (s > 46) {
      g.strokeStyle = st.getPropertyValue('--dot'); g.lineWidth = 1; g.beginPath(); const x0 = ((S.cam.x % s) + s) % s, y0 = ((S.cam.y % s) + s) % s;
      for (let x = x0 - s; x < W; x += s) { g.moveTo(Math.round(x) + .5, 0); g.lineTo(Math.round(x) + .5, H); } for (let y = y0 - s; y < H; y += s) { g.moveTo(0, Math.round(y) + .5); g.lineTo(W, Math.round(y) + .5); } g.stroke();
      if (s > 170) { g.font = '600 13px Barlow,"Noto Sans TC",sans-serif'; g.fillStyle = st.getPropertyValue('--ink2'); g.globalAlpha = .75; for (let x = x0 - s; x < W; x += s) for (let y = y0 - s; y < H; y += s) { const w = toWorld(x + 2, y + 2); g.fillText(Tr(cellName(w.x, w.y)), x + 8, y + 18); } g.globalAlpha = 1; }
    }
  }
}
const autoW = it => it.t === 'mind' || it.t === 'kanban' || (it.t === 'text' && it.aw !== false);
const autoH = it => it.t === 'text' || it.t === 'mind' || it.t === 'todo' || it.t === 'kanban' || it.t === 'table' || it.t === 'doc' && !!it.full;
/** 會跟著內容變高的清單、表格、看板、完整顯示的卡片 */
const GROWK = ['li', 'cols', 'rows', 'md', 'ti', 'full'], grows = it => ['todo', 'table', 'kanban', 'doc'].includes(it.t) && autoH(it);
const EDITKEYS = new Set(['x', 'y', 'z', 'u', 'p', 'g', 'mo', 'r', 'id', 'ca', 'eu', 'ch', 'on', 'ocr']);
function changed(a, b) { for (const k in b) if (!EDITKEYS.has(k) && a[k] !== b[k]) return true; for (const k in a) if (!(k in b) && !EDITKEYS.has(k)) return true; return false; }
function renderItem(it) {
  if (it.t === 'conn') return; let e = els.get(it.id);
  if (!e) { e = el('div', { 'data-id': it.id }); $(it.t === 'section' ? '#L-sec' : '#L-it').append(e); els.set(it.id, e); }
  const o = e._it, b = box(it);
  e.style.transform = `translate(${it.x}px,${it.y}px)` + (it.r ? ` rotate(${it.r}deg)` : '');
  e.style.zIndex = it.t === 'section' ? depthOf(it) : it.z || 0;
  e.style.width = autoW(it) ? 'max-content' : b.w + 'px'; e.style.height = autoH(it) ? 'auto' : b.h + 'px';
  if (Edit.id === it.id) { e._stale = true; e._it = it; return; }
  if (!o || changed(o, it)) fill(it, e);
  e._it = it; cls(it, e);
}
/** 自訂色碼：面用原色，線和字太淺或太深時往文字色靠一點，才看得見 */
const lumOf = h => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const hxOk = h => /^#[0-9a-f]{6}$/i.test(h || ''), hxLn = h => { const l = lumOf(h); return l > .1 && l < .4 ? h : `color-mix(in srgb,${h} 62%,var(--ink))`; };
function hxOn(e, h) { if (hxOk(h)) { e.style.setProperty('--bg', h); e.style.setProperty('--ln', hxLn(h)); e.classList.toggle('dkc', lumOf(h) < .3); e._hx = 1; } else if (e._hx) { e.style.removeProperty('--bg'); e.style.removeProperty('--ln'); e.classList.remove('dkc'); e._hx = 0; } }
function cls(it, e) {
  hxOn(e, it.hx);
  e.classList.toggle('sel', S.sel.has(it.id)); e.classList.toggle('locked', !!it.lk);
  e.classList.toggle('free', !(it.p && get(it.p))); e.classList.toggle('dim', !!S.filter && it.t !== 'section' && !(it.tags || []).includes(S.filter));
}
function fill(it, e) {
  if (it.t === 'card' && Preview.keep(it, e)) return;
  const R = Render[it.t]; if (!R) return; e.className = 'it'; const live = e._live; e.replaceChildren(); e._live = null; R(it, e, live);
  if (it.lk) e.append(el('div', { class: 'lockm', title: '已鎖定' }, icon('lock')));
  if (it.v) e.append(el('div', { class: 'votes' }, it.v));
  if (it.tags?.length && !(it.t === 'section' && it.col)) e.append(el('div', { class: 'badges' }, it.tags.map(t => el('span', { class: 'tag' }, '#' + t))));
  const k = treeKids.get(it.id); e._kids = !!k;
  if (k) { const n = closure([it.id]).size - 1, d = rootOf(it.id)?.tl || 'r', pos = d === 'd' ? 'left:calc(50% - 13px);bottom:-34px' : it.sd === 'l' || d === 'l' ? 'left:-36px;top:calc(50% - 13px)' : 'right:-36px;top:calc(50% - 13px)'; e.append(el('button', { class: 'foldb' + (it.fold ? '' : ' un'), style: pos, 'data-act': 'fold', 'aria-label': it.fold ? `展開 ${n} 個下層` : '收合下層' }, it.fold ? n : icon('minus'))); }
  e._fit = false;
}
/** 看不到的東西不畫；第一次看到時才量文字、抓預覽 */
function cull() {
  const v = viewRect(240);
  for (const [id, e] of els) {
    const it = get(id); if (!it) continue; const on = !hid.get(id) && hits(rbox(it), v);
    if (e._on !== on) { e.style.display = on ? '' : 'none'; e._on = on; }
    if (on && !e._fit && Edit.id !== id) { e._fit = true; fitItem(it, e); }
    if (on && it.t === 'card' && (it.w * S.cam.z > 84 || it.w * S.cam.z > innerWidth * .5)) Preview.see(it);
  }
}
function fitItem(it, e) {
  const ed = $('.ed', e);
  if (it.t === 'note' && ed) fitNote(it, ed);
  if (it.t === 'image' && it.cap) { const c = $('.cap', e)?.offsetHeight || 0; if (c && Math.abs(c - (it.ch || 0)) > 1) raw(it.id, { ...it, ch: c + 6 }); }
  if (autoH(it)) { const w = e.offsetWidth, h = e.offsetHeight; if (w && Grow.due(it.id)) Grow.run(it, h); if (w && ((autoW(it) && Math.abs(w - it.w) > 1) || Math.abs(h - it.h) > 1)) raw(it.id, { ...it, w: autoW(it) ? w : it.w, h }); }
}
function fitNote(it, ed) { if (it.fs) { ed.style.fontSize = it.fs + 'px'; return; } for (const s of [34, 28, 24, 20, 18, 16, 14, 13]) { ed.style.fontSize = s + 'px'; if (ed.scrollHeight <= it.h - 27 && ed.scrollWidth <= it.w - 27) break; } }
document.fonts?.addEventListener?.('loadingdone', () => { for (const e of els.values()) e._fit = false; wake(); });

// ───────── 各種物件的畫法 ─────────
const edDiv = (path, txt, ph, cls = '') => { const d = el('div', { class: 'ed ' + cls, 'data-ed': path, 'data-ph': Tr(ph) }); linkify(d, txt || ''); return d; };
function shapePath(k, w, h) {
  const p = (...a) => 'M' + a.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join('L') + 'Z', r = Math.min(16, w / 4, h / 4);
  const rr = (r) => `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  switch (k) {
    case 'round': return rr(r); case 'pill': return rr(Math.min(w, h) / 2);
    case 'ellipse': return `M0 ${h / 2}A${w / 2} ${h / 2} 0 0 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 0 1 0 ${h / 2}Z`;
    case 'diamond': return p([.5, 0], [1, .5], [.5, 1], [0, .5]); case 'tri': return p([.5, 0], [1, 1], [0, 1]);
    case 'hexa': return p([.22, 0], [.78, 0], [1, .5], [.78, 1], [.22, 1], [0, .5]); case 'para': return p([.2, 0], [1, 0], [.8, 1], [0, 1]);
    case 'star': return p(...Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? .2 : .5; return [.5 + q * Math.cos(a), .5 + q * Math.sin(a)]; }));
    case 'arrow': return p([0, .28], [.62, .28], [.62, 0], [1, .5], [.62, 1], [.62, .72], [0, .72]);
    case 'cyl': { const e = Math.min(h * .16, 24); return `M0 ${e}A${w / 2} ${e} 0 0 1 ${w} ${e}V${h - e}A${w / 2} ${e} 0 0 1 0 ${h - e}ZM0 ${e}A${w / 2} ${e} 0 0 0 ${w} ${e}`; }
    case 'talk': { const t = h * .8; return `M12 0H${w - 12}A12 12 0 0 1 ${w} 12V${t - 12}A12 12 0 0 1 ${w - 12} ${t}H${w * .4}L${w * .2} ${h}V${t}H12A12 12 0 0 1 0 ${t - 12}V12A12 12 0 0 1 12 0Z`; }
    case 'cloud': return `M${w * .25} ${h * .92}A${w * .2} ${h * .27} 0 0 1 ${w * .14} ${h * .42}A${w * .19} ${h * .26} 0 0 1 ${w * .4} ${h * .16}A${w * .2} ${h * .24} 0 0 1 ${w * .76} ${h * .22}A${w * .19} ${h * .26} 0 0 1 ${w * .88} ${h * .62}A${w * .17} ${h * .22} 0 0 1 ${w * .72} ${h * .92}Z`;
    default: return `M0 0H${w}V${h}H0Z`;
  }
}
const SHAPES = { rect: '長方形', round: '圓角', pill: '膠囊', ellipse: '圓形', diamond: '菱形', tri: '三角形', hexa: '六角形', para: '平行四邊形', cyl: '圓柱', star: '星形', arrow: '箭頭', talk: '對話框', cloud: '雲朵' };
const fontCls = it => it.f === 'kai' ? 'kai' : '';
const txtStyle = (d, it) => { if (it.fs) d.style.fontSize = it.fs + 'px'; if (it.b) d.style.fontWeight = 700; if (it.al) d.style.textAlign = it.al; return d; };
const Render = {
  note(it, e) { e.classList.add('note', 'c-' + (it.c || 'yellow')); const d = txtStyle(edDiv('tx', it.tx, '寫點什麼', fontCls(it)), it); e.append(d); },
  text(it, e) { e.classList.add('text', 'c-' + (it.c || 'black')); const d = txtStyle(edDiv('tx', it.tx, '輸入文字', fontCls(it)), { fs: 20, ...it }); if (it.aw !== false) d.style.maxWidth = '640px'; e.append(d); },
  shape(it, e) {
    e.classList.add('shape', 'c-' + (it.c || 'blue')); if (it.fill === 'solid') e.classList.add('solid');
    const s = svgEl('svg', { viewBox: `0 0 ${it.w} ${it.h}`, preserveAspectRatio: 'none' }), f = it.fill === 'none' ? 'transparent' : it.fill === 'solid' ? 'var(--bg)' : 'color-mix(in srgb,var(--bg) 42%,var(--panel))';
    const p = svgEl('path', { d: shapePath(it.k, it.w, it.h) }); p.style.cssText = `fill:${f};stroke:var(--ln);stroke-width:${it.sw ?? 2.5}px;stroke-linejoin:round` + (it.d ? `;stroke-dasharray:${it.d === 'dot' ? '2 7' : '10 7'};stroke-linecap:round` : ''); s.append(p);
    e.append(s, txtStyle(edDiv('tx', it.tx, '', fontCls(it)), { fs: 17, ...it }));
  },
  ink(it, e) {
    e.classList.add('ink', 'c-' + (it.c || 'black')); if (it.k === 'hl') e.classList.add('hl');
    const s = svgEl('svg', { viewBox: `0 0 ${it.bw} ${it.bh}`, preserveAspectRatio: 'none' });
    for (const f of it.s) {
      const d = it.k === 'hl' ? linePath(f) : penPath(f, it.sw), p = svgEl('path', { d }); p.style.cssText = it.k === 'hl' ? `fill:none;stroke:var(--${it.c === 'black' ? 'ln' : 'bg'});stroke-width:${it.sw}px;stroke-linecap:round;stroke-linejoin:round` : 'fill:var(--ln);stroke:none';
      if (it.hx && it.k === 'hl') p.style.stroke = it.hx; const h = svgEl('path', { d: linePath(f), class: 'hp', fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(18, it.sw + 8), 'stroke-linecap': 'round' }); s.append(p, h);
    }
    e.append(s);
  },
  image(it, e) {
    e.classList.add('img'); const w = el('div', { class: 'wait' }, U(it.name || Tr('圖片載入中'))); e.append(w);
    blobUrl(it.img).then(u => { if (!u) { w.textContent = Tr('這張圖還在另一台裝置上，還沒同步過來'); return; } const m = el('img', { src: u, alt: U(it.alt || it.name || Tr('圖片')), draggable: 'false' }); m.onload = () => w.remove(); e.prepend(m); });
    if (safeUrl(it.url)) e.append(el('a', { class: 'go', href: it.url, target: '_blank', rel: 'noopener', draggable: 'false' }, icon('external-link'), '開啟檔案'));
    if (it.cap != null) e.append(edDiv('cap', it.cap, '寫說明', 'cap'));
  },
  stamp(it, e) { e.classList.add('stamp'); e.style.fontSize = it.h * .82 + 'px'; e.append(el('span', { role: 'img', 'aria-label': '圖章' }, it.e)); },
  mind(it, e) { e.classList.add('mind', 'c-' + (it.c || 'blue')); if (!it.mp || !get(it.mp)) e.classList.add('root'); e.append(txtStyle(edDiv('tx', it.tx, '主題', fontCls(it)), it)); },
  section(it, e) {
    e.classList.add('section', 'c-' + (it.c || 'green')); const all = closure([it.id]); all.delete(it.id); const n = [...all].filter(i => get(i).t !== 'conn').length;
    const head = el('div', { class: 'shead', 'data-grip': '1' }, el('button', { class: 'tog', 'data-act': 'col', 'aria-expanded': String(!it.col), 'aria-label': it.col ? '展開領域' : '收起領域' }, icon(it.col ? 'chevron-right' : 'chevron-down')), edDiv('ti', it.ti, '領域名稱'), !it.col && n > 0 && el('span', { class: 'cnt' }, n), !it.lk && el('span', { class: 'mvi', 'aria-hidden': 'true' }, icon('move')));
    e.append(head);
    if (it.col) {
      e.classList.add('col'); const cnt = {}; for (const i of all) { const o = get(i), k = o.t === 'card' ? 'link' : o.t === 'ink' ? 'pen-line' : o.t === 'section' ? 'map' : o.t === 'mind' ? 'network' : o.t === 'image' ? 'image' : o.t === 'conn' ? null : 'sticky-note'; if (k) cnt[k] = (cnt[k] || 0) + 1; }
      e.append(el('div', { class: 'sum' }, n ? Object.entries(cnt).map(([k, c]) => el('span', {}, icon(k), c)) : '裡面還沒有東西'));
    } else for (const s of ['left:-6px;right:-6px;top:-6px;height:14px', 'left:-6px;right:-6px;bottom:-6px;height:14px', 'left:-6px;top:-6px;bottom:-6px;width:14px', 'right:-6px;top:-6px;bottom:-6px;width:14px']) e.append(el('div', { class: 'edge', style: s }));
  },
  card(it, e, live) { Preview.render(it, e, live); },
  table(it, e) { e.classList.add('box', 'c-' + (it.c || 'blue')); e.style.padding = 0; e.append(el('table', { class: 'gridt' }, el('tbody', {}, it.rows.map((r, i) => el('tr', {}, r.map((c, j) => el('td', {}, edDiv(`rows.${i}.${j}`, c, ''))))))));
    e.append(el('button', { class: 'foldb un', style: 'right:-36px;top:calc(50% - 13px)', 'data-act': 'tcol', 'aria-label': '加一欄' }, icon('plus')), el('button', { class: 'foldb un', style: 'bottom:-36px;left:calc(50% - 13px)', 'data-act': 'trow', 'aria-label': '加一列' }, icon('plus'))); },
  todo(it, e) {
    e.classList.add('box', 'todo'); const dn = it.li.filter(x => x.d).length;
    e.append(el('h3', {}, edDiv('ti', it.ti, '待辦清單')), el('ul', {}, it.li.map((x, i) => el('li', { class: x.d ? 'dn' : '' }, el('button', { class: 'ck', 'data-act': 'ck:' + i, role: 'checkbox', 'aria-checked': String(!!x.d), 'aria-label': U(x.t || Tr('項目')) }, x.d && icon('check')), edDiv(`li.${i}.t`, x.t, '要做什麼')))), el('button', { class: 'addl', 'data-act': 'addli' }, icon('plus'), `新增項目（完成 ${dn}/${it.li.length}）`));
  },
  kanban(it, e) {
    e.classList.add('box', 'lkb');
    e.append(el('h3', {}, edDiv('ti', it.ti, '看板')), el('div', { class: 'kb' }, it.cols.map((c, i) => el('div', { class: 'kcol c-' + c.c, 'data-col': i }, el('h4', {}, edDiv(`cols.${i}.ti`, c.ti, '欄位'), el('span', {}, c.cards.length)), c.cards.map((k, j) => el('div', { class: 'kc', 'data-kc': `${i}.${j}` }, edDiv(`cols.${i}.cards.${j}.tx`, k.tx, '卡片'))), el('button', { class: 'addl', 'data-act': 'addkc:' + i }, icon('plus'), '新增卡片'))), el('button', { class: 'addl', 'data-act': 'addcol' }, icon('plus'), '欄位')));
  },
  doc(it, e) { e.classList.add('dcard', 'c-' + (it.c || 'teal')); e.append(el('h3', {}, edDiv('ti', it.ti, '卡片標題')), el('div', { class: 'doc' }, it.md ? mdView(it.md, 0, true) : el('p', { style: 'color:var(--ink2)' }, '點兩下打開卡片寫內容'))); if (it.full) e.classList.add('full'); },
  cmt(it, e) { e.classList.add('cmt'); if (it.done) e.classList.add('done'); e.append(it.th.length > 1 ? String(it.th.length) : icon(it.done ? 'check' : 'message-circle')); e.title = it.th[0]?.tx || Tr('留言'); },
  board(it, e) { e.classList.add('sub'); const c = el('canvas'); e.append(c, el('div', { class: 'st' }, icon('layers'), el('span', {}, U(S.boards.get(it.ref)?.name || Tr('子白板'))), el('button', { class: 'btn sm', 'data-act': 'open' }, '進入'))); subPreview(it, c); },
};
async function subPreview(it, c) {
  let list = (await IDB.range('items', `boards/${it.ref}/items/`)).map(x => x[1]);
  if (!list.length && Sync.db) try { list = (await Sync.db.collection(`boards/${it.ref}/items`).limit(300).get()).docs.map(d => ({ ...d.data(), id: d.id })); } catch { }
  c.width = it.w * 2; c.height = Math.max(40, it.h - 52) * 2; miniDraw(c, list, null);
}

// ───────── 筆跡 ─────────
const unflat = f => { const o = []; for (let i = 0; i < f.length; i += 3) o.push([f[i], f[i + 1], f[i + 2]]); return o; };
function linePath(f) { const p = unflat(f); if (p.length === 1) return `M${p[0][0]} ${p[0][1]}l.01 0`; let d = `M${p[0][0]} ${p[0][1]}`; for (let i = 1; i < p.length - 1; i++) d += `Q${p[i][0]} ${p[i][1]} ${((p[i][0] + p[i + 1][0]) / 2).toFixed(1)} ${((p[i][1] + p[i + 1][1]) / 2).toFixed(1)}`; const l = p[p.length - 1]; return d + `L${l[0]} ${l[1]}`; }
function penPath(f, sw) {
  const p = unflat(f), n = p.length, R = q => Math.max(.4, sw / 2 * (.35 + 1.1 * q)), F = v => v.toFixed(1);
  if (n < 2 || (n === 2 && Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) < .5)) { const r = R(.7), [x, y] = p[0]; return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; }
  const L = [], Q = [];
  for (let i = 0; i < n; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m; const r = R(p[i][2]); L.push([p[i][0] + dy * r, p[i][1] - dx * r]); Q.push([p[i][0] - dy * r, p[i][1] + dx * r]); }
  const run = a => { let d = ''; for (let i = 1; i < a.length - 1; i++) d += `Q${F(a[i][0])} ${F(a[i][1])} ${F((a[i][0] + a[i + 1][0]) / 2)} ${F((a[i][1] + a[i + 1][1]) / 2)}`; const z = a[a.length - 1]; return d + `L${F(z[0])} ${F(z[1])}`; };
  const r0 = R(p[0][2]), r1 = R(p[n - 1][2]); Q.reverse();
  return `M${F(L[0][0])} ${F(L[0][1])}${run(L)}A${F(r1)} ${F(r1)} 0 0 1 ${F(Q[0][0])} ${F(Q[0][1])}${run(Q)}A${F(r0)} ${F(r0)} 0 0 1 ${F(L[0][0])} ${F(L[0][1])}Z`;
}

// ───────── 連線 ─────────
const edgeEls = new Map();
const PORT = { l: [0, .5, -1, 0], r: [1, .5, 1, 0], t: [.5, 0, 0, -1], b: [.5, 1, 0, 1] };
const port = (b, s) => { const [u, v, dx, dy] = PORT[s]; return [b.x + b.w * u, b.y + b.h * v, dx, dy]; };
function endBox(e) { if (e.i) { const id = hid.get(e.i) || e.i, it = get(id); if (it && it.t !== 'conn') return { ...rbox(it), id }; } return { x: e.x || 0, y: e.y || 0, w: 0, h: 0 }; }
function sides(a, b) { const gx = Math.max(b.x - a.x - a.w, a.x - b.x - b.w), gy = Math.max(b.y - a.y - a.h, a.y - b.y - b.h), A = center(a), B = center(b); return gx >= gy ? (B.x >= A.x ? ['r', 'l'] : ['l', 'r']) : (B.y >= A.y ? ['b', 't'] : ['t', 'b']); }
function clipTo(b, to) { const c = center(b); if (!b.w && !b.h) return [c.x, c.y]; const dx = to.x - c.x, dy = to.y - c.y, k = Math.min(dx ? b.w / 2 / Math.abs(dx) : 1 / 0, dy ? b.h / 2 / Math.abs(dy) : 1 / 0, 1); return [c.x + dx * k, c.y + dy * k]; }
const bez = (p, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]]; };
function connGeo(it) {
  if (it.a.i && !get(it.a.i) || it.b.i && !get(it.b.i)) return null; const A = endBox(it.a), B = endBox(it.b); if (A.id && A.id === B.id) return null;
  if ((!it.a.i || !it.b.i) && hid.get(it.id)) return null;
  const g = 5;
  if (it.st === 'line') { const a = clipTo(A, center(B)), b = clipTo(B, center(A)), m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / m, uy = (b[1] - a[1]) / m; if (A.w) { a[0] += ux * g; a[1] += uy * g; } if (B.w) { b[0] -= ux * g; b[1] -= uy * g; } return { d: k => `M${a}L${b[0] - ux * k} ${b[1] - uy * k}`, pts: [a, b], mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ea: [...a, -ux, -uy], eb: [...b, ux, uy] }; }
  const auto = sides(A, B), pa = port(A, it.a.s || auto[0]), pb = port(B, it.b.s || auto[1]);
  if (A.w) { pa[0] += pa[2] * g; pa[1] += pa[3] * g; } if (B.w) { pb[0] += pb[2] * g; pb[1] += pb[3] * g; }
  if (it.st === 'elbow') {
    const k = 26, a1 = [pa[0] + pa[2] * k, pa[1] + pa[3] * k], b1 = [pb[0] + pb[2] * k, pb[1] + pb[3] * k], pts = [[pa[0], pa[1]], a1];
    const ah = pa[2] !== 0, bh = pb[2] !== 0;
    if (ah && bh) { if ((b1[0] - a1[0]) * pa[2] >= 0 && pa[2] !== pb[2]) { const m = (a1[0] + b1[0]) / 2; pts.push([m, a1[1]], [m, b1[1]]); } else { const m = (a1[1] + b1[1]) / 2; pts.push([a1[0], m], [b1[0], m]); } }
    else if (!ah && !bh) { if ((b1[1] - a1[1]) * pa[3] >= 0 && pa[3] !== pb[3]) { const m = (a1[1] + b1[1]) / 2; pts.push([a1[0], m], [b1[0], m]); } else { const m = (a1[0] + b1[0]) / 2; pts.push([m, a1[1]], [m, b1[1]]); } }
    else pts.push(ah ? [b1[0], a1[1]] : [a1[0], b1[1]]);
    pts.push(b1, [pb[0], pb[1]]); const q = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > .5);
    const d = () => { let s = `M${q[0]}`; for (let i = 1; i < q.length - 1; i++) { const [x, y] = q[i], u = q[i - 1], v = q[i + 1], l1 = Math.hypot(x - u[0], y - u[1]), l2 = Math.hypot(v[0] - x, v[1] - y), r = Math.min(12, l1 / 2, l2 / 2); s += `L${x + (u[0] - x) / l1 * r} ${y + (u[1] - y) / l1 * r}Q${x} ${y} ${x + (v[0] - x) / l2 * r} ${y + (v[1] - y) / l2 * r}`; } return s + `L${q[q.length - 1]}`; };
    let best = 0, mid = q[0]; for (let i = 1; i < q.length; i++) { const l = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); if (l > best) { best = l; mid = [(q[i][0] + q[i - 1][0]) / 2, (q[i][1] + q[i - 1][1]) / 2]; } }
    return { d, pts: q, mid, ea: [pa[0], pa[1], -pa[2], -pa[3]], eb: [pb[0], pb[1], -pb[2], -pb[3]] };
  }
  const k = clamp(Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) * .42, 30, 260), c = [[pa[0], pa[1]], [pa[0] + pa[2] * k, pa[1] + pa[3] * k], [pb[0] + pb[2] * k, pb[1] + pb[3] * k], [pb[0], pb[1]]];
  return { d: () => `M${c[0]}C${c[1]} ${c[2]} ${c[3]}`, pts: [0, .2, .4, .6, .8, 1].map(t => bez(c, t)), mid: bez(c, .5), ea: [pa[0], pa[1], -pa[2], -pa[3]], eb: [pb[0], pb[1], -pb[2], -pb[3]] };
}
function head(kind, e, sw) { if (!kind || kind === 'none') return ''; const [x, y, dx, dy] = e, s = 7 + sw * 2.2; if (kind === 'dot') { const r = 3 + sw; return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; } const bx = x - dx * s, by = y - dy * s, w = s * .56; return `M${x} ${y}L${bx - dy * w} ${by + dx * w}L${bx + dy * w} ${by - dx * w}Z`; }
function drawEdges() {
  const seen = new Set(), svg = $('#edges');
  const set = (key, c, d, sw, dash, hs, tree, hx) => {
    seen.add(key); let g = edgeEls.get(key);
    if (!g) { const G = svgEl('g', {}), hit = svgEl('path', { class: 'hit' }), ln = svgEl('path', { class: 'ln' }), hd = svgEl('path', { class: 'hd' }); if (!tree) G.dataset.id = key; if (tree) G.append(ln); else G.append(hit, ln, hd); svg.append(G); g = { G, hit, ln, hd }; edgeEls.set(key, g); }
    const sig = [c, d, sw, dash, hs, S.sel.has(key), hx].join('|'); if (g.sig === sig) return; g.sig = sig;
    g.G.setAttribute('class', `c-${c}` + (tree ? ' tree' : '') + (S.sel.has(key) ? ' sel' : '')); hxOn(g.G, hx); g.ln.setAttribute('d', d); g.hit.setAttribute('d', d); g.hd.setAttribute('d', hs || ''); g.ln.style.strokeWidth = sw; g.ln.style.strokeDasharray = dash ? (dash === 'dot' ? `1 ${sw * 3}` : `${sw * 4} ${sw * 3}`) : '';
  };
  for (const it of S.items.values()) if (it.t === 'conn') {
    const g = connGeo(it), key = it.id; let lab = labels.get(key);
    if (g) { set(key, it.c || 'gray', g.d(it.hb === 'arrow' ? 4 : 0), it.sw || 2.5, it.d, head(it.ha, g.ea, it.sw || 2.5) + head(it.hb, g.eb, it.sw || 2.5), false, it.hx); }
    if (g && (it.tx || Edit.id === key)) { if (!lab) { lab = el('div', { class: 'elabel', 'data-id': key }, edDiv('tx', it.tx, '說明')); $('#L-lab').append(lab); labels.set(key, lab); } if (Edit.id !== key) lab.firstChild.textContent = it.tx || ''; lab.style.left = g.mid[0] + 'px'; lab.style.top = g.mid[1] + 'px'; seen.add('L' + key); }
  }
  for (const [pid, kids] of treeKids) {
    if (hid.get(pid) || get(pid).fold) continue; const P = box(get(pid)), dir = rootOf(pid)?.tl || 'r';
    for (const k of kids) { if (hid.get(k)) continue; const it = get(k), C = box(it); const s = dir === 'd' ? ['b', 't'] : center(C).x >= center(P).x ? ['r', 'l'] : ['l', 'r'], a = port(P, s[0]), b = port(C, s[1]), v = dir === 'd', m = v ? (a[1] + b[1]) / 2 : (a[0] + b[0]) / 2; set('t:' + k, it.c || 'blue', v ? `M${a[0]} ${a[1]}C${a[0]} ${m} ${b[0]} ${m} ${b[0]} ${b[1]}` : `M${a[0]} ${a[1]}C${m} ${a[1]} ${m} ${b[1]} ${b[0]} ${b[1]}`, get(pid).mp ? 2.5 : 4, 0, '', true, it.hx); }
  }
  for (const [k, g] of edgeEls) if (!seen.has(k)) { g.G.remove(); edgeEls.delete(k); }
  for (const [k, l] of labels) if (!seen.has('L' + k)) { l.remove(); labels.delete(k); }
}
const labels = new Map();

// ───────── 選取框、輔助線、小地圖 ─────────
const over = $('#over'); const Ov = { mq: null, guides: [], lasso: null, cursors: new Map() };
const selItems = () => [...S.sel].map(get).filter(Boolean);
const selBox = () => union(selItems().filter(i => !hid.get(i.id)).map(itemBox));
const mside = it => { const d = rootOf(it.id)?.tl; return d === 'd' ? 'b' : it.sd === 'l' || d === 'l' ? 'l' : 'r'; };
function drawOver() {
  const f = document.createDocumentFragment(), z = S.cam.z, its = selItems().filter(i => !hid.get(i.id)), editing = !!Edit.id || S.ro;
  const at = b => { const p = toScreen(b.x, b.y); return `left:${p.x}px;top:${p.y}px;width:${b.w * z}px;height:${b.h * z}px`; };
  if (its.length === 1) {
    const it = its[0];
    if (it.t === 'conn') { const g = connGeo(it); if (g && !editing) for (const k of ['a', 'b']) { const p = toScreen(...(k === 'a' ? g.ea : g.eb)); f.append(el('div', { class: 'ep', 'data-h': 'ep-' + k, style: `left:${p.x}px;top:${p.y}px` })); } }
    else {
      const b = box(it), bx = el('div', { class: 'bx', style: at(b) + (it.r ? `;transform:rotate(${it.r}deg)` : '') });
      if (!it.lk && !editing) {
        const noSize = it.t === 'mind' || it.t === 'cmt' || it.col || it.t === 'kanban'; const hs = noSize ? [] : autoH(it) ? ['w', 'e'] : isTouch ? ['nw', 'ne', 'sw', 'se'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
        const big = b.w * z > 60 && b.h * z > 40; for (const k of hs) { if (!big && k.length < 2 && !autoH(it)) continue; bx.append(el('div', { class: 'hd', 'data-h': k, style: `left:${k.includes('w') ? 0 : k.includes('e') ? 100 : 50}%;top:${k.includes('n') ? 0 : k.includes('s') ? 100 : 50}%;cursor:${k}-resize` })); }
        if (['note', 'text', 'shape', 'image', 'stamp', 'ink'].includes(it.t)) bx.append(el('div', { class: 'rot', 'data-h': 'rot', title: '旋轉', style: it.cap && it.ch && `margin-top:${it.ch * S.cam.z}px` }, icon('rotate-ccw')));
        if (it.t !== 'cmt' && it.t !== 'ink') for (const [k, s] of Object.entries({ l: 'left:-30px;top:50%', r: 'left:calc(100% + 30px);top:50%', t: 'left:50%;top:-30px', b: 'left:50%;top:calc(100% + 30px)' })) if (it.t === 'mind' ? !treeKids.has(it.id) && k === mside(it) : k !== 'b' && !(it.t === 'table' && k === 'r') && !(treeKids.has(it.id) && k === mside(it))) bx.append(el('div', { class: 'pt', 'data-h': 'pt-' + k, style: s, title: '按一下長出新的，拉出去連到別的物件' }, icon('plus')));
      }
      f.append(bx);
    }
  } else if (its.length) {
    for (const it of its) if (it.t !== 'conn') f.append(el('div', { class: 'one', style: at(rbox(it)) }));
    const b = union(its.map(itemBox)); if (b) { const bx = el('div', { class: 'bx', style: at(b) + ';border-style:dashed' }); if (!its.some(i => i.lk) && !editing) for (const k of ['nw', 'ne', 'sw', 'se']) bx.append(el('div', { class: 'hd', 'data-h': k, style: `left:${k[1] === 'w' ? 0 : 100}%;top:${k[0] === 'n' ? 0 : 100}%;cursor:${k}-resize` })); if (!its.some(i => i.lk) && !editing && its.some(i => i.t !== 'conn')) bx.append(el('div', { class: 'rot', 'data-h': 'rot', title: '一起旋轉' }, icon('rotate-ccw'))); f.append(bx); }
  }
  if (Ov.mq) f.append(el('div', { class: 'mq', style: at(Ov.mq) }));
  for (const g of Ov.guides) { const p = toScreen(g.x ?? 0, g.y ?? 0); f.append(el('div', { class: 'gd', style: g.x != null ? `left:${p.x}px;top:0;width:1.5px;height:100%` : `top:${p.y}px;left:0;height:1.5px;width:100%` })); }
  for (const c of Ov.cursors.values()) { const p = toScreen(c.x, c.y), i = icon('mouse-pointer-2'); i.style.color = i.style.fill = c.c; f.append(el('div', { class: 'cur', style: `left:${p.x}px;top:${p.y}px` }, i, el('b', { style: `background:${c.c}` }, c.n))); }
  over.replaceChildren(f);
}
function selDraw() { selDirty = true; for (const [id, e] of els) e.classList.toggle('sel', S.sel.has(id)); drawEdges(); ui(); wake(); }
function select(ids, add) { if (!add) S.sel.clear(); for (const id of ids) { const it = get(id); if (!it) continue; if (it.g) for (const o of S.items.values()) { if (o.g === it.g) S.sel.add(o.id); } else S.sel.add(id); } selDraw(); }
const MC = { note: 'c', shape: 'c', mind: 'c', section: 'c', ink: 'c', text: 'c' };
function miniDraw(c, list, view) {
  const g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H); const vis = list.filter(i => i.t !== 'conn' && (list !== allItems || !hid.get(i.id)));
  let b = union(vis.map(box)); if (view) b = b ? union([b, view]) : view; if (!b) return null; const k = Math.min(W / (b.w * 1.08 || 1), H / (b.h * 1.08 || 1)), ox = W / 2 - (b.x + b.w / 2) * k, oy = H / 2 - (b.y + b.h / 2) * k, st = getComputedStyle(document.documentElement), col = n => st.getPropertyValue('--ln-' + n) || '#888';
  for (const it of [...vis].sort((a, b) => (b.t === 'section') - (a.t === 'section'))) { const r = box(it); g.fillStyle = it.t === 'card' || it.t === 'doc' || it.t === 'image' ? st.getPropertyValue('--ink2') : it.hx || col(it.c || 'gray'); g.globalAlpha = it.t === 'section' && !it.col ? .22 : .8; g.fillRect(r.x * k + ox, r.y * k + oy, Math.max(2, r.w * k), Math.max(2, r.h * k)); }
  g.globalAlpha = 1; if (view) { g.strokeStyle = st.getPropertyValue('--accent'); g.lineWidth = 3; g.strokeRect(view.x * k + ox, view.y * k + oy, view.w * k, view.h * k); } return { k, ox, oy };
}
let miniT = 0, miniM = null, allItems = [];
function mini() { if (miniT || small()) return; miniT = setTimeout(() => { miniT = 0; const c = $('#mini canvas'); if (c.offsetParent === null) return; c.width = 380; c.height = 256; allItems = [...S.items.values()]; miniM = miniDraw(c, allItems, viewRect()); }, 110); }

// ───────── 鏡頭 ─────────
function setCam(x, y, z) { S.cam = { x, y, z: clamp(z, .05, 5) }; camDirty = true; wake(); clearTimeout(setCam.t); setCam.t = setTimeout(saveCam, 400); }
function zoomAt(px, py, k) { const z = clamp(S.cam.z * k, .05, 5), r = z / S.cam.z; setCam(px - (px - S.cam.x) * r, py - (py - S.cam.y) * r, z); }
let flyId = 0;
function flyBox(b, ms = 380, pad = 70, max = 1.4) {
  if (!b) return; const px = Math.min(pad, innerWidth * .08), top = S.present ? px : 76, bot = S.present ? px : 100, W = innerWidth - px * 2, H = innerHeight - top - bot, z = clamp(Math.min(W / Math.max(b.w, 1), H / Math.max(b.h, 1)), .05, max), to = { x: innerWidth / 2 - (b.x + b.w / 2) * z, y: top + H / 2 - (b.y + b.h / 2) * z, z }, a = { ...S.cam }, id = ++flyId, t0 = performance.now();
  if (!ms || matchMedia('(prefers-reduced-motion:reduce)').matches) return setCam(to.x, to.y, to.z);
  const step = t => { if (id !== flyId) return; const q = clamp((t - t0) / ms, 0, 1), e = 1 - (1 - q) ** 3, z = a.z * (to.z / a.z) ** e, w = to.z === a.z ? e : (z - a.z) / (to.z - a.z); const wa = [(innerWidth / 2 - a.x) / a.z, (innerHeight / 2 - a.y) / a.z], wb = [(innerWidth / 2 - to.x) / to.z, (innerHeight / 2 - to.y) / to.z], cx = wa[0] + (wb[0] - wa[0]) * e, cy = wa[1] + (wb[1] - wa[1]) * e; setCam(innerWidth / 2 - cx * z, innerHeight / 2 - cy * z, z); if (q < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function fitAll(ms) { if (structural) { computeVis(); structural = false; } const b = union([...S.items.values()].filter(i => !hid.get(i.id)).map(itemBox)); if (b && [...S.items.values()].some(i => i.t === 'section')) { const e = b.h * .07; b.y -= e; b.h += e; } flyBox(b, ms); }
function flyTo(ids, ms) { // 若在收起的領域裡，先打開
  const tr = new Set(), s = new Set(), open = id => { const it = get(id); if (!it || s.has(id)) return; s.add(id); const p = it.p && get(it.p), m = it.mp && get(it.mp); if (p?.col) upd(p.id, { col: false }); if (m?.fold) { upd(m.id, { fold: undefined }); tr.add(m.id); } if (p) open(p.id); if (m) open(m.id); if (it.on) open(it.on); };
  act(() => { ids.forEach(open); if (tr.size) { computeVis(); for (const r of new Set([...tr].map(i => rootOf(i)?.id))) if (r && !get(r).free) layoutTree(r); } }, true); if (structural) { computeVis(); structural = false; wake(); }
  flyBox(union(ids.map(get).filter(Boolean).map(itemBox)), ms, 110, 1.2);
}
// 轉橫向或改視窗大小：畫面正中央那一點留在正中央。只有高度變（鍵盤、網址列）就不動
let vp = [innerWidth, innerHeight], vpT = 0;
addEventListener('resize', () => {
  const [w, h] = vp, turn = w !== innerWidth || Date.now() - vpT < 700; vp = turn ? [innerWidth, innerHeight] : [w, h]; if (w !== innerWidth) vpT = Date.now();
  if (S.present) slide(0); else if (turn && !Edit.id) { S.cam.x += (innerWidth - w) / 2; S.cam.y += (innerHeight - h) / 2; clearTimeout(setCam.t); setCam.t = setTimeout(saveCam, 400); } camDirty = true; wake();
});
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { camDirty = true; wake(); });
new MutationObserver(() => { const t = document.documentElement.dataset.theme; if (t !== LOOK.theme) { if (LOOK.theme) return applyLook(); hostTheme = t; } camDirty = true; wake(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
