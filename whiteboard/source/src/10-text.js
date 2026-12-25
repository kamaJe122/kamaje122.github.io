// ───────── 只看不改 ─────────
let roT = 0;
function roSay() {
  if (Date.now() - roT < 900) return; roT = Date.now();
  if (S.share) return toast('這是別人分享給你看的，不能改。', null, 2600); if (S.peek) return toast('這是以前的樣子。想用這一版，按「還原成這樣」。', null, 4200);
  toast('現在是「只看不改」，不會動到東西。', ['解鎖', () => roSet(false)], 4200);
}
function roSet(v) { stopEdit(); S.ro = !!v; LS.set('ro', v ? 1 : null); S.sel.clear(); setTool('select'); selDraw(); hello(); Awake.sync(); toast(v ? '已鎖住：滑動只會移動畫面，點一下是放大看。' : '已解鎖，可以改了。', null, 3200); }
/** 只看不改時點一下：打開來看 */
function roTap(v, e, it) {
  if (e.target.closest?.('[data-act],a')) return; const id = it?.id, rw = e.target.closest?.('[data-row]'); if (!it) return; if (rw) return Preview.openRow(id, rw.dataset.row);
  if (S.peek && it.t !== 'section') return toast(`「${nameOf(it).slice(0, 20)}」`, [...(['card', 'image', 'doc'].includes(it.t) ? [['打開看', () => roOpen(it)]] : []), ['只拿回這一個', () => Hist.takeOne(id)]], 7000); roOpen(it);
}
function roOpen(it) { if (it.t === 'cmt') openCmt(it.id); else if (it.t === 'board') S.share || S.peek || openBoard(it.ref); else if (it.t === 'doc') openDoc(it.id); else if (it.t === 'card' || it.t === 'image') openViewer(it.id); }
/** 鎖住時，工具列的位置換成一條說明 */
function roBar() {
  document.body.classList.toggle('ro', !!S.ro); document.body.classList.toggle('share', !!S.share); const o = $('#robar'); if (!S.ro || S.present) return o?.remove();
  const k = S.share ? 's' : S.peek ? 'p' + S.peek.e.id : 'r'; if (o?.dataset.k === k) return;
  const n = el('div', { id: 'robar', class: 'pn', role: 'toolbar', 'aria-label': '只能看', 'data-k': k }, icon(S.peek ? 'history' : 'eye'), el('b', {}, S.share ? '分享的白板，只能看' : S.peek ? Hist.label(S.peek.e) : '只看不改'),
    S.share ? btn('看全部', 'scan', () => fitAll(), 'sm') : S.peek ? [btn('還原成這樣', 'archive-restore', () => Hist.restore(), 'sm pri'), btn('回到現在', 'x', () => Hist.leave(), 'sm')] : btn('解鎖', 'lock-open', () => roSet(false), 'sm pri'));
  o ? o.replaceWith(n) : document.body.append(n);
}

// ───────── 電話、信箱、LINE、網址：認出來就能點 ─────────
const CT = new RegExp([
  /(?<url>https?:\/\/[^\s<>"'，。、；！？（）《》〈〉「」『』【】]+)/, /(?<mail>[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/,
  /(?:(?<![A-Za-z])LINE(?:\s*(?:ID|帳號))?|賴(?:\s*ID)?)\s*[:：]\s*(?<line>@?[A-Za-z0-9][A-Za-z0-9._-]{2,30})(?![A-Za-z0-9:/])/i,
  /(?<![\w.+-])(?<tel>\+\d{1,3}[- ]?\(?\d{1,4}\)?(?:[- ]?\d{2,4}){2,4}|09\d{2}[- ]?\d{3}[- ]?\d{3}|0800[- ]?\d{3}[- ]?\d{3}|\(0[2-8]\d{0,2}\)\s?\d{3,4}[- ]?\d{4}|0[2-8]\d{0,2}[- ]\d{3,4}[- ]?\d{3,4}|(?<=(?:電話|市話|專線|分機|聯絡|手機|TEL|tel|Tel|☎|📞)\D{0,6})0[2-8]\d{7,8})(?:\s*(?:分機|轉|#|ext\.?)\s*(?<ext>\d{1,6}))?(?![\w-]|\.\d)/,
].map(r => r.source).join('|'), 'gi');
/** 找出一段文字裡的聯絡方式：[{i 位置, x 原文, u 連結, k 種類, v 內容}] */
function contacts(txt) {
  const out = []; if (!txt || !/[@+]|\d{3}|line|賴|http/i.test(txt)) return out; for (const m of txt.matchAll(CT)) {
    const g = m.groups; let i = m.index, x = m[0]; if (g.url) { x = x.replace(/[.,;:!?)]+$/, ''); if (/^http:/i.test(x)) continue; out.push({ i, x, u: x, k: 'url', v: x }); }
    else if (g.mail) out.push({ i, x, u: 'mailto:' + x, k: 'mail', v: x }); else if (g.line) { const id = g.line; if (/^https?$/i.test(id)) continue; out.push({ i, x, u: id[0] === '@' ? 'https://line.me/R/ti/p/' + encodeURIComponent(id) : 'https://line.me/ti/p/~' + encodeURIComponent(id), k: 'line', v: id }); }
    else if (g.tel) { const n = g.tel.replace(/[^\d+]/g, ''), d = n.replace(/\D/g, '').length; if (n[0] === '+' ? d < 9 || d > 15 : d < 9 || d > 10) continue; out.push({ i, x, u: 'tel:' + n + (g.ext ? ',' + g.ext : ''), k: 'tel', v: x }); }
  } return out;
}
function linkify(d, txt) {
  const L = contacts(txt); if (!L.length) { d.textContent = txt; return; } let p = 0; const out = [];
  for (const c of L) { out.push(U(txt.slice(p, c.i)), el('a', { class: 'ct', href: c.u, draggable: 'false', ...(c.u.startsWith('http') ? { target: '_blank', rel: 'noopener' } : 0) }, U(c.x))); p = c.i + c.x.length; } out.push(U(txt.slice(p))); d.replaceChildren(...out);
}
/** 點一下就聯絡；很快點兩下是要改字，所以等一下下再打開 */
let ctT = 0; stage.addEventListener('click', e => { const a = e.target.closest?.('a.ct'); if (!a) return; e.preventDefault(); if (moved || S.tool !== 'select' || a.closest('[data-ed].on')) return; clearTimeout(ctT); if (e.detail > 1) return; const u = a.href; ctT = setTimeout(() => openUrl(u), S.ro ? 0 : 300); }, true);
const CTN = { tel: ['phone', '打電話給 ', '撥號'], mail: ['mail', '寫信給 ', '寫信'], line: ['message-circle', '用 LINE 聯絡 ', 'LINE'], url: ['external-link', '打開 ', '打開網址'] };
function openUrl(u) { const a = el('a', { href: u, ...(u.startsWith('http') ? { target: '_blank', rel: 'noopener' } : 0) }); document.body.append(a); a.click(); a.remove(); }
function contactItems(one) {
  if (!one || one.t === 'card') return []; const seen = new Set(); return contacts(plainOf(one)).filter(c => !seen.has(c.u) && seen.add(c.u)).slice(0, 5).map(c => ({ u: c.u, i: CTN[c.k][0], t: Tr(CTN[c.k][1]) + c.v.slice(0, 40), n: CTN[c.k][2], f: () => openUrl(c.u) }));
}

// ───────── 日期 → Google 日曆 ─────────
const WK = '日一二三四五六', DAY = 864e5, ymd = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const DATE = /(?<!\d)(?:(?<y>(?:19|20)\d{2}|1\d{2})\s*(?:[/.-]|年)\s*)?(?<m>1[0-2]|0?[1-9])\s*(?:(?<sep>[/.-])|月)\s*(?<d>3[01]|[12]\d|0?[1-9])\s*(?:日|號)?(?![\d%．.]|\s*[/-]\s*\d)|(?<rel>大後天|後天|明天|明日|今天|今日|今晚|明晚)|(?<nx>下下|下|這|本)?\s*(?:個)?(?:週|周|星期|禮拜)(?<w>[一二三四五六日天])/g;
const TIME = /^[\s,，、()（）週周星期禮拜一二三四五六日天MonTueWdhFriSatun.]*?(?<ap>上午|早上|中午|下午|傍晚|晚上|凌晨|am|pm)?\s*(?<h>[01]?\d|2[0-4])\s*(?:[:：](?<mi>[0-5]\d)|[點时時](?:(?<mi2>[0-5]?\d)分?|(?<half>半))?)\s*(?<ap2>am|pm)?(?:\s*(?:-|–|~|～|到|至)\s*(?<bp>上午|中午|下午|晚上)?\s*(?<H>[01]?\d|2[0-4])\s*(?:[:：](?<MI>[0-5]\d)|[點时時](?:(?<MI2>[0-5]?\d)分?|(?<HF>半))?)?\s*(?<bp2>am|pm)?)?/i;
const hr24 = (h, ap) => { h = +h; if (/下午|傍晚|晚上|pm/i.test(ap || '') && h < 12) return h + 12; if (/中午/.test(ap || '') && h < 11) return h + 12; if (/凌晨|上午|早上|am/i.test(ap || '') && h === 12) return 0; return h; };
/** 認出文字裡的日期和時間。「明天」這種說法，從寫下這句話的那天算起 */
function datesIn(txt, base = Date.now()) {
  const out = [], B = new Date(base); B.setHours(0, 0, 0, 0); if (!/\d|[週周]|星期|禮拜|[今明後]/.test(txt)) return out;
  for (const line of txt.split('\n')) for (const m of line.matchAll(DATE)) {
    const g = m.groups; let d, at = m.index, end = at + m[0].length; const tail = line.slice(end), head = line.slice(0, at);
    if (g.m) { const bare = g.sep && !g.y; if (bare && (g.sep !== '/' || /^\s*(?:杯|匙|斤|個|份|小|頁|張|組|倍|公|米|吋|人|題|分|星)/.test(tail) || /(?:[\d/.:第]|比例|分之|佔)\s*$/.test(head))) continue; let y = g.y ? +g.y : B.getFullYear(); if (g.y && y < 1000) y += 1911; d = new Date(y, g.m - 1, +g.d); if (d.getDate() !== +g.d) continue; if (!g.y && B - d > 60 * DAY) d.setFullYear(y + 1); }
    else if (g.rel) d = new Date(+B + ({ 大後天: 3, 後天: 2, 明天: 1, 明日: 1, 明晚: 1 }[g.rel] || 0) * DAY);
    else { if (/[每各]\s*$/.test(head)) continue; const w = '日一二三四五六'.indexOf(g.w === '天' ? '日' : g.w), t = B.getDay(), mon = new Date(+B - ((t + 6) % 7) * DAY), k = (w + 6) % 7; d = new Date(+mon + (k + (g.nx === '下' ? 7 : g.nx === '下下' ? 14 : 0)) * DAY); if (!g.nx && d < B) d = new Date(+d + 7 * DAY); }
    const t = tail.match(TIME) || null; let s = null, e = null; if (t && (t.groups.ap || t.groups.ap2 || t.groups.mi || /[點时時]/.test(t[0]))) { const a = t.groups, ap = a.ap || a.ap2 || (/晚$/.test(g.rel || '') ? '晚上' : ''), h = hr24(a.h, ap), mi = +(a.mi || a.mi2 || (a.half ? 30 : 0)); s = new Date(d); s.setHours(h, mi); if (a.H && (a.bp || a.bp2 || /[點時时:：]/.test(t[0].split(/-|–|~|～|到|至/)[1] || ''))) { let H = hr24(a.H, a.bp || a.bp2 || ap); if (H < h && H < 12) H += 12; e = new Date(d); e.setHours(H, +(a.MI || a.MI2 || (a.HF ? 30 : 0))); if (e <= s) e = null; } end += t[0].length; }
    out.push({ d, s, e: e || (s && new Date(+s + 36e5)), line, x: line.slice(at, end) });
  } return out;
}
const dateLab = o => { const d = o.d, p = n => String(n).padStart(2, '0'); return `${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '/' : ''}${d.getMonth() + 1}/${d.getDate()}（${WK[d.getDay()]}）${o.s ? ` ${p(o.s.getHours())}:${p(o.s.getMinutes())}` : ''}`; };
function calUrl(o, it) {
  const t = d => `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`, all = plainOf(it), ti = o.line.replace(o.x, ' ').replace(/^[\s\-•*·:：,，、[\]x]+|[\s:：,，、]+$/g, '').replace(/\s{2,}/g, ' ') || (it.ti || '').trim() || all.split('\n').map(l => l.trim()).find(l => l && l !== o.line.trim()) || Tr('行程');
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: ti.slice(0, 120), dates: o.s ? `${t(o.s)}/${t(o.e)}` : `${ymd(o.d)}/${ymd(new Date(+o.d + DAY + 36e5))}`, details: all.slice(0, 800), ctz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei' });
}
function dateItems(one) {
  if (!one || !['note', 'text', 'shape', 'mind', 'todo', 'doc', 'table', 'kanban', 'section'].includes(one.t)) return []; const tx = one.t === 'todo' || one.t === 'kanban' ? plainOf(one, 1) : plainOf(one), seen = new Set();
  return datesIn(tx, one.eu || one.u).filter(o => { const k = +(o.s || o.d) + o.line; return !seen.has(k) && seen.add(k); }).slice(0, 6).map(o => ({ i: 'calendar-plus', t: '加進 Google 日曆', s: dateLab(o) + '　' + o.line.replace(o.x, ' ').trim().slice(0, 24), n: `${o.d.getMonth() + 1}/${o.d.getDate()} 加進日曆`, u: calUrl(o, one), f: () => openUrl(calUrl(o, one)) }));
}

// ───────── 自訂顏色：常用的品牌色會記住，跟著帳號同步 ─────────
const Brand = { l: LS.get('brand', []), save(l) { this.l = l.slice(0, 10); LS.set('brand', this.l); Sync.db?.doc('meta/brand').set({ u: Date.now(), l: this.l }).catch(() => { }); }, sync() { Sync.db.doc('meta/brand').onSnapshot(s => { const l = s.exists && s.data().l; if (Array.isArray(l)) { this.l = l.filter(hxOk).slice(0, 10); LS.set('brand', this.l); } }, () => { }); } };
const brands = () => Brand.l.filter(hxOk).slice(0, 8);
function nearC(h) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (M < 70) return 'black'; if (d < 26) return M > 235 ? 'white' : M < 100 ? 'black' : 'gray';
  const H = ((M === r ? (g - b) / d : M === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360; return [[16, 'red'], [40, 'orange'], [66, 'yellow'], [150, 'green'], [190, 'teal'], [245, 'blue'], [292, 'purple'], [340, 'pink'], [361, 'red']].find(x => H < x[0])[1];
}
const hexOf = s => { s = String(s).trim(); let m = s.match(/^#?([0-9a-f]{3})$/i); if (m) return '#' + [...m[1]].map(c => c + c).join('').toLowerCase(); m = s.match(/^#?([0-9a-f]{6})$/i); if (m) return '#' + m[1].toLowerCase(); m = s.match(/^(?:rgb\()?\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)?$/i); return m && m.slice(1).every(v => +v < 256) ? '#' + m.slice(1).map(v => (+v).toString(16).padStart(2, '0')).join('') : null; };
function hexDlg(cur, fn) {
  let v = hexOf(cur || '') || '#0b5fcc'; const pick = el('input', { type: 'color', class: 'hexp', id: 'hxp', value: v, 'aria-label': '調色盤', oninput() { v = pick.value; f.value = v; bad.hidden = true; } }), f = el('input', { class: 'fi', id: 'hxf', value: v, autocomplete: 'off', spellcheck: 'false', placeholder: '#1463b5', oninput() { const h = hexOf(f.value); bad.hidden = !!h || !f.value; if (h) pick.value = v = h; }, onkeydown(e) { if (e.key === 'Enter' && !e.isComposing) go(); } }), bad = el('p', { class: 'hint', hidden: true, style: 'color:var(--danger);margin:6px 0 0' }, '色碼是 # 加 6 個字，例如 #1463b5。也可以打 20,99,181。');
  const go = () => { const h = hexOf(f.value); if (!h) { bad.hidden = false; return f.focus(); } Brand.save([h, ...Brand.l.filter(x => x !== h)]); D.close(); fn(h); }, list = el('div', { class: 'row hexl' }), draw = () => list.replaceChildren(...Brand.l.map(h => el('span', { class: 'hexs' }, el('button', { class: 'sw', style: `background:${h}`, title: h, 'aria-label': '用 ' + h, onclick() { f.value = pick.value = v = h; } }), el('button', { class: 'hx', 'aria-label': '不要記住 ' + h, onclick() { Brand.save(Brand.l.filter(x => x !== h)); draw(); lb.hidden = !Brand.l.length; } }, icon('x'))))), lb = el('div', { class: 'lb', style: 'margin-top:16px', hidden: !Brand.l.length }, '常用色'); draw();
  const D = dialog({ title: '自己輸入色碼', body: [el('label', { class: 'lb', for: 'hxf' }, '色碼'), el('div', { style: 'display:flex;gap:10px' }, pick, f), bad, lb, list, el('p', { class: 'hint' }, '用過的顏色會記住，之後出現在色票後面。')], foot: [btn('取消', null, () => D.close()), btn('用這個顏色', 'check', go, 'pri')] }); f.focus(); f.select();
}

// ───────── 東西變高時，把下面的往下推 ─────────
const Grow = {
  ids: new Map(), was: new Map(), next: null,
  mark(id) { this.ids.set(id, Date.now()); },
  due(id) { const t = this.ids.get(id); if (!t) return false; this.ids.delete(id); return Date.now() - t < 4000; },
  /** 量到新的高度了：it 還是舊高度 */
  run(it, h) { if (h - it.h > 1) this.write(this.plan(it, { h }).filter(n => n.id !== it.id), it.id); },
  write(L, id) {
    if (!L.length) return; if (txn) return L.forEach(n => put(n)); if (Edit.id !== id) return amend(L);
    for (const n of L) { if (!this.was.has(n.id)) this.was.set(n.id, get(n.id)); n.u = Date.now(); raw(n.id, n); } persist(L.map(n => n.id)); // 還在打字：先搬，等打完一起算一步復原
  },
  /** 算出誰要讓開：只推真的會被蓋到的，原本的空隙最多留 24。領域不夠大就跟著長 */
  plan(it, to) {
    const out = new Map(), cur = i => out.get(i) || get(i), step = (o, size) => {
      const n = { ...cur(o.id), ...size }; out.set(o.id, n); if (structural) computeVis(); const P = o.p && get(o.p), kids = P ? secKids.get(o.p) || [] : [...S.items.values()].filter(i => !(i.p && get(i.p)) && i.t !== 'conn' && !hid.get(i.id)).map(i => i.id), top = rootOf(o.id)?.id;
      const B = blocks(kids.filter(i => i !== o.id && !get(i).lk)).filter(b => !b.set.has(o.id) && !(inTree(o) && b.set.has(top)));
      for (const [ax, sz, cx, cs] of [['y', 'h', 'x', 'w'], ['x', 'w', 'y', 'h']]) {
        if (!(n[sz] - o[sz] > 1)) continue; const q = [{ c: o[cx], s: o[cs], a: o[ax] + o[sz], z: o[ax] + n[sz] }];
        for (const { set, b } of B.filter(b => b.b).sort((a, c) => a.b[ax] - c.b[ax])) { let d = 0; for (const m of q) if (b[cx] < m.c + m.s && b[cx] + b[cs] > m.c && b[ax] >= m.a - 24) d = Math.max(d, m.z + Math.min(24, Math.max(0, b[ax] - m.a)) - b[ax]); if (d < 1) continue; for (const i of set) { const s = shifted(cur(i), ax === 'x' ? d : 0, ax === 'y' ? d : 0); out.set(i, s); } q.push({ c: b[cx], s: b[cs], a: b[ax] + b[sz], z: b[ax] + b[sz] + d }); }
        if (P?.t === 'section' && !P.col) { const need = Math.max(...q.map(m => m.z)) + 28 - P[ax], p = cur(P.id); if (need > p[sz] + 1) step(p, { [sz]: Math.ceil(need) }); }
      }
    }; step(it, to); return [...out.values()].filter(n => n !== get(n.id));
  },
  /** 領域裡放不下時：放在最下面，領域長高（太寬就跟著變寬） */
  room(sec, w, h) {
    const k = (secKids.get(sec.id) || []).filter(i => !hid.get(i) && get(i).t !== 'conn').map(i => itemBox(get(i))), u = k.length ? union(k) : null, x = sec.x + 28, y = Math.max(sec.y + 72, u ? u.y + u.h + 24 : 0), size = {}; if (y + h + 28 > sec.y + sec.h) size.h = Math.ceil(y + h + 28 - sec.y); if (w + 56 > sec.w) size.w = Math.ceil(w + 56);
    const L = size.h || size.w ? this.plan(get(sec.id), size) : []; if (txn) L.forEach(n => put(n)); else { this.next = L; this.at = Date.now(); } return { x, y };
  },
  take() { const L = this.next; this.next = null; if (Date.now() - this.at < 1500) L?.forEach(n => get(n.id) && put({ ...get(n.id), x: n.x, y: n.y, w: n.w, h: n.h, ...(n.t === 'conn' ? { a: n.a, b: n.b } : 0) })); },
  /** 打字中：文字換行變高，下面的馬上讓開 */
  live(id) { const it = get(id), e = els.get(id); if (!it || !e || !grows(it)) return; if (touched.size) now(); const o = get(id), h = e.offsetHeight; if (Math.abs(h - o.h) <= 1) return; this.run(o, h); raw(id, { ...get(id), h }); },
  end(n0) { if (!this.was.size) return; const L = undoS.length > n0 && undoS[undoS.length - 1], ids = [...this.was.keys()]; if (L) { for (const [id, b] of this.was) { const c = L.find(c => c[0] === id); if (c) { c[1] = b; c[2] = get(id); } else L.push([id, b, get(id)]); } } else { for (const [id, b] of this.was) if (get(id)) raw(id, { ...b, u: Date.now() }); persist(ids); } this.was.clear(); },
};

// ───────── 東西變成文字：複製、匯出 ─────────
/** 一個東西的純文字。noTi：不要標題（找日期時用） */
function plainOf(it, noTi) {
  if (!it) return ''; const j = l => l.filter(x => x != null && x !== '').join('\n'); switch (it.t) {
    case 'todo': return j([!noTi && it.ti, ...it.li.map(l => (noTi ? '' : l.d ? '[x] ' : '[ ] ') + l.t)]); case 'table': return it.rows.map(r => r.map(c => /[\t\n"]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join('\t')).join('\n'); case 'kanban': return j([!noTi && it.ti, ...it.cols.flatMap(c => [!noTi && c.ti + '：', ...c.cards.map(k => (noTi ? '' : '- ') + k.tx)].filter(Boolean))]);
    case 'doc': return j([it.ti, it.md]); case 'section': return it.ti || ''; case 'card': return j([it.name, it.url]); case 'image': return it.cap || (it.url ? j([it.name, it.url]) : ''); case 'cmt': return j((it.th || []).map(t => t.tx)); case 'stamp': return it.e || ''; case 'board': return S.boards.get(it.ref)?.name || ''; case 'ink': return ''; default: return it.tx || '';
  }
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tableHtml = it => `<table>${it.rows.map(r => `<tr>${r.map(c => `<td>${esc(c).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</table>`;
/** 照看的順序：一排一排，由上到下、由左到右 */
function reading(L) { const rows = []; for (const i of [...L].sort((a, b) => a.y - b.y || a.x - b.x)) { const r = rows.find(r => i.y < r.y + Math.min(r.h, i.h || 0) * .5); r ? r.l.push(i) : rows.push({ y: i.y, h: i.h || 1, l: [i] }); } return rows.flatMap(r => r.l.sort((a, b) => a.x - b.x)); }
function exportSet(sel) { const ids = pickIds(sel && S.sel.size) || new Set(S.items.keys()), L = [...ids].map(get).filter(Boolean), top = L.filter(i => i.t !== 'conn' && !ids.has(i.p) && !(i.mp && ids.has(i.mp))), kids = p => L.filter(i => i.p === p && i.t !== 'conn' && !(i.mp && ids.has(i.mp))); return { ids, L, top, kids, tree: p => (treeKids.get(p) || []).filter(i => ids.has(i)).map(get), conns: L.filter(i => i.t === 'conn' && i.a.i && i.b.i) }; }
function outlineOf(sel) {
  const X = exportSet(sel), out = [], add = (d, s) => { const [a, ...r] = String(s).split('\n'); out.push('  '.repeat(d) + '- ' + a, ...r.map(l => '  '.repeat(d + 1) + l)); };
  const group = (L, lv) => { for (const i of L) if (i.t !== 'section') one(i, 0, lv); for (const i of L) if (i.t === 'section') one(i, 0, lv); }; // 先列自己的東西，再列小領域，才不會看錯是誰的
  const one = (i, d, lv = 0) => { if (i.t === 'section') { out.push(...(out.length ? [''] : []), '#'.repeat(Math.min(6, lv + 1)) + ' ' + (i.ti || Tr('未命名領域'))); group(reading(X.kids(i.id)), lv + 1); return; }
    const s = { todo: i.ti || Tr('待辦清單'), kanban: i.ti || Tr('看板'), table: Tr('表格'), doc: i.ti || Tr('卡片'), image: Tr('圖片') + (i.cap || i.name ? Tr('：') + (i.cap || i.name) : ''), card: (i.name || '') + (i.url ? ' ' + i.url : ''), ink: null, cmt: Tr('留言') + Tr('：') + plainOf(i) }[i.t]; if (s === null) return; const tx = s ?? plainOf(i); if (tx || X.tree(i.id).length) add(d, tx || Tr('（空白）'));
    if (i.t === 'todo') for (const l of i.li) if (l.t) out.push('  '.repeat(d + 1) + `- [${l.d ? 'x' : ' '}] ${l.t}`); if (i.t === 'kanban') for (const c of i.cols) { add(d + 1, c.ti); for (const k of c.cards) add(d + 2, k.tx); } if (i.t === 'table') for (const r of i.rows) if (r.some(Boolean)) add(d + 1, r.join(' | ')); if (i.t === 'doc' && i.md) out.push(...i.md.split('\n').map(l => '  '.repeat(d + 1) + l)); for (const k of X.tree(i.id)) one(k, d + 1); };
  group(reading(X.top), 0); if (X.conns.length) { out.push('', '# ' + Tr('連線')); for (const c of X.conns) add(0, `${nameOf(get(c.a.i))} → ${nameOf(get(c.b.i))}${c.tx ? `（${c.tx}）` : ''}`); } return out.join('\n').trim() + '\n';
}
const XNAME = { note: '便利貼', text: '文字', shape: '圖形', mind: '樹狀圖', todo: '待辦', table: '表格', kanban: '看板', doc: '卡片', card: '連結', image: '圖片', board: '子白板', cmt: '留言', stamp: '圖章' };
const csvCell = v => { let s = String(v ?? ''); if (/^[=@]|^[+-](?![\d(])/.test(s)) s = "'" + s; /* 免得試算表把內容當成公式執行 */ return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function csvOf(sel) {
  const X = exportSet(sel), solo = X.L.length === 1 && X.L[0].t === 'table' && X.L[0]; if (solo) return solo.rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  const rows = [['領域', '種類', '內容', '上一層', '狀態', '網址', '顏色', '標籤', '票數'].map(Tr)], path = i => { const o = []; for (let p = i.p, n = 0; p && X.ids.has(p) && n++ < 9; p = get(p)?.p) o.unshift(get(p)?.ti || Tr('未命名領域')); return o.join(' › '); }, go = L => { for (const i of reading(L)) { if (i.t === 'section') { go(X.kids(i.id)); continue; } if (i.t === 'ink') continue; const base = (c, up = '', st = '') => rows.push([path(i), Tr(XNAME[i.t] || i.t), c, up, st, i.url || '', i.hx || Tr(CNAME[i.c] || ''), (i.tags || []).join(' '), i.v || '']);
    if (i.t === 'todo') i.li.forEach(l => l.t && base(l.t, i.ti || '', Tr(l.d ? '完成' : '未完成'))); else if (i.t === 'kanban') i.cols.forEach(c => c.cards.forEach(k => base(k.tx, i.ti || '', c.ti))); else if (i.t === 'table') i.rows.forEach(r => r.some(Boolean) && base(r.join(' | '))); else if (i.t === 'card') base(i.name || ''); else { const s = plainOf(i) || (i.t === 'image' ? i.name : ''); if (s) base(s, i.mp && X.ids.has(i.mp) ? nameOf(get(i.mp)) : ''); } go(X.tree(i.id)); } };
  go(X.top); return rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}
async function copyText(s, msg = '已複製') { try { await navigator.clipboard.writeText(s); } catch { const t = el('textarea', { style: 'position:fixed;opacity:0' }); t.value = s; (document.querySelector('dialog[open]') || document.body).append(t); t.select(); try { if (!document.execCommand('copy')) throw 0; } catch { t.remove(); return toast('瀏覽器不讓網頁複製，請自己選取後複製。'); } t.remove(); } toast(msg, null, 2200); return true; }
function outlineDlg(sel) {
  if (!S.items.size) return toast('白板還是空的，沒有東西可以匯出。'); let k = LS.get('outk', 'md'); const ta = el('textarea', { class: 'fi', id: 'outx', readonly: true, rows: 14, 'aria-label': '匯出的內容' }), seg = el('div', { class: 'seg2' }), txt = () => k === 'md' ? outlineOf(sel) : csvOf(sel);
  const draw = () => { LS.set('outk', k); ta.value = txt(); seg.replaceChildren(...[['md', '文字大綱', '樹狀圖保留縮排'], ['csv', 'CSV 表格', '一張一列，Excel 打得開']].map(([v, t, s]) => el('button', { type: 'button', 'aria-pressed': String(k === v), onclick() { k = v; draw(); } }, el('b', {}, t), el('small', {}, s)))); }; draw();
  const D = dialog({ title: sel && S.sel.size ? `匯出選起來的 ${S.sel.size} 個` : '匯出整塊白板的文字', wide: false, body: [seg, ta], foot: [btn('複製', 'copy', () => copyText(txt())), btn('存成檔案', 'download', () => { save(fname(k === 'md' ? 'txt' : 'csv'), new Blob([(k === 'csv' ? '\ufeff' : '') + txt()], { type: k === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' })); D.close(); }, 'pri')] });
}

// ───────── 貼上 Excel → 表格 ─────────
function parseTsv(s) { const rows = []; let r = [], c = '', q = false; for (let i = 0; i < s.length; i++) { const ch = s[i]; if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"' && !c) q = true; else if (ch === '\t') { r.push(c); c = ''; } else if (ch === '\n') { r.push(c); rows.push(r); r = []; c = ''; } else c += ch; } if (q) return null; r.push(c); rows.push(r); return rows; }
function gridOf(txt, html) {
  const s = txt.replace(/\n+$/, ''); if (!s.trim()) return null; const L = s.split('\n'); let rows = null;
  if (L.length > 1 && L.every(l => /^\s*\|.*\|\s*$/.test(l)) && /^\s*\|[\s|:-]+\|\s*$/.test(L[1])) rows = L.filter((_, i) => i !== 1).map(l => l.trim().slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/g, '\n')));
  else { if (!s.includes('\t')) return null; const tab = /<table[\s>]/i.test(html || ''); rows = (s.includes('"') && parseTsv(s)) || L.map(l => l.split('\t')); const n = rows[0].length; if (n < 2 || rows.some(r => r.length !== n) || !tab && (rows.length < 2 || rows.filter(r => !r[0]).length > rows.length * .3)) return null; }
  const n = Math.max(...rows.map(r => r.length)); return rows.map(r => Array.from({ length: n }, (_, i) => (r[i] ?? '').trim()));
}
function addTable(all, p) {
  const rows = all.slice(0, 200).map(r => r.slice(0, 40)), n = rows[0].length, wide = s => [...s].reduce((a, c) => a + (c > '\u2e7f' ? 15.5 : 8.2), 0), W = Math.max(...rows.slice(0, 60).map(r => Math.max(...r.map(c => Math.max(...c.split('\n').map(wide)))))), cw = clamp(W + 24, 90, n > 6 ? 170 : 240), w = Math.round(cw * n), h = rows.reduce((a, r) => a + Math.max(...r.map(c => c.split('\n').reduce((k, l) => k + Math.max(1, Math.ceil((wide(l) + 1) / (cw - 20))), 0))) * 21 + 15, 0), at = freeSpot(w, h, p);
  const it = addItem({ t: 'table', c: 'blue', rows, ...at, w, h }); if (w * S.cam.z > innerWidth - 40 || h * S.cam.z > innerHeight - 200) flyTo([it.id]); else reveal(it.id);
  toast(`已做成 ${rows.length} 列 ${n} 欄的表格` + (all.length > 200 || all[0].length > 40 ? `（只放前 200 列、40 欄，原本有 ${all.length} 列 ${all[0].length} 欄）` : ''), ['改成文字', () => { act(() => { const o = get(it.id); if (!o) return; del(o.id); put({ id: uid(), t: 'text', tx: plainOf(o), aw: false, fs: 17, x: o.x, y: o.y, w: 420, h: 40, z: o.z, p: o.p || null }); }); selDraw(); }], 6000);
}
/** 從網頁複製過來的連結常附著名稱，拿來當卡片名稱 */
function htmlNames(html, urls) {
  const out = {}; if (!html || !urls.length) return out; const k = u => { try { return decodeURI(u).replace(/^http:/, 'https:').replace(/\/+$/, ''); } catch { return u; } }, by = new Map(urls.map(u => [k(u), u]));
  for (const a of new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href]')) { const u = by.get(k(a.getAttribute('href') || '')), t = a.textContent.replace(/\s+/g, ' ').trim(); if (u && !out[u] && t.length > 1 && t.length <= 120 && !/^https?:|^www\.|^[\w.-]+\.\w{2,}(\/|$)/i.test(t)) out[u] = t; } return out;
}

// ───────── 文字變待辦、卡片完整顯示、寬高 ─────────
function toTodo(id) {
  const o = get(id), src = (o.tx || o.md || '').split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim()); if (!src.length) return toast('裡面還沒有文字。'); let ti = o.ti || ''; if (!ti && src.length > 1 && (/[：:]$/.test(src[0]) || /^#+\s/.test(src[0]))) ti = src.shift().replace(/^#+\s*|[：:]$/g, '');
  const li = src.map(l => { const m = l.match(/^\s*(?:[-*+•·‧●▪○□☐☑✅✔]+|\d{1,3}[.)、．]|[（(]\d{1,3}[)）]|#+)?\s*(?:\[( |x|X)\]\s*)?(.*)$/); return { t: (m[2] || l).trim(), d: /x/i.test(m[1] || '') || /^\s*[☑✅✔]/.test(l) }; });
  act(() => { const { tx, md, fs, aw, k, fill, full, al, b, f, ...r } = o; put({ ...r, t: 'todo', ti: ti || '待辦清單', li, w: clamp(o.w, 280, 460), h: 60 + li.length * 44, r: undefined }); }); select([id]); toast(`變成 ${li.length} 個勾選框`, ['復原', undo], 4000);
}
function docFull(id) { const o = get(id); act(() => upd(id, o.full ? { full: undefined, h: o.h0 || 200, h0: undefined } : { full: true, h0: o.h })); selDraw(); }
const sizable = it => !!it && !['conn', 'cmt', 'mind', 'kanban'].includes(it.t) && !(it.t === 'text' && it.aw !== false) && !(it.t === 'section' && it.col), fixH = it => !autoH(it);
function sizeDlg() {
  const L = selItems().filter(i => sizable(i) && !i.lk); if (!L.length) return toast('這種東西的大小會自動跟著內容，不能指定。'); const same = k => L.every(i => Math.round(i[k]) === Math.round(L[0][k])) ? Math.round(L[0][k]) : '', canH = L.some(fixH), pic = L.every(i => ['image', 'ink', 'stamp'].includes(i.t)), num = (id, k, oth) => el('input', { class: 'fi', id, type: 'number', min: 20, max: 20000, inputmode: 'numeric', value: same(k), disabled: k === 'h' && !canH, oninput(e) { if (keep.checked && L.length === 1 && +e.target.value > 0) { const o = $('#' + oth, D.d); o.value = Math.round(e.target.value * (k === 'w' ? L[0].h / L[0].w : L[0].w / L[0].h)); } }, onkeydown(e) { if (e.key === 'Enter') go(); } });
  const keep = el('input', { type: 'checkbox', checked: pic, id: 'szk' }), go = () => { const w = +$('#szw', D.d).value, h = +$('#szh', D.d).value; if (w && (w < 20 || w > 20000) || h && (h < 20 || h > 20000)) return toast('請填 20 到 20000 之間的數字。'); D.close(); act(() => { for (const i of L) { const n = { ...i, w: w || i.w, h: fixH(i) && h || i.h }; if (keep.checked && L.length > 1) n.h = fixH(i) ? i.h * n.w / i.w : i.h; put(n); if (i.t === 'image') carry(i, n, inksOn(i.id)); if (inTree(i) && !rootOf(i.id).free) { now(); layoutTree(rootOf(i.id).id); } } }); selDraw(); };
  const D = dialog({ title: L.length > 1 ? `${L.length} 個東西的大小` : '寬和高', body: [el('div', { class: 'wh' }, el('label', { for: 'szw' }, '寬'), num('szw', 'w', 'szh'), el('span', {}, '×'), el('label', { for: 'szh' }, '高'), num('szh', 'h', 'szw')), el('label', { class: 'tg', hidden: !canH }, keep, '寬高一起變，保持比例'), el('p', { class: 'hint' }, canH ? '單位是白板上的點：便利貼原本是 200 × 200。' : '高度會自動跟著內容，只能改寬度。')], foot: [btn('取消', null, () => D.close()), btn('套用', 'check', go, 'pri')] }); const f = $('#szw', D.d); f.focus(); f.select();
}
