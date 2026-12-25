// ─────────────────────────────────────────────────────────────
// 線上版轉接層：讓同一份白板程式在一般瀏覽器裡也能登入、同步、上傳
//   Google 登入 ＋ Firestore（每個人只看得到自己的資料）
//   Google 雲端硬碟（只能碰這個 App 自己建立的檔案：drive.file）
// ─────────────────────────────────────────────────────────────
window.LYWEB = (() => {
  const VERSION = '__VERSION__', LOCAL = location.hostname === 'localhost';
  // Firebase 網頁設定：這些值本來就會出現在公開網頁裡，不是密碼；資料由 Firestore 安全規則保護
  const CONFIG = __FIREBASE__;
  const SCOPE = 'https://www.googleapis.com/auth/drive.file', store = (s, k, v) => { try { if (v === undefined) return JSON.parse(s.getItem(k)); v === null ? s.removeItem(k) : s.setItem(k, JSON.stringify(v)); } catch { return null; } };
  // ── 登入時要連 Google 好幾次。手機從登入視窗切回來、或訊號弱時很容易斷一下，所以自動重試，不要斷一次就放棄 ──
  const net = { busy: false, last: '', onRetry: null, onWait: null, box: false }, rawFetch = window.fetch.bind(window), PROJ = 'https://identitytoolkit.googleapis.com/v1/projects?'; let conf = null;
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || String(input); if (!/^https:\/\/(identitytoolkit|securetoken)\.googleapis\.com\//.test(url)) return rawFetch(input, init);
    const isConf = url.startsWith(PROJ), again = () => new Response(conf, { status: 200, headers: { 'Content-Type': 'application/json' } }); if (isConf && conf) return again();
    for (let i = 0, t0 = Date.now(); ; i++) {
      const ac = isConf ? new AbortController() : null, T = ac && setTimeout(() => ac.abort(), 8000); // 只有查設定可以中途放棄重來；登入確認送出後不能中斷，免得同一次登入被送兩遍
      try { const r = await rawFetch(input, ac ? { ...init, signal: ac.signal } : init); if (isConf && r.ok) { conf = await r.text(); return again(); } return r; }
      catch (e) { net.last = url.split('?')[0].split(/[/:]/).pop(); if (Date.now() - t0 > 18000) throw e; if (net.busy) net.onRetry?.(); }
      finally { clearTimeout(T); }
      await new Promise(r => setTimeout(r, Math.min(400 * 2 ** i, 4000)));
    }
  };
  const q0 = new URLSearchParams(location.search).get('s'), share = q0 != null ? (/^[a-z2-7]{20,40}$/.test(q0) ? q0 : 'x') : null; // 別人分享的連結：只讀那一份，不碰這台的內容
  const app = FB.initializeApp(CONFIG, 'km-whiteboard'), auth = FB.getAuth(app), fs = FB.getFirestore(app); auth.languageCode = 'zh-TW';
  if (LOCAL && /[?&]emu/.test(location.search)) { FB.connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true }); FB.connectFirestoreEmulator(fs, 'localhost', 8080); }
  // 這台裝置上次登入的是誰：不同帳號的暫存分開放
  // 1.0 用的是另一個 Firebase 專案（帳號編號不同），old 是那時留在這台裝置的資料，登入後搬過來
  const UK = CONFIG.projectId === 'km-line-card' ? 'lyweb.uid' : `lyweb.${CONFIG.projectId}.uid`, old = UK === 'lyweb.uid' ? null : store(localStorage, 'lyweb.uid'), ns = store(localStorage, UK) || 'guest';
  let user = null, tok = store(sessionStorage, 'lyweb.drive');
  let hold = false; // 登入視窗還沒收好之前先不要重新整理
  function settle() { if (share) return; const id = user ? user.uid : 'guest'; if (hold || id === (store(localStorage, UK) || 'guest')) return; store(localStorage, UK, user ? user.uid : null); location.reload(); }
  const ready = new Promise(res => { const T = setTimeout(() => res(null), 8000); let first = true; FB.onAuthStateChanged(auth, u => { clearTimeout(T); user = u; if (first) { first = false; res(u); } settle(); }); });
  const provider = () => { const p = new FB.GoogleAuthProvider(); p.addScope(SCOPE); if (user?.email) p.setCustomParameters({ login_hint: user.email }); return p; };
  const keepTok = r => { const a = FB.GoogleAuthProvider.credentialFromResult(r)?.accessToken; if (a) { tok = { a, u: r.user.uid, e: Date.now() + 55 * 6e4 }; store(sessionStorage, 'lyweb.drive', tok); } };
  const okTok = () => tok && tok.u === user?.uid && tok.e > Date.now() ? tok.a : null;
  // 登入結果是由網頁裡一個隱藏的 Google 小框傳回來的。小框還沒載完就開登入視窗，結果會傳丟，所以先等它準備好
  const EMU = LOCAL && /[?&]emu/.test(location.search), rsv = auth._popupRedirectResolver; let boxOK = null;
  addEventListener('message', e => { if (e.origin === 'https://' + CONFIG.authDomain && !net.box) { net.box = true; boxOK?.(); } });
  const warm = () => { try { rsv._initialize(auth).catch(() => { }); } catch { } };
  async function boxReady() {
    if (EMU || net.box || !rsv?._initialize) return; warm(); net.onWait?.();
    await Promise.race([new Promise(r => boxOK = r), new Promise(r => setTimeout(r, 20000))]);
    if (!net.box) { net.last = 'iframe'; try { delete rsv.eventManagers[auth._key()]; document.querySelectorAll(`iframe[src^="https://${CONFIG.authDomain}/"]`).forEach(f => f.remove()); } catch { } throw Object.assign(new Error('iframe'), { code: 'auth/network-request-failed' }); }
    if (navigator.userActivation && !navigator.userActivation.isActive) throw Object.assign(new Error('tap'), { code: 'km/tap-again' }); // 等太久，瀏覽器不讓網頁自己開視窗，要再按一下
  }
  async function signIn() { hold = net.busy = true; try { await boxReady(); const r = await FB.signInWithPopup(auth, provider()); user = r.user; keepTok(r); } finally { hold = net.busy = false; settle(); } }
  async function linkDrive() { if (!user) return signIn(); net.busy = true; try { await boxReady(); keepTok(await FB.reauthenticateWithPopup(user, provider())); } finally { net.busy = false; } }
  if (!EMU) ready.then(u => { if (!u) { warm(); window.fetch(PROJ + 'key=' + CONFIG.apiKey).catch(() => { }); } }); // 先把登入要用的東西拿好，按下去就少連幾次
  async function signOut() { store(sessionStorage, 'lyweb.drive', null); tok = null; await FB.signOut(auth); }

  // ── Firestore：路徑一律加上 whiteboards/{uid}/。內容存成一個 JSON 字串（Firestore 不收巢狀陣列，筆畫與表格會用到） ──
  const root = p => `whiteboards/${user.uid}/${p}`, un = d => { try { return JSON.parse(d.j); } catch { return {}; } };
  const db = {
    doc: p => { const r = FB.doc(fs, root(p)); return { set: o => FB.setDoc(r, { u: o.u || Date.now(), j: JSON.stringify(o) }), delete: () => FB.deleteDoc(r), onSnapshot: (f, e) => FB.onSnapshot(r, s => f({ exists: s.exists(), data: () => s.exists() ? un(s.data()) : undefined }), e || (() => { })) }; },
    collection: p => ({ onSnapshot: (f, e, all) => FB.onSnapshot(FB.collection(fs, root(p)), { includeMetadataChanges: !!all }, s => f({ docs: s.docs.map(d => ({ id: d.id, data: () => un(d.data()) })), metadata: { fromCache: s.metadata.fromCache } }), e || (() => { })) }),
  };
  // ── 圖片：存成 Firestore 文件（上限約 1 MB，太大就先縮） ──
  async function fit(b) {
    for (let max = 1600, q = .82; b.size > 960000 && max > 300; max *= .75, q -= .06) { const m = await createImageBitmap(b), k = Math.min(1, max / Math.max(m.width, m.height)), c = document.createElement('canvas'); c.width = m.width * k; c.height = m.height * k; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(m, 0, 0, c.width, c.height); b = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); }
    return b;
  }
  const rid = () => [...crypto.getRandomValues(new Uint8Array(15))].map(x => 'abcdefghijklmnopqrstuvwxyz234567'[x & 31]).join('');
  const assets = { async upload(b) { b = await fit(b); const id = 'fb:' + rid(); await IDBput(id, b); const w = FB.setDoc(FB.doc(fs, root('blobs/' + id.slice(3))), { t: b.type || 'image/jpeg', b: FB.Bytes.fromUint8Array(new Uint8Array(await b.arrayBuffer())) }); w.catch(() => { }); return { id }; } };
  let IDBput = async () => { };
  async function fetchBlob(ref) { if (share) return shareGet('i_' + ref.slice(3)); if (!user) return null; try { const s = await FB.getDoc(FB.doc(fs, root('blobs/' + ref.slice(3)))); if (!s.exists()) return null; const d = s.data(); return new Blob([d.b.toUint8Array()], { type: /^image\/[\w.+-]+$/.test(d.t) ? d.t : 'image/jpeg' }); } catch { return null; } }

  // ── 只能看的分享：shares/{編號} 有連結就讀得到，只有本人能寫；內容和圖片放在底下的 p ──
  const sref = (id, k) => FB.doc(fs, k ? `shares/${id}/p/${k}` : `shares/${id}`);
  async function shareGet(k) { try { const s = await FB.getDoc(sref(share, k)); if (!s.exists()) return null; const d = s.data(); return d.s ?? new Blob([d.b.toUint8Array()], { type: /^image\/[\w.+-]+$/.test(d.t) ? d.t : 'image/jpeg' }); } catch (e) { if (k[0] === 'j') throw e; return null; } }
  const sharing = {
    share, shareGet, shareId: () => (rid() + rid()).slice(0, 26), shareOn: (f, e) => FB.onSnapshot(sref(share), s => { if (s.exists() || !s.metadata.fromCache) f(s.exists() ? s.data() : null); }, e),
    shareHead: async id => { const s = await FB.getDoc(sref(id)); return s.exists() ? s.data() : null; }, sharePut: (id, o) => FB.setDoc(sref(id), { ...o, o: user.uid }),
    async sharePart(id, k, v) { if (typeof v === 'string') return FB.setDoc(sref(id, k), { s: v }); const b = await fit(v); return FB.setDoc(sref(id, k), { t: b.type || 'image/jpeg', b: FB.Bytes.fromUint8Array(new Uint8Array(await b.arrayBuffer())) }); }, sharePartDel: (id, k) => FB.deleteDoc(sref(id, k)),
    async shareDel(id) { const h = await sharing.shareHead(id); if (!h) return; for (const k of [...Array.from({ length: h.k || 0 }, (_, i) => 'j_' + i), ...(h.im || []).map(r => 'i_' + r.slice(3))]) await FB.deleteDoc(sref(id, k)); await FB.deleteDoc(sref(id)); },
  };
  /** 網頁的標題：免費的 Microlink（第一次用會先問過） */
  async function meta(u) { const r = await rawFetch('https://api.microlink.io/?' + new URLSearchParams({ url: u }), { credentials: 'omit', referrerPolicy: 'no-referrer' }); if (r.status === 429) throw { code: 'limit' }; const j = await r.json(); return j?.status === 'success' ? { title: String(j.data?.title || '').replace(/\s+/g, ' ').trim(), text: String(j.data?.description || '').replace(/\s+/g, ' ').trim() } : null; }

  // ── 雲端硬碟 ──
  const DRV = LOCAL && window.__drive || 'https://www.googleapis.com';
  async function drive(path, opt = {}) {
    const a = okTok(); if (!a) throw { code: user ? 'drive_auth' : 'signin' };
    const r = await fetch(DRV + path, { ...opt, headers: { Authorization: 'Bearer ' + a, ...opt.headers } });
    if (r.status === 401) { tok = null; store(sessionStorage, 'lyweb.drive', null); throw { code: 'drive_auth' }; }
    if (!r.ok) { const j = await r.json().catch(() => ({})), m = j.error?.message || '', why = j.error?.errors?.[0]?.reason || ''; throw { code: /accessNotConfigured|SERVICE_DISABLED/.test(why + m) || /has not been used|is disabled/.test(m) ? 'drive_off' : /insufficient/i.test(why + m) ? 'drive_auth' : r.status === 429 || /rateLimit/i.test(why) ? 'rate_limited' : 'tool_error', message: `${r.status} ${m}` }; }
    return r;
  }
  const FL = 'id,name,mimeType,size,modifiedTime,webViewLink', shape = f => ({ payload: { id: f.id, title: f.name, mimeType: f.mimeType, fileSize: f.size, modifiedTime: f.modifiedTime, viewUrl: f.webViewLink } });
  const mcp = {
    listTools: async () => ({ fileArgs: true }),
    async callTool(server, name, i) {
      if (server !== 'Google Drive' || name !== 'create_file') throw { code: 'web_off' };
      const meta = { name: i.title, mimeType: i.contentMimeType, ...(i.parentId ? { parents: [i.parentId] } : 0) }, H = { 'Content-Type': 'application/json; charset=UTF-8' };
      if (!i.base64Content) return shape(await (await drive('/drive/v3/files?fields=' + FL, { method: 'POST', headers: H, body: JSON.stringify(meta) })).json());
      const f = i.base64Content.$file.data, s = await drive('/upload/drive/v3/files?uploadType=resumable&fields=' + FL, { method: 'POST', headers: { ...H, 'X-Upload-Content-Type': i.contentMimeType }, body: JSON.stringify(meta) }), to = s.headers.get('Location'); if (!to) throw { code: 'tool_error', message: '沒有拿到上傳位置' };
      const r = await fetch(to, { method: 'PUT', body: f }); if (!r.ok) throw { code: 'tool_error', message: '上傳中斷 ' + r.status }; return shape(await r.json());
    },
  };
  const driveBytes = async id => new Uint8Array(await (await drive(`/drive/v3/files/${encodeURIComponent(id)}?alt=media`)).arrayBuffer());
  const driveTrash = id => drive(`/drive/v3/files/${encodeURIComponent(id)}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: '{"trashed":true}' });
  window.claude = { use: async n => { if (share) return null; if (n === 'mcp') { await ready; return mcp; } if (n === 'db' || n === 'assets') { await ready; return user ? { db, assets }[n] : null; } return null; } };

  // ── 可以直接嵌進白板的網址 ──
  /** 影片從第幾秒開始：t=90、t=1m30s、start=90 */
  const ytAt = u => { try { const x = new URL(u), t = x.searchParams.get('t') || x.searchParams.get('start') || x.searchParams.get('time_continue') || x.hash.match(/[#&]t=([\dhms]+)/)?.[1] || ''; if (/^\d+s?$/.test(t)) return parseInt(t); const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; } catch { return 0; } };
  function frameUrl(it) {
    const u = it.url || '', r = encodeURIComponent(it.ref || ''), h = (() => { try { return new URL(u).hostname; } catch { return ''; } })();
    switch (it.kind) {
      case 'gdoc': return r && `https://docs.google.com/document/d/${r}/preview`; case 'gsheet': return r && `https://docs.google.com/spreadsheets/d/${r}/preview`; case 'gslide': return r && `https://docs.google.com/presentation/d/${r}/preview`; case 'gdraw': return r && `https://docs.google.com/drawings/d/${r}/preview`;
      case 'gform': return u.replace(/\/(edit|viewform|preview).*$/, '') + '/viewform?embedded=true'; case 'gfile': return r && `https://drive.google.com/file/d/${r}/preview`; case 'gfolder': return r && `https://drive.google.com/embeddedfolderview?id=${r}#grid`;
      case 'canva': { const m = u.match(/^https:\/\/www\.canva\.com\/design\/([\w-]+)(?:\/([\w-]{8,}))?/); return m && m[2] ? `https://www.canva.com/design/${m[1]}/${m[2]}/view?embed` : null; /* 沒有公開檢視連結的私人設計，Canva 不讓別的網頁顯示 */ }
      case 'yt': return r && `https://www.youtube-nocookie.com/embed/${r}${ytAt(u) ? '?start=' + ytAt(u) : ''}`; case 'notion': case 'npg': case 'ndb': return /\.notion\.site$/.test(h) && it.ref ? `https://${h}/ebd/${r}` : null;
    } return null;
  }
  /** 有些網站允許直接拿縮圖（雲端硬碟要這個瀏覽器有登入 Google） */
  const thumbUrl = it => it.kind === 'yt' && it.ref ? `https://i.ytimg.com/vi/${encodeURIComponent(it.ref)}/hqdefault.jpg` : ['gdoc', 'gsheet', 'gslide', 'gdraw', 'gfile'].includes(it.kind) && it.ref ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(it.ref)}&sz=w640` : null;
  const shotUrl = u => `https://s.wordpress.com/mshots/v1/${encodeURIComponent(u)}?w=640&h=400`;

  // ── 安裝、更新 ──
  let bip = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; }); addEventListener('appinstalled', () => { bip = null; });
  async function latest() { const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; return r.json(); }
  async function update() { try { const g = await navigator.serviceWorker?.getRegistration(); await g?.update(); for (const k of await caches.keys()) if (k.startsWith('km-whiteboard-')) await caches.delete(k); } catch { } location.reload(); }
  if ('serviceWorker' in navigator && !/[?&]nosw/.test(location.search)) navigator.serviceWorker.register('sw.js').catch(() => { });
  // Android「分享」到這個 App 的網址
  const q = new URLSearchParams(location.search), shared = [q.get('url'), q.get('text'), q.get('title')].filter(Boolean).join(' '); if (shared) history.replaceState(null, '', location.pathname);
  return { net, ...sharing, meta, driveBytes, driveTrash, noDrive: e => ['off', 'signin', 'drive_auth'].includes(e?.code),
    version: VERSION, ns, old, oldDone: () => store(localStorage, 'lyweb.uid', null), hasBoard: async id => (await FB.getDoc(FB.doc(fs, root('boards/' + id)))).exists(), ready, get user() { return user; }, idToken: async () => user ? user.getIdToken() : null, signIn, signOut, linkDrive, hasDrive: () => !!okTok(), frameUrl, thumbUrl, shotUrl, fetchBlob, set putBlob(f) { IDBput = f; }, latest, update, shared,
    get canInstall() { return !!bip; }, async install() { const e = bip; if (!e) return; bip = null; e.prompt(); await e.userChoice; }, standalone: matchMedia('(display-mode:standalone)').matches,
    _test: LOCAL ? { auth, FB, fs, token: a => { tok = { a, u: user.uid, e: Date.now() + 36e5 }; } } : undefined,
  };
})();
