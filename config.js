// ===== 柴チャット 設定 =====
// URL に ?api=<デプロイURL> を付けると、ここの GAS_URL より優先されます。
// ※ 本番の「終わり方・プロンプト・紹介文・アンケートの文言」は、results.html の「設定」タブで変えます。
//    下の CHAT_SECONDS〜FREE_TEXT は、GAS_URL が未設定のプレビュー表示のときだけ使われます。
window.CONFIG = {
  GAS_URL: 'https://script.google.com/macros/s/AKfycbyBVHmkBcXZg0GQO6zhSOQ_1UX-6Fdn8Gqhw0gjLYnm9_VMEGeuInp4FKLqw6bNlF52wg/exec',                 // ★ Apps Script のウェブアプリ URL（…/exec）
  SALT: 'shiba-chat-2026',     // ★ Code.gs の SALT と同じ文字列に（学期ごとに変えると割り付けが変わります）

  END_MODE: 'time',            // プレビュー用：time / turns / both
  CHAT_SECONDS: 300,           // プレビュー用：チャットの時間（秒）
  MAX_TURNS: 20,               // プレビュー用：往復数
  PARTNER_NAME: 'ハル',

  // 紹介画面の文（両条件で同じ）
  INTRO: '今日の話し相手は「ハル」です。ハルはAIの会話相手です。<br>これから5分間、ハルと自由におしゃべりしてください。話題はなんでもかまいません。',

  // 事後アンケート（7段階）
  QUESTIONS: [
    { id: 'q_friendly', text: 'ハルは親しみやすかった' },
    { id: 'q_easy',     text: 'ハルには話しかけやすかった' },
    { id: 'q_human',    text: 'ハルには心があるように感じた' },
    { id: 'q_fun',      text: 'ハルとの会話は楽しかった' }
  ],
  FREE_TEXT: 'ハルとの会話で、どんな話をしましたか？　そのとき感じたことも自由に書いてください。'
};

// 学籍番号から条件を決める（Code.gs の assign_ と同じ計算）
window.assignCondition = function (sid) {
  const s = window.CONFIG.SALT + ':' + String(sid).trim().toUpperCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h % 2 === 0) ? 'shiba' : 'man';
};
