// ───────── 照片：一次多張、拍照、日期、說明、裁切 ─────────
const fmtFull = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
/** 照片裡記的拍攝時間（EXIF）。沒有就回 undefined */
async function shotAt(f) {
  try {
    const v = new DataView(await f.slice(0, 131072).arrayBuffer()); if (v.getUint16(0) !== 0xFFD8) return; let p = 2; while (p < v.byteLength - 12 && !(v.getUint16(p) === 0xFFE1 && v.getUint32(p + 4) === 0x45786966)) { if (v.getUint8(p) !== 0xFF) return; p += 2 + v.getUint16(p + 2); } if (p >= v.byteLength - 12) return;
    const b = p + 10, le = v.getUint16(b) === 0x4949, u16 = o => v.getUint16(b + o, le), u32 = o => v.getUint32(b + o, le), find = (o, tag) => { for (let i = 0, n = u16(o); i < n; i++) if (u16(o + 2 + i * 12) === tag) return o + 2 + i * 12; }, ex = find(u32(4), 0x8769), e = ex && find(u32(ex + 8), 0x9003); if (!e) return;
    const s = String.fromCharCode(...new Uint8Array(v.buffer, b + u32(e + 8), 19)), m = s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/); return m && +m[1] > 1970 ? +new Date(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) : undefined;
  } catch { }
}
/** 好幾張照片：排成接近正方形的方格，每一排一樣寬 */
async function addPhotos(files, p, noUp) {
  const t = toast(`正在放 ${files.length} 張照片…`, null, 60000), R = []; try { for (const f of files) try { const r = await shrink(f, 1800), k = 'lb:' + uid(); await IDB.set('blobs', k, r.blob); R.push({ f, k, b: r.blob, q: clamp(r.w / r.h, .3, 4), r: r.w / r.h, dt: await shotAt(f) }); } catch { } } finally { t.remove(); }
  if (!R.length) { toast('這些照片讀不出來。'); return []; } const G = 16, cp = noUp?.cap ? 26 : 0, grid = n => { const W = n * 240 + (n - 1) * G, rows = []; for (let i = 0; i < R.length; i += n) rows.push(R.slice(i, i + n)); let H = -G; const hs = []; rows.forEach((r, i) => { let h = Math.min(320, (W - G * (r.length - 1)) / r.reduce((s, c) => s + c.r, 0)); if (r.length < n) h = Math.min(h, hs[0] || 240); hs[i] = h; H += h + G + cp; }); return { W, H, rows, hs, bad: Math.abs(Math.log(W / H)) }; };
  const { W, H, rows, hs } = R.map((_, i) => grid(i + 1)).reduce((a, b) => b.bad < a.bad - .01 ? b : a); rows.forEach((r, i) => { r.h = hs[i]; }); // 每排放幾張：選整塊最接近正方形的
  const at = freeSpot(W, H, p), ids = []; act(() => { Grow.take(); let y = at.y; for (const r of rows) { let x = at.x; for (const c of r) { const w = c.r * r.h, it = addItem({ t: 'image', img: c.k, name: c.f.name, x, y, w, h: r.h, sz: c.f.size, dt: c.dt, ...(noUp?.cap ? { cap: noUp.cap(c.dt || c.f.lastModified) } : 0) }, { keep: true }); ids.push(it.id); c.id = it.id; x += w + G; } y += r.h + G + cp; } });
  for (const c of R) { saveBlob(c.b).then(i => { if (!i.startsWith('lb:')) quiet(c.id, { img: i }); }); if (!noUp) upload(c.id, c.f); ocrSoon(c.id); } select(ids); flyTo(ids); return ids;
}
/** 拍一張放上來，下面自動寫拍攝日期。手機開相機，電腦用視訊鏡頭 */
async function takePhoto(p) {
  if (S.ro) return roSay(); const at = p || toWorld(innerWidth / 2, innerHeight / 2 - 30), put1 = l => l.length && addFiles(l, at, { cap: fmtFull }); if (isTouch || !navigator.mediaDevices?.getUserMedia) { const i = el('input', { type: 'file', accept: 'image/*', capture: 'environment', id: 'pickcam', hidden: true, onchange() { const l = [...i.files]; i.remove(); put1(l); } }); $('#pickcam')?.remove(); document.body.append(i); return i.click(); }
  const C = camView(), shot = btn('拍照', 'camera', async () => { const c = C.grab(); if (!c) return; const b = await canvasBlob(c, 'image/jpeg', .9); D.close(); put1([new File([b], Tr(`拍照 ${dayOf(Date.now())}.jpg`), { type: 'image/jpeg', lastModified: Date.now() })]); }, 'pri'), D = dialog({ title: '拍照放上來', body: C.node, foot: [btn('改選照片檔', 'image', () => { D.close(); pickImages(); }), shot], onclose: C.stop }); C.start().catch(() => { shot.disabled = true; });
}
function camView() {
  const v = el('video', { playsinline: true, muted: true, class: 'camv' }), msg = el('p', { class: 'hint' }, '正在打開鏡頭…'); let st = null, off = false; v.muted = true;
  return { node: el('div', { class: 'cam' }, v, msg), v, msg, stop() { off = true; st?.getTracks().forEach(t => t.stop()); }, grab() { if (!v.videoWidth) return null; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); return c; },
    async start() { try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (off) return st.getTracks().forEach(t => t.stop()); v.srcObject = st; await v.play(); msg.textContent = ''; } catch (e) { msg.textContent = Tr(e?.name === 'NotAllowedError' ? '沒有相機的使用權。請在瀏覽器網址列旁邊允許相機，或改選照片檔。' : '這台裝置打不開鏡頭，請改選照片檔。'); throw e; } } };
}
function addCap(id) { const it = get(id); if (it.cap == null) act(() => upd(id, { cap: '' })); now(); startEdit(id, 'cap', !!it.cap); }
const capDate = id => act(() => upd(id, { cap: [get(id).cap, fmtFull(get(id).dt)].filter(Boolean).join('\n') }));
/** 裁切、旋轉：原圖留著，隨時換得回來 */
async function cropDlg(id) {
  const it = get(id), u = await blobUrl(it.img); if (!u) return toast('這張圖還沒同步過來，等一下再試。'); const im = new Image(); im.src = u; try { await im.decode(); } catch { return toast('這張圖讀不出來。'); }
  let q = 0, R = { x: 0, y: 0, w: 1, h: 1 }, asp = 0; const cv = el('canvas'), bx = el('div', { class: 'crb' }, ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(k => el('i', { 'data-k': k }))), sh = el('i'), wrap = el('div', { class: 'crw' }, cv, el('div', { class: 'crs' }, sh), bx), turned = c => { const s = q % 2, w = im.naturalWidth, h = im.naturalHeight, k = c._k; c.width = Math.round((s ? h : w) * k); c.height = Math.round((s ? w : h) * k); const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(q * Math.PI / 2); g.drawImage(im, -w * k / 2, -h * k / 2, w * k, h * k); };
  const draw = () => { cv._k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)); turned(cv); lay(); }, lay = () => { sh.style.cssText = bx.style.cssText = `left:${R.x * 100}%;top:${R.y * 100}%;width:${R.w * 100}%;height:${R.h * 100}%`; }, fitA = () => { if (!asp) return; const A = cv.width / cv.height, a = asp / A; R = a > 1 ? { x: 0, y: .5 - .5 / a, w: 1, h: 1 / a } : { x: .5 - a / 2, y: 0, w: a, h: 1 }; };
  wrap.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); // 不然拉完馬上按「完成」，手機會當成滑動還沒停，那一下不算
  wrap.addEventListener('pointerdown', e => { e.preventDefault(); wrap.setPointerCapture(e.pointerId); const k = e.target.dataset?.k, b = cv.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, r = { ...R }, m = .04; if (!k && e.target !== bx) return;
    wrap.onpointermove = v => { const dx = (v.clientX - x0) / b.width, dy = (v.clientY - y0) / b.height; if (!k) { R = { ...r, x: clamp(r.x + dx, 0, 1 - r.w), y: clamp(r.y + dy, 0, 1 - r.h) }; return lay(); } let l = r.x, t = r.y, X = r.x + r.w, Y = r.y + r.h; if (k.includes('w')) l = clamp(l + dx, 0, X - m); if (k.includes('e')) X = clamp(X + dx, l + m, 1); if (k[0] === 'n') t = clamp(t + dy, 0, Y - m); if (k[0] === 's') Y = clamp(Y + dy, t + m, 1);
      if (asp) { const A = cv.width / cv.height / asp; if (k === 'n' || k === 's') { X = Math.min(1, l + (Y - t) / A); Y = k === 's' ? t + (X - l) * A : Y; t = k === 'n' ? Y - (X - l) * A : t; } else { let h = (X - l) * A; if (k[0] === 'n') { if (Y - h < 0) h = Y; t = Y - h; } else { if (t + h > 1) h = 1 - t; Y = t + h; } k.includes('w') ? l = X - h / A : X = l + h / A; } } R = { x: l, y: t, w: X - l, h: Y - t }; lay(); }; wrap.onpointerup = wrap.onpointercancel = () => { wrap.onpointermove = null; }; });
  const turn = d => { q = (q + d + 4) % 4; R = d > 0 ? { x: 1 - R.y - R.h, y: R.x, w: R.h, h: R.w } : { x: R.y, y: 1 - R.x - R.w, w: R.h, h: R.w }; draw(); fitA(); lay(); }, ra = el('div', { class: 'row' }), asps = () => ra.replaceChildren(...[['自由', 0], ['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9], ['3:4', .75]].map(([t, a]) => el('button', { class: 'chip', 'aria-pressed': String(asp === a), onclick() { asp = a; fitA(); lay(); asps(); } }, t))); asps(); draw();
  const D = dialog({ title: '裁切、旋轉', wide: true, body: [el('div', { class: 'crt' }, btn('向左轉', 'rotate-ccw', () => turn(-1), 'sm'), btn('向右轉', 'rotate-cw', () => turn(1), 'sm'), ra), wrap], foot: [it.io && btn('換回原圖', 'undo-2', () => { D.close(); uncrop(id); }), btn('取消', null, () => D.close()), btn('完成', 'check', done, 'pri')] });
  async function done() {
    if (!q && R.w > .995 && R.h > .995) return D.close(); const full = el('canvas'); full._k = 1; turned(full); const c = el('canvas'), sx = Math.round(R.x * full.width), sy = Math.round(R.y * full.height); c.width = Math.max(1, Math.round(R.w * full.width)); c.height = Math.max(1, Math.round(R.h * full.height)); c.getContext('2d').drawImage(full, sx, sy, c.width, c.height, 0, 0, c.width, c.height); D.close();
    const png = (await fetch(u).then(r => r.blob()).catch(() => null))?.type === 'image/png', o0 = get(id), ref = await saveBlob(await canvasBlob(c, png ? 'image/png' : 'image/jpeg', .9)), o = get(id); if (!o) return; const s = q % 2, FW = s ? o.h : o.w, FH = s ? o.w : o.h, w = FW * R.w, h = FH * R.h, C0 = center(box(o)), a = (o.r || 0) * Math.PI / 180, ox = (R.x + R.w / 2 - .5) * FW, oy = (R.y + R.h / 2 - .5) * FH, C1 = { x: C0.x + ox * Math.cos(a) - oy * Math.sin(a), y: C0.y + ox * Math.sin(a) + oy * Math.cos(a) };
    act(() => { put({ ...o, img: ref, w, h, x: C1.x - w / 2, y: C1.y - h / 2, io: o.io || o0.img, ib: o.ib || [o.w, o.h, w, q], ocr: undefined });
      if (q) for (const k of inksOn(id)) { const p = center(box(k)), dx = p.x - C0.x, dy = p.y - C0.y, b = q * Math.PI / 2; put({ ...k, x: C0.x + dx * Math.cos(b) - dy * Math.sin(b) - k.w / 2, y: C0.y + dx * Math.sin(b) + dy * Math.cos(b) - k.h / 2, r: ((k.r || 0) + q * 90) % 360 || undefined }); } }); selDraw(); toast('裁好了。原圖有留著，按「更多」可以換回來。', ['復原', undo], 5000);
  }
}
async function uncrop(id) { const it = get(id), u = await blobUrl(it.io); if (!u) return toast('原圖還沒同步過來，等一下再試。'); const im = new Image(); im.src = u; await im.decode().catch(() => { }); const k = it.ib?.[2] ? it.w / it.ib[2] : 1, w = it.ib ? it.ib[0] * k : it.w, h = im.naturalWidth ? w * im.naturalHeight / im.naturalWidth : it.h, c = center(box(it)); act(() => upd(id, { img: it.io, io: undefined, ib: undefined, ocr: undefined, w, h, x: c.x - w / 2, y: c.y - h / 2 })); selDraw(); }

// ───────── PDF 攤開成一頁一頁 ─────────
const pageText = async p => (await p.getTextContent()).items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('').normalize('NFKC').replace(/[ \t]+/g, ' ').trim();
async function pdfText(d, max) { let s = ''; for (let i = 1; i <= Math.min(d.numPages, max) && s.length < 30000; i++) s += await pageText(await d.getPage(i)) + '\n'; return s.trim().slice(0, 30000); }
const isPdf = it => it?.t === 'card' && (it.mm === 'application/pdf' || /\.pdf$/i.test(it.name || '')) && (it.kind === 'gfile' || it.kind === 'file');
async function pdfBytes(it) { const f = await IDB.get('blobs', 'up:' + it.id); if (f) return new Uint8Array(await f.arrayBuffer()); if (!it.ref) throw { code: 'nofile' }; return WEB ? WEB.driveBytes(it.ref) : bytesOf(await tool('Google Drive', 'download_file_content', { fileId: it.ref }, { cache: false })); }
async function pdfSpread(id) {
  const it = get(id); let b; if (WEB && !await IDB.get('blobs', 'up:' + id) && !await webDrive()) return; const t0 = toast('正在讀 PDF…', null, 60000);
  try { b = await pdfBytes(it); } catch (e) { console.warn('pdf', e); t0.remove(); return toast('讀不到這個 PDF 的檔案。它可能不是從這塊白板上傳的，Google 不讓白板讀。', ['選這個 PDF 檔', () => pickPdf(id)], 15000); } t0.remove(); await spread(id, b);
}
function pickPdf(id) { const i = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true, id: 'pickpdf', onchange: async () => { const f = i.files[0]; i.remove(); if (f) spread(id, new Uint8Array(await f.arrayBuffer())); } }); $('#pickpdf')?.remove(); document.body.append(i); i.click(); }
async function spread(id, b) {
  const it = get(id), MAX = 60; let d; try { d = await pdfOpen(b); } catch { return toast('這個 PDF 打不開，可能有設密碼。'); } const n = Math.min(d.numPages, MAX), bid = S.bid; if (n > 20 && !await confirmDlg(`攤開 ${n} 頁？`, `這個 PDF 有 ${d.numPages} 頁，會放上 ${n} 張圖，大約要等 ${Math.ceil(n / 3)} 秒。`, '攤開')) return;
  const t = toast('正在攤開…', null, 6e5), say = t.querySelector('span'), P = []; try { for (let i = 1; i <= n; i++) { say.textContent = Tr(`正在攤開第 ${i}／${n} 頁`); const c = await pdfPage(d, i, 1300), img = await saveBlob(await canvasBlob(c)); P.push({ img, r: c.height / c.width, tx: (await pageText(await d.getPage(i)).catch(() => '')).slice(0, 6000) }); } } catch (e) { console.warn('spread', e); } finally { t.remove(); }
  if (!P.length) return toast('這個 PDF 畫不出來。'); if (S.bid !== bid || !get(id)) return toast('換了白板，PDF 沒有放上去。'); const W = 520, G = 28, cols = n <= 12 ? n : 10, rows = Math.ceil(P.length / cols), RH = Math.max(...P.map(p => p.r)) * W, w = cols * W + (cols - 1) * G + 56, h = rows * RH + (rows - 1) * G + 104, o = get(id), out = o.p ? { x: o.x + w / 2, y: o.y + o.h + 40 + h / 2 } : { x: o.x + w / 2, y: o.y + o.h + 40 + h / 2 }; const at = freeSpot(w, h, out);
  const sid = act(() => { Grow.take(); const s = addItem({ t: 'section', ti: (o.name || 'PDF').replace(/\.pdf$/i, ''), c: 'gray', ...at, w, h }, { keep: true }); P.forEach((p, i) => put({ id: uid(), t: 'image', img: p.img, name: Tr(`第 ${i + 1} 頁`), p: s.id, x: at.x + 28 + (i % cols) * (W + G), y: at.y + 76 + Math.floor(i / cols) * (RH + G), w: W, h: W * p.r, z: maxZ() + 1, ...(p.tx ? { ocr: p.tx } : 0) })); return s.id; });
  select([sid]); flyTo([sid]); toast(`攤開了 ${P.length} 頁${d.numPages > MAX ? `（只放前 ${MAX} 頁）` : ''}。用螢光筆畫重點，筆跡會黏在那一頁。`, ['開始畫', () => { const k = secKids.get(sid)?.[0]; if (k) flyTo([k]); setTool('hl'); }], 9000);
}

// ───────── 圖片裡的字也搜得到 ─────────
const canOcr = it => it?.t === 'image' && !!it.img || it?.t === 'card' && !!it.thumb && !it.ocr && (/^image\//.test(it.mm || '') || isPdf(it)), cjk = '\\u3000-\\u303f\\u3400-\\u9fff\\uff00-\\uffef', tidyOcr = s => s.replace(new RegExp(`(?<=[${cjk}])[ \\t]+(?=[${cjk}])`, 'g'), '').split('\n').map(l => l.trim()).filter(l => /[\p{L}\p{N}]/u.test(l)).join('\n').trim();
let ocrW = null, ocrQ = [], ocrOn = false;
async function ocrWorker(say) {
  if (ocrW) return ocrW; const base = new URL('vendor/ocr/', document.baseURI).href; if (!window.Tesseract) await new Promise((r, j) => { const s = el('script', { src: 'vendor/ocr/tesseract.min.js' }); s.onload = r; s.onerror = () => { s.remove(); j(new Error('load')); }; document.head.append(s); });
  return ocrW = await Tesseract.createWorker(['chi_tra', 'eng'], 1, { workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base, workerBlobURL: false, cacheMethod: 'none', logger: m => say?.(m) });
}
async function ocrOne(id, say) {
  const it = get(id), u = it && await blobUrl(it.t === 'image' ? it.img : it.thumb); if (!u) return null; const im = new Image(); im.src = u; await im.decode(); const k = clamp(1800 / Math.max(im.naturalWidth, im.naturalHeight), .4, 2.5), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  if (!WEB) { const s = await cap('sample'); if (!s) throw { code: 'off' }; const r = await s('請把這張圖片裡看得到的文字原樣轉成文字（可能是繁體中文、英文或數字），保留換行，只輸出文字本身。完全沒有文字就輸出「無」。', { images: [await canvasBlob(c)] }), x = (r.text || '').trim(); return x === '無' ? '' : x; }
  const w = await ocrWorker(say), { data } = await w.recognize(c); return data.confidence < 30 ? '' : tidyOcr(data.text);
}
async function ocrRun(ids) {
  if (S.ro) return roSay(); if (!LS.get('ocrOk')) { if (!await confirmDlg('辨識圖片裡的字？', WEB ? '圖片不會傳出去，直接在這台裝置上辨識。第一次要下載大約 9 MB 的辨識程式，之後就不用再下載。印刷字比較準，手寫字常常認不出來。之後新放的圖片也會自動辨識。' : '會請 Claude 看圖片裡的字，用的是你自己的 Claude 額度。', '開始辨識')) return; LS.set('ocrOk', 1); }
  const t = toast('準備辨識…', null, 6e5), say = t.querySelector('span') || t; let n = 0, last = ''; try { for (const [i, id] of ids.entries()) { const pre = ids.length > 1 ? `第 ${i + 1}／${ids.length} 張：` : ''; say.textContent = Tr(pre + '辨識中…'); const x = await ocrOne(id, m => { const s = /recogn/.test(m.status) ? `辨識中 ${Math.round(m.progress * 100)}%` : `下載辨識程式 ${Math.round((m.progress || 0) * 100)}%`; if (s !== last) say.textContent = pre + (last = s); }); if (x != null && get(id)) { quiet(id, { ocr: x || ' ' }); if (x) n++; } } }
  catch (e) { console.warn('ocr', e); t.remove(); return toast(WEB ? '辨識程式載入失敗，請檢查網路後再試。' : aiWhy(e)); } t.remove(); if (!$('#side').hidden) sideBody(); if (ids.length === 1) { if (n) ocrShow(ids[0]); else toast('這張圖裡沒有認出文字。'); } else toast(`${ids.length} 張裡有 ${n} 張認出文字，現在用放大鏡就搜得到。`, null, 6000);
}
/** 同意過之後，新放的圖片在背景自動辨識（只有線上版，在自己的裝置上跑） */
function ocrSoon(id) { if (!WEB || !LS.get('ocrOk')) return; ocrQ.push(id); if (ocrOn) return; ocrOn = true; setTimeout(async () => { while (ocrQ.length) { const i = ocrQ.shift(); try { if (get(i) && get(i).ocr == null) { const x = await ocrOne(i); if (x != null && get(i)) quiet(i, { ocr: x || ' ' }); } } catch (e) { console.warn('ocr', e); break; } } ocrOn = false; ocrQ = []; }, 2500); }
function ocrShow(id) { const it = get(id), f = el('textarea', { class: 'fi', id: 'ocx', rows: 10 }); f.value = (it.ocr || '').trim(); const D = dialog({ title: '圖片裡的字', body: [el('label', { class: 'lb', for: 'ocx' }, '認錯的字可以直接改，搜尋會用改過的'), f], foot: [btn('重新辨識', 'refresh-cw', () => { D.close(); quiet(id, { ocr: undefined }); ocrRun([id]); }), btn('複製', 'copy', () => copyText(f.value)), btn('放成文字', 'type', () => { const tx = f.value.trim(); D.close(); if (tx) { const o = get(id), it = act(() => addItem({ t: 'text', tx, aw: false, fs: 17, w: 360, h: 40, x: o.x + o.w + 24, y: o.y })); reveal(it.id); } }, 'pri')], onclose() { const v = f.value.trim(); if (get(id) && v !== (get(id).ocr || '').trim() && f.isConnected !== null && v) quiet(id, { ocr: v }); } }); }
/** 搜尋時提醒：還有圖片沒辨識過 */
function ocrHint() { if (S.ro) return null; const L = [...S.items.values()].filter(i => canOcr(i) && i.ocr == null); return L.length ? el('div', { class: 'ocrh' }, el('p', { class: 'hint' }, `這塊白板有 ${L.length} 張圖片還沒辨識，裡面的字搜不到。`), btn('辨識圖片裡的字', 'scan-text', () => ocrRun(L.slice(0, 60).map(i => i.id)), 'sm')) : null; }

// ───────── 掃 QR Code、條碼 ─────────
let zxP = null; const zxLib = () => zxP ||= new Promise((r, j) => { const s = el('script', { src: 'vendor/zxing.min.js' }); s.onload = () => r(window.ZXing); s.onerror = () => { zxP = null; j(new Error('zxing')); }; document.head.append(s); });
let bdP = null; const barDet = () => bdP ||= (async () => { try { if (!('BarcodeDetector' in window)) return null; const f = await BarcodeDetector.getSupportedFormats(); return f.includes('qr_code') ? new BarcodeDetector({ formats: f }) : null; } catch { return null; } })();
async function scanCanvas(c) {
  const d = await barDet(); if (d) { const r = await d.detect(c).catch(() => []); if (r.length) return r[0].rawValue; } const Z = await zxLib(), h = new Map([[Z.DecodeHintType.TRY_HARDER, true]]), g = c.getContext('2d', { willReadFrequently: true }), I = g.getImageData(0, 0, c.width, c.height), n = c.width * c.height, L = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) L[i] = (I.data[i * 4] * 77 + I.data[i * 4 + 1] * 151 + I.data[i * 4 + 2] * 28) >> 8;
  for (const B of [Z.HybridBinarizer, Z.GlobalHistogramBinarizer]) try { const r = new Z.MultiFormatReader(); r.setHints(h); return r.decode(new Z.BinaryBitmap(new B(new Z.RGBLuminanceSource(L, c.width, c.height)))).getText(); } catch { } return null;
}
function scanDlg(p) {
  if (S.ro) return roSay(); const at = p || toWorld(innerWidth / 2, innerHeight / 2 - 40), C = camView(); let on = true; const hit = v => { on = false; navigator.vibrate?.(40); D.close(); const s = v.trim(); if (urlsOf(s).length) addText(s, at); else { const q = freeSpot(260, 60, at), it = addItem({ t: 'text', tx: s.slice(0, 4000), w: 260, h: 40, ...q }); select([it.id]); reveal(it.id); } toast('掃到了：' + s.slice(0, 60), ['再掃一個', () => scanDlg()], 8000); };
  const pick = el('input', { type: 'file', accept: 'image/*', hidden: true, id: 'pickqr', onchange: async () => { const f = pick.files[0]; pick.value = ''; if (!f) return; C.msg.textContent = Tr('辨識中…'); try { const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = b.width * k; c.height = b.height * k; c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); const v = await scanCanvas(c); if (v) return hit(v); C.msg.textContent = Tr('這張圖裡沒有看到 QR Code 或條碼，請裁近一點再試。'); } catch { C.msg.textContent = Tr('讀不到這張圖，換一張試試。'); } } });
  const D = dialog({ title: '掃 QR Code 或條碼', body: [C.node, pick], foot: [btn('從圖片掃', 'image', () => pick.click())], onclose() { on = false; C.stop(); } });
  const loop = async () => { if (!on) return; try { const v = C.v.videoWidth && await scanCanvas(shrinkTo(C.grab(), 1100)); if (v && on) return hit(v); } catch (e) { console.warn('scan', e); } if (on) setTimeout(loop, 180); }; (navigator.mediaDevices?.getUserMedia ? C.start() : Promise.reject()).then(() => { C.msg.textContent = Tr('把 QR Code 或條碼對準畫面中間'); loop(); }, () => { if (!navigator.mediaDevices?.getUserMedia) C.msg.textContent = Tr('這裡不能開鏡頭，請按「從圖片掃」。'); });
}
const shrinkTo = (c, m) => { const k = Math.min(1, m / Math.max(c.width, c.height)); if (k === 1) return c; const d = document.createElement('canvas'); d.width = c.width * k; d.height = c.height * k; d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); return d; };

// ───────── 沒登入也先留住檔案，登入後自動補傳 ─────────
let waitAt = 0;
function upWait(id) { quiet(id, { st: get(id)?.t === 'card' ? 'wait' : undefined, err: undefined, wt: 1 }); if (Date.now() - waitAt < 6e4) return; waitAt = Date.now(); const out = !WEB.user; toast(out ? '檔案先存在這台裝置，登入後會自動上傳到雲端硬碟。' : '檔案先存在這台裝置。雲端硬碟要重新連線，連上後自動上傳。', [out ? '登入 Google' : '重新連線', async () => { if (await webDrive()) upResume(); }], 9000); }
async function upResume() { if (!WEB?.hasDrive() || S.ro) return; const L = [...S.items.values()].filter(i => (i.wt || i.st === 'wait') && !upLive.has(i.id)); let n = 0; for (const i of L) { const f = await IDB.get('blobs', 'up:' + i.id); if (f && WEB.hasDrive()) { quiet(i.id, { wt: undefined }); upload(i.id, f); n++; } } if (n) toast(`開始補傳 ${n} 個檔案…`, null, 3000); }
if (WEB) setInterval(() => { if (!document.hidden) upResume(); }, 15000);

// ───────── 網頁的真正標題 ─────────
//   1. 從網頁複製時附著的名稱（htmlNames） 2. 自己的轉接站（webCover） 3. 免費的標題服務 Microlink，第一次先問
const titling = new Set();
/** 同意之後，這塊白板上名稱還只是網址的卡片也一起補 */
const titleAll = () => webTitles([...S.items.values()].filter(i => i.t === 'card' && i.kind !== 'canva' && !i.nm && !i.cq).map(i => i.id));
async function webTitles(ids) {
  if (S.ro || !WEB) return; const L = ids.map(get).filter(i => i?.t === 'card' && ['web', 'yt', 'gmap'].includes(i.kind) && !i.nm && !i.tq && !titling.has(i.id) && safeUrl(i.url) && !(i.kind !== 'yt' && WEB.relay.on())); if (!L.length) return; const ok = LS.get('titleOk');
  if (ok == null) { if (webTitles.ask) return; webTitles.ask = 1; setTimeout(() => toast('要自動抓網頁的真正標題嗎？會把這些網址傳給免費的 Microlink 服務。', [['好，以後都自動', () => { LS.set('titleOk', 1); titleAll(); }], ['不要', () => LS.set('titleOk', 0)]], 20000), 600); return; } if (!ok) return;
  for (const i of L.slice(0, 20)) { titling.add(i.id); try { const m = await WEB.meta(i.url), o = get(i.id); if (o && !o.nm && m) { quiet(i.id, { tq: 1, ...(o.kind === 'gmap' ? Maps.title(o, m.title) : { ...(m.title ? { name: m.title.slice(0, 80) } : 0), ...(m.text && !o.ds ? { ds: m.text.slice(0, 240) } : 0) }) }); Preview.redraw(i.id); } } catch (e) { console.warn('title', e); if (e?.code === 'limit') { toast('今天免費抓標題的次數用完了，明天會再試。也可以自己改名稱。', null, 6000); break; } } finally { titling.delete(i.id); } }
}

// ───────── 螢幕保持亮著 ─────────
const Awake = { l: null, busy: false, get want() { return !document.hidden && !!(S.present || S.ro || LS.get('awake') || document.querySelector('dialog.wide[open]')); },
  async sync() { if (this.busy || !navigator.wakeLock) return; this.busy = true; try { if (this.want && !this.l) { const l = await navigator.wakeLock.request('screen'); l.addEventListener('release', () => { if (this.l === l) this.l = null; }); this.l = l; } else if (!this.want && this.l) { const l = this.l; this.l = null; await l.release(); } } catch { } this.busy = false; if (this.want !== !!this.l && !this.again) { this.again = setTimeout(() => { this.again = 0; if (this.want !== !!this.l) this.sync(); }, 1500); } } };
document.addEventListener('visibilitychange', () => Awake.sync());
const awakeItem = () => navigator.wakeLock && { i: 'sun', t: '螢幕保持亮著', s: '簡報、放大看的時候本來就會亮著', on: !!LS.get('awake'), f: () => { LS.set('awake', LS.get('awake') ? null : 1); Awake.sync(); toast(LS.get('awake') ? '這塊白板開著時，螢幕不會自己關掉。' : '螢幕會照原本的設定自動關。', null, 3000); } };
