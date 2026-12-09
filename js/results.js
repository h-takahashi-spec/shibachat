// 柴チャット：結果・分析ページ
(function () {
  const params = new URLSearchParams(location.search);
  const API = params.get('api') || (window.CONFIG && window.CONFIG.GAS_URL) || '';
  const $ = (id) => document.getElementById(id);
  const CONDS = ['shiba', 'man'];
  const LABEL = { shiba: '柴犬', man: '大人の男性' };
  const Q_IDS = ['q_friendly', 'q_easy', 'q_human', 'q_fun'];
  let QUESTIONS = (window.CONFIG && window.CONFIG.QUESTIONS) || [];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let RAW = null, D = null, KEY = '', DEMO = false;

  /* ================= 通信 ================= */
  async function call(action, body) {
    if (!API) throw new Error('config.js の GAS_URL が未設定です（または ?api= を付けてください）');
    // 授業中で混み合っていても読めるよう、混雑エラーは数回送り直す
    let last;
    for (let i = 0; i < 4; i++) {
      try {
        const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, key: KEY }, body)) });
        let j; try { j = await res.json(); } catch (e) { throw Object.assign(new Error('サーバーが混み合っています'), { retry: true }); }
        if (!j.ok) throw Object.assign(new Error(j.error || '通信エラー'), { retry: !!j.retry });
        return j;
      } catch (e) {
        last = e;
        if (e.retry === false || i === 3) break;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** i + Math.random() * 1000));
      }
    }
    throw last;
  }

  /* ================= ログイン ================= */
  try { $('key').value = localStorage.getItem('sc_admin') || ''; } catch (e) {}
  $('btnLogin').onclick = async () => {
    KEY = $('key').value.trim(); $('errLogin').textContent = '';
    $('btnLogin').disabled = true;
    try { RAW = await call('data', {}); try { localStorage.setItem('sc_admin', KEY); } catch (e) {} enter(); }
    catch (e) { $('errLogin').textContent = e.message; }
    finally { $('btnLogin').disabled = false; }
  };
  $('key').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnLogin').click(); });
  $('btnDemo').onclick = () => { DEMO = true; RAW = makeDemo(); $('demoBar').hidden = false; enter(); };

  function enter() { $('loginView').hidden = true; $('app').hidden = false; build(); }
  $('btnReload').onclick = async () => {
    if (DEMO) return build();
    $('btnReload').disabled = true;
    try { RAW = await call('data', {}); build(); } catch (e) { alert(e.message); } finally { $('btnReload').disabled = false; }
  };
  $('incTest').onchange = build;
  $('verSel').onchange = build;
  document.querySelectorAll('#tabs button').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === b.dataset.t));
  });

  /* ================= データの整理 ================= */
  const isTrue = (v) => v === true || v === 'TRUE' || v === 'true';

  function prepare() {
    const inc = $('incTest').checked;
    const ver = $('verSel').value;
    const keep = (r) => (inc || !isTrue(r.is_test)) && (!ver || String(r.settings_ver) === ver);
    const cls = {};
    (RAW.classifications || []).forEach((c) => { cls[c.session_id + '|' + c.turn] = c; });
    const P = {};
    (RAW.participants || []).filter(keep).forEach((p) => {
      if (!CONDS.includes(p.condition)) return;
      P[p.session_id] = { id: p.session_id, nick: p.nickname, cond: p.condition, time: p.timestamp, msgs: [], user: [], survey: null };
    });
    (RAW.messages || []).forEach((m) => {
      const p = P[m.session_id]; if (!p) return;
      const o = { turn: Number(m.turn), role: m.role, text: String(m.text || ''), source: m.source, c: m.role === 'user' ? cls[m.session_id + '|' + m.turn] || null : null };
      p.msgs.push(o); if (m.role === 'user') p.user.push(o);
    });
    (RAW.surveys || []).forEach((s) => { const p = P[s.session_id]; if (p) p.survey = s; });
    const list = Object.values(P);
    list.forEach((p) => { p.msgs.sort((a, b) => a.turn - b.turn || (a.role === 'user' ? -1 : 1)); p.user.sort((a, b) => a.turn - b.turn); });
    const active = list.filter((p) => p.user.length > 0);
    const cats = RAW.categories || DEFAULT_CATS;
    return { all: list, active, cats, byCond: (arr, c) => arr.filter((p) => p.cond === c) };
  }

  /* ================= 描画 ================= */
  function build() {
    if (RAW.settings && RAW.settings.questions) QUESTIONS = Q_IDS.map((id, i) => ({ id, text: RAW.settings.questions[i] || '' })).filter((q) => q.text);
    // 設定の版の選択肢
    const vers = [...new Set((RAW.participants || []).map((p) => p.settings_ver).filter((v) => v !== '' && v != null))].sort((a, b) => a - b);
    const cur = $('verSel').value;
    $('verSel').innerHTML = '<option value="">すべての版</option>' + vers.map((v) => `<option value="${esc(v)}">版 ${esc(v)}</option>`).join('');
    $('verSel').value = vers.map(String).includes(cur) ? cur : '';
    D = prepare();
    const n = (c) => D.byCond(D.active, c).length;
    $('meta').textContent = `参加者 ${D.active.length}人（柴犬 ${n('shiba')}・男性 ${n('man')}）／ 発話 ${D.active.reduce((s, p) => s + p.user.length, 0)}件` + (DEMO ? ' ／ デモ' : '');
    $('legendTop').innerHTML = CONDS.map((c) => `<span><span class="sw" style="background:var(--${c})"></span>${LABEL[c]}（${n(c)}人）</span>`).join('');
    renderOverview(); renderTopic(); renderWords(); renderImpr(); renderConvTable(); $('summary').textContent = buildSummary();
    if (!SET_LOADED) fillSettings(RAW.settings || DEMO_SETTINGS());
  }

  // ---------- 概要 ----------
  function perP(fn) { return CONDS.map((c) => D.byCond(D.active, c).map(fn).filter((v) => v != null && !isNaN(v))); }
  function tile(label, unit, arrs, digits = 1) {
    const [a, b] = arrs, t = welch(a, b);
    const v = (x) => x.length ? mean(x).toFixed(digits) : '—';
    const st = t ? `差の検定：t(${t.df.toFixed(1)}) = ${t.t.toFixed(2)}, ${pTxt(t.p)}, d = ${t.d.toFixed(2)}` : '人数が足りないため検定なし';
    return `<div class="card tile"><div class="lab">${label}</div><div class="vals">
      <div><span class="sw" style="background:var(--shiba)"></span><span class="v">${v(a)}<small>${unit}</small></span></div>
      <div><span class="sw" style="background:var(--man)"></span><span class="v">${v(b)}<small>${unit}</small></span></div></div>
      <div class="stat ${t && t.p < .05 ? 'sig' : ''}">${st}</div></div>`;
  }
  function renderOverview() {
    $('tiles').innerHTML =
      tile('1人あたりの発言数', '回', perP((p) => p.user.length)) +
      tile('1発言あたりの文字数', '字', perP((p) => mean(p.user.map((m) => [...m.text].length)))) +
      tile('1人あたりの総文字数', '字', perP((p) => sum(p.user.map((m) => [...m.text].length))), 0) +
      tile('「？」で終わる発言の割合', '%', perP((p) => 100 * p.user.filter((m) => /[?？]\s*$/.test(m.text)).length / p.user.length), 0);
  }

  // ---------- 話題 ----------
  function renderTopic() {
    const users = D.active.flatMap((p) => p.user.map((m) => Object.assign({ cond: p.cond }, m)));
    const done = users.filter((m) => m.c).length;
    const srcs = [...new Set(users.filter((m) => m.c).map((m) => m.c.source))];
    $('classCap').textContent = `分類済み ${done} / ${users.length} 発話` + (srcs.length ? `（方法：${srcs.map((s) => s === 'gpt' ? 'GPT' : 'キーワードの簡易分類').join('・')}）` : '') +
      (RAW.hasKey === false && !DEMO ? '　※ API キーが未設定なので、キーワードによる簡易分類になります' : '');
    $('btnClassify').disabled = DEMO || done === users.length;

    const cats = D.cats;
    const cnt = CONDS.map((c) => cats.map((k) => users.filter((m) => m.cond === c && m.c && m.c.category === k).length));
    const tot = cnt.map((r) => sum(r));
    if (!tot[0] && !tot[1]) {
      $('catChart').innerHTML = $('firstChart').innerHTML = '<p class="note">まだ分類されていません。上の「未分類を分類する」を押してください。</p>';
      $('capCat').textContent = ''; $('topicTiles').innerHTML = ''; return;
    }
    const chi = chiSq(cnt);
    $('capCat').innerHTML = `各条件の全発話のうち、その話題の発話の割合。● は残差分析で |z|≧1.96 の話題。全体の χ² 検定：χ²(${chi.df}) = ${chi.x2.toFixed(1)}, ${pTxt(chi.p)}` +
      '<br>※ 1人が何度も同じ話題を話すと発話どうしが独立でないので、p は目安として見てください。';
    $('catChart').innerHTML = hbars(cats.map((k, i) => ({
      name: k, hot: Math.abs(chi.res[0][i]) >= 1.96,
      vals: CONDS.map((c, j) => ({ cond: c, v: tot[j] ? cnt[j][i] / tot[j] : 0, tip: `${k}・${LABEL[c]}：${cnt[j][i]}件 / ${tot[j]}件（${pct(tot[j] ? cnt[j][i] / tot[j] : 0)}）<br>調整済み残差 z = ${chi.res[j][i].toFixed(2)}` }))
    })), (v) => pct(v));

    // 最初の話題
    const firsts = CONDS.map((c) => D.byCond(D.active, c).map((p) => { const m = p.user.find((u) => u.c && u.c.category !== 'あいさつ・相づち'); return m ? m.c.category : null; }).filter(Boolean));
    const fcats = cats.filter((k) => k !== 'あいさつ・相づち' && firsts.some((f) => f.includes(k)));
    $('firstChart').innerHTML = fcats.length ? hbars(fcats.map((k) => ({
      name: k, vals: CONDS.map((c, j) => { const n = firsts[j].filter((x) => x === k).length; return { cond: c, v: firsts[j].length ? n / firsts[j].length : 0, tip: `${k}・${LABEL[c]}：${n}人 / ${firsts[j].length}人` }; })
    })), (v) => pct(v)) : '<p class="note">データがありません</p>';

    const pc = (fn) => perP((p) => { const cl = p.user.filter((m) => m.c); return cl.length ? fn(cl) : null; });
    $('topicTiles').innerHTML =
      tile('自己開示の深さ（0〜2の平均）', '', pc((cl) => mean(cl.map((m) => Number(m.c.disclosure) || 0))), 2) +
      tile('深い自己開示（2）をした発言の割合', '%', pc((cl) => 100 * cl.filter((m) => Number(m.c.disclosure) === 2).length / cl.length), 0) +
      tile('敬語（です・ます）の発言の割合', '%', pc((cl) => 100 * mean(cl.map((m) => Number(m.c.polite)))), 0) +
      tile('ハル自身についての発言の割合', '%', pc((cl) => 100 * cl.filter((m) => m.c.category === '相手（ハル）について').length / cl.length), 0);
  }

  $('btnClassify').onclick = async () => {
    const btn = $('btnClassify'); btn.disabled = true; $('prog').hidden = false;
    const bar = $('prog').querySelector('i');
    let first = null, left = 1;
    try {
      while (left > 0) {
        const r = await call('classify', { includeTest: $('incTest').checked });
        left = r.remaining; if (first == null) first = left + 1;
        bar.style.width = (100 * (first - left) / first) + '%';
        btn.textContent = left > 0 ? `分類中…（残り ${left} 人）` : '分類しました';
      }
      RAW = await call('data', {}); build();
    } catch (e) { alert('分類が止まりました：' + e.message + '\nもう一度押すと続きから分類します。'); }
    finally { btn.textContent = '未分類を分類する'; setTimeout(() => { $('prog').hidden = true; bar.style.width = 0; }, 800); renderTopic(); }
  };

  // ---------- ことば ----------
  let WORDDATA = null;
  function renderWords() {
    const docs = D.active.flatMap((p) => p.user.map((m) => ({ cond: p.cond, nick: p.nick, text: m.text, toks: tokenize(m.text) })));
    const cnt = { shiba: {}, man: {} }, tot = { shiba: 0, man: 0 }, people = {};
    D.active.forEach((p) => p.user.forEach((m) => tokenize(m.text).forEach((w) => { (people[w] = people[w] || new Set()).add(p.id); })));
    docs.forEach((d) => d.toks.forEach((w) => { cnt[d.cond][w] = (cnt[d.cond][w] || 0) + 1; tot[d.cond]++; }));
    const vocab = new Set([...Object.keys(cnt.shiba), ...Object.keys(cnt.man)]);
    const N = tot.shiba + tot.man, rows = [];
    vocab.forEach((w) => {
      const yi = cnt.shiba[w] || 0, yj = cnt.man[w] || 0;
      if (yi + yj < 2 || (people[w] && people[w].size < 2)) return;
      const a = 0.1 * (yi + yj), a0 = 0.1 * N; // 全体の頻度を弱い事前分布にした重みつき対数オッズ比（Monroe et al., 2008）
      const d = Math.log((yi + a) / (tot.shiba + a0 - yi - a)) - Math.log((yj + a) / (tot.man + a0 - yj - a));
      const z = d / Math.sqrt(1 / (yi + a) + 1 / (yj + a));
      rows.push({ w, yi, yj, z });
    });
    WORDDATA = docs;
    const mk = (arr, c) => {
      if (!arr.length) return '<p class="note">差のあることばはまだありません</p>';
      const mx = Math.max(...arr.map((r) => Math.abs(r.z)));
      return arr.map((r) => `<div class="w" data-w="${esc(r.w)}" data-tip="${esc(r.w)}：柴犬 ${r.yi}回 / 男性 ${r.yj}回<br>z = ${r.z.toFixed(2)}${Math.abs(r.z) >= 1.96 ? '（偶然では起きにくい差）' : ''}">
        <span class="t">${esc(r.w)}${Math.abs(r.z) >= 1.96 ? ' <b style="color:var(--sig)">*</b>' : ''}</span>
        <span class="b bar ${c}" style="width:${Math.max(3, 100 * Math.abs(r.z) / mx)}%"></span>
        <span class="n">${c === 'shiba' ? r.yi : r.yj}回</span></div>`).join('');
    };
    $('wShiba').innerHTML = mk(rows.filter((r) => r.z > 0).sort((a, b) => b.z - a.z).slice(0, 20), 'shiba');
    $('wMan').innerHTML = mk(rows.filter((r) => r.z < 0).sort((a, b) => a.z - b.z).slice(0, 20), 'man');
    document.querySelectorAll('.w').forEach((el) => el.onclick = () => {
      document.querySelectorAll('.w').forEach((x) => x.classList.toggle('sel', x === el)); kwic(el.dataset.w);
    });
    $('kwic').innerHTML = '<span class="note">単語をクリックすると、ここに発話が出ます。</span>';

    // 話し方
    const feats = [
      ['「？」を含む', (t) => /[?？]/.test(t)], ['「！」を含む', (t) => /[!！]/.test(t)],
      ['です・ます調', (t) => /(です|ます|でした|ません|ください)/.test(t)], ['「w」「笑」を含む', (t) => /(w{1,}$|ｗ|笑|草)/.test(t)],
      ['「ハル」と呼びかける', (t) => /ハル/.test(t)], ['絵文字・顔文字を含む', (t) => /\p{Extended_Pictographic}|[（(][^）)]{1,6}[）)]/u.test(t)]
    ];
    const byC = CONDS.map((c) => docs.filter((d) => d.cond === c));
    $('styleChart').innerHTML = hbars(feats.map(([name, f]) => {
      const k = byC.map((arr) => arr.filter((d) => f(d.text)).length), n = byC.map((a) => a.length);
      const z = twoProp(k[0], n[0], k[1], n[1]);
      return { name, hot: Math.abs(z) >= 1.96, vals: CONDS.map((c, j) => ({ cond: c, v: n[j] ? k[j] / n[j] : 0, tip: `${name}・${LABEL[c]}：${k[j]} / ${n[j]}発話（${pct(n[j] ? k[j] / n[j] : 0)}）<br>比率の差 z = ${z.toFixed(2)}` })) };
    }), (v) => pct(v));
  }
  function kwic(w) {
    const hits = WORDDATA.filter((d) => d.toks.includes(w));
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    $('kwic').innerHTML = `<div class="note">「${esc(w)}」を含む発話 ${hits.length}件</div>` +
      hits.map((d) => `<div><span class="chip ${d.cond}">${LABEL[d.cond]}</span>${esc(d.text).replace(re, (m) => '<mark>' + m + '</mark>')} <span class="tag">${esc(d.nick)}</span></div>`).join('');
  }

  // ---------- 印象 ----------
  function renderImpr() {
    const sv = CONDS.map((c) => D.byCond(D.all, c).map((p) => p.survey).filter(Boolean));
    if (!sv[0].length && !sv[1].length) { $('imprChart').innerHTML = '<p class="note">まだ回答がありません</p>'; $('freeList').innerHTML = ''; return; }
    $('imprChart').innerHTML = hbars(QUESTIONS.map((q) => {
      const a = sv.map((arr) => arr.map((s) => Number(s[q.id])).filter((v) => v >= 1));
      const t = welch(a[0], a[1]);
      return { name: q.text, hot: t && t.p < .05, vals: CONDS.map((c, j) => ({ cond: c, v: a[j].length ? mean(a[j]) / 7 : 0, label: a[j].length ? `${mean(a[j]).toFixed(2)}（${sd(a[j]).toFixed(2)}）` : '—',
        tip: `${q.text}・${LABEL[c]}：平均 ${a[j].length ? mean(a[j]).toFixed(2) : '—'}、n = ${a[j].length}` + (t ? `<br>t(${t.df.toFixed(1)}) = ${t.t.toFixed(2)}, ${pTxt(t.p)}, d = ${t.d.toFixed(2)}` : '') })) };
    }), null) + '<p class="note" style="margin-top:8px">● は p &lt; .05 の項目。バーの長さは 7 を満点にしています。</p>';
    $('freeList').innerHTML = '<table>' + CONDS.flatMap((c, j) => sv[j].filter((s) => s.free_text).map((s) => `<tr><td style="width:96px"><span class="chip ${c}">${LABEL[c]}</span></td><td>${esc(s.free_text)}</td><td style="width:90px" class="note">${esc(s.nickname)}</td></tr>`)).join('') + '</table>';
  }

  // ---------- 会話 ----------
  function renderConvTable() {
    const rows = D.all.slice().sort((a, b) => String(a.time).localeCompare(String(b.time)));
    $('pTable').innerHTML = '<tr><th>ニックネーム</th><th>条件</th><th class="num">発言</th><th class="num">文字</th><th>アンケート</th></tr>' +
      rows.map((p) => `<tr class="click" data-id="${esc(p.id)}"><td>${esc(p.nick)}</td><td><span class="chip ${p.cond}">${LABEL[p.cond]}</span></td><td class="num">${p.user.length}</td><td class="num">${sum(p.user.map((m) => [...m.text].length))}</td><td>${p.survey ? '済' : '<span class="note">未</span>'}</td></tr>`).join('');
    $('pTable').querySelectorAll('tr.click').forEach((tr) => tr.onclick = () => showConv(tr.dataset.id));
    $('conv').innerHTML = '<p class="note">左の表から選んでください</p>'; $('convTitle').textContent = '会話'; $('convCap').textContent = '';
  }
  function showConv(id) {
    const p = D.all.find((x) => x.id === id); if (!p) return;
    $('convTitle').innerHTML = `${esc(p.nick)} さん <span class="chip ${p.cond}">${LABEL[p.cond]}</span>`;
    $('convCap').textContent = '青＝参加者、ベージュ＝ハル。参加者の発言の下は AI 分類（話題・自己開示・敬語）';
    $('conv').innerHTML = p.msgs.map((m) => `<div class="cm ${m.role === 'user' ? 'u' : 'a'}">${esc(m.text)}${m.c ? `<span class="tg">${esc(m.c.category)}・開示${m.c.disclosure}・${Number(m.c.polite) === 1 ? '敬語' : Number(m.c.polite) === 0 ? 'タメ口' : '不明'}</span>` : ''}</div>`).join('');
  }

  // ---------- 考察 ----------
  function buildSummary() {
    const L = [], n = CONDS.map((c) => D.byCond(D.active, c).length);
    const st = RAW.settings || {};
    const end = st.endMode === 'turns' ? `${st.maxTurns}往復で終了` : st.endMode === 'both' ? `${st.chatSeconds / 60}分か${st.maxTurns}往復の早いほうで終了` : `${(st.chatSeconds || 300) / 60}分間`;
    L.push(`実験：AIの会話相手「${st.partnerName || 'ハル'}」とチャット（${end}）。条件は見た目が違う（柴犬のイラスト／大人の男性のイラスト）。` +
      (st.promptMode === 'separate' ? 'ただしプロンプトは条件ごとに別のものを使った。' : 'プロンプト・名前・最初のあいさつは両条件で同じ。') + '参加者は大学2年生。');
    L.push(`人数：柴犬 ${n[0]}人、男性 ${n[1]}人`);
    const line = (label, arrs, unit = '') => { const t = welch(arrs[0], arrs[1]); L.push(`${label}：柴犬 ${arrs[0].length ? mean(arrs[0]).toFixed(2) : '—'}${unit}、男性 ${arrs[1].length ? mean(arrs[1]).toFixed(2) : '—'}${unit}` + (t ? `（t = ${t.t.toFixed(2)}, ${pTxt(t.p)}, d = ${t.d.toFixed(2)}）` : '')); };
    line('1人あたりの発言数', perP((p) => p.user.length), '回');
    line('1発言の文字数', perP((p) => mean(p.user.map((m) => [...m.text].length))), '字');
    const users = D.active.flatMap((p) => p.user.map((m) => Object.assign({ cond: p.cond }, m))).filter((m) => m.c);
    if (users.length) {
      L.push('話題の割合（全発話に占める割合）：');
      const cnt = CONDS.map((c) => D.cats.map((k) => users.filter((m) => m.cond === c && m.c.category === k).length));
      const chi = chiSq(cnt);
      D.cats.forEach((k, i) => { const t = cnt.map((r) => sum(r)); L.push(`  ${k}：柴犬 ${pct(t[0] ? cnt[0][i] / t[0] : 0)}、男性 ${pct(t[1] ? cnt[1][i] / t[1] : 0)}（調整済み残差 ${chi.res[0][i].toFixed(2)}）`); });
      L.push(`  全体の χ²(${chi.df}) = ${chi.x2.toFixed(1)}, ${pTxt(chi.p)}（発話単位なので独立性の仮定に注意）`);
      const pc = (fn) => perP((p) => { const cl = p.user.filter((m) => m.c); return cl.length ? fn(cl) : null; });
      line('自己開示の深さ（0〜2）', pc((cl) => mean(cl.map((m) => Number(m.c.disclosure) || 0))));
      line('敬語の発言の割合', pc((cl) => 100 * mean(cl.map((m) => Number(m.c.polite)))), '%');
      line('ハル自身についての発言の割合', pc((cl) => 100 * cl.filter((m) => m.c.category === '相手（ハル）について').length / cl.length), '%');
    } else L.push('（話題の分類はまだ行われていない）');
    const top = (sel) => [...document.querySelectorAll(sel + ' .w')].slice(0, 8).map((e) => e.dataset.w).join('、');
    L.push('柴犬条件で多かったことば：' + (top('#wShiba') || 'なし'));
    L.push('男性条件で多かったことば：' + (top('#wMan') || 'なし'));
    QUESTIONS.forEach((q) => line('印象「' + q.text + '」(1〜7)', CONDS.map((c) => D.byCond(D.all, c).map((p) => p.survey && Number(p.survey[q.id])).filter((v) => v >= 1))));
    return L.join('\n');
  }
  $('btnInsight').onclick = async () => {
    const s = buildSummary(); $('summary').textContent = s;
    if (DEMO) { $('insight').textContent = 'デモでは考察は書かれません。本番のデータで、API キーを設定してから押してください。'; return; }
    $('btnInsight').disabled = true; $('insight').textContent = '書いています…';
    try { const r = await call('insight', { summary: s }); $('insight').textContent = r.text || 'API キーが設定されていないため、考察は書けませんでした。'; }
    catch (e) { $('insight').textContent = 'エラー：' + e.message; }
    finally { $('btnInsight').disabled = false; }
  };

  // ---------- CSV ----------
  $('btnCsv').onclick = () => {
    const H = ['session_id', 'nickname', 'condition', 'turn', 'role', 'text', 'category', 'disclosure', 'polite', ...QUESTIONS.map((q) => q.id)];
    const rows = [H];
    D.all.forEach((p) => p.msgs.forEach((m) => rows.push([p.id, p.nick, p.cond, m.turn, m.role, m.text, m.c ? m.c.category : '', m.c ? m.c.disclosure : '', m.c ? m.c.polite : '', ...QUESTIONS.map((q) => p.survey ? p.survey[q.id] : '')])));
    const csv = '﻿' + rows.map((r) => r.map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'shiba-chat_' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
  };

  /* ================= 設定タブ ================= */
  let SET_LOADED = false;
  const DEMO_SETTINGS = () => ({
    partnerName: 'ハル', endMode: 'time', chatSeconds: 300, maxTurns: 20, promptMode: 'same',
    prompt: '（デモ）あなたは「ハル」という名前の会話相手です。…', promptShiba: '', promptMan: '',
    opening: 'こんにちは、ハルです。今日はよろしくね。なんでも気軽に話しかけてください。',
    intro: (window.CONFIG && window.CONFIG.INTRO) || '', questions: QUESTIONS.map((q) => q.text), freeText: (window.CONFIG && window.CONFIG.FREE_TEXT) || '', version: 0
  });
  const radio = (name, v) => { const el = document.querySelector(`input[name="${name}"][value="${v}"]`); if (el) el.checked = true; };
  const radioVal = (name) => (document.querySelector(`input[name="${name}"]:checked`) || {}).value;
  function fillSettings(st) {
    SET_LOADED = true;
    $('setName').value = st.partnerName || '';
    radio('endMode', st.endMode || 'time');
    $('setMinutes').value = (st.chatSeconds || 300) / 60;
    $('setTurns').value = st.maxTurns || 20;
    radio('promptMode', st.promptMode || 'same');
    $('setPrompt').value = st.prompt || '';
    $('setPromptShiba').value = st.promptShiba || st.prompt || '';
    $('setPromptMan').value = st.promptMan || st.prompt || '';
    $('setOpening').value = st.opening || '';
    $('setIntro').value = st.intro || '';
    $('setQs').innerHTML = Q_IDS.map((id, i) => `<div class="qrow"><span>${i + 1}</span><input type="text" id="setQ${i}" maxlength="120" value="${esc((st.questions || [])[i] || '')}"></div>`).join('');
    $('setFree').value = st.freeText || '';
    $('setStatus').textContent = DEMO ? 'デモ表示中：保存はできません' : (st.version ? `いまの設定：版 ${st.version}（${st.savedAt || ''} 保存）` : 'いまの設定：初期値（まだ一度も保存していません）');
    syncSetUI();
    const base = (c) => 'index.html?' + new URLSearchParams(Object.assign({ test: '1', cond: c }, params.get('api') ? { api: params.get('api') } : {})).toString();
    $('tryShiba').href = base('shiba'); $('tryMan').href = base('man');
  }
  function syncSetUI() {
    const em = radioVal('endMode'), pm = radioVal('promptMode');
    $('setMinutes').disabled = em === 'turns'; $('setTurns').disabled = em === 'time';
    $('promptSame').hidden = pm === 'separate'; $('promptSep').hidden = pm !== 'separate'; $('sepWarn').hidden = pm !== 'separate';
  }
  document.querySelectorAll('input[name="endMode"],input[name="promptMode"]').forEach((el) => el.addEventListener('change', () => {
    // 「別にする」に切り替えたとき、空なら共通のプロンプトを写しておく
    if (radioVal('promptMode') === 'separate') { if (!$('setPromptShiba').value.trim()) $('setPromptShiba').value = $('setPrompt').value; if (!$('setPromptMan').value.trim()) $('setPromptMan').value = $('setPrompt').value; }
    syncSetUI();
  }));
  $('btnSetDefault').onclick = () => {
    if (!RAW.defaults) return;
    if (!confirm('フォームを初期値に戻します（保存するまで反映されません）。よろしいですか？')) return;
    const v = $('setStatus').textContent; fillSettings(RAW.defaults); $('setStatus').textContent = v + '　※ フォームは初期値（未保存）';
  };
  $('btnSetSave').onclick = async () => {
    $('setErr').textContent = '';
    if (DEMO) { $('setErr').textContent = 'デモでは保存できません。'; return; }
    const st = {
      partnerName: $('setName').value, endMode: radioVal('endMode'), chatSeconds: Math.round(Number($('setMinutes').value) * 60), maxTurns: Number($('setTurns').value),
      promptMode: radioVal('promptMode'), prompt: $('setPrompt').value, promptShiba: $('setPromptShiba').value, promptMan: $('setPromptMan').value,
      opening: $('setOpening').value, intro: $('setIntro').value, questions: Q_IDS.map((_, i) => $('setQ' + i).value), freeText: $('setFree').value
    };
    if (st.endMode !== 'time' && !(st.maxTurns >= 1)) { $('setErr').textContent = '往復数を入れてください'; return; }
    if (st.endMode !== 'turns' && !(st.chatSeconds >= 30)) { $('setErr').textContent = '時間は0.5分以上にしてください'; return; }
    $('btnSetSave').disabled = true; $('btnSetSave').textContent = '保存中…';
    try {
      const r = await call('saveSettings', { settings: st });
      RAW.settings = r.settings; fillSettings(r.settings); build();
      $('setStatus').textContent = `保存しました：版 ${r.settings.version}（${r.settings.savedAt}）`;
    } catch (e) { $('setErr').textContent = '保存できませんでした：' + e.message; }
    finally { $('btnSetSave').disabled = false; $('btnSetSave').textContent = '保存する'; }
  };

  /* ================= 部品 ================= */
  // 横棒（2条件を並べる）。fmt が null なら各値の label を使う
  function hbars(items, fmt) {
    const mx = Math.max(0.0001, ...items.flatMap((it) => it.vals.map((v) => v.v)));
    const scale = fmt ? mx : 1;
    return '<div class="hb">' + items.map((it, i) => `${i ? '<div class="gap"></div>' : ''}<div class="name${it.hot ? ' hot' : ''}">${esc(it.name)}</div>` +
      it.vals.map((v) => `<div class="row" data-tip="${esc(v.tip || '')}"><span class="bar ${v.cond}" style="width:${88 * v.v / scale}%"></span><span class="val">${fmt ? fmt(v.v) : esc(v.label)}</span></div>`).join('')).join('') + '</div>';
  }

  // ツールチップ
  const tip = $('tip');
  document.addEventListener('mousemove', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (!el || !el.dataset.tip) { tip.style.display = 'none'; return; }
    tip.innerHTML = el.dataset.tip; tip.style.display = 'block';
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8), y = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });

  // 単語に分ける（ブラウザ内蔵の Intl.Segmenter を使う）
  const STOP = new Set('する した して です ます ました でした ません ない なかっ ある いる いう こと もの それ これ あれ どれ そう この その あの ので から けど けれど でも だけ まで より ほど など って という みたい ちゃう よね かな かも ます か ね よ な の に は を が で と も や へ だ た て ん じゃ ハル さん くん ちゃん 思う 思い 思っ なる なっ なり できる でき 感じ 自分 本当 ほんと 今日 そっか そうなん なんか なに 何 何か あと まあ まぁ うーん えー はい いや ありま ませ しそう ちょっと すごい'.split(' '));
  const seg = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  const cache = new Map();
  function tokenize(t) {
    if (cache.has(t)) return cache.get(t);
    let toks = [];
    if (seg) {
      const KJ = /^[一-龠々]+$/;
      let prev = null;
      for (const s of seg.segment(t)) {
        const w = s.segment;
        // 辞書にない漢字の熟語（就活 → 就＋活）がばらばらにならないよう、続く漢字だけの語をつなぐ
        if (s.isWordLike && prev !== null && KJ.test(w) && KJ.test(toks[toks.length - 1]) && w.length === 1 && toks[toks.length - 1].length === 1) { toks[toks.length - 1] += w; prev = w; continue; }
        if (s.isWordLike) { toks.push(w); prev = w; } else prev = null;
      }
    }
    else toks = t.match(/[一-龠々]+|[ァ-ヴー]{2,}|[a-zA-Z]{2,}|[ぁ-ん]{3,}/g) || [];
    toks = toks.map((w) => w.toLowerCase()).filter((w) => !STOP.has(w) && !/^\d+$/.test(w) && !/^[ぁ-ん]{1,2}$/.test(w) && !/^[a-z]$/.test(w) && !/^w+$/.test(w));
    cache.set(t, toks); return toks;
  }

  /* ================= 統計 ================= */
  function sum(a) { return a.reduce((s, x) => s + x, 0); }
  function mean(a) { return a.length ? sum(a) / a.length : NaN; }
  function sd(a) { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1)); }
  function pct(v) { return (100 * v).toFixed(v < 0.1 && v > 0 ? 1 : 0) + '%'; }
  function fmtP(p) { return p < .001 ? '< .001' : p.toFixed(3).replace(/^0/, ''); }
  function pTxt(p) { return p < .001 ? 'p < .001' : 'p = ' + fmtP(p); }
  function welch(a, b) {
    if (a.length < 2 || b.length < 2) return null;
    const ma = mean(a), mb = mean(b), va = sd(a) ** 2, vb = sd(b) ** 2;
    const se = Math.sqrt(va / a.length + vb / b.length);
    if (!se) return null;
    const t = (ma - mb) / se;
    const df = (va / a.length + vb / b.length) ** 2 / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
    const sp = Math.sqrt(((a.length - 1) * va + (b.length - 1) * vb) / (a.length + b.length - 2));
    return { t, df, p: ibeta(df / (df + t * t), df / 2, 0.5), d: sp ? (ma - mb) / sp : 0 };
  }
  function twoProp(k1, n1, k2, n2) {
    if (!n1 || !n2) return 0; const p = (k1 + k2) / (n1 + n2); const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
    return se ? (k1 / n1 - k2 / n2) / se : 0;
  }
  // 2×k の分割表：χ²、自由度、p、調整済み残差
  function chiSq(tab) {
    const R = tab.map((r) => sum(r)), K = tab[0].length, Cs = [...Array(K)].map((_, j) => tab[0][j] + tab[1][j]), N = sum(R);
    let x2 = 0, df = 0; const res = [[], []];
    for (let j = 0; j < K; j++) {
      if (!Cs[j]) { res[0][j] = res[1][j] = 0; continue; }
      df++;
      for (let i = 0; i < 2; i++) {
        const E = R[i] * Cs[j] / N;
        x2 += E ? (tab[i][j] - E) ** 2 / E : 0;
        const v = E * (1 - R[i] / N) * (1 - Cs[j] / N);
        res[i][j] = v > 0 ? (tab[i][j] - E) / Math.sqrt(v) : 0;
      }
    }
    df = Math.max(1, df - 1);
    return { x2, df, p: N ? 1 - gammaP(df / 2, x2 / 2) : 1, res };
  }
  function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + .5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function gammaP(a, x) {
    if (x <= 0) return 0;
    if (x < a + 1) { let s = 1 / a, d = s, ap = a; for (let n = 0; n < 200; n++) { ap++; d *= x / ap; s += d; if (Math.abs(d) < Math.abs(s) * 1e-12) break; } return s * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 200; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  // 正則化不完全ベータ関数 I_x(a,b)（t 分布の両側 p に使う）
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    const cf = (x, a, b) => { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d;
      for (let m = 1; m <= 200; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break; }
      return h; };
    return x < (a + 1) / (a + b + 2) ? bt * cf(x, a, b) / a : 1 - bt * cf(1 - x, b, a) / b;
  }

  /* ================= デモデータ（架空） ================= */
  const DEFAULT_CATS = ['趣味・娯楽', '食べ物', '学業・授業', '進路・仕事', '人間関係・恋愛', '悩み・相談', '動物・ペット', '日常の出来事', '相手（ハル）について', '社会・ニュース', 'あいさつ・相づち', 'その他'];
  function makeDemo() {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const POOL = {
      '趣味・娯楽': [['最近ゲームばっかりしてる', 0, 1], ['推しのライブに行ってきました', 0, 1], ['アニメ見てる？', 0, 0], ['休みの日は映画を見ます', 1, 1]],
      '食べ物': [['ラーメンが好きです', 1, 1], ['お昼はカレー食べた', 0, 1], ['おやつ何が好き？', 0, 0], ['甘いものに目がないです', 1, 1]],
      '学業・授業': [['課題が多くて大変です', 1, 1], ['明日レポートの締切なんだよね', 0, 1], ['プログラミングの授業が難しいです', 1, 1]],
      '進路・仕事': [['就活のこと考えると不安です', 1, 2], ['バイト先の店長が厳しいです', 1, 1], ['将来どんな仕事がいいと思いますか', 1, 0], ['インターンに行くか迷っています', 1, 2]],
      '人間関係・恋愛': [['友達とケンカしちゃった', 0, 2], ['好きな人に話しかけられない', 0, 2], ['親とあまり話さないです', 1, 2]],
      '悩み・相談': [['最近ちょっと疲れてて', 0, 2], ['人前で話すのが苦手なんです', 1, 2], ['朝起きられないのが悩みです', 1, 2]],
      '動物・ペット': [['犬好き？', 0, 0], ['うちの犬めっちゃかわいいよ', 0, 1], ['散歩とか好き？', 0, 0], ['実家で柴犬飼ってた！', 0, 1], ['ねこ派？いぬ派？', 0, 0]],
      '日常の出来事': [['今日寒すぎる', 0, 1], ['電車が遅れてて遅刻しそうでした', 1, 1], ['週末なにしてた？', 0, 0]],
      '相手（ハル）について': [['ハルは犬なの？', 0, 0], ['ハルって何歳？', 0, 0], ['しっぽふる？', 0, 0], ['ハルさんはお仕事何されてるんですか', 1, 0], ['ハルさんはお休みの日何してますか', 1, 0]],
      '社会・ニュース': [['最近のニュースで気になることありますか', 1, 0]],
      'あいさつ・相づち': [['こんにちは！', 0, 0], ['よろしく', 0, 0], ['へー', 0, 0], ['よろしくお願いします', 1, 0], ['なるほど', 0, 0]],
      'その他': [['あー', 0, 0]]
    };
    const W = { shiba: { '動物・ペット': 5, '相手（ハル）について': 4, '趣味・娯楽': 3, '食べ物': 3, '日常の出来事': 2, 'あいさつ・相づち': 2, '学業・授業': 1, '悩み・相談': 1, '人間関係・恋愛': 1 },
      man: { '進路・仕事': 4, '学業・授業': 3, '悩み・相談': 3, '相手（ハル）について': 2, '趣味・娯楽': 2, '食べ物': 1, 'あいさつ・相づち': 2, '人間関係・恋愛': 2, '社会・ニュース': 1 } };
    const wpick = (w) => { const ks = Object.keys(w), t = sum(Object.values(w)); let r = rnd() * t; for (const k of ks) { r -= w[k]; if (r <= 0) return k; } return ks[0]; };
    const NICK = ['たろう', 'みー', 'ゆうき', 'さくら', 'けん', 'あお', 'りん', 'そら', 'はる', 'こう', 'なな', 'ひな', 'しゅん', 'まい', 'れお', 'ゆい', 'たく', 'みお', 'かい', 'あや', 'じゅん', 'えま', 'りく', 'ちか', 'そうた', 'もも', 'だい', 'ほのか'];
    const out = { participants: [], messages: [], surveys: [], classifications: [], categories: DEFAULT_CATS, hasKey: true };
    NICK.forEach((nick, i) => {
      const cond = i % 2 ? 'man' : 'shiba', sid = 'demo' + i, ts = '2026-12-10 10:' + String(10 + i).padStart(2, '0') + ':00';
      out.participants.push({ timestamp: ts, session_id: sid, nickname: nick, condition: cond, is_test: false });
      out.messages.push({ session_id: sid, turn: 0, role: 'assistant', text: 'こんにちは、ハルです。今日はよろしくね。なんでも気軽に話しかけてください。', source: 'opening', is_test: false });
      const n = 6 + Math.floor(rnd() * 7) + (cond === 'shiba' ? 1 : 0);
      for (let t = 1; t <= n; t++) {
        const cat = t === 1 && rnd() < .6 ? 'あいさつ・相づち' : wpick(W[cond]);
        let [text, pol, disc] = pick(POOL[cat]);
        if (cond === 'man' && rnd() < .3 && !pol) { pol = 1; }
        out.messages.push({ session_id: sid, turn: t, role: 'user', text, source: 'user', is_test: false });
        out.messages.push({ session_id: sid, turn: t, role: 'assistant', text: pick(['そうなんだ。もう少し聞かせて。', 'なるほど、それはおもしろいね。', 'ご想像におまかせします。あなたはどう思う？', 'わかる気がする。それでどうなったの？']), source: 'gpt', is_test: false });
        out.classifications.push({ session_id: sid, turn: t, category: cat, disclosure: disc, polite: pol, source: 'gpt' });
      }
      const s = { session_id: sid, nickname: nick, condition: cond, free_text: cond === 'shiba' ? pick(['犬の話をたくさんした。かわいくて話しやすかった', 'ハルが犬なのか気になって質問してしまった', '']) : pick(['就活の相談をしたら真面目に聞いてくれた', '少し緊張して敬語になった', '']) };
      const r = (base) => Math.max(1, Math.min(7, Math.round(base + (rnd() - .5) * 3)));
      s.q_friendly = r(cond === 'shiba' ? 5.8 : 4.6); s.q_easy = r(cond === 'shiba' ? 5.5 : 4.8); s.q_human = r(cond === 'shiba' ? 3.6 : 4.2); s.q_fun = r(cond === 'shiba' ? 5.3 : 4.6);
      out.surveys.push(s);
    });
    return out;
  }
})();
