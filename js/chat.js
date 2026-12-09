// 柴チャット：参加者用の画面
(function () {
  const C = window.CONFIG;
  const params = new URLSearchParams(location.search);
  const API = params.get('api') || C.GAS_URL;
  const TEST_FLAG = params.get('test') === '1';
  const $ = (id) => document.getElementById(id);

  const S = {
    session: null, condition: null, studentId: '', nickname: '', isTest: false,
    history: [], turn: 0, nUser: 0, sending: false, ended: false, deadline: 0, timerId: null, preview: !API,
    set: null   // 教員が「設定」タブで決めた表示用の設定（start の返事で届く）
  };
  // プレビュー（GAS 未設定）のときは config.js の値を使う
  const localSettings = () => ({
    partnerName: C.PARTNER_NAME, endMode: C.END_MODE || 'time', chatSeconds: C.CHAT_SECONDS, maxTurns: C.END_MODE && C.END_MODE !== 'time' ? C.MAX_TURNS : 0,
    opening: 'こんにちは、ハルです。今日はよろしくね。なんでも気軽に話しかけてください。', closing: 'たくさん話してくれてありがとう。今日はこのへんにしようか。',
    intro: C.INTRO, freeText: C.FREE_TEXT, questions: C.QUESTIONS
  });

  // ---------- 通信（text/plain で送る：Apps Script はプリフライトに応えないため） ----------
  // 入力ミスなど、送り直しても結果が変わらないエラー
  class Fatal extends Error {}
  async function call(action, body) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 45000);
    let res;
    try { res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action }, body)), signal: ctl.signal }); }
    finally { clearTimeout(to); }
    let j;
    // 同時実行の上限に当たると、Google は JSON ではなく HTML のエラーページを返す → 送り直す
    try { j = await res.json(); } catch (e) { throw new Error('サーバーが混み合っています'); }
    if (!j.ok) { if (j.retry) throw new Error(j.error); throw new Fatal(j.error || '通信エラー'); }
    return j;
  }
  // 混雑に備えた再送：間隔を 1→2→4→8 秒と広げ、学生ごとにずらす（全員が同じ瞬間に送り直さないように）
  // 同じ reqId を付けて送るので、サーバー側で二重に記録されることはありません
  async function callRetry(action, body, tries = 5, onRetry) {
    const reqId = (S.session || 'pre') + '-' + action + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    let last;
    for (let i = 0; i < tries; i++) {
      try { return await call(action, Object.assign({ reqId }, body)); }
      catch (e) {
        last = e;
        if (e instanceof Fatal || i === tries - 1) break;
        if (onRetry) onRetry(i + 1);
        await sleep(1000 * 2 ** i + Math.random() * 1500);
      }
    }
    throw last;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const info = () => ({ session: S.session, studentId: S.studentId, nickname: S.nickname, condition: S.condition, isTest: S.isTest });

  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
    window.scrollTo(0, 0);
  }
  function banner(t) { const b = $('banner'); b.textContent = t; b.hidden = !t; document.body.classList.toggle('has-banner', !!t); }

  if (S.preview) banner('プレビュー表示：config.js の GAS_URL が未設定のため、記録されず、ハルは定型文で返します');

  // ---------- 1. 入力 ----------
  const sidEl = $('sid'), nickEl = $('nick');
  try { sidEl.value = localStorage.getItem('sc_sid') || ''; nickEl.value = localStorage.getItem('sc_nick') || ''; } catch (e) {}
  $('btnStart').onclick = async () => {
    const sid = sidEl.value.trim().toUpperCase().replace(/\s+/g, '');
    const nick = nickEl.value.trim();
    $('errEntry').textContent = '';
    if (!/^[A-Z0-9-]{3,20}$/.test(sid)) { $('errEntry').textContent = '学籍番号を確認してください（英数字）'; return; }
    if (!nick) { $('errEntry').textContent = 'ニックネームを入れてください'; return; }
    try { localStorage.setItem('sc_sid', sid); localStorage.setItem('sc_nick', nick); } catch (e) {}
    S.studentId = sid; S.nickname = nick;
    const forced = (TEST_FLAG || /^TEST/.test(sid)) ? params.get('cond') : null;
    $('btnStart').disabled = true; $('btnStart').textContent = '準備中…';
    try {
      let opening;
      if (S.preview) {
        S.session = 'preview-' + Date.now().toString(36);
        S.condition = (forced === 'shiba' || forced === 'man') ? forced : window.assignCondition(sid);
        S.isTest = true;
        S.set = localSettings(); opening = S.set.opening;
      } else {
        const r = await callRetry('start', { studentId: sid, nickname: nick, test: TEST_FLAG, cond: forced, ua: navigator.userAgent });
        S.session = r.session; S.condition = r.condition; S.isTest = r.isTest; S.set = r.settings; opening = S.set.opening;
      }
      S.history = [{ role: 'assistant', text: opening }];
      setupIntro();
      show('sIntro');
    } catch (e) {
      $('errEntry').textContent = 'はじめられませんでした（' + e.message + '）。もう一度押してください。';
    } finally {
      $('btnStart').disabled = false; $('btnStart').textContent = 'はじめる';
    }
  };

  // ---------- 2. 紹介 ----------
  function setupIntro() {
    const svg = window.AVATARS[S.condition];
    $('introAv').innerHTML = svg; $('headAv').innerHTML = svg;
    $('introName').textContent = S.set.partnerName; $('headName').textContent = S.set.partnerName;
    $('introText').innerHTML = S.set.intro;
    document.title = S.set.partnerName + 'とおしゃべり';
    const rule = S.set.endMode === 'turns' ? `${S.set.maxTurns}往復話すと終わります。` :
      S.set.endMode === 'both' ? `${fmtTime(S.set.chatSeconds)}たつか、${S.set.maxTurns}往復話すと終わります。` : `時間（${fmtTime(S.set.chatSeconds)}）になると終わります。`;
    $('introRule').textContent = '・' + rule + '残りは右上に出ます。';
    if (S.isTest) banner((S.preview ? 'プレビュー' : 'テスト記録（解析から除外）') + '：条件＝' + window.COND_LABEL[S.condition]);
  }
  $('btnGo').onclick = () => { show('sChat'); startChat(); };

  // ---------- 3. チャット ----------
  const logEl = $('log'), inputEl = $('input'), sendEl = $('btnSend');

  function addMsg(role, text) {
    const d = document.createElement('div');
    d.className = 'msg ' + (role === 'user' ? 'me' : 'them');
    if (role !== 'user') { const av = document.createElement('div'); av.className = 'av'; av.innerHTML = window.AVATARS[S.condition]; d.appendChild(av); }
    const b = document.createElement('div'); b.className = 'bubble'; b.textContent = text; d.appendChild(b);
    logEl.appendChild(d); scrollDown();
    return d;
  }
  function addSys(text) { const d = document.createElement('div'); d.className = 'sys'; d.textContent = text; logEl.appendChild(d); scrollDown(); }
  function scrollDown() { logEl.scrollTop = logEl.scrollHeight; }

  function startChat() {
    addMsg('assistant', S.history[0].text);
    const useTime = S.set.endMode !== 'turns';
    $('timer').hidden = !useTime; $('turnsLeft').hidden = !S.set.maxTurns;
    updateTurns();
    if (useTime) { S.deadline = Date.now() + S.set.chatSeconds * 1000; tick(); S.timerId = setInterval(tick, 250); }
    inputEl.focus();
    window.addEventListener('beforeunload', warnLeave);
  }
  function warnLeave(e) { if (!S.ended) { e.preventDefault(); e.returnValue = ''; } }

  function tick() {
    const left = Math.max(0, Math.ceil((S.deadline - Date.now()) / 1000));
    $('timer').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    $('timer').classList.toggle('low', left <= 30);
    if (left <= 0) endChat();
  }

  function fmtTime(sec) { const m = Math.floor(sec / 60), r = sec % 60; return (m ? m + '分' : '') + (r ? r + '秒' : ''); }
  function updateTurns() {
    if (!S.set.maxTurns) return;
    $('turnsLeft').textContent = `のこり ${Math.max(0, S.set.maxTurns - S.turn)} 往復`;
  }

  async function endChat(reason) {
    if (S.ended) return;
    S.ended = true; clearInterval(S.timerId);
    inputEl.disabled = true; sendEl.disabled = true;
    while (S.sending) await sleep(200);   // ハルの返事を待ってから締める
    addSys(reason === 'turns' ? `${S.set.maxTurns}往復話しました。おしゃべりはここまでです。` : '時間になりました。おしゃべりはここまでです。');
    $('composer').style.display = 'none'; $('doneBar').style.display = 'block';
    $('headStatus').textContent = 'おしゃべり終了';
  }

  async function send() {
    const text = inputEl.value.trim();
    if (!text || S.sending || S.ended) return;
    S.sending = true; sendEl.disabled = true;
    inputEl.value = ''; autosize();
    addMsg('user', text);
    S.turn += 1; S.nUser += 1;
    const typing = document.createElement('div');
    typing.className = 'msg them typing';
    typing.innerHTML = '<div class="av">' + window.AVATARS[S.condition] + '</div><div class="bubble"><span class="dots"><span>●</span><span>●</span><span>●</span></span></div>';
    logEl.appendChild(typing); scrollDown();
    $('headStatus').textContent = '入力中…';
    let reply;
    try {
      let r;
      if (S.preview) { await sleep(700 + Math.random() * 600); reply = previewReply(text); }
      else {
        r = await callRetry('chat', { info: info(), turn: S.turn, text, history: S.history }, 5, () => { $('headStatus').textContent = '混み合っています。送り直しています…'; });
        reply = r.reply;
      }
    } catch (e) {
      reply = null;
      addSys('うまく届きませんでした。少し待ってから、もう一度送ってください。');
      inputEl.value = text; S.nUser -= 1;
    }
    typing.remove();
    $('headStatus').textContent = S.ended ? 'おしゃべり終了' : 'オンライン';
    if (reply) {
      S.history.push({ role: 'user', text }, { role: 'assistant', text: reply });
      addMsg('assistant', reply);
      updateTurns();
    }
    S.sending = false;
    if (reply && S.set.maxTurns && S.turn >= S.set.maxTurns) { endChat('turns'); return; }
    if (!S.ended) { sendEl.disabled = false; inputEl.focus(); }
  }

  function previewReply(t) {
    if (/[?？]$/.test(t)) return 'うーん、ご想像におまかせします。あなたはどう思う？';
    const R = ['そうなんだ。もう少しくわしく聞かせて。', 'なるほど、それはおもしろいね。', 'へえ、そういうことがあったんだね。', 'わかる気がする。それでどうなったの？'];
    return R[S.turn % R.length];
  }

  function autosize() { inputEl.style.height = 'auto'; inputEl.style.height = Math.min(120, inputEl.scrollHeight) + 'px'; }
  inputEl.addEventListener('input', autosize);
  // Enter で送信（日本語の変換中・Shift+Enter は改行）
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
  });
  sendEl.onclick = send;
  $('btnToSurvey').onclick = () => { buildSurvey(); show('sSurvey'); };

  // ---------- 4. アンケート ----------
  function buildSurvey() {
    const box = $('questions'); box.innerHTML = '';
    S.set.questions.filter((q) => q.text).forEach((q) => {
      const d = document.createElement('div'); d.className = 'q';
      let h = '<div class="qt">' + q.text + '</div><div class="scale">';
      for (let v = 1; v <= 7; v++) h += `<input type="radio" name="${q.id}" id="${q.id}_${v}" value="${v}"><label for="${q.id}_${v}">${v}</label>`;
      h += '</div><div class="ends"><span>まったくあてはまらない</span><span>とてもあてはまる</span></div>';
      d.innerHTML = h; box.appendChild(d);
    });
    $('freeLabel').textContent = S.set.freeText;
    box.addEventListener('change', check);
  }
  function answers() {
    const a = {};
    S.set.questions.filter((q) => q.text).forEach((q) => { const el = document.querySelector(`input[name="${q.id}"]:checked`); a[q.id] = el ? Number(el.value) : null; });
    return a;
  }
  function check() { $('btnSubmit').disabled = Object.values(answers()).some((v) => v == null); }

  $('btnSubmit').onclick = async () => {
    const survey = Object.assign(answers(), { free_text: $('free').value.trim(), n_user_msgs: S.nUser });
    $('btnSubmit').disabled = true; $('btnSubmit').textContent = '送信中…'; $('errSurvey').textContent = '';
    try {
      if (!S.preview) await callRetry('survey', { info: info(), survey });
      window.removeEventListener('beforeunload', warnLeave);
      if (S.preview) $('doneText').innerHTML = 'プレビューなので記録はされていません。<br>config.js に GAS_URL を入れると記録されます。';
      show('sDone');
    } catch (e) {
      $('errSurvey').textContent = '送信できませんでした（' + e.message + '）。もう一度押してください。';
      $('btnSubmit').disabled = false; $('btnSubmit').textContent = '送信する';
    }
  };
})();
