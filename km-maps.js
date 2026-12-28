/* =========================================================
   Google 地圖小幫手：智慧行程、智慧名片、智慧辦公、我的小島共用

   網頁 ──白板的登入──▶ 你自己的轉接站（whiteboard/relay.txt）──金鑰──▶ Google 地圖

   登入、轉接站網址、金鑰都沿用「KM 領域白板 → 設定 → Google 地圖」設定好的，
   這裡不存金鑰，也不把查到的內容存起來。

   KMMaps.ready()              這台裝置設定好了沒
   KMMaps.ask(工具, 參數)      問 Google 地圖，錯誤的 message 是可以直接給人看的中文
   KMMaps.tag(地址, 店名)      放進 HTML 的「核對地點」；auto(地址, 店名) 讓它一出現就自己核對
   ========================================================= */
window.KMMaps = (() => {
  const HOME = new URL('whiteboard/', document.currentScript.src).href, RELAY = /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,200}\/exec$/;
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const SET = '到「KM 領域白板」的 設定 → Google 地圖，照步驟做一次就好，這裡會自動共用。';
  const WHY = {
    signin: '要先在「KM 領域白板」用 Google 登入。' + SET, setup: '還沒設定 Google 地圖。' + SET, old: '轉接站是舊版。' + SET, gkey: '轉接站裡還沒有 Google 地圖金鑰。' + SET, gbad: '地圖金鑰不對或過期了。' + SET, login: '登入過期了，請打開「KM 領域白板」重新登入。',
    notyou: '轉接站是另一個 Google 帳號建的，請用那個帳號登入白板。', goff: '這把金鑰不能用在 Google 地圖 MCP，請換成 Maps Demo Key。' + SET, gquota: '今天查 Google 地圖的免費次數用完了，明天會恢復。', quota: '今天轉接站的次數用完了，明天會恢復。',
    offline: '現在沒有網路。', slow: 'Google 地圖太久沒有回應，請再試一次。', down: '連不到轉接站，請到「KM 領域白板」的 設定 → Google 地圖 檢查。', gdown: 'Google 地圖暫時沒有回應，請晚點再試。', gerr: 'Google 地圖看不懂這個內容，請改一下再試。',
  };
  const FIX = new Set(['signin', 'setup', 'old', 'gkey', 'gbad', 'login', 'notyou', 'goff', 'down']); // 要去白板處理的
  const fail = code => { throw Object.assign(new Error(WHY[code] || WHY.gdown), { code, fix: FIX.has(code) }); };

  // ── 沿用白板的登入 ──
  let conf = null, sdk = null;
  const config = () => conf ||= fetch(HOME + 'source/web/firebase.json').then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { conf = null; throw e; });
  const loadSdk = () => sdk ||= new Promise((ok, no) => { if (window.FB) return ok(); const s = document.createElement('script'); s.src = HOME + 'vendor/firebase.min.js'; s.onload = ok; s.onerror = () => { sdk = null; s.remove(); no(new Error('sdk')); }; document.head.append(s); });
  let user = null;
  const whoami = () => user ||= (async () => { const c = await config(); await loadSdk(); const a = FB.getAuth(FB.initializeApp(c, 'km-whiteboard')); await a.authStateReady(); return a; })().catch(e => { user = null; throw e; });
  /** 不連網路就能知道的：白板在這台裝置登入過、也設定過地圖 */
  const uid = () => { for (const k of Object.keys(localStorage)) if (/^lyweb\.(.+\.)?uid$/.test(k) && k !== 'lyweb.uid') { const u = read(k); if (u) return u; } return null; };
  const relay = u => { const r = read(`lywb.${u}.relay`); return typeof r === 'string' && RELAY.test(r) ? r : null; };
  const ready = () => { const u = uid(); return !!u && !!relay(u) && !!read(`lywb.${u}.gm`); };

  async function ask(tool, a) {
    if (!navigator.onLine) fail('offline'); if (!uid()) fail('signin');
    let me, t; try { me = (await whoami()).currentUser; t = me && await me.getIdToken(); } catch { fail(navigator.onLine ? 'down' : 'offline'); } if (!t) fail('signin');
    const url = relay(me.uid); if (!url) fail('setup');
    const ac = new AbortController(), T = setTimeout(() => ac.abort(), 40000); let j;
    try { j = await (await fetch(url, { method: 'POST', body: JSON.stringify({ op: 'maps', tool, a, t }), signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })).json(); }
    catch { fail(!navigator.onLine ? 'offline' : ac.signal.aborted ? 'slow' : 'down'); } finally { clearTimeout(T); }
    if (!j?.ok) fail(j?.code === 'bad' || !(j?.relay >= 2) ? 'old' : j.code); return j.m; // 「bad」＝轉接站還不認得這個工具
  }

  // ── 核對地點 ──
  const real = s => { s = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 120); return /^(未知|未指定|未提供|無|沒有|none|null|undefined|n\/a|請輸入.*)$/i.test(s) ? '' : s; }; // 「未知」「請輸入地址」不是地點
  const list = (address, name) => { const a = real(address), n = real(name); return !a ? [] : n ? [`${n} ${a}`, a] : [a]; }, done = new Map(), wanted = new Set();
  async function check(L) {
    const r = (await ask('resolve_names', { queries: L.map(text => ({ text })), regionCode: 'TW' })).results || [], hit = L.map((text, i) => ({ text, id: /^places\/([\w-]+)$/.exec(r[i]?.entity?.place || '')?.[1], sure: r[i]?.confidence === 'HIGH' })).filter(x => x.id);
    const best = hit.find(x => x.sure) || hit[0], q = best?.text || L.at(-1), open = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) + (best ? '&query_place_id=' + best.id : '');
    if (best?.sure) return { mark: '✅', text: 'Google 地圖有這個地點', open };
    let near = ''; try { const s = await ask('search_places', { textQuery: L[0], languageCode: 'zh-TW', regionCode: 'TW', pageSize: 1 }); if (s.places?.length) near = String(s.summary || '').replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '').replace(/\*\*/g, '').trim(); } catch { /* 只是多給一點參考 */ }
    return { mark: '⚠️', text: best || near ? '和 Google 地圖對不太起來，可能認錯字' : 'Google 地圖找不到，可能認錯字（線上會議這類不用理它）', near, open };
  }
  class Check extends HTMLElement {
    connectedCallback() { this.L = JSON.parse(decodeURIComponent(this.getAttribute('q') || '%5B%5D')); this.k = JSON.stringify(this.L); if (!this.L.length) return; if (!done.has(this.k) && wanted.has(this.k)) this.run(); else this.draw(); }
    run() {
      let p = done.get(this.k); if (!p || p.err) { done.set(this.k, p = { load: check(this.L) }); wanted.delete(this.k); p.load.then(v => done.set(this.k, v), e => done.set(this.k, { err: e })).then(() => { for (const e of document.querySelectorAll('km-check')) if (e.k === this.k) e.draw(); }); }
      this.draw();
    }
    draw() {
      const v = done.get(this.k), el = (t, text, o = {}) => Object.assign(document.createElement(t), { textContent: text, ...o }), S = 'font:inherit;font-size:13px;color:#7a4d00;background:#fff;border:1px solid #e0b000;border-radius:6px;padding:5px 10px;cursor:pointer;text-decoration:none;display:inline-block';
      const btn = t => el('button', t, { type: 'button', style: S, onclick: () => this.run() }), link = (t, href) => el('a', t, { href, target: '_blank', rel: 'noopener', style: S }), row = (...x) => { const d = el('div', '', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:4px' }); d.append(...x); return d; };
      this.style.cssText = 'display:block;margin:2px 0 8px min(40px,6vw);font-size:13px;line-height:1.6;color:#444'; this.setAttribute('role', 'status');
      if (!v) return this.replaceChildren(btn('🗺️ 跟 Google 地圖核對'));
      if (v.load) return this.replaceChildren(el('span', '正在跟 Google 地圖核對…'));
      if (v.err) return this.replaceChildren(el('div', v.err.message || WHY.gdown), row(...(v.err.fix ? [link('打開 KM 領域白板', HOME)] : []), btn('再試一次')));
      const near = v.near ? [el('div', 'Google 地圖上最接近的：'), el('div', v.near, { style: 'white-space:pre-wrap;max-height:8em;overflow:auto;border-left:3px solid #ffc400;padding-left:8px' })] : [];
      this.replaceChildren(el('b', v.mark + ' ' + v.text), ...near, row(link('📍 打開看看', v.open), el('small', '資料來自 Google Maps', { style: 'color:#777' })));
    }
  }
  customElements.define('km-check', Check);
  const tag = (...a) => `<km-check q="${encodeURIComponent(JSON.stringify(list(...a)))}"></km-check>`;
  const auto = (...a) => { const L = list(...a); if (L.length && ready()) wanted.add(JSON.stringify(L)); };
  return { ask, ready, tag, auto, HOME };
})();
