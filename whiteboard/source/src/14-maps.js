// ───────── Google 地圖 ─────────
//   貼上地圖連結 → 地點卡。封面和店名由轉接站抓（webCover）；評分、營業時間、電話按了才問
//   白板 ──店名──▶ 使用者自己的轉接站（relay.txt） ──地圖金鑰──▶ Google 官方的地圖 MCP
//   查到的內容只留在這次打開的畫面，不存進白板、備份或分享
const Maps = (() => {
  const KEY_PAGE = 'https://mapsplatform.google.com/maps-demo-key/', said = new Map(), FIX = new Set(['relay_gkey', 'relay_gbad', 'relay_goff', 'relay_old']);
  const ready = () => !!WEB && WEB.relay.on() && !!(S.settings?.gm ?? LS.get('gm')), blank = n => !n || n === KIND.gmap[0] || /^Google (Maps|地圖|マップ)$/i.test(n);
  function setOn(v) { if (!!v === !!(S.settings?.gm ?? LS.get('gm'))) return; S.settings = { ...S.settings, gm: v ? 1 : 0 }; LS.set('gm', v ? 1 : 0); Sync.db?.doc('meta/settings').set(S.settings).catch(() => { }); for (const i of S.items.values()) if (i.kind === 'gmap') Preview.redraw(i.id); }
  const whyMap = e => e?.code === 'relay_gerr' ? Tr('Google 地圖回覆：') + e.message : why(e, 'Google 地圖'), say = (id, a) => { a ? said.set(id, a) : said.delete(id); Preview.redraw(id); };

  /** 網頁標題常是「店名 · 地址」：分成名稱和地址。連結或分享文字裡已經有店名就不改名 */
  function title(it, t) { const [n, ...r] = String(t || '').replace(/\s*[-–]\s*Google (Maps|地圖)\s*$/i, '').split(/\s+[·・]\s+/); return blank(n?.trim()) ? {} : { ...(!it.nm && blank(it.name) && { name: n.trim().slice(0, 80) }), ...(r.length && { ds: r.join(' ').slice(0, 240) }) }; }
  function question(it) {
    const m = (it.url || '').match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || (it.url || '').match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    return { textQuery: `${it.name} ${it.ds || ''}`.replace(/\s+/g, ' ').trim().slice(0, 200) + (isEN() ? ' address rating opening hours phone number' : ' 地址 評分 營業時間 電話'), languageCode: isEN() ? 'en' : 'zh-TW', regionCode: 'TW', pageSize: 1, ...(m && { locationBias: { circle: { center: { latitude: +m[1], longitude: +m[2] } } } }) };
  }
  function found(r) { const p = r?.places?.[0], l = p?.googleMapsLinks || {}, tx = String(r?.summary || '').replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '').replace(/\*\*/g, '').replace(/^\s*[*-] /gm, '・').trim(); return p && tx ? { tx, dir: safeUrl(l.directionsUrl), rev: safeUrl(l.reviewsUrl) } : null; }
  async function info(id) {
    if (said.get(id)?.load || !get(id)) return; if (!WEB.user) return webSignIn(); if (!ready()) return open();
    if (blank(get(id).name)) await renameCard(id); const it = get(id); if (!it || blank(it.name)) return;
    say(id, { load: 1 }); try { say(id, found(await WEB.relay.maps('search_places', question(it))) || { err: 'Google 地圖找不到這個地點。把卡片名稱改成店名加縣市，再查一次。' }); } catch (e) { say(id, { err: whyMap(e), fix: FIX.has(e?.code) }); }
  }

  // ── 畫卡片 ──
  const go = (t, ic, act) => el('button', { class: 'btn sm', 'data-act': act }, icon(ic), t), lk = (t, ic, u) => u && el('a', { class: 'btn sm', href: u, target: '_blank', rel: 'noopener', draggable: 'false' }, icon(ic), t);
  function told(it) {
    const a = said.get(it.id); if (S.share) return it.ds ? el('p', {}, U(it.ds)) : null; if (a?.load) return el('p', {}, '正在問 Google 地圖…');
    if (a?.err) return [el('p', {}, a.err), el('div', { class: 'row' }, a.fix ? go('打開設定', 'lock', 'gmset') : go('再試一次', 'refresh-cw', 'gminfo'))];
    if (a) return [el('p', { class: 'tx' }, U(a.tx)), el('div', { class: 'row' }, lk('路線', 'arrow-right', a.dir), lk('評論', 'star', a.rev)), el('small', {}, '資料來自 Google Maps')];
    return [it.ds && el('p', {}, U(it.ds)), el('div', { class: 'row' }, go('評分、營業時間、電話', 'map-pin', 'gminfo'))];
  }
  function face(it) {
    const a = said.get(it.id), pic = el('div', { class: 'pic' }, icon('map-pin')); if (it.thumb) blobUrl(it.thumb).then(u => u && pic.replaceChildren(el('img', { src: u, alt: (it.name || '') + ' 的預覽', draggable: 'false' })));
    return el('div', { class: 'gm' + (a?.tx ? ' on' : '') }, pic, el('div', { class: 'scroll inf' }, told(it)));
  }
  function view(id) {
    const it = get(id), body = el('div', { class: 'gmv' }); V.id = id; V.draw = () => { const i = get(id); if (i) body.replaceChildren(face(i)); }; V.draw();
    body.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act(id, b.dataset.act); }); dialog({ title: U(it.name || Tr('預覽')), link: safeUrl(it.url), body, onclose() { V.id = V.draw = null; } });
  }
  const act = (id, k) => k === 'gmset' ? open() : info(id);

  /** 1.5 以前貼的地圖連結是一般網頁卡，換成地點卡 */
  function adopt() { if (S.ro || S.share || S.peek || (WEB.user && !Sync.live)) return; for (const i of [...S.items.values()]) if (i.t === 'card' && i.kind === 'web' && /goo/.test(i.url || '') && classify(i.url).kind === 'gmap') { quiet(i.id, { kind: 'gmap', ...(!i.nm && title({}, i.name)) }); Preview.redraw(i.id); } }

  // ── 全部存進 Google 地圖：Google 會給一個裝著全部地點的連結 ──
  const all = L => [...new Map((L || [...S.items.values()]).filter(i => i.kind === 'gmap' && safeUrl(i.url)).map(i => [urlKey(i.url), i])).values()];
  async function save(items) {
    const L = all(items); if (!L.length) return; if (!WEB.user) return webSignIn(); if (!ready()) return open();
    const wait = toast(`正在請 Google 地圖整理 ${L.length} 個地點…`, null, 9e4), links = [], bad = [];
    try { for (let i = 0; i < L.length; i += 20) { const C = L.slice(i, i + 20), r = await WEB.relay.maps('resolve_maps_urls', { urls: C.map(x => x.url) }), ok = C.filter((x, k) => r.entities?.[k]?.place); bad.push(...C.filter(x => !ok.includes(x))); if (ok.length && safeUrl(r.saveToMapsUrl)) links.push([r.saveToMapsUrl, ok.length]); } }
    catch (e) { return toast(whyMap(e), ['打開設定', open], 12000); } finally { wait.remove(); }
    dialog({ title: '存進 Google 地圖', body: [links.length ? el('p', {}, '按下面的按鈕打開 Google 地圖，地點都在裡面，在那邊存起來就好。') : el('p', {}, 'Google 地圖一個都認不出來。'), el('div', { class: 'row' }, links.map(([u, n]) => el('a', { class: 'btn pri', href: u, target: '_blank', rel: 'noopener' }, icon('map-pin'), `打開 ${n} 個地點`))), links.length > 1 && el('p', { class: 'hint' }, 'Google 一次最多收 20 個，所以分成幾份。'), bad.length > 0 && el('p', { class: 'hint', style: 'margin-top:14px' }, '這幾張存不進去。路線、清單、搜尋結果的連結不是單一地點：'), bad.length > 0 && el('ul', {}, bad.map(i => el('li', {}, U(i.name))))] });
  }

  // ── 設定步驟 ──
  async function open() {
    if (!WEB.user) return webSignIn(); const B = t => el('b', {}, t), out = el('div', { id: 'gw' }), m1 = el('p', { class: 'hint', role: 'status' }), m2 = el('p', { class: 'hint', role: 'status' }), st = {};
    const step = (n, t, ...b) => el('details', { class: 'stg' }, el('summary', {}, el('i', { class: 'num' }, n), B(t), el('span', {})), el('div', { class: 'in' }, b)), note = (m, t, ok) => { m.className = 'hint ' + (ok ? 'yes' : 'no'); m.textContent = Tr(t); }, busy = async (b, f) => { b.disabled = true; try { await f(); } finally { b.disabled = false; } }, link = (t, u, c = '') => el('a', { class: 'btn ' + c, href: u, target: '_blank', rel: 'noopener' }, icon('external-link'), t);
    const code = fetch('relay.txt?v=' + WEB.version).then(r => { if (!r.ok) throw 0; return r.text(); }); code.catch(() => { });
    const kf = el('input', { class: 'fi', id: 'gwk', type: 'password', placeholder: 'AIza…', autocomplete: 'off' }), first = el('div', {}, el('p', {}, '地圖金鑰要放在你自己的轉接站裡，不會寫在網頁上。先把轉接站建好，只要做它的第 1 步。'), el('div', { class: 'row' }, btn('建立轉接站', 'plus', () => { D.close(); WEB.relay.open(); }, 'pri')));
    const renew = el('div', {}, el('p', {}, '你的轉接站是舊版。換成新程式就好，網址不會變。'), el('div', { class: 'row' }, btn('複製程式', 'copy', async () => { try { await navigator.clipboard.writeText(await code); toast('程式複製好了，去 Apps Script 貼上。'); } catch { toast('沒有複製成功，請按「看程式」自己全選複製。'); } }, 'pri'), link('打開 Apps Script', 'https://script.google.com/home'), link('看程式', 'relay.txt')),
      el('ol', { class: 'stp' }, el('li', {}, '打開之前做的那個專案，把編輯區的字', B('全部刪掉'), '，貼上剛才複製的程式。'), el('li', {}, '按編輯區上面的磁碟片圖示 ', B('Save project to Drive（儲存專案）'), '。'), el('li', {}, '右上角藍色 ', B('Deploy（部署）'), ' → ', B('Manage deployments（管理部署作業）'), '。'), el('li', {}, '右上角鉛筆 ', B('Edit（編輯）'), ' → ', B('Version（版本）'), ' 選 ', B('New version（新版本）'), ' → 右下角 ', B('Deploy（部署）'), '。')), el('div', { class: 'row' }, btn('換好了，檢查', 'refresh-cw', e => busy(e.currentTarget, check), 'pri')));
    const S1 = step(1, '轉接站', first, renew, m1), S2 = step(2, '給它 Google 地圖金鑰', el('p', {}, '用 Google 的免費示範金鑰，不用信用卡，一天可以查 100 次。'), el('div', { class: 'row' }, link('取得免費金鑰', KEY_PAGE, 'pri')), el('label', { class: 'lb', for: 'gwk', style: 'margin-top:12px' }, '貼上金鑰（Maps Demo Key）'), kf, el('div', { class: 'row', style: 'margin-top:10px' }, btn('存進轉接站', 'lock', e => busy(e.currentTarget, putKey), 'pri')), m2);
    const show = () => { first.hidden = WEB.relay.on(); renew.hidden = !st.old; [[S1, st.relay && !st.old], [S2, st.key]].forEach(([e, v]) => { e.classList.toggle('done', !!v); $('summary>span', e).textContent = Tr(v ? '完成' : ''); }); S1.open = !st.relay || st.old; S2.open = !!st.relay; };
    async function check() { if (!WEB.relay.on()) return; note(m1, '連接中…', 1); try { const h = await WEB.relay.post({ op: 'hello' }); st.old = !(h.relay >= 3); st.relay = h.relay >= 2; /* 第 2 版查得到地圖，第 3 版多了天氣 */ st.key = !!h.maps; setOn(st.key); note(m1, st.old ? '還是舊版。請確認「版本」有選 New version（新版本）。' : '轉接站是新版，可以查地圖。', !st.old); if (st.key) note(m2, '金鑰已經存好，可以用了。', 1); } catch (e) { note(m1, whyMap(e)); } show(); }
    async function putKey() { const k = kf.value.trim(); if (!st.relay) return note(m2, '請先完成第 1 步。'); if (!/^[\w-]{20,200}$/.test(k)) return note(m2, WEBWHY.relay_gbad); note(m2, '正在請 Google 地圖確認…', 1); try { await WEB.relay.post({ op: 'mapskey', key: k }); kf.value = ''; st.key = true; setOn(1); note(m2, '金鑰可以用。回到卡片按「評分、營業時間、電話」就查得到。', 1); show(); S2.open = true; } catch (e) { note(m2, whyMap(e)); } }
    out.append(el('div', { class: 'flow' }, el('span', {}, icon('map'), '白板'), icon('chevron-right'), el('span', {}, icon('lock'), '你的轉接站'), icon('chevron-right'), el('span', {}, icon('map-pin'), 'Google 地圖')), el('p', { class: 'hint' }, '按了才會把店名送給 Google，查到的內容不會存進白板。設定一次，我的小島、智慧行程、智慧名片、智慧辦公也能一起用。'), S1, S2);
    const D = dialog({ title: 'Google 地圖', wide: true, body: out, foot: ready() && [btn('移除地圖金鑰', 'x', async () => { try { await WEB.relay.post({ op: 'mapskey', key: '' }); setOn(0); D.close(); toast('地圖金鑰已經從轉接站刪掉。'); } catch (e) { note(m2, whyMap(e)); } }, 'dan')] });
    show(); await check(); if (st.old) m1.textContent = '';
  }
  return { ready, title, blank, info, face, view, act, adopt, all, save, open };
})();
