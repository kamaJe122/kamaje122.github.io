// ───────── Notion 轉接站：讓線上版的 Notion 卡片自動更新 ─────────
//   白板 ──登入憑證──▶ 使用者自己的 Google Apps Script（relay.txt） ──金鑰──▶ Notion 官方介面
//   金鑰只存在使用者的 Apps Script 裡；這裡只記得轉接站的網址（跟著帳號同步，不會寫進備份檔）
const NOTION = new Set(['notion', 'ndb', 'npg']);
Object.assign(WEBWHY, {
  relay_offline: '現在沒有網路。', relay_slow: 'Notion 轉接站太久沒有回應，等一下會自動再試。',
  relay_down: '連不到 Notion 轉接站。多半是部署時 Who has access（誰可以存取）沒有選 Anyone（所有人），或是網址貼錯了。',
  relay_login: '轉接站查不到你的登入，請把白板登出再登入一次。', relay_notyou: '這個轉接站是另一個 Google 帳號建的。請用建立它的那個帳號登入白板。',
  relay_nokey: '轉接站裡還沒有 Notion 金鑰。', relay_badkey: 'Notion 不接受這把金鑰。請確認有整段複製，開頭是 ntn_。', relay_expired: 'Notion 金鑰過期或被撤銷了，請換一把新的。',
  relay_quota: '今天問 Notion 的次數用完了，明天會自動恢復。', relay_scope: '轉接站的授權沒有給齊。請到 Apps Script 重新部署一次，出現勾選畫面時全部勾起來。',
  relay_old: '轉接站是舊版，還不會查地圖。到設定 → Google 地圖，照步驟換成新程式。', relay_gkey: '轉接站裡還沒有 Google 地圖金鑰。', relay_gbad: '金鑰不對，請重新複製貼上一次。', relay_gquota: '今天查 Google 地圖的免費次數用完了，明天會恢復。', relay_gdown: 'Google 地圖暫時沒有回應，請晚點再試。',
  relay_goff: '這把金鑰不能用在 Google 地圖 MCP。請用 Maps Demo Key，或在 Google Cloud 啟用「Maps Grounding Lite API」。',
  notion_404: '這把金鑰看不到這一頁。可能在另一個 Notion 工作區，或還沒分享給它。', notion_403: '這把金鑰沒有讀取內容的權限。',
});
WEB.relay = (() => {
  const RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,200}\/exec$/; let was = null, told = '', lastOk = 0;
  const url = () => { const u = S.settings?.relay ?? LS.get('relay'); return WEB.user && typeof u === 'string' && RE.test(u) ? u : null; }, on = () => !!url();
  function save(u) { S.settings = { ...S.settings, relay: u || '' }; LS.set('relay', u || ''); Sync.db?.doc('meta/settings').set(S.settings).catch(() => { }); told = ''; wake(true); }
  /** 設定從雲端同步進來、或剛設好時：重新抓看得到的 Notion 卡片 */
  function wake(force) { if (S.settings?.relay != null) LS.set('relay', S.settings.relay); const u = url(); if (u === was && !force) return; was = u; meta.clear(); Preview.fresh(); webMiss(); }

  // ── 跟轉接站說話：很短時間內的問題合併成一次 ──
  async function post(o, u = url()) {
    if (!u) throw { code: 'relay_down' }; const t = await WEB.idToken().catch(() => null); if (!t) throw { code: navigator.onLine ? 'signin' : 'relay_offline' };
    const ac = new AbortController(), T = setTimeout(() => ac.abort(), 80000); let r, j;
    try { r = await fetch(u, { method: 'POST', body: JSON.stringify({ ...o, t }), signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }); j = await r.json(); }
    catch { throw { code: !navigator.onLine ? 'relay_offline' : ac.signal.aborted ? 'relay_slow' : 'relay_down' }; } finally { clearTimeout(T); }
    if (!j?.ok) throw { code: 'relay_' + (/^maps/.test(o.op) && j?.relay < 2 ? 'old' : j?.code || 'down'), message: j?.message }; return j;
  }
  const Q = []; let qt = 0;
  const call = (p, q, b) => new Promise((ok, no) => { Q.push({ c: { p, ...(q && { q }), ...(b && { b }) }, ok, no }); qt ||= setTimeout(flush, 40); });
  async function flush() {
    const L = Q.splice(0, 30); qt = Q.length ? setTimeout(flush, 0) : 0;
    try { const j = await post({ calls: L.map(x => x.c) }); lastOk = Date.now(); told = ''; L.forEach((x, i) => { const r = j.r[i]; r.s === 200 ? x.ok(r.b) : x.no({ code: { 401: 'relay_expired', 403: 'notion_403', 404: 'notion_404', 429: 'rate_limited' }[r.s] || 'tool_error', message: r.m || r.c }); }); }
    catch (e) { L.forEach(x => x.no(e)); }
  }

  // ── 把 Notion 官方格式換成卡片用的格式 ──
  const TY = { rich_text: 'text', people: 'person' }, nm = n => n === 'url' || n === 'id' ? n + '\u200b' : n, dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
  const rt = a => (a || []).map(x => x.plain_text ?? x.text?.content ?? '').join(''), emoji = i => i?.type === 'emoji' && i.emoji.length < 9 ? i.emoji : undefined, k32 = s => String(s || '').replace(/-/g, '').replace(/^view:\/\//, '');
  const day = d => !d?.start ? null : [d.start, d.end].filter(Boolean).map(x => x.length > 10 ? fmtDate(x) : x.replace(/-/g, '/')).join(' – ');
  /** 一個欄位的值 → 文字、數字或清單 */
  function one(p) {
    const v = p?.[p.type]; if (v == null) return null; switch (p.type) {
      case 'title': case 'rich_text': return rt(v); case 'select': case 'status': return v.name; case 'multi_select': return v.map(x => x.name); case 'date': return day(v); case 'checkbox': return v ? '__YES__' : '__NO__';
      case 'people': return v.map(u => u.name || '（沒有名字）'); case 'created_by': case 'last_edited_by': return v.name || null; case 'files': return v.map(f => f.name || '檔案'); case 'relation': return v.map(x => 'https://www.notion.so/' + k32(x.id));
      case 'unique_id': return v.number == null ? null : (v.prefix ? v.prefix + '-' : '') + v.number; case 'verification': return { verified: '已驗證', expired: '驗證過期' }[v.state] || null; case 'place': return v.name || v.address || null;
      case 'formula': case 'rollup': { const x = v[v.type]; if (x == null) return null; if (v.type === 'boolean') return x ? '是' : '否'; if (v.type === 'date') return day(x); if (v.type === 'array') return [...new Set(x.flatMap(y => one(y) ?? []).map(y => y === '__YES__' ? '是' : y === '__NO__' ? '否' : y))]; return typeof x === 'object' ? null : x; }
      default: return typeof v === 'object' ? null : v;
    }
  }
  function rowOf(pg) {
    const r = {}; for (const [k, p] of Object.entries(pg.properties || {})) { const n = nm(k); if (p.type === 'date') { if (p.date) { r[`date:${n}:start`] = p.date.start; if (p.date.end) r[`date:${n}:end`] = p.date.end; r[`date:${n}:is_datetime`] = p.date.start.length > 10 ? 1 : 0; } continue; } const v = one(p); if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) r[n] = typeof v === 'string' ? v.slice(0, 2000) : v; }
    r.url = pg.url; return r;
  }
  /** 圖片網址帶有一小時就失效的簽章，拿掉，內容才能比對有沒有真的改變 */
  const clean = s => String(s || '').replace(/(https:\/\/[^\s)"'?]+)\?[^\s)"']*X-Amz-[^\s)"']*/g, '$1').slice(0, 60000);

  const meta = new Map(), old = (k, force, f) => { const m = meta.get(k); if (m && Date.now() - m.at < (force ? 5000 : 6e5)) return m.p; const p = f(); meta.set(k, { at: Date.now(), p }); p.catch(() => meta.delete(k)); return p; }; // 欄位和檢視不常改，10 分鐘內不重問
  const source = (id, force) => old('s' + id, force, async () => { const P = Object.values((await call('data_sources/' + id)).properties || {}); return { ids: new Map(P.map(p => [dec(p.id), nm(p.name)])), schema: Object.fromEntries(P.map(p => [nm(p.name), { name: nm(p.name), type: TY[p.type] || p.type, ...(p[p.type]?.options && { options: p[p.type].options.map(o => ({ name: o.name, color: o.color })) }) }])) }; });
  const base = (id, force) => old('d' + id, force, async () => { const [d, l] = await Promise.all([call('databases/' + id), call('views', { database_id: id }).catch(e => { if (/^relay_/.test(e.code)) throw e; return { results: [] }; })]), v = await Promise.all((l.results || []).slice(0, 16).map(x => call('views/' + x.id).catch(() => null))); return { d, vs: v.filter(x => x?.name != null && !['form', 'dashboard'].includes(x.type)) }; });
  async function rowsOf(sid, v) {
    const q = b => call(`data_sources/${sid}/query`, null, { page_size: 100, ...b }); if (!v?.filter && !v?.sorts?.length) return q();
    try { return await q({ ...(v.filter && { filter: v.filter }), ...(v.sorts?.length && { sorts: v.sorts }) }); } catch (e) {
      if (e.code !== 'tool_error') throw e; const [all, l] = await Promise.all([q(), call(`views/${v.id}/queries`, null, { page_size: 100 })]), by = new Map(all.results.map(r => [r.id, r])); return { results: l.results.map(r => by.get(r.id)).filter(Boolean), has_more: all.has_more || l.has_more }; // 有些篩選條件不能直接拿來查，改請 Notion 照檢視列出順序
    }
  }
  async function page(it, id, force) {
    const [p, m] = await Promise.all([call('pages/' + id), call(`pages/${id}/markdown`, { markdown_version: 'v2' })]), ds = p.parent?.data_source_id, s = ds && await source(ds, force).catch(() => null), t = Object.values(p.properties || {}).find(x => x.type === 'title');
    return { patch: { kind: 'npg', name: rt(t?.title) || it.name, ic: emoji(p.icon) }, data: { md: clean(m.markdown), ...(s ? { schema: s.schema, row: rowOf(p) } : 0) } };
  }
  async function db(it, id, force) {
    const B = await base(id, force), had = (Preview.data(it.id)?.views || []).map(v => k32(v.u)), at = v => { const i = had.indexOf(k32(v.id)); return i < 0 ? 1e3 : i; }, vs = B.vs.map((v, i) => [at(v), i, v]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]); // 檢視的順序照原本的，切到第幾個才不會跑掉
    const find = k => k ? vs.findIndex(v => k32(v.id) === k) : -1; let i = it.dv != null ? find(had[it.dv]) : -1; if (i < 0 && it.dv != null && !had.length && vs[it.dv]) i = it.dv; if (i < 0) i = find(new URL(it.url).searchParams.get('v')); if (i < 0) i = 0;
    const v = vs[i], sid = v?.data_source_id || B.d.data_sources?.[0]?.id; if (!sid) throw { code: 'notion_404' }; const [s, r] = await Promise.all([source(sid, force), rowsOf(sid, v)]), n = (id, name) => s.ids.get(dec(id || '')) || (name && nm(name));
    return { patch: { kind: 'ndb', name: rt(B.d.title) || it.name, ic: emoji(B.d.icon), ...(i !== (it.dv || 0) ? { dv: i } : 0) }, data: { schema: s.schema, views: vs.map(v => { const c = v.configuration || {}, by = n(c.date_property_id, c.date_property_name), g = n(c.group_by?.property_id, c.group_by?.property_name); return { u: 'view://' + v.id, name: v.name, type: v.type, dp: (c.properties || []).filter(p => p.visible !== false).map(p => n(p.property_id, p.property_name)).filter(Boolean), ...(by && { by }), ...(g && { gb: { property: g } }) }; }), rows: r.results.filter(p => p.object === 'page').map(rowOf), more: !!r.has_more, ds: sid } };
  }
  async function load(it, force) {
    const id = it.ref; if (!/^[0-9a-f]{32}$/i.test(id || '')) throw { code: 'tool_error', message: '這個網址裡看不出是哪一頁' }; const F = it.kind === 'ndb' || (it.kind === 'notion' && /[?&]v=/.test(it.url)) ? [db, page] : [page, db];
    try { return await F[0](it, id, force); } catch (e) { if (!['notion_404', 'tool_error'].includes(e?.code)) throw e; try { return await F[1](it, id, force); } catch (f) { throw /^relay_/.test(f?.code) ? f : e.code === 'notion_404' ? e : f; } }
  }
  const lanes = [0, 0, 0].map(() => Promise.resolve()); let ln = 0;
  const cover = u => { const i = ln++ % 3, p = lanes[i].then(() => post({ op: 'cover', url: u })); lanes[i] = p.catch(() => { }); return p; }; // 一次最多抓三個
  const body = async u => clean((await call(`pages/${k32(u).match(/[0-9a-f]{32}(?![0-9a-f])/)?.[0]}/markdown`, { markdown_version: 'v2' })).markdown);

  // ── 內容有變才存進卡片，其他裝置和沒網路時也看得到 ──
  function fit(d) { for (let i = 0; i < 12 && JSON.stringify(d).length > 240000; i++) d = d.rows ? { ...d, rows: d.rows.slice(0, Math.ceil(d.rows.length * .7)), more: true } : { ...d, md: d.md.slice(0, Math.ceil(d.md.length * .7)) }; return d; }
  function keep(id, d, n = 0) { const it = get(id); if (!it) return; if (!Sync.live) return void (n < 20 && setTimeout(() => keep(id, d, n + 1), 3000)); /* 還沒跟雲端對過之前不寫，免得蓋掉別台剛搬動的位置 */ const s = fit(d); if (JSON.stringify(it.snap?.d) !== JSON.stringify(s)) quiet(id, { snap: { at: Date.now(), d: s } }); }
  /** 整個轉接站的問題只說一次，不要每張卡片都寫 */
  function failed(e) { if (!/^(relay_|signin$)/.test(e?.code || '')) return false; if (e.code !== told && !['relay_offline', 'relay_slow'].includes(e.code)) { told = e.code; if (!$('#rw')) toast(why(e, 'Notion'), ['打開設定', open], 12000); } return true; }

  // ── 設定步驟 ──
  const lk = (t, u, c = '') => el('a', { class: 'btn ' + c, href: u, target: '_blank', rel: 'noopener' }, icon('external-link'), t), B = t => el('b', {}, t);
  async function open() {
    const code = fetch('relay.txt?v=' + WEB.version).then(r => { if (!r.ok) throw 0; return r.text(); }); code.catch(() => { }); const ticks = new Set(LS.get('rw', [])), st = { relay: null, key: null }, out = el('div', { id: 'rw' });
    const tick = (id, ...x) => { const i = el('input', { type: 'checkbox', ...(ticks.has(id) ? { checked: true } : 0), onchange: () => { i.checked ? ticks.add(id) : ticks.delete(id); LS.set('rw', [...ticks]); } }); return el('label', { class: 'tg' }, i, el('span', {}, x)); };
    const uf = el('input', { class: 'fi', id: 'rwu', type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off', value: url() || '' }), kf = el('input', { class: 'fi', id: 'rwk', type: 'password', placeholder: 'ntn_…', autocomplete: 'off' }), m1 = el('p', { class: 'hint', role: 'status' }), m2 = el('p', { class: 'hint', role: 'status' }), res = el('div', { role: 'status' });
    const step = (n, t, ...b) => el('details', { class: 'stg', id: 'rw' + n }, el('summary', {}, el('i', { class: 'num' }, n), B(t), el('span', {})), el('div', { class: 'in' }, b)), say = (m, t, ok) => { m.className = 'hint ' + (ok ? 'yes' : 'no'); m.textContent = t; }, busy = async (b, f) => { b.disabled = true; try { await f(); } finally { b.disabled = false; } };
    const S1 = step(1, '建立轉接站（Google）', el('div', { class: 'row' }, btn('複製程式', 'copy', async () => { try { await navigator.clipboard.writeText(await code); toast('程式複製好了，去 Apps Script 貼上。'); } catch { toast('沒有複製成功，請按「看程式」自己全選複製。'); } }, 'pri'), lk('打開 Apps Script', 'https://script.google.com/home/projects/create'), lk('看程式', 'relay.txt')),
      tick('a', '在電腦上做比較順。中間的編輯區會有一小段原本的字，', B('全部刪掉'), '，貼上剛才複製的程式。'), tick('b', '按編輯區上面的磁碟片圖示 ', B('Save project to Drive（儲存專案）'), '。'), tick('c', '右上角藍色 ', B('Deploy（部署）'), ' → ', B('New deployment（新增部署作業）'), '。'), tick('d', '左上角齒輪 ', B('Select type（選取類型）'), ' → ', B('Web app（網頁應用程式）'), '。'),
      tick('e', B('Execute as（執行身分）'), ' 選 ', B('Me（我）'), '；', B('Who has access（誰可以存取）'), ' 選 ', B('Anyone（所有人）'), '。'), tick('f', '右下角 ', B('Deploy（部署）'), ' → ', B('Authorize access（授予存取權）'), ' → 選你登入白板的同一個 Google 帳號。'), tick('g', '看到 ', B("Google hasn't verified this app（Google 尚未驗證這個應用程式）"), '：因為是你自己剛做的程式。按左下 ', B('Advanced（進階）'), ' → ', B('Go to …（前往…）'), ' → ', B('Allow（允許）'), '；有勾選框就全部勾。'), tick('h', '複製 ', B('Web app（網頁應用程式）'), ' 底下、結尾是 /exec 的網址，貼到這裡：'),
      el('label', { class: 'lb', for: 'rwu' }, '轉接站網址'), uf, el('div', { class: 'row', style: 'margin-top:10px' }, btn('連接', 'link', e => busy(e.currentTarget, connect), 'pri')), m1);
    const S2 = step(2, '給它 Notion 金鑰', el('p', {}, '金鑰就像鑰匙，讓轉接站能看你的 Notion。它會直接送進你自己的轉接站，白板不會留。'), tick('k', '打開 Notion → 左上角工作區名稱 → ', B('Settings（設定）'), ' → ', B('Connections（連接）'), ' → ', B('Go to developer portal（前往開發者入口）'), '。'), tick('l', '左邊 ', B('Personal access tokens（個人存取金鑰）'), ' → ', B('New token（新增金鑰）'), '。'), tick('m', B('Name（名稱）'), ' 填「KM 白板」；', B('Capabilities（功能）'), ' 只勾 ', B('Notion API'), '；', B('Expiration（到期）'), ' 選 ', B('1 year（1 年）'), '。'), tick('n', '按 ', B('Create token（建立金鑰）'), '，複製那串 ntn_ 開頭的字，貼到這裡。它只會出現這一次。'),
      el('label', { class: 'lb', for: 'rwk' }, 'Notion 金鑰'), kf, el('div', { class: 'row', style: 'margin-top:10px' }, btn('存進轉接站', 'lock', e => busy(e.currentTarget, putKey), 'pri'), lk('Notion 官方說明', 'https://developers.notion.com/guides/get-started/personal-access-tokens')), m2);
    const S3 = step(3, '測試', el('p', {}, '把這塊白板上的每張 Notion 卡片都實際抓一次，看不到的會寫出原因。'), el('div', { class: 'row' }, btn('開始測試', 'refresh-cw', e => busy(e.currentTarget, test), 'pri')), res);
    const show = () => { [[S1, st.relay], [S2, st.key], [S3, st.done]].forEach(([e, v]) => { e.classList.toggle('done', !!v); $('summary>span', e).textContent = Tr(v ? '完成' : ''); }); const next = !st.relay ? S1 : !st.key ? S2 : S3; for (const s of [S1, S2, S3]) s.open = s === next; };
    async function connect() { const u = uf.value.trim().replace(/[?#].*$/, ''); if (!RE.test(u)) return say(m1, /\/dev$/.test(u) ? '這是測試用的網址。請複製結尾是 /exec 的那一個。' : '這不是轉接站的網址。它的開頭是 https://script.google.com/macros/s/，結尾是 /exec。'); say(m1, '連接中…', 1); try { const h = await post({ op: 'hello' }, u); save(u); st.relay = true; st.key = h.key; say(m1, '已經連上你的轉接站。', 1); show(); } catch (e) { say(m1, why(e, 'Notion')); } }
    async function putKey() { const k = kf.value.trim(); if (!on()) return say(m2, '請先完成第 1 步。'); if (!/^(ntn_|secret_)[\w-]{20,}$/.test(k)) return say(m2, why({ code: 'relay_badkey' })); say(m2, '正在請 Notion 確認…', 1); try { const h = await post({ op: 'key', key: k }); kf.value = ''; st.key = true; say(m2, '金鑰存好了' + (h.space ? `（工作區：${h.space}）` : '') + '。', 1); show(); test(); } catch (e) { say(m2, why(e, 'Notion')); } }
    async function test() {
      const L = [...S.items.values()].filter(i => i.t === 'card' && NOTION.has(i.kind)); if (!L.length) return res.replaceChildren(el('p', { class: 'hint yes' }, '轉接站已經可以用。這塊白板還沒有 Notion 卡片，貼上 Notion 網址就會自動顯示內容。')), st.done = true, show();
      const li = new Map(L.map(i => [i.id, el('li', {}, '… ', U(i.name))])), sum = el('p', { class: 'hint' }, `正在讀 ${L.length} 張卡片…`); res.replaceChildren(sum, el('ul', { class: 'rwl' }, [...li.values()])); let good = 0, stop = null;
      await Promise.all(L.map(async i => { try { await load(i, true); good++; li.get(i.id).replaceChildren(icon('check'), el('span', {}, U(i.name))); li.get(i.id).className = 'yes'; } catch (e) { if (/^relay_/.test(e?.code)) stop = e; li.get(i.id).replaceChildren(icon('x'), el('span', {}, B(U(i.name)), el('br'), why(e, 'Notion'))); li.get(i.id).className = 'no'; } }));
      if (stop) return res.replaceChildren(el('p', { class: 'hint no' }, why(stop, 'Notion'))); sum.className = 'hint ' + (good === L.length ? 'yes' : 'no'); sum.textContent = Tr(good === L.length ? `${good} 張 Notion 卡片都讀得到，之後會自動更新。` : `讀得到 ${good} 張，${L.length - good} 張看不到（保留上次的內容）。`); st.done = good > 0; $('summary>span', S3).textContent = `${good}／${L.length}`; S3.classList.toggle('done', good === L.length); wake(true);
    }
    out.append(el('div', { class: 'flow' }, el('span', {}, icon('map'), '白板'), icon('chevron-right'), el('span', {}, icon('lock'), '你的轉接站'), icon('chevron-right'), el('span', {}, el('b', { class: 'n' }, 'N'), 'Notion')), el('p', { class: 'hint' }, '免費，設定一次就好。轉接站在你自己的 Google 帳號裡，只能讀 Notion，不會改到內容。勾選的進度會記在這台裝置。'), S1, S2, S3);
    dialog({ title: 'Notion 自動更新', wide: true, body: out, foot: [btn('重新勾選', 'refresh-cw', () => { ticks.clear(); LS.set('rw', []); out.querySelectorAll('input[type=checkbox]').forEach(i => i.checked = false); }), on() && btn('關掉自動更新', 'x', async () => { if (await confirmDlg('關掉 Notion 自動更新？', '卡片會停在現在的內容，轉接站裡的 Notion 金鑰也會刪掉。之後要再開，得重新給一次金鑰。', '關掉')) { await post({ op: 'forget' }).catch(() => { }); save(''); toast('已經關掉。Notion 那邊的金鑰也可以到 Personal access tokens（個人存取金鑰）撤銷。', null, 9000); document.querySelector('#rw')?.closest('.dlg')?.querySelector('header>.ib')?.click(); } }, 'dan')] });
    show(); if (on()) try { const h = await post({ op: 'hello' }); st.relay = true; st.key = h.key; if (h.s === 401) say(m2, why({ code: 'relay_expired' })); show(); } catch (e) { say(m1, why(e, 'Notion')); }
  }
  /** Google 地圖（轉接站第 2 版才有） */
  const maps = async (tool, a) => (await post({ op: 'maps', tool, a })).m;
  return { url, on, wake, load, body, cover, keep, failed, open, post, maps, get lastOk() { return lastOk; } };
})();
