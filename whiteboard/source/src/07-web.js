// ───────── 線上版專用：登入、同步、設定、更新、嵌入預覽 ─────────
WEB.putBlob = (k, b) => IDB.set('blobs', k, b);
const REPO = 'https://github.com/kamaJe122/kamaje122.github.io/tree/main/whiteboard';
const WEBWHY = {
  off: '先登入 Google，才能存到你的雲端硬碟。', signin: '先登入 Google，才能存到你的雲端硬碟。', drive_auth: '雲端硬碟的連線過期了，按一下重新連線。',
  drive_off: '這個 App 的雲端硬碟功能還沒開通（Google Cloud 要啟用 Drive API）。', web_off: '這個功能要在 Claude 版的白板使用。',
};
const AUTHWHY = {
  'auth/unauthorized-domain': '登入還沒開通：要先把這個網址加進 Firebase 的授權網域。', 'auth/popup-blocked': '登入視窗沒有打開，請再按一次。還是不行的話，請在瀏覽器允許這個網站彈出視窗。', 'auth/network-request-failed': '和 Google 的連線一直中斷，還沒登入成功。請換個訊號好的地方或改用 Wi-Fi，再試一次。',
  'auth/missing-or-invalid-nonce': '這次登入過期了，請再按一次。', 'auth/invalid-credential': '這次登入過期了，請再按一次。', 'auth/timeout': '等 Google 回應等太久了，請再按一次。',
  'auth/operation-not-allowed': 'Firebase 還沒開啟 Google 登入。', 'auth/user-mismatch': '請選目前登入的同一個 Google 帳號。', 'auth/web-storage-unsupported': '這個瀏覽器不允許儲存登入狀態，請關掉無痕模式或換 Chrome。',
};
let webNote = null; const webWait = m => { webNote?.remove(); webNote = toast(m, null, 30000); };
async function webTry(fn) {
  try { await fn(); return true; } catch (e) {
    const c = e?.code, again = l => [l, () => webTry(fn)];
    if (c === 'km/tap-again') toast('準備好了，按這裡打開 Google 登入。', again('打開登入'), 20000);
    else if (c === 'auth/popup-closed-by-user') toast('登入視窗關掉了，還沒登入。', again('再登入一次'), 9000);
    else if (c !== 'auth/cancelled-popup-request') toast((AUTHWHY[c] || `登入沒有成功（${c || e?.message || '不明原因'}）。`) + (c === 'auth/network-request-failed' && WEB.net.last ? `（代號 ${WEB.net.last}）` : /credential|nonce/.test(c) ? `（代號 ${c.slice(5)}）` : ''), again('再登入一次'), 15000);
    return false;
  } finally { webNote?.remove(); webNote = null; }
}
WEB.net.onRetry = () => webWait('訊號不穩，正在重新連線 Google，請稍等…'); WEB.net.onWait = () => webWait('正在準備 Google 登入，請稍等…');
const webSignIn = () => webTry(WEB.signIn);
const webFix = e => ({ off: '登入 Google', signin: '登入 Google', drive_auth: '重新連線' })[e?.code] || '再試一次';
/** 上傳前確認雲端硬碟連線還有效；沒有就開 Google 視窗（一定是從按鈕點進來的） */
async function webDrive() { return WEB.hasDrive() || (await webTry(WEB.linkDrive) && WEB.hasDrive()); }
let toldErr = 0;
function webSyncErr(e) { if (e?.code !== 'permission-denied' || toldErr++) return; S.loaded = true; hello(); toast('雲端同步還沒開通：Firestore 規則還沒加上白板。內容先存在這台裝置，開通後會自動補傳。', null, 12000); }
function webSyncPill(s, m) {
  if (S.share) return s.replaceChildren();
  const out = !WEB.user; document.body.classList.toggle('guest', out); s.replaceChildren(out ? el('button', { class: 'btn sm pri lgn', 'aria-label': '登入 Google', title: '登入 Google', onclick: webSignIn }, icon('users'), el('span', {}, '登入')) : el('button', { class: 'ib', style: 'width:auto;padding:0 10px;display:flex;gap:6px;align-items:center', title: m[1] + '，點這裡看帳號與設定', onclick: () => webSettings() }, icon(m[0]), el('span', { class: 'dsk' }, m[1]), el('span', { class: 'sr mob' }, m[1])));
}

/** 登入前畫的東西，第一次登入時搬進帳號裡 */
async function webAdopt() {
  if (WEB.ns === 'guest') return; await adoptFrom('guest'); if (WEB.old) try { await adoptFrom(WEB.old); WEB.oldDone(); } catch (e) { console.warn('adopt', e); /* 沒網路就留著，下次開啟再搬 */ }
}
async function adoptFrom(src) {
  const isOld = src !== 'guest', G = mkIDB('km-whiteboard-' + src); let bs = await G.range('boards', ''), its = await G.range('items', 'boards/'); if (!its.length) return;
  const skip = new Set(); if (isOld) { await WEB.ready; const has = new Set(its.map(([k]) => k.split('/')[1])); bs = bs.filter(([k]) => has.has(k)); /* 沒在這台打開過的白板，留給有完整內容的那台搬 */ for (const [k] of bs) if (await WEB.hasBoard(k === 'main' ? 'main-' + src.slice(0, 6) : k)) skip.add(k); bs = bs.filter(([k]) => !skip.has(k)); its = its.filter(([k]) => !skip.has(k.split('/')[1])); } // 另一台裝置已經搬過的白板就不再搬，免得蓋掉新的內容
  const mine = new Set((await IDB.range('boards', '')).map(([k]) => k)), ref = {}, A = await cap('assets'), blobs = new Map(await G.range('blobs', ''));
  for (const [k, b] of blobs) { if (k.startsWith('up:')) { await IDB.set('blobs', k, b); continue; } if (!/^(lb|fb):/.test(k)) continue; try { ref[k] = A ? (await A.upload(b)).id : k; } catch { ref[k] = k; } if (ref[k] === k) await IDB.set('blobs', k, b); }
  const nid = isOld ? 'main-' + src.slice(0, 6) : uid(), mb = b => b === 'main' ? nid : b, mk = k => k.replace(/^boards\/main\//, `boards/${nid}/`); // 訪客的預設白板換成新編號，才不會跟帳號裡的白板疊在一起
  const wi = [], wd = []; for (const [k, v] of its) { const o = { ...v }; for (const f of ['img', 'thumb']) if (ref[o[f]]) o[f] = ref[o[f]]; if (o.t === 'board') o.ref = mb(o.ref); wi.push([mk(k), o]); wd.push([mk(k), 1]); }
  for (const [k, b] of bs) { if (k !== 'main' && mine.has(k)) continue; const { tmp, ...r } = b; r.id = mb(k); r.parent = mb(r.parent); await IDB.set('boards', r.id, r); wd.push([boardKey(r.id), 1]); }
  await IDB.many('items', wi); await IDB.many('dirty', wd); if (!skip.size) await G.clear(); const l = (() => { try { return localStorage.getItem(`lywb.${src}.last`); } catch { return null; } })(); if (l) LS.set('last', mb(JSON.parse(l))); if (its.length) setTimeout(() => toast(isOld ? `已把原本的 ${its.length} 個物件搬過來。` : `已把登入前的 ${its.length} 個物件放進你的帳號。`), 1200);
}
/** 一般網頁、公開的 Canva：請轉接站抓網頁自己準備的封面圖和標題。每張卡片只自動抓一次 */
const covering = new Set();
async function webCover(id) {
  const it = get(id); if (!it || it.thumb || it.cov || it.cq || it.shot || covering.has(id) || !['web', 'canva', 'gmap'].includes(it.kind) || !WEB.relay.on() || !/^https:\/\//.test(it.url || '')) return; if (it.kind === 'canva' && !WEB.frameUrl(it)) return; covering.add(id);
  try { const c = (await WEB.relay.cover(it.url)).cover; if (!get(id)) return; const img = c?.img && /^data:image\/[\w+.-]+;base64,/.test(c.img) ? await saveBlob((await shrink(new Blob([b64bytes(c.img.split(',')[1])], { type: c.img.slice(5, c.img.indexOf(';')) }), 900)).blob) : null, now = get(id); if (!now) return; const place = now.kind === 'gmap' ? Maps.title(now, c?.title) : {}; quiet(id, { cq: 1, ...(img && !now.thumb && { thumb: img }), ...place, ...(c?.title && !now.nm && now.kind === 'web' && { name: c.title.slice(0, 80) }), ...(c?.text && !img && !now.ds && now.kind === 'web' && { ds: c.text.slice(0, 240) }) }); Preview.redraw(id); }
  catch (e) { WEB.relay.failed(e); } finally { covering.delete(id); }
}
/** 有好幾張卡片沒有預覽時，把「匯入預覽包」直接放在畫面上 */
function webMiss() {
  const L = [...S.items.values()].filter(i => i.t === 'card' && !i.thumb && !i.snap && ['canva', 'claude', 'notion', 'ndb', 'npg', 'gfolder'].includes(i.kind) && !Preview.data(i.id) && !(NOTION.has(i.kind) && WEB.relay.on())), pk = !!LS.get('packed') || [...S.items.values()].some(i => i.pk), k = S.bid + ':' + L.length, m = $('#miss'), show = L.length > (pk ? 0 : 2) && S.loaded && !S.present && LS.get('missNo') !== k; if (!show) return m?.remove(); if (m?.dataset.k === k) return;
  const x = el('button', { class: 'ib', 'aria-label': '先不要', onclick: () => { LS.set('missNo', k); n.remove(); } }, icon('x')), n = el('div', { id: 'miss', class: 'pn', 'data-k': k }); m ? m.replaceWith(n) : document.body.append(n);
  if (!pk) return n.append(icon('image'), el('span', {}, `${L.length} 張卡片沒有預覽`), btn('匯入預覽包', 'upload', importJson, 'pri sm'), x);
  // 匯入過預覽包之後，剩下的是新加的卡片：一張一張選截圖就好
  let i = 0; const go = () => { flyTo([L[i].id]); select([L[i].id]); }, draw = () => n.replaceChildren(el('button', { class: 'nm', title: nameOf(L[i]), onclick: go }, `「${nameOf(L[i])}」還沒有圖`), btn('放封面圖', 'image', () => { const id = L[i].id; go(); pickCover(id); }, 'pri sm'), L.length > 1 ? tb(`下一張（共 ${L.length} 張）`, 'chevron-right', () => { i = (i + 1) % L.length; draw(); go(); }) : '', x); draw();
}
function webReady() {
  setInterval(() => { if (document.hidden) return; webMiss(); Maps.adopt(); }, 3000);
  WEB.ready.then(() => { setSync(); hello(); }); const u = [...new Set((WEB.shared.match(URLRE) || []))]; if (u.length) setTimeout(() => addLinks(u, toWorld(innerWidth / 2, innerHeight / 2 - 40), u.length === 1 && classify(u[0]).kind === 'gmap' ? { note: WEB.shared.replaceAll(u[0], '\n').split('\n').map(s => s.trim()).filter(Boolean)[0] } : {}), 600);
  setTimeout(() => webUpdate(false), 4000); setInterval(() => webUpdate(false), 18e5); document.addEventListener('visibilitychange', () => { if (!document.hidden) webUpdate(false); });
}
function webHello(h, b) {
  const draw = () => h.replaceChildren(el('h1', {}, '把散在各處的東西，放到同一張地圖上'), el('p', {}, WEB.user ? '貼上網址、把檔案拖進來，或從下面開始。' : WEB.old ? '白板換到新的登入系統，請再登入一次，原本的內容會自動搬過來。' : '可以直接開始用；登入 Google 之後，換手機、換電腦都會看到同一塊白板。'), el('div', { class: 'row' }, !WEB.user && b('users', '用 Google 登入', 'blue', webSignIn), b('link', '貼上網址變成卡片', 'purple', () => linkDlg()), WEB.user && b('upload', '上傳檔案到雲端硬碟', 'green', () => pickFiles()), b('map', '圈出一塊領域', 'orange', () => setTool('section')), b('files', '匯入備份檔', 'teal', importJson)));
  draw(); WEB.ready.then(draw); h.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.stopPropagation(); });
}
function webMenu(at) {
  if (S.share) return menu([{ i: 'scan', t: '看全部', f: () => fitAll() }, { i: 'presentation', t: '用領域做簡報', f: () => startPresent() }, awakeItem(), { i: 'sun-moon', t: '外觀與文字大小', f: openLook }, { i: 'download', t: '存成圖片或 PDF', f: exportMenu }, '-', { i: 'layers', t: '打開我自己的白板', f: () => location.assign(location.pathname) }], at);
  menu([!WEB.user && { i: 'users', t: '用 Google 登入', s: '換裝置也看得到同一塊白板', f: webSignIn }, WEB.canInstall && { i: 'monitor-down', t: '安裝成 App', s: '桌面會多一個圖示', f: () => WEB.install() }, { i: 'monitor-down', t: '電腦和手機怎麼打開', f: openInstall }, ...menuCore(), '-', { i: 'list-checks', t: '設定', s: '帳號、隱私、資料、更新', f: () => webSettings() }, { i: 'circle-question-mark', t: '怎麼用、快捷鍵', k: '?', f: openHelp }], at);
}

// ── 預覽 ──
const imgOk = u => new Promise(r => { const i = new Image(), T = setTimeout(() => r(false), 12000); i.referrerPolicy = 'no-referrer'; i.onload = () => { clearTimeout(T); r(i.naturalWidth > 8); }; i.onerror = () => { clearTimeout(T); r(false); }; i.src = u; });
async function webThumb(it) { const u = it.shot && it.kind === 'web' ? WEB.shotUrl(it.url) : WEB.thumbUrl(it); return u && await imgOk(u) ? u : null; }
function webPlain(it, plain, face) {
  if (it.kind === 'web') return face(it); if (WEB.frameUrl(it)) return plain(it, null, btn('在這裡打開', 'play', () => { }, 'sm pri'), 'live');
  const n = { claude: 'Claude 作品', notion: 'Notion', npg: 'Notion', ndb: 'Notion', canva: '私人的 Canva 設計' }[it.kind]; if (NOTION.has(it.kind) && !WEB.relay.on()) return plain(it, el('p', {}, '還沒有內容'), btn('開啟自動更新', 'refresh-cw', () => { }, 'sm pri'), 'rset');
  if (NOTION.has(it.kind)) { const L = Preview.live.get(it.id); if (L?.load) return plain(it, el('p', {}, '正在讀 Notion…')); if (L?.err) return plain(it, null); }
  return plain(it, el('p', {}, n ? '還沒有預覽圖' : '這種連結沒有預覽'), btn('放封面圖', 'image', () => { }, 'sm'), 'cover');
}
function webFrame(it) { const u = WEB.frameUrl(it); return u ? el('iframe', { class: 'fr', src: u, title: it.name || '預覽', loading: 'lazy', allow: 'fullscreen; autoplay; encrypted-media; picture-in-picture; clipboard-write', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation allow-storage-access-by-user-activation' }) : null; }
/** 網頁截圖：網址會傳給 WordPress 的 mShots 服務，所以第一次先問 */
async function webShot(id) {
  if (!LS.get('shotOk')) { if (!await confirmDlg('抓這個網頁的畫面？', '會把這個網址傳給 WordPress 的免費截圖服務（mShots），由它拍下網頁畫面。需要登入才看得到的網頁拍不到。之後按這顆按鈕就不再問。', '抓畫面')) return; LS.set('shotOk', 1); }
  quiet(id, { shot: 1 }); const u = WEB.shotUrl(get(id).url); toast('正在拍網頁畫面，第一次大約要等 10 秒…');
  await imgOk(u); await new Promise(r => setTimeout(r, 9000)); const f = u + '&r=' + Math.floor(Date.now() / 1000); const ok = await imgOk(f); if (!get(id)) return; if (!ok) { quiet(id, { shot: undefined }); return toast('這個網頁拍不到畫面，可以自己放封面圖。'); } Preview.live.set(id, { data: { iu: f }, at: Date.now() }); Preview.redraw(id);
}

// ── 設定：總覽 → 帳號、一般、隱私、資料、更新、關於 ──
let newVer = null;
function webSettings(open) {
  const u = WEB.user, sec = (id, ic, t, sum, ...body) => el('details', { id: 'st-' + id, open: open === id, class: 'stg' }, el('summary', {}, icon(ic), el('b', {}, t), el('span', {}, sum)), el('div', { class: 'in' }, body)), row = (...x) => el('div', { class: 'row' }, x);
  const tog = (t, on, fn) => el('label', { class: 'tg' }, el('input', { type: 'checkbox', ...(on ? { checked: true } : 0), onchange: e => fn(e.target.checked) }), t), st = { ok: '全部已同步', busy: '同步中', err: '等待同步', local: '只存在這台裝置' }[Sync.state], upd = el('span', {}, newVer ? `有新版本 ${newVer.version}` : `目前是 ${WEB.version}`);
  const D = dialog({ title: '設定', body: [
    sec('acct', 'users', '帳號', u ? st : '還沒登入', u ? [el('p', {}, '目前登入：', el('b', {}, u.email || u.displayName || 'Google 帳號')), el('p', { class: 'hint' }, '用同一個 Google 帳號在別的裝置登入，就會看到同一份白板。'), row(btn(WEB.hasDrive() ? '雲端硬碟已連線' : '連接雲端硬碟', 'folder', async e => { if (await webDrive()) toast('雲端硬碟已連線'); }), btn('登出', 'lock-open', async () => { if (Sync.dirty.size && !await confirmDlg('還有內容沒同步', `有 ${Sync.dirty.size} 個變更還沒存到雲端。登出後要再登入同一個帳號才會補傳。`, '還是登出')) return; if (!Sync.dirty.size && !(await IDB.range('blobs', 'up:')).length) await IDB.clear().catch(() => { }); WEB.signOut(); } /* 都存到雲端了，就不在這台裝置留資料 */))] : [el('p', {}, '登入後，白板會存在你的帳號裡，換手機、換電腦都在。'), row(btn('用 Google 登入', 'users', webSignIn, 'pri'))]),
    sec('gen', 'sun-moon', '一般', '深色、文字大小、對齊', lookBody(), el('div', { class: 'lb', style: 'margin-top:18px' }, '操作'), tog('拖曳時顯示對齊輔助線', S.snap, v => { S.snap = v; savePrefs(); }), tog('拖曳時吸附到格點', S.gridSnap, v => { S.gridSnap = v; savePrefs(); }), tog('顯示地圖分區（東1南1）', S.sheet, v => { S.sheet = v; savePrefs(); camDirty = true; wake(); }), tog('滑鼠滾輪用來縮放（關掉就是上下移動）', LS.get('wheel', 'zoom') === 'zoom', v => LS.set('wheel', v ? 'zoom' : 'pan'))),
    sec('notion', 'database', 'Notion 自動更新', WEB.relay.on() ? '已開啟' : '還沒開', el('p', {}, WEB.relay.on() ? 'Notion 卡片打開時、切回來時、還有每 5 分鐘會自動更新；新貼上的網頁也會自己抓封面。' : '開啟之後，Notion 卡片會自己顯示最新的欄位和內容，新貼上的網頁也會自己抓封面。免費，設定一次就好。'), row(btn(WEB.relay.on() ? '檢查與設定' : '開始設定', 'refresh-cw', () => { D.close(); u ? WEB.relay.open() : webSignIn(); }, WEB.relay.on() ? '' : 'pri'))),
    sec('maps', 'map-pin', 'Google 地圖', Maps.ready() ? '已開啟' : '還沒開', el('p', {}, Maps.ready() ? '地點卡按「評分、營業時間、電話」就會查；☰ 選單可以把地點全部存進 Google 地圖。' : '貼上 Google 地圖的連結就是地點卡。開啟之後，卡片可以查評分、營業時間、電話，還能把地點全部存進 Google 地圖。'), row(btn(Maps.ready() ? '檢查與設定' : '開始設定', 'map-pin', () => { D.close(); Maps.open(); }, Maps.ready() ? '' : 'pri'))),
    sec('priv', 'lock', '隱私', '只有你自己看得到', el('ul', {}, el('li', {}, '白板內容存在 Google 的 Firestore 資料庫，只有登入同一個 Google 帳號的人讀得到。'), el('li', {}, '只有你按過「建立連結」的白板或領域，有連結的人才看得到，隨時可以停止分享。'), el('li', {}, '雲端硬碟只給了「這個 App 自己上傳的檔案」的權限，它看不到你其他檔案。'), el('li', {}, 'Notion 自動更新用的是你自己 Google 帳號裡的轉接站，金鑰只存在那裡，不會放進白板或備份檔。'), el('li', {}, 'Google 地圖的金鑰也只存在轉接站。按了「評分、營業時間、電話」才會把店名送給 Google，查到的內容不會存進白板。'), el('li', {}, '卡片裡的 Google 檔案預覽，用的是這個瀏覽器目前的 Google 登入。')), tog('允許把網址傳給 mShots 拍網頁畫面', LS.get('shotOk'), v => LS.set('shotOk', v ? 1 : null)), tog('允許把網址傳給 Microlink 查網頁標題', LS.get('titleOk'), v => { LS.set('titleOk', v ? 1 : 0); if (v) titleAll(); }), tog('自動辨識新圖片裡的字（在這台裝置上做，不會傳出去）', LS.get('ocrOk'), v => LS.set('ocrOk', v ? 1 : null))),
    sec('data', 'database', '資料', `${S.boards.size} 塊白板`, row(btn('最近刪除', 'archive-restore', () => { D.close(); Bin.open(); }), btn('匯出', 'download', () => { D.close(); exportMenu(); }), btn('匯入備份檔', 'upload', () => { D.close(); importJson(); }), btn('回到之前的版本', 'history', () => { D.close(); Hist.dlg(); }), btn('清空或重設', 'trash-2', () => { D.close(); resetDlg(); }, 'dan')), u && el('div', { class: 'lb', style: 'margin-top:18px' }, '每週自動備份'), u && tog('每週把全部白板存一份到雲端硬碟', Weekly.on, async v => { const r = await Weekly.set(v); if (r === false) D.close(); }), u && el('p', { class: 'hint', style: 'margin:0' }, Weekly.c.t ? `上次備份：${fmtDate(Weekly.c.t)}（${fmtSize(Weekly.c.sz || 0)}）。固定留最近 ${Weekly.KEEP} 份，在雲端硬碟的「KM 白板自動備份」資料夾。` : `打開之後馬上存一份，之後每週一次，固定留最近 ${Weekly.KEEP} 份。要有打開白板的那一週才會備份。`), u && Weekly.on && row(btn('現在備份一次', 'hard-drive-upload', async () => { if (await webDrive()) { D.close(); Weekly.run(true); } }))),
    sec('upd', 'refresh-cw', '更新', upd, el('p', {}, '開啟時會自動檢查新版本，更新不會動到你的白板。'), row(btn(newVer ? '立即更新' : '檢查更新', 'refresh-cw', () => newVer ? WEB.update() : webUpdate(true)))),
    sec('about', 'circle-question-mark', '關於', 'KM 領域白板', el('p', {}, `KM 領域白板 ${WEB.version}`), row(el('a', { class: 'btn', href: REPO, target: '_blank', rel: 'noopener' }, icon('external-link'), '在 GitHub 看程式'), btn('怎麼用', 'circle-question-mark', () => { D.close(); openHelp(); })))] });
}
async function webUpdate(say) { try { const v = await WEB.latest(); if (v.version && v.version !== WEB.version) { if (say || newVer?.version !== v.version) toast(`有新版本 ${v.version}${v.notes?.[0] ? '：' + v.notes[0] : ''}`, ['更新', () => WEB.update()], 15000); newVer = v; } else if (say) toast(`已經是最新版 ${WEB.version}`); } catch { if (say) toast('現在查不到版本資訊，請檢查網路。'); } }
function webInstall() { const li = (h, ...s) => [el('h3', { style: 'margin:14px 0 4px;font-size:17px' }, h), el('ol', { style: 'margin:0;padding-left:1.4em;line-height:1.7' }, s.map(x => el('li', {}, x)))]; dialog({ title: '電腦和手機怎麼打開', body: [el('p', {}, '任何裝置打開 ', el('b', {}, location.host + location.pathname), '，登入同一個 Google 帳號就是同一塊白板。'), WEB.canInstall && btn('現在安裝成 App', 'monitor-down', () => WEB.install(), 'pri'), li('Android（Chrome）', '右上 ⋮ → Add to Home screen（加到主畫面）→ Install（安裝）', '之後在其他 App 按「分享」，可以直接選 KM 領域白板，網址就變成卡片'), li('Windows（Chrome 或 Edge）', '網址列右邊的安裝圖示 → Install（安裝）', '開始功能表和桌面會多一個圖示'), li('iPhone、iPad（Safari）', '分享 → Add to Home Screen（加入主畫面）')] }); }
