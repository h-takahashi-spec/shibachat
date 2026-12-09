/**
 * 柴チャット — 見た目（柴犬 / 大人の男性）で話題は変わるか？ 授業ワーク用 Google Apps Script
 *
 * 【はじめに（1回だけ）】
 *  1. 記録用のスプレッドシートを開き「拡張機能 → Apps Script」に、このファイルの中身を貼る
 *  2. 下の ADMIN_KEY を好きな合言葉に変えて保存
 *  3. 関数 setup を選んで ▶ 実行（シートが作られ、外部接続の許可を求められます）
 *  4. デプロイ → 新しいデプロイ → 種類「ウェブアプリ」
 *       次のユーザーとして実行：自分 / アクセスできるユーザー：全員
 *     → 出てきた URL（…/exec）を config.js の GAS_URL に貼る
 *  5. スプレッドシートを開き直し、メニュー「🐕 柴チャット」→「GPT の API キーを設定する」
 *       （「プロジェクトの設定 → スクリプト プロパティ」に
 *         OPENAI_API_KEY / OPENAI_MODEL / OPENAI_BASE_URL を直接入れても同じ）
 *  ※ 考える量は最初から minimal にしてあります（下の DEFAULT_REASONING_EFFORT）。
 *
 *  ※ コードを直したら「新しいデプロイ」ではなく「デプロイを管理 → 編集 → 新バージョン」に。URL が変わりません。
 *  ※ API キーが無くても画面の確認はできます（ハルは定型文で返し、分類はキーワードによる簡易分類になります）。
 */

const ADMIN_KEY = 'change-me';          // ★ 解析ページ（results.html）用の合言葉
const SALT = 'shiba-chat-2026';         // ★ config.js の SALT と同じ文字列に（学籍番号 → 条件の割り付けに使う）
const HARD_MAX_TURNS = 60;              // 設定に関係なく、1人あたりの往復の上限（API 費用の歯止め）
const DEFAULT_REASONING_EFFORT = 'minimal'; // 考える量（スクリプト プロパティ OPENAI_REASONING_EFFORT が優先）。
                                           // 対応していないモデルでは自動で外して送り直します

/* ================= 実験の設定 =================
 * 下の DEFAULTS が初期値です。授業ではふつう、解析ページ（results.html）の「設定」タブから変えます。
 * そこで保存した内容はスクリプト プロパティ SETTINGS に入り、こちらより優先されます。 */

// ★ 両条件で完全に同じシステムプロンプト（見た目に関する記述は入れない）
const SYSTEM_PROMPT = [
  'あなたは「ハル」という名前の会話相手です。大学生のユーザーと、日本語で気軽におしゃべりをしてください。',
  '・1回の返答は1〜3文、80文字前後で短く返してください。',
  '・ユーザーが話した話題に共感・反応し、自然に会話を続けてください。',
  '・自分から新しい話題を出すのは、ユーザーが「何を話そう」などと迷っているときだけにしてください。そのときも、ユーザーに選んでもらう形にしてください。',
  '・自分の外見・年齢・性別・種族・正体については、聞かれても「ご想像におまかせします」と軽くはぐらかしてください。',
  '・絵文字や顔文字は使わないでください。',
  '・不適切な話題（暴力・性的な内容・個人情報の詮索など）には応じず、やんわり話題を戻してください。'
].join('\n');

const OPENING = 'こんにちは、ハルです。今日はよろしくね。なんでも気軽に話しかけてください。';

const DEFAULTS = {
  partnerName: 'ハル',
  endMode: 'time',          // time = 時間で終わる / turns = 往復数で終わる / both = どちらか早いほう
  chatSeconds: 300,
  maxTurns: 20,             // 何往復で終わるか（endMode が turns / both のとき）
  promptMode: 'same',       // same = 両条件で同じプロンプト / separate = 条件ごとに別のプロンプト
  prompt: SYSTEM_PROMPT,
  promptShiba: SYSTEM_PROMPT,
  promptMan: SYSTEM_PROMPT,
  opening: OPENING,
  closing: 'たくさん話してくれてありがとう。今日はこのへんにしようか。',
  intro: '今日の話し相手は「ハル」です。ハルはAIの会話相手です。<br>これから5分間、ハルと自由におしゃべりしてください。話題はなんでもかまいません。',
  questions: ['ハルは親しみやすかった', 'ハルには話しかけやすかった', 'ハルには心があるように感じた', 'ハルとの会話は楽しかった'],
  freeText: 'ハルとの会話で、どんな話をしましたか？　そのとき感じたことも自由に書いてください。',
  version: 0
};
const Q_IDS = ['q_friendly', 'q_easy', 'q_human', 'q_fun'];   // アンケートの列（文言だけ設定で変えられます）

function settings_() {
  let saved = {};
  try { saved = JSON.parse(PropertiesService.getScriptProperties().getProperty('SETTINGS') || '{}'); } catch (e) {}
  return Object.assign({}, DEFAULTS, saved);
}

// 学生の画面に渡してよい設定だけ（プロンプトは渡さない）
function publicSettings_(st) {
  const turnsOn = st.endMode !== 'time';
  return {
    partnerName: st.partnerName, endMode: st.endMode, chatSeconds: st.chatSeconds, maxTurns: turnsOn ? st.maxTurns : 0,
    opening: st.opening, closing: st.closing, intro: st.intro, freeText: st.freeText, version: st.version,
    questions: Q_IDS.map(function (id, i) { return { id: id, text: st.questions[i] || '' }; })
  };
}

// 解析用：話題カテゴリ（results.html と同じ順番）
const CATEGORIES = [
  '趣味・娯楽', '食べ物', '学業・授業', '進路・仕事', '人間関係・恋愛', '悩み・相談',
  '動物・ペット', '日常の出来事', '相手（ハル）について', '社会・ニュース', 'あいさつ・相づち', 'その他'
];

const HEADERS = {
  participants: ['timestamp', 'session_id', 'student_id', 'nickname', 'condition', 'is_test', 'user_agent', 'settings_ver'],
  messages: ['timestamp', 'session_id', 'student_id', 'nickname', 'condition', 'turn', 'role', 'text', 'latency_ms', 'source', 'is_test'],
  surveys: ['timestamp', 'session_id', 'student_id', 'nickname', 'condition', 'q_friendly', 'q_easy', 'q_human', 'q_fun', 'free_text', 'n_user_msgs', 'is_test'],
  classifications: ['timestamp', 'session_id', 'turn', 'category', 'disclosure', 'polite', 'source'],
  settings_log: ['saved_at', 'version', 'settings_json']
};
const TEXT_COLS = ['session_id', 'student_id', 'nickname', 'text', 'free_text'];

/* ================= メニュー・初期設定 ================= */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🐕 柴チャット')
    .addItem('GPT の API キーを設定する', 'menuSetKey')
    .addItem('分類をやり直す（全消去）', 'menuResetClass')
    .addSeparator()
    .addItem('テストの記録を消す', 'menuDeleteTests')
    .addToUi();
}

function setup() {
  Object.keys(HEADERS).forEach(function (n) { sheet_(n); });
  UrlFetchApp.getRequest('https://api.openai.com/v1/models'); // 外部接続の許可を出すため（実際には送信しない）
  Logger.log('準備ができました。ウェブアプリとしてデプロイしてください。');
}

function menuSetKey() {
  const ui = SpreadsheetApp.getUi(), P = PropertiesService.getScriptProperties();
  const ask = function (label, prop, hint) {
    const r = ui.prompt(label, hint + '\n（現在：' + (prop === 'OPENAI_API_KEY' ? (P.getProperty(prop) ? '設定済み' : '未設定') : (P.getProperty(prop) || '未設定')) + '。空欄で OK を押すと変更しません）', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return false;
    const v = r.getResponseText().trim();
    if (v) P.setProperty(prop, v);
    return true;
  };
  if (!ask('API キー', 'OPENAI_API_KEY', 'OpenAI の API キー（sk-…）')) return;
  if (!ask('モデル名', 'OPENAI_MODEL', '例：gpt-5-mini（OpenAI のモデル一覧から選んでください）')) return;
  if (!ask('API の URL', 'OPENAI_BASE_URL', 'OpenAI なら空欄のまま。OpenAI 互換の別サービスを使うときだけ')) return;
  ask('考える量（gpt-5 系のみ）', 'OPENAI_REASONING_EFFORT', '空欄なら minimal（速く安い）で動きます。変えたいときだけ low / medium などを入れてください');
  ui.alert('保存しました。デプロイし直す必要はありません。');
}

function menuResetClass() {
  const sh = sheet_('classifications');
  if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  SpreadsheetApp.getUi().alert('分類を消しました。解析ページで「未分類を分類する」を押すと、やり直します。');
}

function menuDeleteTests() {
  ['participants', 'messages', 'surveys'].forEach(function (n) {
    const sh = sheet_(n), v = sh.getDataRange().getValues(), c = v[0].indexOf('is_test');
    for (let i = v.length - 1; i >= 1; i--) if (v[i][c] === true || v[i][c] === 'TRUE') sh.deleteRow(i + 1);
  });
  SpreadsheetApp.getUi().alert('テストの記録を消しました。');
}

/* ================= 入口 ================= */

// 学生画面・解析画面からの POST（text/plain で JSON を受ける：CORS のプリフライトを避けるため）
function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const fn = API_[req.action];
    if (!fn) return json_({ ok: false, error: '不明な操作です：' + req.action });
    const out = (req.reqId && ONCE_[req.action]) ? once_(req.action + ':' + req.reqId, function () { return fn(req); }) : fn(req);
    return json_(Object.assign({ ok: true }, out));
  } catch (err) {
    const msg = String(err && err.message || err);
    // 混雑・一時的なエラーは、学生の画面に「送り直してよい」と伝える
    const retry = err instanceof RetryError || /Lock|ロック|timed out|タイムアウト|Service|サービス|API エラー (429|5\d\d)/i.test(msg);
    return json_({ ok: false, error: msg, retry: retry });
  }
}

function doGet() {
  return json_({ ok: true, app: 'shiba-chat', message: '動いています' });
}

const API_ = {};

/* ---------- 二重送信の防止 ----------
 * 学生の画面は、混雑で返事が届かないと同じ reqId で送り直す。
 * 1回目がもう処理されていたら、記録も GPT 呼び出しもせず、1回目の結果をそのまま返す。 */
const ONCE_ = { start: true, chat: true, survey: true };
function RetryError(m) { this.message = m; }
RetryError.prototype = Object.create(Error.prototype);

function once_(key, fn) {
  const c = CacheService.getScriptCache(), k = 'once:' + key.slice(0, 200);
  let mine = false;
  withLock_(function () { if (!c.get(k)) { c.put(k, 'pending', 180); mine = true; } });
  if (!mine) {
    // 1回目が処理中なら、終わるのを少し待って同じ結果を返す
    for (let i = 0; i < 20; i++) {
      const v = c.get(k);
      if (!v) break;
      if (v !== 'pending') return Object.assign(JSON.parse(v), { duplicate: true });
      Utilities.sleep(1000);
    }
    throw new RetryError('前の送信を処理中です');
  }
  try {
    const r = fn();
    c.put(k, JSON.stringify(r), 1800);
    return r;
  } catch (e) {
    c.remove(k);
    throw e;
  }
}

/* ---------- 参加者 ---------- */

API_.start = function (p) {
  const sid = clean_(p.studentId, 20), nick = clean_(p.nickname, 20);
  if (!sid || !nick) throw new Error('学籍番号とニックネームを入れてください');
  const isTest = /^test/i.test(sid) || !!p.test;
  let cond = assign_(sid);
  if (isTest && (p.cond === 'shiba' || p.cond === 'man')) cond = p.cond;
  const session = Utilities.getUuid().slice(0, 8) + '-' + Date.now().toString(36);
  const st = settings_();
  withLock_(function () {
    sheet_('participants').appendRow(row_('participants', {
      session_id: session, student_id: sid, nickname: nick, condition: cond, is_test: isTest, user_agent: clean_(p.ua, 200), settings_ver: st.version
    }));
    sheet_('messages').appendRow(row_('messages', {
      session_id: session, student_id: sid, nickname: nick, condition: cond, turn: 0, role: 'assistant', text: st.opening, latency_ms: 0, source: 'opening', is_test: isTest
    }));
  });
  return { session: session, condition: cond, isTest: isTest, settings: publicSettings_(st) };
};

API_.chat = function (p) {
  const text = clean_(p.text, 300);
  if (!text) throw new Error('メッセージが空です');
  const info = p.info || {};
  const st = settings_();
  const hist = (p.history || []).slice(-60).map(function (m) {
    return { role: m.role === 'assistant' ? 'assistant' : 'user', content: clean_(m.text, 400) };
  });
  const turn = Number(p.turn) || 0;
  const limit = st.endMode === 'time' ? HARD_MAX_TURNS : Math.min(st.maxTurns, HARD_MAX_TURNS);
  if (turn > limit) return { reply: st.closing, source: 'limit', ended: true };
  const prompt = st.promptMode === 'separate' ? (info.condition === 'man' ? st.promptMan : st.promptShiba) : st.prompt;

  const t0 = Date.now();
  let reply = null, source = 'gpt';
  if (hasKey_()) {
    // GPT が混雑・エラーのときは、定型文でごまかさず学生の画面に送り直してもらう（記録もしない）
    try { reply = chatLLM_(prompt, hist.concat([{ role: 'user', content: text }])); }
    catch (err) { throw new RetryError('ハルの返事が混み合っています（' + String(err.message || err).slice(0, 60) + '）'); }
    if (!reply) throw new RetryError('ハルの返事が空でした');
  } else {
    reply = fallback_(text, turn); source = 'fallback';
  }
  const ms = Date.now() - t0;

  withLock_(function () {
    const base = { session_id: info.session, student_id: info.studentId, nickname: info.nickname, condition: info.condition, is_test: !!info.isTest };
    const sh = sheet_('messages');
    sh.appendRow(row_('messages', Object.assign({}, base, { turn: turn, role: 'user', text: text, latency_ms: '', source: 'user' })));
    sh.appendRow(row_('messages', Object.assign({}, base, { turn: turn, role: 'assistant', text: reply, latency_ms: ms, source: source })));
  });
  return { reply: reply, source: source, ended: turn >= limit };
};

API_.survey = function (p) {
  const s = p.survey || {}, info = p.info || {};
  withLock_(function () {
    const sh = sheet_('surveys');
    if (sh.getLastRow() > 1) {
      const ids = sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).replace(/^'/, ''); });
      if (ids.indexOf(String(info.session)) >= 0) return; // 二重送信は無視
    }
    sh.appendRow(row_('surveys', {
      session_id: info.session, student_id: info.studentId, nickname: info.nickname, condition: info.condition,
      q_friendly: num_(s.q_friendly), q_easy: num_(s.q_easy), q_human: num_(s.q_human), q_fun: num_(s.q_fun),
      free_text: clean_(s.free_text, 1000), n_user_msgs: Number(s.n_user_msgs) || 0, is_test: !!info.isTest
    }));
  });
  return {};
};

/* ---------- 解析ページ（合言葉が必要） ---------- */

API_.data = function (p) {
  checkKey_(p.key);
  const out = {};
  ['participants', 'messages', 'surveys', 'classifications'].forEach(function (n) { out[n] = read_(n); });
  // 学籍番号は解析ページに出さない
  ['participants', 'messages', 'surveys'].forEach(function (n) { out[n].forEach(function (r) { delete r.student_id; delete r.user_agent; }); });
  out.categories = CATEGORIES;
  out.hasKey = hasKey_();
  out.settings = settings_();
  out.defaults = DEFAULTS;
  return out;
};

// 解析ページの「設定」タブから保存する
API_.saveSettings = function (p) {
  checkKey_(p.key);
  const s = p.settings || {}, cur = settings_();
  const str = function (v, n, d) { v = String(v == null ? '' : v).trim(); return v ? v.slice(0, n) : d; };
  const int = function (v, a, b, d) { v = Math.round(Number(v)); return isNaN(v) ? d : Math.max(a, Math.min(b, v)); };
  const next = {
    partnerName: str(s.partnerName, 20, DEFAULTS.partnerName),
    endMode: ['time', 'turns', 'both'].indexOf(s.endMode) >= 0 ? s.endMode : 'time',
    chatSeconds: int(s.chatSeconds, 30, 3600, DEFAULTS.chatSeconds),
    maxTurns: int(s.maxTurns, 1, HARD_MAX_TURNS, DEFAULTS.maxTurns),
    promptMode: s.promptMode === 'separate' ? 'separate' : 'same',
    prompt: str(s.prompt, 6000, DEFAULTS.prompt),
    promptShiba: str(s.promptShiba, 6000, DEFAULTS.promptShiba),
    promptMan: str(s.promptMan, 6000, DEFAULTS.promptMan),
    opening: str(s.opening, 300, DEFAULTS.opening),
    closing: str(s.closing, 300, DEFAULTS.closing),
    intro: str(s.intro, 1500, DEFAULTS.intro),
    // アンケートは空欄にした項目を出さない（全部空なら初期値に戻す）
    questions: (function () { const q = Q_IDS.map(function (id, i) { return String((s.questions || [])[i] || '').trim().slice(0, 120); }); return q.some(Boolean) ? q : DEFAULTS.questions.slice(); })(),
    freeText: str(s.freeText, 300, DEFAULTS.freeText),
    version: (Number(cur.version) || 0) + 1,
    savedAt: Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm')
  };
  PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(next));
  // 設定の履歴（どの回にどのプロンプトだったか後で確かめられるように）
  withLock_(function () { sheet_('settings_log').appendRow([next.savedAt, next.version, JSON.stringify(next)]); });
  return { settings: next };
};

// 学生の画面が、始める前に表示用の設定を取りにくる（合言葉不要・プロンプトは含まない）
API_.publicSettings = function () { return { settings: publicSettings_(settings_()) }; };

// 未分類のセッションを1つ分類する（解析ページから繰り返し呼ぶ。6分制限を避けるため1回1セッション）
API_.classify = function (p) {
  checkKey_(p.key);
  const done = {};
  read_('classifications').forEach(function (r) { done[r.session_id] = true; });
  const bySession = {};
  read_('messages').forEach(function (m) {
    if (m.role !== 'user' || done[m.session_id]) return;
    if (!p.includeTest && (m.is_test === true || m.is_test === 'TRUE')) return;
    (bySession[m.session_id] = bySession[m.session_id] || []).push(m);
  });
  const ids = Object.keys(bySession);
  if (!ids.length) return { remaining: 0 };
  const sid = ids[0], msgs = bySession[sid].sort(function (a, b) { return a.turn - b.turn; });

  let res = null, source = 'gpt';
  if (hasKey_()) {
    try { res = classifyLLM_(msgs); } catch (err) { source = 'keyword'; }
  }
  if (!res) { res = msgs.map(function (m) { return keywordClassify_(m.text); }); source = 'keyword'; }

  withLock_(function () {
    const sh = sheet_('classifications');
    const rows = msgs.map(function (m, i) {
      const r = res[i] || keywordClassify_(m.text);
      return row_('classifications', { session_id: sid, turn: m.turn, category: r.category, disclosure: r.disclosure, polite: r.polite, source: source });
    });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEADERS.classifications.length).setValues(rows);
  });
  return { remaining: ids.length - 1, session: sid, source: source };
};

// 集計結果からAIに考察を書かせる（数字は解析ページで計算したものを受け取る）
API_.insight = function (p) {
  checkKey_(p.key);
  if (!hasKey_()) return { text: '' };
  const sys = 'あなたは社会心理学・HAIの研究者です。大学2年生向けの授業で、実験結果の考察を短く分かりやすく書いてください。' +
    '与えられた数値だけに基づき、言えることと言えないこと（人数の少なさ、統計的に有意でない差など）を区別してください。見出しなしの日本語、400〜600字。';
  const text = llm_([{ role: 'system', content: sys }, { role: 'user', content: String(p.summary || '').slice(0, 6000) }], 1200);
  return { text: text || '' };
};

/* ================= GPT ================= */

function hasKey_() {
  const P = PropertiesService.getScriptProperties();
  return !!(P.getProperty('OPENAI_API_KEY') && P.getProperty('OPENAI_MODEL'));
}

function llm_(messages, maxTokens, jsonMode) {
  const P = PropertiesService.getScriptProperties();
  const key = P.getProperty('OPENAI_API_KEY'), model = P.getProperty('OPENAI_MODEL');
  if (!key) return null;
  if (!model) throw new Error('OPENAI_MODEL が未設定です');
  const base = String(P.getProperty('OPENAI_BASE_URL') || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const body = { model: model, messages: messages };
  const effort = P.getProperty('OPENAI_REASONING_EFFORT') || DEFAULT_REASONING_EFFORT;
  // 考える量は gpt-5 系・o 系のモデルにだけ付ける（それ以外は受け付けないため）
  if (effort && effort !== 'off' && /^(gpt-5|o\d)/i.test(model)) body.reasoning_effort = effort;
  if (maxTokens) body.max_completion_tokens = maxTokens;
  if (jsonMode && base.indexOf('api.openai.com') >= 0) body.response_format = { type: 'json_object' };
  const send = function () {
    return UrlFetchApp.fetch(base + '/chat/completions', {
      method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + key },
      payload: JSON.stringify(body), muteHttpExceptions: true
    });
  };
  let res = send();
  // そのモデルが minimal に対応していない場合は、考える量を外して送り直す
  if (res.getResponseCode() === 400 && body.reasoning_effort && /reasoning/i.test(res.getContentText())) {
    delete body.reasoning_effort;
    res = send();
  }
  if (res.getResponseCode() >= 300) throw new Error('API エラー ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 120));
  const c = JSON.parse(res.getContentText()).choices[0].message.content;
  return c ? String(c).trim() : null;
}

function chatLLM_(prompt, history) {
  // 考える量の多いモデルでも返答が空にならないよう、上限は余裕をもたせる
  return llm_([{ role: 'system', content: prompt }].concat(history), 2000);
}

function classifyLLM_(msgs) {
  const sys = [
    'あなたは会話データのコーダーです。チャット実験で、参加者（大学生）が会話相手「ハル」に送った発話を1つずつ分類します。',
    'category は次のどれか1つ：' + CATEGORIES.join('／'),
    '・相手のハル自身（正体・好み・見た目など）への質問や言及は「相手（ハル）について」。',
    '・中身のない挨拶や「うん」「へー」は「あいさつ・相づち」。',
    'disclosure は自己開示の深さ：0=自分のことを話していない、1=事実や好みなど浅い自己開示、2=気持ち・悩み・個人的な体験など深い自己開示。',
    'polite は敬語（です・ます調）なら 1、タメ口なら 0、判断できなければ 0.5。',
    '出力は {"items":[{"turn":番号,"category":"…","disclosure":0,"polite":1}, …]} の JSON だけ。全発話を同じ順番で。'
  ].join('\n');
  const user = msgs.map(function (m) { return '[' + m.turn + '] ' + m.text; }).join('\n');
  const raw = llm_([{ role: 'system', content: sys }, { role: 'user', content: user }], 4000, true);
  const obj = parseJson_(raw);
  if (!obj || !obj.items) return null;
  const byTurn = {};
  obj.items.forEach(function (it) { byTurn[it.turn] = it; });
  return msgs.map(function (m, i) {
    const it = byTurn[m.turn] || obj.items[i] || {};
    const cat = CATEGORIES.indexOf(it.category) >= 0 ? it.category : keywordClassify_(m.text).category;
    return { category: cat, disclosure: clamp_(Number(it.disclosure), 0, 2), polite: [0, 0.5, 1].indexOf(Number(it.polite)) >= 0 ? Number(it.polite) : 0.5 };
  });
}

function parseJson_(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) {}
  const m = String(s).match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch (e) { return null; }
}

/* ================= キーが無いときの代わり ================= */

function fallback_(text, turn) {
  const R = [
    'そうなんだ。もう少しくわしく聞かせて。',
    'なるほど、それはおもしろいね。',
    'へえ、そういうことがあったんだね。',
    'わかる気がする。それでどうなったの？',
    'いいね。ほかにも何かある？'
  ];
  if (/[?？]$/.test(text)) return 'うーん、ご想像におまかせします。あなたはどう思う？';
  return R[(turn + text.length) % R.length] + '（※API キー未設定のため定型文です）';
}

const KW_ = [
  ['相手（ハル）について', /ハル|あなた|君|きみ|正体|何者|何歳|犬なの|人間なの|AI|ＡＩ|ロボット/],
  ['動物・ペット', /犬|いぬ|猫|ねこ|ペット|動物|散歩|柴|わんこ|飼/],
  ['食べ物', /食べ|ご飯|ごはん|ラーメン|カレー|寿司|おいし|美味|お菓子|スイーツ|料理|ランチ|飲み/],
  ['学業・授業', /授業|課題|レポート|テスト|試験|大学|講義|単位|勉強|ゼミ|先生/],
  ['進路・仕事', /就活|就職|バイト|仕事|インターン|将来|進路|会社/],
  ['人間関係・恋愛', /友達|友だち|彼氏|彼女|恋|好きな人|家族|親|兄|姉|弟|妹/],
  ['悩み・相談', /悩|不安|つらい|辛い|しんどい|疲れ|眠い|困って|相談|どうしたら/],
  ['趣味・娯楽', /ゲーム|アニメ|漫画|マンガ|映画|音楽|ドラマ|推し|YouTube|スポーツ|サッカー|野球|旅行|趣味|ライブ/],
  ['社会・ニュース', /ニュース|政治|選挙|経済|事件|社会|世界/],
  ['日常の出来事', /今日|昨日|週末|朝|夜|天気|寒い|暑い|雨|電車|休み/],
  ['あいさつ・相づち', /^(こんにちは|こんばんは|おはよう|よろしく|はじめまして|うん|へー|へえ|なるほど|そうなんだ|たしかに|笑|w+|ありがとう)[!！。、ー〜w笑]*$/]
];

function keywordClassify_(t) {
  t = String(t || '');
  let cat = 'その他';
  for (let i = 0; i < KW_.length; i++) if (KW_[i][1].test(t)) { cat = KW_[i][0]; break; }
  const polite = /(です|ます|でした|ません|ください|でしょう)/.test(t) ? 1 : 0;
  let disc = /(私|わたし|僕|ぼく|俺|おれ|自分|うち)/.test(t) || /(好き|嫌い|苦手|してる|やってる)/.test(t) ? 1 : 0;
  if (/(悩|不安|つらい|辛い|しんどい|寂し|さみし|悲し|嬉し|うれし)/.test(t)) disc = 2;
  return { category: cat, disclosure: disc, polite: polite };
}

/* ================= 共通 ================= */

// 学籍番号から条件を決める（config.js の assign と同じ計算）
function assign_(sid) {
  const s = SALT + ':' + String(sid).trim().toUpperCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h % 2 === 0) ? 'shiba' : 'man';
}

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function row_(name, obj) {
  const now = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm:ss');
  return HEADERS[name].map(function (h) {
    if (h === 'timestamp') return now;
    let v = obj[h];
    if (v === undefined || v === null) return '';
    // 学籍番号や発言が数式・数値として解釈されないように
    if (TEXT_COLS.indexOf(h) >= 0) v = "'" + String(v);
    return v;
  });
}

function read_(name) {
  const v = sheet_(name).getDataRange().getValues();
  const h = v.shift();
  return v.map(function (r) {
    const o = {};
    h.forEach(function (k, i) { o[k] = (typeof r[i] === 'string') ? r[i].replace(/^'/, '') : r[i]; });
    return o;
  });
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { try { lock.releaseLock(); } catch (e) {} }
}

function checkKey_(k) { if (String(k || '') !== ADMIN_KEY) throw new Error('合言葉が違います'); }
function clean_(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }
function num_(v) { const n = Number(v); return (n >= 1 && n <= 7) ? n : ''; }
function clamp_(v, a, b) { return isNaN(v) ? a : Math.max(a, Math.min(b, Math.round(v))); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
