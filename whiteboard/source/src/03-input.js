// ───────── 文字編輯 ─────────
const Edit = { id: null, path: null, ed: null };
const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function withPath(o, ks, v) { const c = Array.isArray(o) ? [...o] : { ...o }; c[ks[0]] = ks.length === 1 ? v : withPath(o[ks[0]], ks.slice(1), v); return c; }
const setPath = (id, p, v) => { const o = get(id); if (o) put(withPath(o, p.split('.'), v)); };
const EDP = { note: 'tx', text: 'tx', shape: 'tx', mind: 'tx', conn: 'tx', section: 'ti', todo: 'ti', kanban: 'ti', doc: 'ti', table: 'rows.0.0' };
function now() { cancelAnimationFrame(rafId); frame(); }
function startEdit(id, path, end) {
  const it = get(id); if (!it || it.lk || S.ro) return; path ||= EDP[it.t]; if (!path) return; stopEdit(); now();
  if (it.t === 'conn') { Edit.id = id; drawEdges(); }
  const host = it.t === 'conn' ? labels.get(id) : els.get(id), ed = host && $(`[data-ed="${path}"]`, host); if (!ed) { Edit.id = null; return; }
  if (ed.firstElementChild) ed.textContent = getPath(it, path) || ''; Object.assign(Edit, { id, path, ed, org: getPath(it, path), live: false }); if (!S.sel.has(id)) { S.sel.clear(); S.sel.add(id); }
  ed.contentEditable = 'plaintext-only'; if (ed.contentEditable !== 'plaintext-only') ed.contentEditable = 'true'; ed.classList.add('on'); ed.focus({ preventScroll: true });
  if (document.activeElement !== ed) { ed.contentEditable = 'false'; ed.classList.remove('on'); Edit.id = Edit.ed = null; selDraw(); return nameDlg(id, path); } // 縮小時領域名稱是藏起來的，改用對話框打字
  const r = document.createRange(); r.selectNodeContents(ed); if (end) r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); selDraw();
}
async function nameDlg(id, path) {
  const it = get(id), sec = it.t === 'section', v = await ask({ title: sec ? '幫這塊領域取名字' : '輸入文字', label: sec ? '領域名稱' : '內容', value: getPath(it, path) || '', ph: sec ? '例如 期末專案' : '', area: !sec && it.t !== 'conn' });
  if (!get(id)) return; if (v != null && v !== (getPath(get(id), path) || '')) act(() => it.t === 'text' && !v ? del(id) : setPath(id, path, v)); else if (it.t === 'text' && !it.tx) act(() => del(id)); selDraw(); stage.focus({ preventScroll: true });
}
/** 邊打邊存：停一下就存；要離開網頁時另外記一份在這台裝置，下次打開會補回來 */
const edText = ed => ed.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, ''); let liveT = 0;
function liveSave(leaving) {
  clearTimeout(liveT); const { id, path, ed } = Edit, it = id && ed && get(id); if (!it || txn) return; const v = edText(ed); if (leaving && v !== (Edit.org || '')) LS.set('draft', { b: S.bid, id, path, v, u: Date.now() });
  if (v === (getPath(it, path) || '')) return; Edit.live = true; raw(id, { ...withPath(it, path.split('.'), v), u: Date.now() }); persist([id]);
}
function draftBack() { const d = LS.get('draft'), it = d && d.b === S.bid && get(d.id); if (d) LS.set('draft', null); if (!it || it.u > d.u || (getPath(it, d.path) || '') === d.v) return; try { raw(d.id, { ...withPath(it, d.path.split('.'), d.v), u: Date.now() }); persist([d.id]); } catch { /* 清單或表格的那一格已經不在了 */ } }
addEventListener('pagehide', () => liveSave(true)); document.addEventListener('visibilitychange', () => document.hidden && liveSave(true));
function stopEdit(cancel) {
  clearTimeout(liveT); const { id, path, ed, org, live } = Edit; if (!id) return; const v = edText(ed); Edit.id = Edit.ed = null; Edit.live = false; let it = get(id); if (it && live) { raw(id, { ...withPath(it, path.split('.'), org), u: Date.now() }); it = get(id); } /* 先退回打字前，整段打字才會是「復原」的一步 */ ed.contentEditable = 'false'; ed.classList.remove('on'); ed.blur(); getSelection()?.removeAllRanges();
  const e = els.get(id), n0 = undoS.length; if (e) e._it = null; touched.add(id);
  if (it && !v.trim() && !org && /^(li|cols\.\d+\.cards)\./.test(path)) { const n = dropRow(it, path); if (n) { dropped(id, n); Grow.end(n0); return selDraw(); } }
  if (it && !cancel && v !== (getPath(it, path) || '')) act(() => {
    if (it.t === 'text' && !v.trim()) return del(id); setPath(id, path, v); now();
    if (it.t === 'note' && !it.fs) { const d = $('.ed', els.get(id) || stage); if (d && els.get(id)?._on && d.scrollHeight > it.h - 26) upd(id, { h: Math.ceil(d.scrollHeight + 32) }); }
    if (it.t === 'mind' || inTree(it)) { const r = rootOf(id); if (r && !r.free) layoutTree(r.id); }
  }); else if (it?.t === 'text' && !it.tx) act(() => del(id)); else if (it && live) persist([id]);
  if (path === 'cap' && !get(id)?.cap) quiet(id, { cap: undefined, ch: undefined }); Grow.end(n0); selDraw();
}
/** 剛加的空白格又收掉：等於什麼都沒做，那一步連同被推開的東西一起還原 */
function dropped(id, n) { const L = undoS[undoS.length - 1], c = L?.find(c => c[0] === id), k = n.li ? 'li' : 'cols'; if (c?.[1] && JSON.stringify(c[1][k]) === JSON.stringify(n[k])) { undoS.pop(); for (const [i, b] of L) raw(i, b ? { ...b, u: Date.now() } : null); persist(L.map(c => c[0])); ui(); } else amend([n]); }
/** 清單、看板裡沒打字就離開的那一格，直接收掉 */
function dropRow(it, path) { const k = path.split('.'); if (k[0] === 'li') return it.li.length > 1 ? { ...it, li: it.li.filter((_, i) => i !== +k[1]) } : null; return { ...it, cols: it.cols.map((c, i) => i !== +k[1] ? c : { ...c, cards: c.cards.filter((_, j) => j !== +k[3]) }) }; }
stage.addEventListener('focusout', e => { if (e.target === Edit.ed) setTimeout(() => { if (Edit.ed && document.activeElement !== Edit.ed) stopEdit(); }, 0); });
stage.addEventListener('input', e => { const it = Edit.id && get(Edit.id); if (it?.t === 'note') fitNote(it, Edit.ed); if (it) Grow.live(it.id); clearTimeout(liveT); liveT = setTimeout(liveSave, 400); });
stage.addEventListener('keydown', e => {
  if (!Edit.id || e.isComposing || e.keyCode === 229) return; const { id, path } = Edit, it = get(id); e.stopPropagation(); if (!it) return;
  if (e.key === 'Escape') { e.preventDefault(); stopEdit(); stage.focus(); return; }
  if (it.t === 'mind' && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) { e.preventDefault(); stopEdit(); e.key === 'Tab' ? addChild(id) : addSibling(id); return; }
  if (it.t === 'note' && e.key === 'Tab') { e.preventDefault(); stopEdit(); quickAdd(id, 'r', true); return; }
  if (it.t === 'table' && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) { e.preventDefault(); let [, r, c] = path.split('.').map(Number); if (e.key === 'Tab') { c += e.shiftKey ? -1 : 1; if (c >= it.rows[0].length) { c = 0; r++; } if (c < 0) { c = it.rows[0].length - 1; r--; } } else r++; stopEdit(); if (r >= it.rows.length) act(() => upd(id, { rows: [...get(id).rows, it.rows[0].map(() => '')] })); if (r >= 0) startEdit(id, `rows.${r}.${c}`); Grow.live(id); return; }
  if (it.t === 'todo' && path.startsWith('li') && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const i = +path.split('.')[1], v = edText(Edit.ed).trim(); stopEdit(); if (!v) return; act(() => { const li = [...get(id).li]; li.splice(i + 1, 0, { t: '', d: false }); upd(id, { li }); }); startEdit(id, `li.${i + 1}.t`); Grow.live(id); return; }
  if (it.t === 'kanban' && path.includes('cards') && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const [, c, , j] = path.split('.').map(Number), v = edText(Edit.ed).trim(); stopEdit(); if (!v) return; act(() => { const cards = [...get(id).cols[c].cards]; cards.splice(j + 1, 0, { tx: '' }); setPath(id, `cols.${c}.cards`, cards); }); startEdit(id, `cols.${c}.cards.${j + 1}.tx`); Grow.live(id); return; }
  if (e.key === 'Enter' && !e.shiftKey && (path === 'ti' || it.t === 'kanban' || it.t === 'conn')) { e.preventDefault(); stopEdit(); }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); stopEdit(); }
});

// ───────── 找東西 ─────────
const idAt = t => t?.closest?.('[data-id]')?.dataset.id, labAt = t => t?.closest?.('[data-zs]')?.dataset.zs;
function sectionAt(p, ex) { let best = null, bd = -1; for (const it of S.items.values()) { if (it.t !== 'section' || ex?.has(it.id) || hid.get(it.id) || !inside(p, box(it))) continue; const d = depthOf(it) + (it.col ? .5 : 0); if (d > bd) { bd = d; best = it; } } return best; }
function itemAt(p, ex) { let best = null; for (const it of S.items.values()) { if (it.t === 'conn' || it.t === 'ink' || ex?.has(it.id) || hid.get(it.id) || !inside(p, rbox(it))) continue; const s = it.t === 'section' ? -1e9 + depthOf(it) : it.z || 0; if (!best || s >= best.s) best = { it, s }; } return best?.it; }
const setP = (id, p) => { const it = get(id); if (it && (it.p || null) !== (p || null)) upd(id, { p: p || null }); };

// ───────── 指標：滑鼠、手指、觸控筆 ─────────
const ptrs = new Map(); let op = null, space = false, moved = false, lastTap = { id: null, t: 0 }, lpT = 0;
const evp = e => toWorld(e.clientX, e.clientY);
stage.addEventListener('pointerdown', e => {
  if (Edit.ed && Edit.ed.contains(e.target)) return; if (Edit.id) stopEdit(); closePop(); flyId++;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, k: e.pointerType }); moved = false; clearTimeout(lpT);
  if (e.pointerType === 'pen' && !S.penSeen) { S.penSeen = true; if (!S.penOnly) { S.penOnly = true; savePrefs(); toast('偵測到觸控筆：筆負責寫字，手指負責移動畫面。可在「筆」的設定改回來。'); drawOpts(); } }
  const touches = [...ptrs.values()].filter(p => p.k === 'touch');
  if (touches.length === 2) { op?.cancel?.(); op = opPinch(); return; } if (ptrs.size > 1) return;
  stage.focus({ preventScroll: true }); op = pickOp(e); if (op?.grab) try { stage.setPointerCapture(e.pointerId); } catch { }
  if (e.pointerType === 'touch' && !op?.grab) lpT = setTimeout(() => { if (!moved && ptrs.size === 1 && !S.ro) { op?.cancel?.(); op = null; navigator.vibrate?.(12); const id = idAt(e.target) || labAt(e.target), it = get(id); ctxMenu(e.clientX, e.clientY, id); if (it && !it.lk && it.t !== 'conn' && S.tool === 'select' && !S.present) { const kc = e.target.closest?.('.lkb [data-kc]'); op = kc ? opKanLift(e, id, kc) : opLift(e); const q = ptrs.get(e.pointerId); if (q) q.lift = true; } const m = menuEl; if (m) { m.style.pointerEvents = 'none'; addEventListener('pointerup', () => setTimeout(() => { m.style.pointerEvents = ''; }, 60), { once: true }); } } }, 520);
});
addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p) { hoverMove(e); return; } const far = Math.hypot(e.clientX - p.x, e.clientY - p.y) > (e.pointerType === 'mouse' ? 3 : p.lift ? 14 : 8);
  if (op?.pinch) { p.x = e.clientX; p.y = e.clientY; op.move(); return; }
  if (!moved && far) { moved = true; clearTimeout(lpT); if (op && !op.grab) try { stage.setPointerCapture(e.pointerId); } catch { } }
  if (op && (moved || op.grab)) op.move?.(e); hoverMove(e);
});
const up = e => {
  if (!ptrs.delete(e.pointerId)) return; clearTimeout(lpT); const o = op; if (o?.pinch) { if (!ptrs.size) op = null; return; } if (ptrs.size) return; op = null;
  if (!o) return; if (e.type === 'pointercancel') o.cancel?.(); else if (moved || o.grab) o.up?.(e); else o.tap?.(e);
};
addEventListener('pointerup', up); addEventListener('pointercancel', up);
stage.addEventListener('click', e => { if (moved || S.tool !== 'select') { e.preventDefault(); e.stopPropagation(); return; } const b = e.target.closest('[data-act]'); if (b) { e.preventDefault(); itemAct(idAt(b), b.dataset.act, b); } }, true);
stage.addEventListener('dragstart', e => e.preventDefault());
stage.addEventListener('contextmenu', e => { if (Edit.ed?.contains(e.target)) return; e.preventDefault(); if (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents) return; if (!moved) ctxMenu(e.clientX, e.clientY, idAt(e.target) || labAt(e.target)); });
stage.addEventListener('wheel', e => {
  const sc = e.target.closest?.('.scroll'); if (sc && !e.ctrlKey && S.sel.has(idAt(sc)) && (sc.scrollHeight > sc.clientHeight || sc.scrollWidth > sc.clientWidth)) return; if (Edit.ed?.contains(e.target)) return;
  e.preventDefault(); flyId++; const k = e.deltaMode === 1 ? 32 : 1, dx = e.deltaX * k, dy = e.deltaY * k, mouse = e.deltaMode === 1 || (!e.deltaX && Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY));
  if (e.ctrlKey || e.metaKey || (mouse && !e.shiftKey && LS.get('wheel', 'zoom') === 'zoom')) zoomAt(e.clientX, e.clientY, Math.exp(-clamp(dy, -160, 160) * (mouse ? .0016 : .01)));
  else setCam(S.cam.x - (e.shiftKey && !dx ? dy : dx), S.cam.y - (e.shiftKey && !dx ? 0 : dy), S.cam.z);
}, { passive: false });
function hoverMove(e) { S.mouse = { x: e.clientX, y: e.clientY }; roomCursor(e); }

function opPinch() { const t = () => [...ptrs.values()].slice(0, 2); let [a, b] = t(), c = [(a.x + b.x) / 2, (a.y + b.y) / 2], d = Math.hypot(a.x - b.x, a.y - b.y); moved = true; return { pinch: true, grab: true, move() { const [p, q] = t(); if (!q) return; const n = [(p.x + q.x) / 2, (p.y + q.y) / 2], m = Math.hypot(p.x - q.x, p.y - q.y); S.cam.x += n[0] - c[0]; S.cam.y += n[1] - c[1]; zoomAt(n[0], n[1], d > 8 ? m / d : 1); c = n; d = m; } }; }
function opPan(e, tap) { const c = { ...S.cam }, x = e.clientX, y = e.clientY; stage.classList.add('panning', 'down'); const end = () => stage.classList.remove('down', space ? '_' : 'panning'); return { move(v) { setCam(c.x + v.clientX - x, c.y + v.clientY - y, c.z); }, up: end, cancel: end, tap(v) { end(); tap?.(v); } }; }
function pickOp(e) {
  const h = e.target.closest?.('[data-h]')?.dataset.h, id = idAt(e.target), it = id && get(id), T = S.tool, p = evp(e);
  if (S.ro && T !== 'laser') return opPan(e, v => roTap(v, e, it));
  if (S.present && !['laser', 'pen', 'hl', 'eraser'].includes(T)) return opPan(e); if (e.button === 1 || space || T === 'hand') return opPan(e); if (e.button === 2) return opPan(e, () => { });
  if ((T === 'pen' || T === 'hl' || T === 'eraser') && e.pointerType === 'touch' && S.penOnly) return opPan(e);
  if (T === 'pen' || T === 'hl') return opDraw(e, T); if (T === 'eraser' || (e.pointerType === 'pen' && e.button === 5)) return opErase(e); if (T === 'laser') return opLaser(e);
  if (h) return h.startsWith('pt-') ? opConn(p, [...S.sel][0], h[3]) : h.startsWith('ep-') ? opEnd(h[3]) : h === 'rot' ? opRot() : opResize(h, p);
  if (T === 'lasso') return opLasso(p); if (T === 'conn') return opConn(p, it && it.t !== 'conn' ? id : itemAt(p)?.id);
  if (T === 'stamp') return { tap: () => addItem({ t: 'stamp', e: S.stamp, w: 64, h: 64, x: p.x - 32, y: p.y - 32 }, { keep: true }) };
  if (T === 'vote') return { tap(v) { if (it && it.t !== 'conn') act(() => upd(id, { v: Math.max(0, (it.v || 0) + (v.shiftKey || v.altKey ? -1 : 1)) || undefined })); } };
  if (T === 'cmt') return { tap() { setTool('select'); const c = addItem({ t: 'cmt', w: 40, h: 40, x: p.x - 4, y: p.y - 38, th: [] }); openCmt(c.id); } };
  if (T === 'mind') return { tap() { setTool('select'); const m = addItem({ t: 'mind', tx: '', c: 'blue', w: 120, h: 50, x: p.x - 60, y: p.y - 25, tl: 'r' }); startEdit(m.id); } };
  if (T === 'text') return { tap() { setTool('select'); const m = addItem({ t: 'text', tx: '', w: 60, h: 28, x: p.x, y: p.y - 14 }); startEdit(m.id); } };
  if (T === 'note' || T === 'shape' || T === 'section') return opBox(T, p);
  const kc = e.target.closest?.('.lkb [data-kc]'); if (kc && !it.lk && (S.sel.has(id) || e.pointerType !== 'touch') && !e.shiftKey) return opKanban(e, id, kc);
  const lab = get(labAt(e.target)); if (lab && !lab.lk && T === 'select') return e.pointerType === 'touch' && !S.sel.has(lab.id) ? opSlide(e, () => select([])) : opSec(e, lab.id, () => select([]));
  // 已選取的領域：電腦按住空白處、手機按住裡面任何地方（整塊看得見時）都能搬；比畫面大時手指滑動仍是移動畫面
  const tch = e.pointerType === 'touch', own = T === 'select' && !e.shiftKey && S.sel.size === 1 && get([...S.sel][0]), grab = own?.t === 'section' && !own.lk && it?.id !== own.id && (!tch || own.w * S.cam.z <= innerWidth && own.h * S.cam.z <= innerHeight) && (() => { let s = it || sectionAt(p); while (s && s.id !== own.id) s = get(s.p); return !!s; })();
  // 手機：沒選起來的東西，滑過去只移動畫面，不會被拖走。選起來之後（比畫面大的除外）或長按，才拖得動
  if (it && !it.lk) { const press = opPress(e, it); return grab && tch ? opSec(e, own.id, v => press.tap(v)) : tch && (!S.sel.has(id) || it.t !== 'section' && (it.w * S.cam.z > innerWidth || it.h * S.cam.z > innerHeight)) ? opSlide(e, v => press.tap(v)) : press; }
  if (it?.lk) return e.pointerType === 'touch' ? opPan(e, () => select([id])) : { ...opMarquee(e, p), tap: () => select([id], e.shiftKey) };
  const empty = v => { const s = sectionAt(p), t = Date.now(); if (t - lastTap.t < 380 && lastTap.id === '_' && Math.hypot(lastTap.x - v.clientX, lastTap.y - v.clientY) < 24) { lastTap.t = 0; const m = addItem({ t: 'text', tx: '', w: 60, h: 28, x: p.x, y: p.y - 14 }); startEdit(m.id); return; } lastTap = { id: '_', t, x: v.clientX, y: v.clientY }; if (s && !v.shiftKey) { select([s.id]); if (!s.lk) secHint(); } else if (!v.shiftKey) select([]); };
  if (grab) return opSec(e, own.id, empty);
  return e.pointerType === 'touch' ? opPan(e, empty) : { ...opMarquee(e, p), tap: empty };
}
function opPress(e, it) {
  const was = S.sel.has(it.id), id = it.id; let drag = null;
  return {
    move(v) { if (!drag) { if (!was) select([id], v.shiftKey); drag = opDrag(e, v.altKey); } drag.move(v); }, up(v) { drag?.up(v); }, cancel() { drag?.cancel(); },
    tap(v) {
      const ct = e.target.closest('a.ct'), t = Date.now(); if (ct && !S.ro && lastTap.id === id && t - lastTap.t < 420) { clearTimeout(ctT); lastTap = { id: null, t: 0 }; return startEdit(id, ct.closest('[data-ed]')?.dataset.ed); }
      if (e.target.closest('[data-act],a')) { if (!was) select([id], v.shiftKey); if (ct) lastTap = { id, t }; return; } const dbl = lastTap.id === id && t - lastTap.t < 420; lastTap = { id, t };
      if (v.shiftKey) { if (was) { S.sel.delete(id); selDraw(); } else select([id], true); return; }
      const rw = e.target.closest('[data-row]'); if (was && rw) { Preview.openRow(id, rw.dataset.row); return; }
      if (it.t === 'cmt') { select([id]); openCmt(id); return; }
      if (dbl || (was && S.sel.size === 1)) { const path = e.target.closest('[data-ed]')?.dataset.ed; if (it.t === 'card' || it.t === 'image') { if (dbl) openViewer(id); } else if (it.t === 'doc') { if (dbl) openDoc(id); } else if (it.t === 'board') { if (dbl) openBoard(it.ref); } else if (path || dbl) startEdit(id, path); return; }
      select([id]);
    },
  };
}
/** 手指滑過還沒選起來的東西：移動畫面。第一次會說明怎麼搬東西 */
function opSlide(e, tap) { const o = opPan(e, tap); return { ...o, up() { o.up(); if (!LS.get('slidehint')) { LS.set('slidehint', 1); toast('滑動是移動畫面。想搬東西：長按不放再拖，或先點一下選起來。', null, 8000); } } }; }
/** 長按之後不放手繼續拖：收起選單，搬動選起來的東西 */
function opLift(e) { let d = null; return { move(v) { if (!d) { closeMenu(); d = opDrag(e); } d.move(v); }, up(v) { d?.up(v); }, cancel() { d?.cancel(); }, tap() { } }; }
/** 按住領域拖曳：整塊連同裡面的東西一起走；只點一下就做 tap */
function opSec(e, id, tap) { let d = null; return { move(v) { if (!d) { if (!(S.sel.size === 1 && S.sel.has(id))) select([id]); d = opDrag(e, v.altKey); } d.move(v); }, up(v) { d?.up(v); }, cancel() { d?.cancel(); }, tap }; }
/** 從工具列的「移動」按鈕開始拖領域 */
function grabSec(e, id) { if (e.button || ptrs.size || op) return; e.preventDefault(); closePop(); flyId++; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, k: e.pointerType }); moved = false; op = opSec(e, id, () => toast('按住「移動」不要放開，再拖到想放的地方。')); }
const secHint = () => { if (!small() || LS.get('sechint')) return; LS.set('sechint', 1); toast('按住這塊領域就能拖動，裡面的東西會一起走。', null, 6000); };
function snapSets(ex) { const v = viewRect(200), xs = [], ys = []; let n = 0; for (const it of S.items.values()) { if (ex.has(it.id) || it.t === 'conn' || it.t === 'ink' || hid.get(it.id)) continue; const b = rbox(it); if (!hits(b, v) || ++n > 300) continue; xs.push(b.x, b.x + b.w / 2, b.x + b.w); ys.push(b.y, b.y + b.h / 2, b.y + b.h); } return { xs, ys }; }
function snapTo(vals, targets, th) { let best = null; for (const v of vals) for (const t of targets) { const d = t - v; if (Math.abs(d) < th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: t }; } return best; }
let autoPan = null;
function opDrag(e, dup) {
  begin(); if (dup) { const m = cloneItems([...closure(S.sel)], 0, 0); S.sel = new Set([...S.sel].map(i => m.get(i)).filter(Boolean)); computeVis(); }
  const top = [...S.sel].filter(i => !get(i).lk), set = closure(top); for (const i of [...set]) if (get(i).lk && !S.sel.has(i) && !set.has(get(i).p)) set.delete(i);
  const org = new Map([...set].map(i => [i, get(i)])), b0 = union([...set].filter(i => !hid.get(i)).map(i => itemBox(get(i)))) || { x: 0, y: 0, w: 0, h: 0 }, s0 = evp(e), sn = snapSets(set), one = top.length === 1 && get(top[0]); let sec = null, tree = null;
  for (const i of set) els.get(i) && (els.get(i).style.pointerEvents = 'none');
  /** 領域要放進哪個領域：看自己的中心落在哪裡，而且對方要比自己大 */
  const into = p => { if (one?.t !== 'section') return sectionAt(p, set); const b = box(get(one.id)); let s = sectionAt(center(b), set); while (s && !s.col && s.w * s.h < b.w * b.h) s = get(s.p); return s; };
  const ring = (n) => { if (tree === n) return; els.get(tree)?.classList.remove('hit-ring'); tree = n; els.get(n)?.classList.add('hit-ring'); };
  const over = n => { if (sec?.id === n?.id) return; els.get(sec?.id)?.classList.remove('over'); sec = n; els.get(n?.id)?.classList.add('over'); };
  const end = () => { over(null); ring(null); Ov.guides = []; for (const i of set) els.get(i) && (els.get(i).style.pointerEvents = ''); cancelAnimationFrame(autoPan); selDirty = true; wake(); };
  return {
    move(v) {
      const p = evp(v); let dx = p.x - s0.x, dy = p.y - s0.y; Ov.guides = []; if (v.shiftKey) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0; const th = 7 / S.cam.z;
      if (S.snap && !v.ctrlKey && set.size < 400) { const a = snapTo([b0.x + dx, b0.x + dx + b0.w / 2, b0.x + dx + b0.w], sn.xs, th), c = snapTo([b0.y + dy, b0.y + dy + b0.h / 2, b0.y + dy + b0.h], sn.ys, th); if (a) { dx += a.d; Ov.guides.push({ x: a.at }); } if (c) { dy += c.d; Ov.guides.push({ y: c.at }); } }
      if (S.gridSnap) { if (!Ov.guides.some(g => g.x != null)) dx = Math.round((b0.x + dx) / DOT) * DOT - b0.x; if (!Ov.guides.some(g => g.y != null)) dy = Math.round((b0.y + dy) / DOT) * DOT - b0.y; }
      for (const o of org.values()) put(movedTo(o, dx, dy)); over(into(p));
      const tgt = one && one.t !== 'section' && one.t !== 'conn' ? itemAt(p, set) : null; ring(tgt && inTree(tgt) && (tgt.t === 'mind' || inTree(one)) ? tgt.id : null);
    },
    up() {
      const t = tree, s = sec; end(); if (t) { attachTree(one.id, t); } else {
        let k = 0; for (const i of set) { const it = get(i); if (it.p && set.has(it.p)) continue; if (it.t === 'conn' && it.a.i && it.b.i) continue; const c = center(itemBox(it)), n = top.length === 1 && (s || i === one.id && one.t === 'section') ? s : sectionAt(c, set); setP(i, n?.id); if (n?.col) { const g = shifted(get(i), n.x + 24 + (k % 4) * 40 - it.x, n.y + 64 + k * 30 - it.y); put(g); k++; } }
        if (one?.mp && get(one.mp) && !rootOf(one.id).free) upd(rootOf(one.id).id, { free: true });
        for (const i of set) if (get(i)?.t === 'ink' && !set.has(get(i).on)) stick(i, set);
      } commit(); selDraw();
    }, cancel() { end(); rollback(); selDraw(); },
  };
}
/** 拖曳途中若有背景更新（例如上傳完成），只改位置，不蓋掉新資料 */
const movedTo = (o, dx, dy) => { const s = shifted(o, dx, dy), c = get(o.id) || o; return o.t === 'conn' ? { ...c, a: s.a, b: s.b } : { ...c, x: s.x, y: s.y }; };
const shifted = (o, dx, dy) => o.t === 'conn' ? { ...o, a: o.a.i ? o.a : { x: o.a.x + dx, y: o.a.y + dy }, b: o.b.i ? o.b : { x: o.b.x + dx, y: o.b.y + dy } } : { ...o, x: Math.round((o.x + dx) * 10) / 10, y: Math.round((o.y + dy) * 10) / 10 };
/** 畫在照片上的筆跡黏住那張照片，之後一起搬、一起縮放、一起轉 */
const photoAt = (p, ex) => { let b = null; for (const it of S.items.values()) if (it.t === 'image' && !ex?.has(it.id) && !hid.get(it.id) && inside(p, rbox(it)) && (!b || (it.z || 0) >= (b.z || 0))) b = it; return b; };
const stick = (id, ex) => { const it = get(id), on = photoAt(center(rbox(it)), ex)?.id; if ((it.on || undefined) !== on) upd(id, { on }); };
/** 照片變大變小或轉動後，把黏在上面的筆跡用同樣的方式帶過去 */
function carry(o, n, org) {
  const c = center(box(o)), C = center(box(n)), kx = n.w / o.w, ky = n.h / o.h, a = (o.r || 0) * Math.PI / 180, b = (n.r || 0) * Math.PI / 180, da = (n.r || 0) - (o.r || 0);
  for (const k of org) { const p = center(box(k)), dx = p.x - c.x, dy = p.y - c.y, lx = (dx * Math.cos(a) + dy * Math.sin(a)) * kx, ly = (-dx * Math.sin(a) + dy * Math.cos(a)) * ky, w = k.w * kx, h = k.h * ky; put({ ...(get(k.id) || k), w, h, x: C.x + lx * Math.cos(b) - ly * Math.sin(b) - w / 2, y: C.y + lx * Math.sin(b) + ly * Math.cos(b) - h / 2, r: Math.round(((k.r || 0) + da + 360) % 360) || undefined }); }
}
const inksOn = id => (inkOn.get(id) || []).map(get).filter(Boolean);
function opMarquee(e, p0) { const base = e.shiftKey ? new Set(S.sel) : new Set(); return { move(v) { const p = evp(v); Ov.mq = { x: Math.min(p.x, p0.x), y: Math.min(p.y, p0.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) }; const m = Ov.mq, ids = [...base]; for (const it of S.items.values()) { if (it.lk || hid.get(it.id)) continue; const b = itemBox(it); if (it.t === 'section' && !it.col ? b.x >= m.x && b.y >= m.y && b.x + b.w <= m.x + m.w && b.y + b.h <= m.y + m.h : hits(b, m)) ids.push(it.id); } S.sel.clear(); select(ids, true); }, up() { Ov.mq = null; selDraw(); }, cancel() { Ov.mq = null; selDraw(); } }; }
function opBox(T, p0) {
  const make = (b, tap) => { setTool('select'); let it;
    if (T === 'note') it = addItem({ t: 'note', tx: '', c: S.noteC, ...(tap ? { x: b.x - 100, y: b.y - 100, w: 200, h: 200 } : b) });
    if (T === 'shape') it = addItem({ t: 'shape', k: S.shape, tx: '', c: S.shapeC, ...(tap ? { x: b.x - 85, y: b.y - 55, w: 170, h: 110 } : b) });
    if (T === 'section') it = act(() => { const s = addItem({ t: 'section', ti: '', c: S.secC, ...(tap ? { x: b.x - 40, y: b.y - 30, w: 680, h: 440 } : b) }); adopt(s.id); return s; });
    startEdit(it.id); };
  return { move(v) { const p = evp(v); let w = Math.abs(p.x - p0.x), h = Math.abs(p.y - p0.y); if (v.shiftKey) w = h = Math.max(w, h); Ov.mq = { x: p.x < p0.x ? p0.x - w : p0.x, y: p.y < p0.y ? p0.y - h : p0.y, w, h }; selDirty = true; wake(); }, up() { const b = Ov.mq; Ov.mq = null; const m = T === 'section' ? 120 : 40; b && b.w > m && b.h > m ? make(b) : make(p0, true); }, tap() { make(p0, true); }, cancel() { Ov.mq = null; selDirty = true; wake(); } };
}
/** 把中心點落在領域裡的東西收進來 */
function adopt(sid) { computeVis(); const s = get(sid), b = box(s); for (const it of [...S.items.values()]) { if (it.id === sid || (it.p || null) !== (s.p || null) || hid.get(it.id)) continue; if (it.t === 'conn' && it.a.i && it.b.i) continue; const o = itemBox(it); if (it.t === 'section' ? o.x >= b.x && o.y >= b.y && o.x + o.w <= b.x + b.w && o.y + o.h <= b.y + b.h : inside(center(o), b)) setP(it.id, sid); } }
function opResize(h, p0) {
  const ids = [...S.sel].filter(i => get(i) && !get(i).lk), one = ids.length === 1 && get(ids[0]); begin();
  const E = h.includes('e'), W = h.includes('w'), N = h.includes('n'), So = h.includes('s'); const done = { up() { Ov.guides = []; if (one?.t === 'section') { for (const k of secKids.get(one.id) || []) if (get(k).t !== 'conn' && !inside(center(itemBox(get(k))), box(get(one.id)))) setP(k, one.p); adopt(one.id); } commit(); selDraw(); }, cancel() { Ov.guides = []; rollback(); selDraw(); } };
  if (one && one.t !== 'conn') {
    const o = one, a = (o.r || 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), lock = ['image', 'stamp', 'ink'].includes(o.t), min = o.t === 'section' ? [200, 120] : o.t === 'card' ? [170, 120] : o.t === 'table' ? [140, 60] : [24, 20], sn = snapSets(closure([o.id])), ink = inksOn(o.id);
    return { ...done, move(v) {
      const p = evp(v); let dx = p.x - p0.x, dy = p.y - p0.y; if (!o.r && S.snap && !v.ctrlKey) { Ov.guides = []; const th = 7 / S.cam.z, X = E ? o.x + o.w + dx : W ? o.x + dx : null, Y = So ? o.y + o.h + dy : N ? o.y + dy : null; const sx = X != null && snapTo([X], sn.xs, th), sy = Y != null && snapTo([Y], sn.ys, th); if (sx) { dx += sx.d; Ov.guides.push({ x: sx.at }); } if (sy) { dy += sy.d; Ov.guides.push({ y: sy.at }); } }
      const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos; let w = Math.max(min[0], o.w + (E ? lx : W ? -lx : 0)), hh = Math.max(min[1], o.h + (So ? ly : N ? -ly : 0));
      if ((lock !== v.shiftKey) && h.length === 2) { const k = Math.max(w / o.w, hh / o.h); w = o.w * k; hh = o.h * k; }
      const sx = (E ? 1 : W ? -1 : 0) * (w - o.w) / 2, sy = (So ? 1 : N ? -1 : 0) * (hh - o.h) / 2, cx = o.x + o.w / 2 + sx * cos - sy * sin, cy = o.y + o.h / 2 + sx * sin + sy * cos;
      put({ ...(get(o.id) || o), w, h: hh, x: cx - w / 2, y: cy - hh / 2, ...(o.t === 'text' ? { aw: false } : 0) }); if (ink.length) carry(o, get(o.id), ink); if (o.t === 'text') els.get(o.id)._fit = false;
    } };
  }
  const b0 = selBox(), set = closure(ids), org = [...set].map(get), ax = W ? b0.x + b0.w : b0.x, ay = N ? b0.y + b0.h : b0.y;
  return { ...done, move(v) { const p = evp(v), k = Math.max(.05, Math.max(Math.abs(p.x - ax) / b0.w, Math.abs(p.y - ay) / b0.h)); for (const o of org) { if (o.t === 'conn') { const f = e => e.i ? e : { x: ax + (e.x - ax) * k, y: ay + (e.y - ay) * k }; put({ ...o, a: f(o.a), b: f(o.b) }); continue; } const n = { ...(get(o.id) || o), x: ax + (o.x - ax) * k, y: ay + (o.y - ay) * k }; if (!autoH(o) || o.t === 'table') { n.w = o.w * k; n.h = o.h * k; } if (o.t === 'text' || o.t === 'mind') n.fs = clamp(Math.round((o.fs || (o.t === 'text' ? 20 : 16)) * k), 8, 200); if (o.t === 'cmt') { n.w = o.w; n.h = o.h; } put(n); if (els.get(o.id)) els.get(o.id)._fit = false; } } };
}
const TURN = new Set(['note', 'text', 'shape', 'image', 'stamp', 'ink']);
/** 好幾個一起轉：每個繞著整群的正中心走，能轉的自己也跟著轉 */
function opRotAll() {
  const ids = closure(S.sel), org = [...ids].map(get).filter(i => !i.lk), c = center(union(org.map(itemBox))); let a0 = null; begin();
  const sp = (x, y, a) => { const s = Math.sin(a), k = Math.cos(a), dx = x - c.x, dy = y - c.y; return { x: c.x + dx * k - dy * s, y: c.y + dx * s + dy * k }; };
  return { move(v) {
    const p = evp(v), now = Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI; a0 ??= Math.atan2(1, 0) * 180 / Math.PI; let d = now - a0; if (v.shiftKey) d = Math.round(d / 15) * 15; for (const q of [-360, -270, -180, -90, 0, 90, 180]) if (Math.abs(d - q) < 4) d = q; const A = d * Math.PI / 180;
    for (const o of org) { if (o.t === 'conn') { const f = e => e.i ? e : sp(e.x, e.y, A); put({ ...o, a: f(o.a), b: f(o.b) }); continue; } const b = box(o), m = sp(b.x + b.w / 2, b.y + b.h / 2, A); put({ ...(get(o.id) || o), x: m.x - b.w / 2, y: m.y - b.h / 2, ...(TURN.has(o.t) ? { r: Math.round(((o.r || 0) + d + 720) % 360) || undefined } : 0) }); }
  }, up() { for (const o of org) if (!ids.has(o.p)) setP(o.id, sectionAt(center(itemBox(get(o.id))), ids)?.id); commit(); selDraw(); }, cancel() { rollback(); selDraw(); } };
}
function opRot() { if (S.sel.size > 1) return opRotAll(); const o = selItems()[0], c = center(box(o)), ink = inksOn(o.id); begin(); return { move(v) { const p = evp(v); let a = Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI - 90; if (v.shiftKey) a = Math.round(a / 15) * 15; for (const q of [-270, -180, -90, 0, 90]) if (Math.abs(a - q) < 4) a = q; put({ ...o, r: Math.round((a + 360) % 360) || undefined }); if (ink.length) carry(o, get(o.id), ink); }, up: commit, cancel: rollback }; }
const nearPort = (it, p) => { const b = rbox(it); for (const s of 'lrtb') { const q = port(b, s); if (Math.hypot(q[0] - p.x, q[1] - p.y) < 20 / S.cam.z) return s; } };
function endAt(p, ex) { const it = itemAt(p, ex); if (it && !(it.t === 'section' && !it.col && !nearPort(it, p) && Math.min(p.x - it.x, p.y - it.y, it.x + it.w - p.x, it.y + it.h - p.y) > 30)) { const s = nearPort(it, p); return s ? { i: it.id, s } : { i: it.id }; } return { x: p.x, y: p.y }; }
function opConn(p0, from, side) {
  const id = uid(), A = from ? { i: from } : { x: p0.x, y: p0.y }, ex = new Set(from ? [from] : []); if (side && from && !inTree(get(from))) A.s = side; let to = null; const ring = n => { if (to === n) return; els.get(to)?.classList.remove('hit-ring'); to = n; els.get(n)?.classList.add('hit-ring'); };
  begin(); return {
    move(v) { const b = endAt(evp(v), ex); ring(b.i || null); put({ id, t: 'conn', a: A, b, ...S.conn, z: 0 }); },
    up(v) {
      const t = to, p = evp(v), far = Math.hypot(p.x - p0.x, p.y - p0.y) * S.cam.z > 40; ring(null); if (S.tool === 'conn') setTool('select'); if (!get(id)) return commit(); const src = from && get(from);
      if (t && src && inTree(src) && !closure([t]).has(from) && rootOf(t)?.id !== rootOf(from)?.id && !get(t).mp) { del(id); upd(t, { mp: from, mo: 1e3, c: get(t).t === 'mind' ? src.c : get(t).c }); commit(); toast('已接成下一層分支', ['排整齊', () => act(() => layoutTree(rootOf(t).id))]); return; }
      if (!t && src && far && ['note', 'shape', 'mind'].includes(src.t)) { if (src.t === 'mind') { del(id); commit(); return addChild(from); } const n = put({ ...src, id: uid(), tx: '', x: p.x - src.w / 2, y: p.y - src.h / 2, z: maxZ() + 1, v: undefined, tags: undefined, mp: undefined }); setP(n.id, sectionAt(p)?.id); upd(id, { b: { i: n.id } }); commit(); startEdit(n.id); return; }
      if (!far && !t) { del(id); commit(); return; } const m = get(id); if (!(m.a.i && m.b.i)) setP(id, sectionAt(center(itemBox(m)))?.id); commit(); select([id]);
    }, cancel() { ring(null); rollback(); },
    tap() { rollback(); if (side && from) quickAdd(from, side); },
  };
}
function opEnd(k) { const o = selItems()[0]; let to; const ring = n => { els.get(to)?.classList.remove('hit-ring'); to = n; els.get(n)?.classList.add('hit-ring'); }; begin(); return { move(v) { const e = endAt(evp(v), new Set([o[k === 'a' ? 'b' : 'a'].i])); ring(e.i); put({ ...o, [k]: e }); }, up() { ring(); commit(); selDraw(); }, cancel() { ring(); rollback(); } }; }
function opLasso(p0) { Ov.lasso = [[p0.x, p0.y]]; const g = $('#draw').getContext('2d'); const draw = () => { const d = sizeDraw(); g.beginPath(); for (const [x, y] of Ov.lasso || []) { const p = toScreen(x, y); g.lineTo(p.x, p.y); } g.setLineDash([6, 5]); g.lineWidth = 2; g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent'); g.stroke(); g.setLineDash([]); }; const end = () => { Ov.lasso = null; sizeDraw(); };
  return { grab: true, move(v) { const p = evp(v); Ov.lasso.push([p.x, p.y]); draw(); }, cancel: end, up() { const L = Ov.lasso; end(); const inP = ([x, y]) => { let r = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) if ((L[i][1] > y) !== (L[j][1] > y) && x < (L[j][0] - L[i][0]) * (y - L[i][1]) / (L[j][1] - L[i][1]) + L[i][0]) r = !r; return r; }; const ids = []; for (const it of S.items.values()) { if (hid.get(it.id) || it.lk) continue; const c = center(itemBox(it)); if (inP([c.x, c.y])) ids.push(it.id); } setTool('select'); select(ids); } }; }
function opKanban(e, id, kc) {
  const [ci, ki] = kc.dataset.kc.split('.').map(Number), was = S.sel.has(id); let g = null; return {
    move(v) { if (!g) { g = kc.cloneNode(true); Object.assign(g.style, { position: 'fixed', width: kc.getBoundingClientRect().width + 'px', zIndex: 50, pointerEvents: 'none' }); document.body.append(g); kc.classList.add('ghost'); } g.style.left = v.clientX - 60 + 'px'; g.style.top = v.clientY - 16 + 'px'; },
    up(v) { g?.remove(); kc.classList.remove('ghost'); const t = document.elementFromPoint(v.clientX, v.clientY)?.closest('[data-col]'); if (!t || idAt(t) !== id) return; const to = +t.dataset.col, ov = document.elementFromPoint(v.clientX, v.clientY).closest('[data-kc]'); act(() => { const cols = get(id).cols.map(c => ({ ...c, cards: [...c.cards] })), [k] = cols[ci].cards.splice(ki, 1); let at = ov ? +ov.dataset.kc.split('.')[1] : cols[to].cards.length; if (ov && to === ci && at > ki) at--; cols[to].cards.splice(at, 0, k); upd(id, { cols }); }); }, cancel() { g?.remove(); kc.classList.remove('ghost'); },
    tap(v) { if (v?.target?.closest?.('a')) return; if (was) startEdit(id, `cols.${ci}.cards.${ki}.tx`); else { select([id]); lastTap = { id, t: Date.now() }; } } };
}
/** 手機長按看板裡的卡片再拖：搬那一張卡片 */
function opKanLift(e, id, kc) { const o = opKanban(e, id, kc); return { move(v) { closeMenu(); o.move(v); }, up: o.up, cancel: o.cancel, tap() { } }; }

// ───────── 手寫 ─────────
function sizeDraw() { const c = $('#draw'), d = Math.min(3, devicePixelRatio || 1), g = c.getContext('2d'); if (c.width !== Math.round(innerWidth * d)) c.width = Math.round(innerWidth * d); if (c.height !== Math.round(innerHeight * d)) c.height = Math.round(innerHeight * d); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight); return d; }
let lastInk = null;
function opDraw(e, k) {
  const st = k === 'hl' ? S.hl : S.pen, pts = []; let lp = .45, last = null, hold = 0, snapLine = false; const css = getComputedStyle(document.documentElement);
  const add = v => { const p = evp(v), d = last ? Math.hypot(p.x - last.x, p.y - last.y) : 0; if (last && d * S.cam.z < .8) return; let q = v.pointerType === 'pen' && v.pressure ? v.pressure : clamp(1 - d * S.cam.z / 34, .22, .8); lp = lp * .7 + q * .3; pts.push([p.x, p.y, lp]); last = p; };
  const paint = () => { const d = sizeDraw(), g = $('#draw').getContext('2d'); g.setTransform(d * S.cam.z, 0, 0, d * S.cam.z, S.cam.x * d, S.cam.y * d); const f = pts.flat(); if (k === 'hl') { g.globalAlpha = .5; g.lineWidth = st.sw; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = st.c[0] === '#' ? st.c : HLC[st.c] || '#fbe08a'; g.stroke(new Path2D(linePath(f))); g.globalAlpha = 1; } else { g.fillStyle = st.c[0] === '#' ? st.c : css.getPropertyValue('--ln-' + st.c); g.fill(new Path2D(penPath(f, st.sw))); } };
  add(e); if (lastInk) lastInk.t = Date.now(); return {
    grab: true, move(v) { for (const c of v.getCoalescedEvents?.() || [v]) add(c); if (!pts.length) return; if (v.shiftKey) { const a = pts[0], b = pts[pts.length - 1]; pts.splice(0, pts.length, [a[0], a[1], .5], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, .5], [b[0], b[1], .5]); } paint(); },
    cancel: sizeDraw, up() { sizeDraw(); if (!pts.length) return; if (S.smart && k === 'pen' && smartShape(pts, st)) return; addStroke(pts, k, st); },
  };
}
const HLC = { yellow: '#fbe08a', orange: '#f9c795', red: '#f5b0a8', pink: '#f4bfd6', purple: '#d2c4f3', blue: '#b0d3f5', teal: '#a5dfd5', green: '#bcdfa3', gray: '#d5dbd8' };
function simplify(p, eps) { if (p.length < 3) return p; const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]]; while (st.length) { const [a, b] = st.pop(); let m = 0, k = -1; const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], l = Math.hypot(dx, dy) || 1e-6; for (let i = a + 1; i < b; i++) { const d = l < 1e-5 ? Math.hypot(p[i][0] - p[a][0], p[i][1] - p[a][1]) : Math.abs((p[i][0] - p[a][0]) * dy - (p[i][1] - p[a][1]) * dx) / l; if (d > m) { m = d; k = i; } } if (m > eps) { keep[k] = 1; st.push([a, k], [k, b]); } } return p.filter((_, i) => keep[i]); }
function addStroke(pts, k, st) {
  const p = simplify(pts, .3 / S.cam.z), pad = st.sw * .8 + 1, R = v => Math.round(v * 10) / 10; const b = union(p.map(q => ({ x: q[0], y: q[1], w: 0, h: 0 }))), x = b.x - pad, y = b.y - pad, w = b.w + pad * 2, h = b.h + pad * 2, t = Date.now(), L = lastInk && get(lastInk.id), on = photoAt({ x: x + w / 2, y: y + h / 2 })?.id;
  const near = L && t - lastInk.t < 1500 && L.k === k && (L.hx || L.c) === st.c && L.sw === st.sw && (L.on || null) === (on || null) && !L.r && !L.g && Math.abs(L.w - L.bw) < .5 && L.s.length < 160 && JSON.stringify(L.s).length < 90000 && hits({ x: x - 60, y: y - 60, w: w + 120, h: h + 120 }, L);
  act(() => {
    if (near) { const nx = Math.min(L.x, x), ny = Math.min(L.y, y), X = Math.max(L.x + L.w, x + w), Y = Math.max(L.y + L.h, y + h), ox = L.x - nx, oy = L.y - ny; const s = ox || oy ? L.s.map(f => f.map((v, i) => i % 3 === 0 ? R(v + ox) : i % 3 === 1 ? R(v + oy) : v)) : [...L.s]; s.push(p.flatMap(q => [R(q[0] - nx), R(q[1] - ny), Math.round(q[2] * 100) / 100])); upd(L.id, { x: nx, y: ny, w: X - nx, h: Y - ny, bw: X - nx, bh: Y - ny, s }); lastInk = { id: L.id, t }; }
    else { const it = put({ id: uid(), t: 'ink', k, c: st.c, on, sw: st.sw, x, y, w, h, bw: w, bh: h, z: maxZ() + 1, s: [p.flatMap(q => [R(q[0] - x), R(q[1] - y), Math.round(q[2] * 100) / 100])] }); setP(it.id, on ? get(on).p : sectionAt(center(it))?.id); lastInk = { id: it.id, t }; if (S.present) S.presInk.push(it.id); }
  });
}
function smartShape(pts, st) { // 畫得像圖形就換成整齊的圖形
  const b = union(pts.map(q => ({ x: q[0], y: q[1], w: 0, h: 0 }))), a = pts[0], z = pts[pts.length - 1], L = pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0), gap = Math.hypot(a[0] - z[0], a[1] - z[1]); if (L * S.cam.z < 60) return false;
  if (gap / L > .93) { addItem({ t: 'conn', a: { x: a[0], y: a[1] }, b: { x: z[0], y: z[1] }, st: 'line', c: st.c, sw: st.sw, hb: 'none', ha: 'none' }, { keep: true }); return true; }
  if (gap > L * .2 || Math.min(b.w, b.h) * S.cam.z < 24) return false; let ar = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) ar += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); const f = Math.abs(ar / 2) / (b.w * b.h); const k = f > .87 ? 'round' : f > .7 ? 'ellipse' : f > .42 ? (cornerTop(pts, b) ? 'tri' : 'diamond') : null; if (!k) return false;
  addItem({ t: 'shape', k, tx: '', c: st.c, fill: 'none', sw: st.sw, ...b }, { keep: true }); return true;
}
const cornerTop = (p, b) => p.some(q => q[0] < b.x + b.w * .18 && q[1] > b.y + b.h * .82) && p.some(q => q[0] > b.x + b.w * .82 && q[1] > b.y + b.h * .82);
function opErase(e) {
  begin(); let last = evp(e); const rub = p => { const r = S.eraseR / S.cam.z; for (const it of [...S.items.values()]) { if (it.t !== 'ink' || it.lk || hid.get(it.id)) continue; const b = rbox(it); if (!inside(p, { x: b.x - r, y: b.y - r, w: b.w + r * 2, h: b.h + r * 2 })) continue; let q = p; if (it.r) { const a = -it.r * Math.PI / 180, c = center(it); q = { x: c.x + (p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a), y: c.y + (p.x - c.x) * Math.sin(a) + (p.y - c.y) * Math.cos(a) }; } const kx = it.bw / it.w, ky = it.bh / it.h, x = (q.x - it.x) * kx, y = (q.y - it.y) * ky, R = r * kx + it.sw / 2; const s = it.s.filter(f => { for (let i = 0; i < f.length; i += 3) { const j = Math.max(0, i - 3), dx = f[i] - f[j], dy = f[i + 1] - f[j + 1], l = dx * dx + dy * dy, t = l ? clamp(((x - f[j]) * dx + (y - f[j + 1]) * dy) / l, 0, 1) : 0; if (Math.hypot(f[j] + dx * t - x, f[j + 1] + dy * t - y) < R) return false; } return true; }); if (!s.length) del(it.id); else if (s.length < it.s.length) put({ ...it, s }); } };
  const ring = v => { const g = $('#draw').getContext('2d'); sizeDraw(); g.beginPath(); g.arc(v.clientX, v.clientY, S.eraseR, 0, 7); g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink2'); g.lineWidth = 1.5; g.stroke(); };
  rub(last); return { grab: true, move(v) { const p = evp(v), n = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) * S.cam.z / S.eraseR)); for (let i = 1; i <= n; i++) rub({ x: last.x + (p.x - last.x) * i / n, y: last.y + (p.y - last.y) * i / n }); last = p; ring(v); }, up() { sizeDraw(); commit(); }, cancel() { sizeDraw(); rollback(); } };
}
let laser = [], laserOn = false;
function opLaser(e) { const add = v => { laser.push([v.clientX, v.clientY, performance.now()]); if (!laserOn) { laserOn = true; requestAnimationFrame(tick); } }; const tick = t => { laser = laser.filter(p => p === null || t - p[2] < 900); while (laser[0] === null) laser.shift(); const g = $('#draw').getContext('2d'); sizeDraw(); g.lineCap = 'round'; for (let i = 1; i < laser.length; i++) { const a = laser[i - 1], b = laser[i]; if (!a || !b) continue; g.globalAlpha = 1 - (t - b[2]) / 900; g.strokeStyle = '#ff3b3b'; g.lineWidth = 6 * g.globalAlpha + 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } g.globalAlpha = 1; if (laser.length) requestAnimationFrame(tick); else { laserOn = false; sizeDraw(); } }; add(e); return { grab: true, move: add, up() { laser.push(null); }, cancel() { laser.push(null); } }; }

// ───────── 鍵盤 ─────────
const KEYS = { v: 'select', h: 'hand', p: 'pen', i: 'hl', e: 'eraser', n: 'note', s: 'note', t: 'text', r: 'shape', c: 'conn', f: 'section', m: 'mind', l: 'laser', q: 'lasso', k: 'cmt' };
/** 開著注音（或其他中文輸入法）時，瀏覽器給的是「ㄅㄆㄇ」或 Process，這時改看按的是哪一顆鍵 */
const CODE = { Space: ' ', Slash: '/', Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', NumpadAdd: '+', NumpadSubtract: '-' }, SHIFT = { Digit1: '!', Digit2: '@', Slash: '?' };
function keyOf(e) { const k = e.key; if (!(k === 'Process' || k === 'Unidentified' || e.keyCode === 229 || k.length === 1 && k.charCodeAt(0) > 127)) return k.toLowerCase(); const c = e.code || ''; return e.shiftKey && SHIFT[c] || CODE[c] || (/^(Key|Digit)(.)$/.exec(c)?.[2] || k).toLowerCase(); }
addEventListener('keydown', e => {
  if (Edit.id || e.isComposing) return; const a = document.activeElement; if (a?.closest?.('input,textarea,select,dialog,[contenteditable="plaintext-only"]') || document.querySelector('dialog[open]')) return; const M = e.ctrlKey || e.metaKey, k = keyOf(e); let ok = true;
  if (menuEl) { const l = [...menuEl.querySelectorAll('button:not(:disabled)')], i = l.indexOf(a); if (k === 'escape') closeMenu(); else if (k === 'arrowdown') l[(i + 1) % l.length]?.focus(); else if (k === 'arrowup') l[(i - 1 + l.length) % l.length]?.focus(); else return; e.preventDefault(); return; }
  if (S.present) { if (['arrowright', ' ', 'pagedown'].includes(k)) slide(1); else if (['arrowleft', 'pageup'].includes(k)) slide(-1); else if (k === 'escape') endPresent(); else if (k === 'l') presTool('laser'); else if (k === 'p') presTool('pen'); else if (k === 'e') presTool('eraser'); else if (M && k === 'z') undo(); else return; e.preventDefault(); return; }
  if (S.ro && !(M ? ['f', 'k', '=', '+', '-', '0'] : [' ', 'escape', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'v', 'h', 'l', '!', '?']).includes(k)) return;
  if (a && a !== stage && a !== document.body && (k === 'enter' || k === ' ' || k === 'tab')) return; const ids = [...S.sel], one = ids.length === 1 && get(ids[0]);
  if (M) { if (k === 'z') e.shiftKey ? redo() : undo(); else if (k === 'y') redo(); else if (k === 'a') select([...S.items.values()].filter(i => !i.lk && !hid.get(i.id)).map(i => i.id)); else if (k === 'd') dupSel(); else if (k === 'g') e.shiftKey ? ungroup() : group(); else if (k === 'f' || k === 'k') openSide('find'); else if (k === '=' || k === '+') zoomAt(innerWidth / 2, innerHeight / 2, 1.25); else if (k === '-') zoomAt(innerWidth / 2, innerHeight / 2, .8); else if (k === '0') zoomAt(innerWidth / 2, innerHeight / 2, 1 / S.cam.z); else if (k === ']') reorder(1); else if (k === '[') reorder(-1); else if (k === 'l' && e.shiftKey) lockSel(); else ok = false; }
  else if (k === ' ') { if (!space) { space = true; stage.classList.add('panning'); } }
  else if (k === 'delete' || k === 'backspace') delSel(); else if (k === 'escape') { op?.cancel?.(); op = null; if (S.tool !== 'select') setTool('select'); else if (S.sel.size) select([]); else closeSide(); }
  else if (k.startsWith('arrow') && ids.length && !S.ro) { const d = e.shiftKey ? DOT : 4; act(() => { for (const i of closure(ids)) put(shifted(get(i), k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0)); }); }
  else if (k.startsWith('arrow')) setCam(S.cam.x + (k === 'arrowleft' ? 80 : k === 'arrowright' ? -80 : 0), S.cam.y + (k === 'arrowup' ? 80 : k === 'arrowdown' ? -80 : 0), S.cam.z);
  else if (k === 'tab' && one) addChild(one.id); else if (k === 'enter' && one) { if (e.shiftKey || one.t !== 'mind') { one.t === 'card' || one.t === 'image' ? openViewer(one.id) : one.t === 'doc' ? openDoc(one.id) : one.t === 'board' ? openBoard(one.ref) : startEdit(one.id, null, true); } else addSibling(one.id); } else if (k === 'f2' && one) startEdit(one.id, null, true);
  else if (e.shiftKey && k === '!') fitAll(); else if (e.shiftKey && k === '@' && ids.length) flyTo(ids); else if (k === '?') openHelp(); else if (KEYS[k] && !e.altKey && !e.shiftKey) setTool(KEYS[k]); else if (one && e.key.length === 1 && !e.altKey && ['note', 'mind', 'shape'].includes(one.t) && !/[a-z0-9]/i.test(e.key)) { startEdit(one.id); ok = false; } else ok = false;
  if (ok) e.preventDefault();
});
addEventListener('keyup', e => { if (e.key === ' ') { space = false; if (!op) stage.classList.remove('panning', 'down'); } });
addEventListener('blur', () => { space = false; stage.classList.remove('panning', 'down'); });

// ───────── 剪貼簿、拖放 ─────────
let clip = null; const typing = () => Edit.id || document.activeElement?.closest?.('input,textarea,dialog') || document.querySelector('dialog[open]');
function onCopy(e) { if (typing() || !S.sel.size) return; const ids = closure(S.sel); for (const c of S.items.values()) if (c.t === 'conn' && ids.has(c.a.i) && ids.has(c.b.i)) ids.add(c.id); clip = [...ids].map(get); const txt = clip.map(i => plainOf(i)).filter(Boolean).join('\n') || ' ', tab = clip.filter(i => i.t === 'table'); e.clipboardData.setData('text/plain', txt); if (tab.length) e.clipboardData.setData('text/html', tab.map(tableHtml).join('<br>')); clip.txt = txt.trim(); e.preventDefault(); if (e.type === 'cut') delSel(true); else toast('已複製 ' + S.sel.size + ' 個物件', null, 1600); }
document.addEventListener('copy', onCopy); document.addEventListener('cut', onCopy);
const pastePt = () => S.mouse && !isTouch ? toWorld(clamp(S.mouse.x, 60, innerWidth - 60), clamp(S.mouse.y, 80, innerHeight - 120)) : toWorld(innerWidth / 2, innerHeight / 2 - 40);
document.addEventListener('paste', e => {
  if (typing()) return; const d = e.clipboardData, files = [...d.files], raw0 = d.getData('text/plain').replace(/\r\n?/g, '\n'), txt = raw0.trim(), html = d.getData('text/html'), p = pastePt(); e.preventDefault(); if (S.ro) return roSay();
  const mine = clip && txt === clip.txt, rows = !mine && gridOf(raw0, html); if (rows) return addTable(rows, p); // Excel 複製時會同時附一張圖，要先看是不是表格
  if (files.length && !(txt && /<table[\s>]/i.test(html))) { const c = selItems()[0]; if (S.sel.size === 1 && c?.t === 'card' && files[0].type.startsWith('image/')) return setCover(c.id, files[0]); return addFiles(files, p, true); }
  if (mine) { const b = union(clip.map(i => i.t === 'conn' ? null : box(i)).filter(Boolean)); if (!b) return; act(() => { const m = cloneRaw(clip, p.x - b.x - b.w / 2, p.y - b.y - b.h / 2); computeVis(); for (const n of m.values()) { const it = get(n); if (!it.p) setP(n, sectionAt(center(itemBox(it)), new Set(m.values()))?.id); } S.sel = new Set(m.values()); }); selDraw(); return; }
  if (txt) addText(txt, p, html);
});
const URLRE = /https?:\/\/[^\s<>"'，。、；！？（）《》〈〉「」『』【】]+/g;
const urlsOf = s => (s.match(URLRE) || []).map(u => u.replace(/[.,;:!?]+$/, ''));
/** 「名稱：網址」就當卡片名稱；其他文字留在卡片旁邊。只有編號、項目符號或空白時不算文字 */
function splitText(txt) {
  const names = {}, rest = []; for (const l of txt.split('\n')) { const u = urlsOf(l); if (!u.length) { rest.push(l.trimEnd()); continue; } const m = u.length === 1 && l.trim().endsWith(u[0]) && l.slice(0, l.indexOf(u[0])).match(/^[\s\-•*·●▪️\d.、)]*(\S.{0,38}?)\s*[：:]\s*$/u); if (m) names[u[0]] = m[1]; else { let s = l; for (const x of u) s = s.replace(x, ' '); rest.push(s.replace(/[ \t]{2,}/g, ' ').trim()); } }
  const note = rest.join('\n').replace(/\n{3,}/g, '\n\n').trim(); return { urls: [...new Set(urlsOf(txt))], names, note: /[\p{L}\p{Emoji_Presentation}]/u.test(note) ? note.slice(0, 20000) : '' };
}
function addText(txt, p, html) { if (mermaid(txt, p)) return; const T = splitText(txt); if (T.urls.length) return addLinks(T.urls, p, { ...T, names: { ...htmlNames(html, T.urls), ...T.names } }); const it = addItem({ t: 'text', tx: txt.slice(0, 20000), w: 300, h: 40, x: p.x - 150, y: p.y - 20, ...(txt.length > 60 ? { aw: false, w: 420, fs: 17 } : 0) }); select([it.id]); }
let dragN = 0; const hasDrop = e => [...(e.dataTransfer?.types || [])].some(t => t === 'Files' || t === 'text/uri-list' || t === 'text/plain');
addEventListener('dragenter', e => { if (!hasDrop(e)) return; e.preventDefault(); dragN++; if ([...e.dataTransfer.types].includes('Files')) $('#dropz').hidden = false; });
addEventListener('dragover', e => { if (hasDrop(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#dropz').hidden = true; } });
addEventListener('drop', e => { dragN = 0; $('#dropz').hidden = true; if (!hasDrop(e) || document.querySelector('dialog[open]')) return; e.preventDefault(); if (S.ro) return roSay(); const p = evp(e), fs = [...e.dataTransfer.files], html = e.dataTransfer.getData('text/html'); if (fs.length) { const c = itemAt(p); if (fs.length === 1 && c?.t === 'card' && ['web', 'gmap'].includes(c.kind) && fs[0].type.startsWith('image/')) return setCover(c.id, fs[0]); return addFiles(fs, p); } const t = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'); if (t) addText(t.split('\n').filter(l => !l.startsWith('#')).join('\n').trim(), p, html); });
