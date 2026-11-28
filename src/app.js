import { migrate, removeScene, VERSION as DATA_VERSION } from "./data.js";
import { askJSON, MODELS, CATS, ChatSchema, ReviewSchema, QuizSchema, PingSchema, PlanSchema, ScenePrepSchema, FixSchema } from "./ai.js";

/* ---------- fixed content ---------- */
const CATEGORIES = [
  { id: "trip", name: "海外旅行", desc: "空港・ホテル・お店・道", en: "travel abroad (airport, hotel, restaurant, shop, asking the way, sightseeing)" },
  { id: "work", name: "仕事", desc: "同僚や取引先と", en: "work (talking with a coworker, client or visitor, in a way that fits the learner's job)" },
  { id: "friend", name: "友人・趣味", desc: "雑談や好きなことの話", en: "casual chat with a friend or someone who shares the learner's hobby" },
  { id: "any", name: "おまかせ", desc: "AIが場面をえらぶ", en: "any everyday situation: travel, work or casual chat, your choice" },
];
const HELPERS = ["Sorry?", "Could you say that again?", "Could you speak slowly, please?", "What does that mean?", "Just a moment, please."];
const CAT_TIPS = {
  "言えなかった": "英語が出ずに日本語になった表現です。「言い直し」で声に出して、自分の言葉にしていきましょう。",
  "語順": "英語は「だれが → どうする → なにを」の順。まず主語と動詞を先に言うくせをつけましょう。",
  "時制": "過去の話は動詞を過去形に。went / had / was など、よく使うものから慣れていきましょう。",
  "動詞の形": "he / she のときの s や、be動詞（am / is / are）のぬけに気をつけましょう。",
  "冠詞・複数形": "a / the や複数の s です。ぬけても通じるので、気にしすぎず少しずつで大丈夫。",
  "前置詞": "in / on / at / to は単独で覚えず、at the station のようにかたまりで覚えるのが近道です。",
  "単語えらび": "似た意味の単語のとりちがえです。正しい文を丸ごとまねして覚えましょう。",
  "不自然な言い方": "通じるけれど、もっと自然な言い方がある表現です。お手本を聞いてまねしましょう。",
  "発音": "マイクに別の単語として聞き取られました。お手本を聞いて、ゆっくりはっきり言ってみましょう。",
};
// Everything here is optional. `en` is how the field is described to the AI.
const PROFILE = [
  { sec: "基本", items: [
    { k: "name", label: "呼ばれたい名前", ph: "例：Ken", en: "wants to be called" },
    { k: "age", label: "年齢・年代", ph: "例：40代", en: "age" },
    { k: "gender", label: "性別", ph: "", en: "gender" },
    { k: "from", label: "出身（自己紹介で「I'm from ～」と言う場所）", ph: "例：東京（育った場所・自分の地元だと思う場所）", en: "says \"I'm from ...\" about (the place they identify with)" },
    { k: "born", label: "生まれた場所（出身と違う場合）", ph: "例：横浜（3歳まで）", en: "was born in (not necessarily what they call home)" },
  ] },
  { sec: "家族・くらし", items: [
    { k: "family", label: "家族構成", ph: "例：妻、小学生の娘が2人", en: "family" },
    { k: "pets", label: "ペット", ph: "例：柴犬のモモ", en: "pets" },
    { k: "home", label: "いま住んでいる場所", ph: "例：横浜", en: "lives in" },
    { k: "lived", label: "住んだことがある場所", ph: "例：4〜7歳はニューヨーク、その後ずっと東京、ここ3年は札幌", en: "has lived in" },
  ] },
  { sec: "仕事", items: [
    { k: "company", label: "会社・業種", ph: "例：SaaSのスタートアップ、社員50人", en: "company / industry" },
    { k: "role", label: "役職", ph: "例：CTO", en: "job title" },
    { k: "job", label: "仕事の内容", ph: "例：開発チームのマネジメント、採用、技術選定", en: "what they do at work" },
    { k: "workEnglish", label: "仕事で英語を使う相手・場面", ph: "例：海外のベンダーとの打ち合わせ、カンファレンス", en: "where they need English at work" },
  ] },
  { sec: "好きなこと", items: [
    { k: "hobby", label: "趣味", ph: "例：登山、料理", en: "hobbies" },
    { k: "likes", label: "好きなもの（食べ物・音楽・スポーツ・作品など）", ph: "例：ラーメン、F1、SF小説", en: "likes" },
    { k: "weekend", label: "休日の過ごし方", ph: "例：子どもと公園、ジム", en: "typical weekend" },
  ] },
  { sec: "旅行・これから", items: [
    { k: "been", label: "行ったことがある国・場所", ph: "例：台湾、ハワイ", en: "has travelled to" },
    { k: "trip", label: "行きたい国・場所", ph: "例：ロンドン、北欧", en: "wants to visit" },
    { k: "goal", label: "英語でできるようになりたいこと", ph: "例：来年の海外カンファレンスで雑談と自己紹介", en: "English goal" },
  ] },
  { sec: "そのほか", items: [
    { k: "memo", label: "自由メモ", ph: "何でも。話したい相手、苦手な場面など", en: "note from the learner", max: 400 },
  ] },
];
const PROFILE_ITEMS = PROFILE.flatMap((s) => s.items);
const profileFilled = (p) => PROFILE_ITEMS.some((f) => p.fields[f.k]) || p.facts.length > 0;
// The learner's profile as lines for a prompt.
function profileLines(p) {
  const out = PROFILE_ITEMS.filter((f) => p.fields[f.k]).map((f) => `- ${f.en}: ${clip(p.fields[f.k], f.max || 160)}`);
  p.facts.filter((x) => x.src !== "fix").forEach((x) => out.push("- " + clip(x.text, 120)));
  const fixes = p.facts.filter((x) => x.src === "fix");
  if (fixes.length) { out.push("Corrections the learner made themselves (these override anything above):"); fixes.forEach((x) => out.push("- " + clip(x.text, 120))); }
  return out;
}
const START_LINE = "(Start the scene now with your first line.)";

/* ---------- small helpers ---------- */
const $ = (s) => document.querySelector(s);
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "html") n.innerHTML = v; /* only for our own static SVG */
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
  return n;
}
const ICON = {
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  slow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.5 9.5a3.5 3.5 0 0 1 0 5"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
};
const icon = (name) => el("span", { html: ICON[name], style: "display:inline-flex" });
function dayStr(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const shortDate = (ms) => { const d = new Date(ms); return (d.getMonth() + 1) + "/" + d.getDate(); };
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch {} };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const clip = (s, n) => String(s == null ? "" : s).slice(0, n);

/* ---------- data kept on this device ---------- */
const K = { store: "hitokoto-data", settings: "hitokoto-settings", key: "hitokoto-api-key", talk: "hitokoto-talk" };
const K0 = { v1copy: "hitokoto-data-v1", beforeImport: "hitokoto-data-before-import" };
// Load, bringing older data up to date. The untouched old data is kept once under its own key, so a bad migration can be undone.
const store = (() => {
  const raw = lsGet(K.store);
  if (raw && !raw.v && !lsGet(K0.v1copy)) lsSet(K0.v1copy, raw);
  const d = migrate(raw);
  if (!raw || raw.v !== d.v) lsSet(K.store, d);
  return d;
})();
const settings = Object.assign({ autoplay: true, showJa: false, chatModel: "haiku", reviewModel: "opus" }, lsGet(K.settings) || {});
let apiKey = (() => { try { return localStorage.getItem(K.key) || ""; } catch { return ""; } })();
const save = () => lsSet(K.store, store);
const saveSettings = () => lsSet(K.settings, settings);
function addUsage(model, inTok, outTok) {
  const u = store.usage[model] || (store.usage[model] = { in: 0, out: 0 });
  u.in += inTok; u.out += outTok; save();
}
function markDay() { const t = dayStr(); if (!store.stats.days.includes(t)) store.stats.days = [...store.stats.days, t].slice(-365); }
function streak() {
  const set = new Set(store.stats.days), d = new Date();
  if (!set.has(dayStr(d))) d.setDate(d.getDate() - 1);
  let n = 0; while (set.has(dayStr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
// Every sentence the learner practises is one phrase record; these are the views onto that one collection.
const allPhrases = () => Object.values(store.phrases);
const phraseById = (id) => store.phrases[id];
const withErr = () => allPhrases().filter((p) => p.err);                    // the mistake notebook
const openErr = () => withErr().filter((p) => !p.mastered);
const ownPhrases = () => allPhrases().filter((p) => p.src !== "mistake");   // sentences prepared for the learner
const openOwn = () => ownPhrases().filter((p) => !p.mastered);
const stepIndex = (id) => courseSteps().findIndex((x) => x.id === id);
function addFact(text, src) {
  text = clip(text, 120).trim();
  if (!text || store.profile.facts.some((f) => f.text === text)) return;
  store.profile.facts = [...store.profile.facts, { id: "f" + Date.now().toString(36), text, src, at: Date.now() }].slice(-60);
}
// "bank" = the learner's own sentences (things they would really say about their life), practised like mistakes.


/* ---------- level: how hard the partner talks, adjusted after every conversation ---------- */
const LEVELS = {
  1: { name: "ごくやさしい", en: "reply_en is ONE very short sentence, at most 8 words, with the most basic words only. Ask only yes/no or either-or questions, so the learner can answer in one to three words." },
  2: { name: "やさしい", en: "reply_en is 1 or 2 very short sentences, at most 14 words in total, using only very common words. End with one easy question that can be answered in a few words." },
  3: { name: "ふつう", en: "reply_en is 1 or 2 short sentences, at most 20 words in total, in plain everyday words. End with a simple what/where/when/who question that needs a full-sentence answer." },
  4: { name: "すこし長め", en: "reply_en is 2 or 3 sentences, at most 30 words in total, at a natural but clear pace. Ask follow-up questions that need a reason or a short explanation (why, how)." },
  5: { name: "自然な会話", en: "reply_en is natural conversational English of 2 or 3 sentences, with open questions and the occasional common idiom, still clearly worded." },
};
const levelNow = () => { const n = Math.round((store.level && store.level.n) || 2); return Math.min(5, Math.max(1, n)); };
function updateLevel(turns, mistakes, japanese, hints) {
  const from = levelNow(); let n = from, up = (store.level && store.level.up) || 0;
  if (turns >= 3) {
    const hard = mistakes / turns >= 0.7 || japanese / turns >= 0.34 || hints / turns >= 0.6;
    const easy = turns >= 4 && mistakes / turns <= 0.25 && japanese === 0 && hints / turns <= 0.2;
    if (hard) { n = Math.max(1, n - 1); up = 0; }
    else if (easy) { up += 1; if (up >= 2) { n = Math.min(5, n + 1); up = 0; } }
  }
  store.level = { n, up };
  return { from, to: n, almost: n === from && up === 1 };
}

function renderStats() {
  const all = withErr();
  $("#st-streak").textContent = streak();
  $("#st-convs").textContent = store.stats.convs || 0;
  $("#st-done").textContent = all.filter((m) => m.mastered).length;
  $("#st-done-lbl").textContent = "克服 / " + all.length;
  const n = openErr().length, pip = $("#retry-pip");
  pip.hidden = n === 0; pip.textContent = n;
}

/* ---------- AI ---------- */
function ai(opts) { return askJSON({ apiKey, onUsage: addUsage, ...opts }); }
function errCopy(e) {
  switch (e && e.code) {
    case "no_key": return "APIキーがまだ設定されていません。「設定」で入力してください。";
    case "auth": return "APIキーが正しくないようです。「設定」でキーを確かめてください。";
    case "permission": return "このAPIキーでは利用が許可されていません。Consoleでキーの設定を確かめてください。";
    case "rate": return "少し混み合っています。30秒ほど待ってから、もう一度ためしてください。";
    case "network": return "インターネットにつながりませんでした。電波を確かめて、もう一度ためしてください。";
    case "server": return "Claude側が一時的に混み合っています。少し待ってから、もう一度ためしてください。";
    case "refusal": return "AIがこの内容には返事できませんでした。言い方を変えて、もう一度ためしてください。";
    case "truncated": return "返事が長くなりすぎて途中で切れました。もう一度ためしてください。";
    case "bad_request": return "リクエストが受け付けられませんでした（残高不足のときもここに出ます）。詳細：" + clip(e.detail, 160);
    case "api": return "エラーが返ってきました。詳細：" + clip(e.detail, 160);
    default: return "返事をうまく受け取れませんでした。もう一度ためしてください。";
  }
}

/* ---------- speech out ---------- */
const synthOK = typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined";
let enVoice = null;
function pickVoice() {
  if (!synthOK) return null;
  const vs = speechSynthesis.getVoices().filter((v) => /^en(-|_)/i.test(v.lang));
  return vs.find((v) => /en[-_]US/i.test(v.lang) && /Google|Natural|Samantha|Aria|Jenny/i.test(v.name)) || vs.find((v) => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}
if (synthOK) { enVoice = pickVoice(); speechSynthesis.onvoiceschanged = () => { enVoice = pickVoice(); }; }
function say(text, slow = false) {
  if (!synthOK) return;
  micStop();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US"; u.rate = slow ? 0.7 : Math.min(1, 0.8 + 0.05 * levelNow());
  if (enVoice) u.voice = enVoice;
  speechSynthesis.speak(u);
}
const spk = (text) => synthOK ? el("button", { class: "spk", "aria-label": "お手本を聞く", onclick: () => say(text) }, icon("speaker")) : null;

/* ---------- speech in: press the button, speak, check the text, then send ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, micLang = "", micMsg = "";
function micStop() { if (rec) { try { rec.stop(); } catch {} } }
function micToggle(lang, inputSel, onChange, rerender) {
  if (!SR) return;
  if (rec) { micStop(); return; }
  if (synthOK) speechSynthesis.cancel();
  const input = $(inputSel);
  const base = input ? input.value.trim() : "";
  const r = new SR();
  r.lang = lang; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let err = "";
  r.onresult = (ev) => {
    let fin = "", interim = "";
    for (let i = 0; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) fin += t + " "; else interim = t;   // interim: keep only the latest guess
    }
    const text = (base + " " + fin + interim).replace(/\s+/g, " ").trim();
    const x = $(inputSel); if (x) x.value = text;
    onChange(text);
  };
  r.onerror = (ev) => { err = ev.error || "error"; };
  r.onend = () => {
    rec = null; micLang = "";
    micMsg = err === "not-allowed" || err === "service-not-allowed" ? "マイクが許可されていません。ブラウザのサイト設定でマイクを「許可」にしてください。"
      : err === "no-speech" ? "声が聞き取れませんでした。ボタンを押してから、はっきり話してみてください。"
      : err === "network" ? "音声認識につながりませんでした。インターネットを確かめてください。"
      : err === "audio-capture" ? "マイクが見つかりませんでした。"
      : err && err !== "aborted" ? "音声認識でエラーが起きました（" + err + "）。" : "";
    rerender();
  };
  try { r.start(); rec = r; micLang = lang; micMsg = ""; rerender(); }
  catch { rec = null; micMsg = "マイクを開始できませんでした。もう一度押してください。"; rerender(); }
}
function micButtons(inputSel, onChange, rerender, disabled) {
  if (!SR) return null;
  const enOn = rec && micLang === "en-US", jaOn = rec && micLang === "ja-JP";
  return [
    el("button", { class: "mic ja" + (jaOn ? " on" : ""), disabled: disabled || (rec && !jaOn) ? true : null, "aria-pressed": jaOn ? "true" : "false",
      onclick: () => micToggle("ja-JP", inputSel, onChange, rerender) }, jaOn ? "止める" : "日本語で"),
    el("button", { class: "mic" + (enOn ? " on" : ""), disabled: disabled || (rec && !enOn) ? true : null, "aria-pressed": enOn ? "true" : "false",
      onclick: () => micToggle("en-US", inputSel, onChange, rerender) }, icon("mic"), enOn ? "聞いています… 押して止める" : "押して英語で話す"),
  ];
}

/* ---------- conversation ---------- */
let talk = null;      // {cat, phase:'chat'|'reviewing'|'review', system, msgs, items, targets, scene, goal, done, busy, err, draft, hintsOpen, review}
let editProfile = false;
const savedTalk = () => { const t = lsGet(K.talk); return t && Array.isArray(t.items) && t.items.some((i) => i.who === "me") ? t : null; };
function persistTalk() {
  if (!talk || talk.phase !== "chat") return;
  lsSet(K.talk, { cat: talk.cat, kind: talk.kind, stepId: talk.stepId, sceneId: talk.sceneId, personId: talk.personId, partner: talk.partner, hintCount: talk.hintCount,
    system: talk.system, msgs: talk.msgs, items: talk.items, targets: talk.targets, scene: talk.scene, goal: talk.goal, done: talk.done });
}
const errCount = (p) => (p.err ? p.err.count : 0);
const byOldestTry = (a, b) => (a.tryAt || 0) - (b.tryAt || 0) || errCount(b) - errCount(a);
// What the partner should get the learner to say: sentences for this step or scene, plus ones they got wrong before.
function pickTargets({ step, scene }) {
  const pick = (list, n, taken) => list.filter((p) => !taken.has(p.id)).sort(byOldestTry).slice(0, n);
  if (step || scene) {
    const own = pick(openOwn().filter((p) => (scene ? p.sceneId === scene.id : p.stepId === step.id)), 4, new Set());
    return [...own, ...pick(openErr(), 1, new Set(own.map((p) => p.id)))];
  }
  const errs = pick(openErr(), 3, new Set());
  return [...errs, ...pick(openOwn().filter((p) => p.seen), 2, new Set(errs.map((p) => p.id)))];
}
function rulesFor({ cat, step, person, scene: mine }, targets) {
  const about = profileLines(store.profile);
  const recent = (store.stats.recentScenes || []).slice(-4);
  let scene;
  const fixed = step || mine;
  if (fixed) scene = `Scene to play (fixed${mine ? ", a real situation from the learner's own life that they asked to rehearse" : ", part of the learner's course"}):
${clip(fixed.situation, 600)}${mine && mine.kind === "past" ? "\nThe learner struggled in this situation in real life. Play it realistically but patiently, so that this time they can get through it." : ""}
The learner's goal in this scene: ${clip(fixed.goal, 80)}. Use that as goal_ja. ${fixed.partner ? `Your character is ${clip(fixed.partner.name, 40)} (${clip(fixed.partner.ja, 60)}), the same as last time.` : "Give your character a first name."}`;
  else if (person) scene = `You are ${clip(person.name, 40)} (${clip(person.ja, 80)}). You and the learner have talked before. What you remember from your earlier meetings:
${(person.memory || []).map((m) => "- " + clip(m, 160)).join("\n") || "- (little so far)"}
Play your NEXT meeting with them: a new moment in the same relationship, some time later. Greet them as someone you know, and bring up one remembered thing naturally in your first lines. Keep your name and who you are exactly as given.`;
  else scene = `Conversation type: ${cat.en}
Invent ONE specific, realistic scene of this type that fits this learner, and play the other person in it. Give your character a first name.${recent.length ? "\nChoose a scene different from these recent ones: " + recent.map((s) => "「" + clip(s, 60) + "」").join(" ") : ""}`;
  return `You are role-playing a spoken English conversation with a Japanese adult learner, inside a practice app.
Learner: a beginner at SPEAKING English who understands more than they can say. They answer by voice through speech recognition, so their lines arrive without reliable spelling, capitalization or punctuation; guess kindly when a word looks misheard. Your reply_en is read aloud by a text-to-speech voice.
About the learner (true facts about their real life, some in Japanese):
${about.length ? about.join("\n") : "- (nothing given yet)"}
How to use these facts: a beginner learns fastest by talking about their own life, so build your questions around one or two of these facts each time, in a way that makes the learner say them in English (their work, family, where they live, what they like). Pick different facts in different conversations. Never recite the profile back, and never ask about something the profile shows is not part of their life.

${scene}
${targets.length ? `
The learner is practising these sentences (their own sentences, or ones they got wrong before). Do not say them, mention them or teach them. Steer the conversation with your questions so that the learner naturally needs to say something like each one:
${targets.map((m) => `- "${clip(m.en, 120)}" (${clip(m.ja, 80)})`).join("\n")}
` : ""}
How to talk (difficulty level ${levelNow()} of 5):
- ${LEVELS[levelNow()].en}
- Never correct, praise or comment on the learner's English during the conversation. Just understand what they mean and continue, like a kind real person. Their mistakes are reviewed afterwards, elsewhere.
- If the learner speaks Japanese, understand it and continue in English as if they had said it in English.
- If the learner says "Sorry?", "Could you say that again?", "Could you speak slowly, please?" or similar, say your previous line again in even simpler words.
- If the learner asks what something means, explain in very simple English.

Fields of your reply:
- scene_ja: two short Japanese sentences telling the learner where they are and who is talking to them. Same text every turn.
- goal_ja: the learner's one small goal in this scene, in Japanese, at most 20 characters. Same text every turn.
- partner_name: your character's first name. partner_ja: who you are to the learner, in Japanese, at most 20 characters (for example 「取引先のエンジニア」). Same text every turn.
- reply_en: your spoken line. reply_ja: its natural Japanese translation.
- hints: exactly 3 things the learner could say next in reply to reply_en: first 1-3 words, second a short simple sentence, third a slightly longer sentence. Each with a natural Japanese translation.
- goal_done: true once the learner has achieved the goal. After about 8 learner turns, wind the scene down with a friendly goodbye.`;
}
function startTalk(opts) {
  const targets = pickTargets(opts), now = Date.now();
  targets.forEach((m) => { m.tryAt = now; });
  save(); lsDel(K.talk);
  talk = { cat: opts.cat ? opts.cat.id : "", kind: opts.step ? "step" : opts.scene ? "scene" : opts.person ? "person" : "free", stepId: opts.step ? opts.step.id : "", sceneId: opts.scene ? opts.scene.id : "", personId: opts.person ? opts.person.id : "",
    partner: opts.person ? { name: opts.person.name, ja: opts.person.ja } : ((opts.step || opts.scene || {}).partner || null), hintCount: 0,
    phase: "chat", system: rulesFor(opts, targets), msgs: [{ role: "user", content: START_LINE }], items: [], targets: targets.map((m) => m.id),
    scene: "", goal: "", done: false, busy: false, err: "", draft: "", hintsOpen: false, review: null };
  renderTalk(); window.scrollTo({ top: 0 }); ask();
}
function resumeTalk(t) {
  talk = { cat: t.cat, kind: t.kind || "free", stepId: t.stepId || "", sceneId: t.sceneId || "", personId: t.personId || "", partner: t.partner || null, hintCount: t.hintCount || 0,
    phase: "chat", system: t.system, msgs: t.msgs, items: t.items, targets: t.targets || [], scene: t.scene || "", goal: t.goal || "", done: !!t.done,
    busy: false, err: "", draft: "", hintsOpen: false, review: null };
  renderTalk();
}

/* ---------- my own scenes: situations the learner registers (where they got stuck, or expect to need English) ---------- */
const sceneUi = { adding: false, busyId: "", err: "", open: "" };
const myScenes = () => Object.values(store.scenes || {}).sort((a, b) => b.at - a.at);
async function prepareScene(sc) {
  if (sceneUi.busyId) return;
  sceneUi.busyId = sc.id; sceneUi.err = ""; renderTalk();
  const system = `A Japanese adult who is a beginner at speaking English (they understand more than they can say) describes, in Japanese, a real situation where they ${sc.kind === "past" ? "struggled to speak English" : "expect to need English"}. Turn it into a role-play they can rehearse in a practice app.
- title_ja: a short name for the situation, at most 14 characters.
- goal_ja: the one thing the learner should manage to do in it, at most 20 characters.
- situation_en: three or four sentences written to the role-play partner: who the partner is, where they are, how the exchange begins, and what the partner should get the learner to say. Keep every concrete detail the learner gave.
- sentences: 4 to 6 first-person sentences the learner would need to say in exactly this situation, in plain natural spoken English, at most 12 words each, with their natural Japanese meaning. If the learner wrote what they wanted to say, those come first. Use the facts in their profile where they fit, and invent no facts about them.`;
  const user = `Situation (${sc.kind === "past" ? "it happened, and I could not say what I wanted" : "I expect it to happen"}):\n${clip(sc.text, 800)}\n\nWhat I want to be able to say:\n${clip(sc.want, 600) || "(not given)"}\n\nMy profile:\n${profileLines(store.profile).join("\n") || "- (empty)"}`;
  try {
    const { data } = await ai({ model: settings.reviewModel, system, messages: [{ role: "user", content: user }], schema: ScenePrepSchema, effort: "medium", maxTokens: 8000 });
    const now = Date.now();
    Object.assign(sc, { title: clip(data.title_ja, 40) || sc.title, goal: clip(data.goal_ja, 60), situation: clip(data.situation_en, 600), ready: true });
    allPhrases().filter((p) => p.sceneId === sc.id && !p.seen && !p.err).forEach((p) => { delete store.phrases[p.id]; });
    const have = new Set(allPhrases().map((p) => norm(p.en)));
    (data.sentences || []).slice(0, 6).forEach((x, i) => {
      const en = clip(x.en, 200).trim(); if (!en || have.has(norm(en))) return;
      have.add(norm(en));
      const id = "p" + now.toString(36) + "c" + i;
      store.phrases[id] = { id, en, ja: clip(x.ja, 200), src: "scene", sceneId: sc.id, seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now };
    });
    sceneUi.open = sc.id; save();
  } catch (e) { sceneUi.err = "場面を準備できませんでした。" + errCopy(e); }
  sceneUi.busyId = ""; renderAll();
}
function addScene() {
  const text = clip($("#sc-text").value.trim(), 800), want = clip($("#sc-want").value.trim(), 600), kind = $("#sc-kind").value;
  if (!text) { sceneUi.err = "どんな場面かを書いてください。"; return renderTalk(); }
  const id = "c" + Date.now().toString(36);
  const sc = { id, kind, text, want, title: clip(text, 14), goal: "", situation: "", ready: false, tries: 0, passed: false, at: Date.now() };
  store.scenes[id] = sc; save();
  sceneUi.adding = false; sceneUi.err = "";
  if (apiKey) prepareScene(sc); else renderTalk();
}
function scenesSection() {
  const list = myScenes();
  const sec = el("div", { class: "stack", style: "gap:10px" }, el("h2", null, "自分の場面"),
    el("p", { class: "tip" }, "過去に困った場面や、これから必要になる場面を登録すると、その場面の練習と、そこで言う文を用意します。いくつでも登録できます。"));
  list.forEach((sc) => {
    const own = ownPhrases().filter((p) => p.sceneId === sc.id), open = sceneUi.open === sc.id, busy = sceneUi.busyId === sc.id;
    let armed = false;
    const del = el("button", { class: "btn ghost small", onclick: () => {
      if (!armed) { armed = true; del.textContent = "本当に消す"; return; }
      removeScene(store, sc.id); save(); renderAll();

    } }, "消す");
    const card = el("div", { class: "card person" },
      el("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" },
        el("div", null, el("b", null, sc.title), el("span", { class: "tip" }, "　" + (sc.kind === "past" ? "困った場面" : "これからの場面") + (sc.tries ? "・" + sc.tries + "回" : "") + (sc.passed ? "・達成" : ""))), del),
      sc.goal ? el("div", null, el("span", { class: "goal-line", style: "margin-top:0" }, "目標：" + sc.goal)) : null,
      el("div", { class: "tip" }, clip(sc.text, open ? 800 : 60) + (!open && sc.text.length > 60 ? "…" : "")));
    if (open && own.length) card.append(el("h3", null, "この場面で言う文（先に聞いて、まねしてみよう）"),
      ownList(own));
    card.append(el("div", { class: "row" },
      sc.ready ? el("button", { class: "btn primary wide", disabled: apiKey ? null : true, onclick: () => startTalk({ scene: sc }) }, "この場面を話す")
        : el("button", { class: "btn primary wide", disabled: !apiKey || sceneUi.busyId ? true : null, onclick: () => prepareScene(sc) }, busy ? "準備しています…（30秒ほど）" : "場面を準備する"),
      sc.ready ? el("button", { class: "btn wide", onclick: () => { sceneUi.open = open ? "" : sc.id; renderTalk(); } }, open ? "とじる" : "言う文を見る（" + own.length + "）") : null));
    sec.append(card);
  });
  if (sceneUi.adding) sec.append(el("div", { class: "card" },
    el("div", { class: "field" }, el("label", { for: "sc-kind" }, "どちらの場面？"),
      el("select", { id: "sc-kind" }, el("option", { value: "future" }, "これから必要になる場面"), el("option", { value: "past" }, "過去に困った場面"))),
    el("div", { class: "field" }, el("label", { for: "sc-text" }, "どんな場面？（相手・場所・何をするか。日本語でOK）"),
      el("textarea", { id: "sc-text", rows: "4", maxlength: "800", placeholder: "例：来月のカンファレンスの懇親会で、初対面の海外エンジニアと立ち話をする。自社のプロダクトを聞かれて答えられなかった。" })),
    el("div", { class: "field" }, el("label", { for: "sc-want" }, "言いたいこと・言えなかったこと（任意）"),
      el("textarea", { id: "sc-want", rows: "3", maxlength: "600", placeholder: "例：うちは物流会社向けのSaaSを作っている、と言いたい。相手の会社のことも聞き返したい。" })),
    el("div", { class: "row" }, el("button", { class: "btn primary wide", onclick: addScene }, "登録して準備する"),
      el("button", { class: "btn wide", onclick: () => { sceneUi.adding = false; sceneUi.err = ""; renderTalk(); } }, "やめる"))));
  else sec.append(el("button", { class: "btn", onclick: () => { sceneUi.adding = true; renderTalk(); } }, "＋ 場面を登録する"));
  if (sceneUi.err) sec.append(el("div", { class: "err", role: "alert" }, sceneUi.err));
  return sec;
}

/* ---------- correcting one of the learner's own sentences ---------- */
const fixUi = { id: "", busy: false, err: "" };
async function fixSentence(b) {
  const note = clip(($("#fix-note") ? $("#fix-note").value : "").trim(), 300);
  if (!note || fixUi.busy) return;
  fixUi.busy = true; fixUi.err = ""; renderTalk();
  try {
    const { data } = await ai({ model: settings.reviewModel, effort: "low", maxTokens: 4000, schema: FixSchema,
      system: `A Japanese beginner practises saying true sentences about their own life in English. One prepared sentence is wrong or not what they would really say, and they explain why in Japanese. Rewrite it.
- en: the corrected first-person sentence, plain natural spoken English, at most 12 words, serving the same purpose in conversation as the original.
- ja: its natural Japanese meaning.
- fact_ja: the underlying fact or preference about the learner, as one short Japanese phrase that would stop the same mistake in future sentences (for example 「出身は東京と言う（横浜は3歳までで、出身としては言わない）」).`,
      messages: [{ role: "user", content: `Sentence: ${b.en}\nMeaning: ${b.ja}\nWhat is wrong (learner's words): ${note}\n\nProfile:\n${profileLines(store.profile).join("\n") || "- (empty)"}` }] });
    const en = clip(data.en, 200).trim(); if (!en) throw { code: "bad_output" };
    Object.assign(b, { en, ja: clip(data.ja, 200), seen: false, ok: 0, mastered: false, quizAt: 0 });
    const fact = clip(data.fact_ja, 120).trim();
    addFact(data.fact_ja, "fix");
    save(); fixUi.id = "";
  } catch (e) { fixUi.err = "直せませんでした。" + errCopy(e); }
  fixUi.busy = false; renderAll();
}
function ownList(own) {
  return el("div", { class: "own-list" }, own.map((b) => {
    const row = el("div", { class: "own" },
      el("div", { class: "correct", lang: "en" }, el("span", null, b.en), spk(b.en),
        el("button", { class: "spk", onclick: () => { fixUi.id = fixUi.id === b.id ? "" : b.id; fixUi.err = ""; renderTalk(); } }, fixUi.id === b.id ? "とじる" : "直す")),
      el("div", { class: "tip" }, b.ja));
    if (fixUi.id === b.id) row.append(el("div", { class: "field", style: "margin-top:6px" },
        el("label", { for: "fix-note" }, "どこが違う？ 実際にはどう言う？（日本語でOK）"),
        el("textarea", { id: "fix-note", rows: "2", maxlength: "300", placeholder: "例：横浜は3歳までなので、出身は東京と言う" })),
      el("div", { class: "row", style: "margin-top:6px" },
        el("button", { class: "btn primary small", disabled: fixUi.busy || !apiKey ? true : null, onclick: () => fixSentence(b) }, fixUi.busy ? "直しています…" : "この文を直す"),
        el("button", { class: "btn small", disabled: fixUi.busy ? true : null, onclick: () => { if (b.err) { b.src = "mistake"; delete b.stepId; delete b.sceneId; } else delete store.phrases[b.id]; save(); fixUi.id = ""; renderAll(); } }, "この文は使わない")),
      fixUi.err ? el("div", { class: "err", role: "alert" }, fixUi.err) : null);
    return row;
  }));
}

/* ---------- the personal plan: a course for this learner, and the sentences they will need ---------- */
const planUi = { busy: false, err: "", sel: null, open: false };
const courseSteps = () => (store.course && store.course.steps) || [];
async function makePlan() {
  if (planUi.busy) return;
  planUi.busy = true; planUi.err = ""; renderTalk(); renderSettings();
  const system = `You design a personal speaking course for one Japanese adult who is a beginner at speaking English (they understand more than they can say). Adults at this stage progress fastest by rehearsing true sentences about their own life and then using them in conversation, so everything you write must be specific to this person's profile, never generic textbook content.

course: exactly 10 steps, ordered from easiest to hardest, each a role-play conversation.
- Steps 1-3: introducing themselves, saying what they do in one sentence, and talking about home, family or what they like.
- The middle steps: small talk and simple exchanges in the settings where this person really meets English speakers.
- The last steps reach the situations named in their English goal and their work (for a manager or executive: describing their company and team, opening a meeting, asking a vendor or partner a question, casual talk at a conference or dinner).
- title_ja: at most 14 characters. goal_ja: what the learner will be able to do, at most 20 characters.
- situation_en: two or three sentences written to the role-play partner: who the partner is, where they are, and what the partner should get the learner to say.

sentences: exactly 4 per step (40 in total), each tagged with its step number (0-based).
- First-person sentences this learner would truly say in that step, built from the real facts in the profile (translate Japanese facts into English; write names of people and places in Latin letters). No placeholders and no invented facts: when the profile lacks a fact, write a sentence that is true for anyone in their position.
- At most 9 words for steps 0-3, at most 13 words afterwards. Plain, natural spoken English.
- ja: the natural Japanese meaning.
- Keep any existing sentence the user lists when it still fits, with the same English wording.
- Read the profile the way a person would talk about themselves, not as form answers to translate one by one. "I'm from ..." names the place they grew up in or call home, never a birthplace they left as a small child; a place they lived only briefly belongs in "I lived in ... when I was a child", if anywhere. When facts seem to conflict, the learner's own notes and the facts they added later win.`;
  const user = `Profile:\n${profileLines(store.profile).join("\n") || "- (empty)"}\n\nExisting sentences:\n${ownPhrases().filter((p) => p.src === "course").map((p) => "- " + p.en).join("\n") || "- (none)"}`;
  try {
    const { data } = await ai({ model: settings.reviewModel, system, messages: [{ role: "user", content: user }], schema: PlanSchema, effort: "medium", maxTokens: 16000 });
    const now = Date.now();
    const steps = (data.course || []).slice(0, 12).map((c, i) => ({ id: "s" + now.toString(36) + i, title: clip(c.title_ja, 40), goal: clip(c.goal_ja, 60), situation: clip(c.situation_en, 500), passed: false, tries: 0 }));
    if (!steps.length) throw { code: "bad_output" };
    // Course sentences are re-attached by wording, so practice already done carries over to the new course.
    const old = new Map(ownPhrases().filter((p) => p.src === "course").map((p) => [norm(p.en), p]));
    const taken = new Set(allPhrases().filter((p) => p.src !== "course").map((p) => norm(p.en)));
    (data.sentences || []).slice(0, 60).forEach((x, i) => {
      const en = clip(x.en, 200).trim(), key = norm(en); if (!en || taken.has(key)) return;
      taken.add(key);
      const step = steps[Math.min(steps.length - 1, Math.max(0, Math.round(Number(x.step) || 0)))], prev = old.get(key);
      if (prev) { prev.stepId = step.id; prev.ja = clip(x.ja, 200); old.delete(key); }
      else { const id = "p" + now.toString(36) + "k" + i; store.phrases[id] = { id, en, ja: clip(x.ja, 200), src: "course", stepId: step.id, seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now }; }
    });
    old.forEach((p) => { if (p.seen || p.mastered || p.err) delete p.stepId; else delete store.phrases[p.id]; });   // not in the new course: keep only what was practised
    store.course = { made: now, steps };
    planUi.sel = null; save();
  } catch (e) { planUi.err = "作れませんでした。" + errCopy(e); }
  planUi.busy = false; renderAll();
}
async function ask() {
  if (!talk || talk.busy) return;
  talk.busy = true; talk.err = ""; renderTalk();
  const sent = talk, ctl = new AbortController(); talk.ctl = ctl;
  try {
    const { data, content } = await ai({ model: settings.chatModel, system: talk.system, messages: talk.msgs, schema: ChatSchema, effort: "low", maxTokens: 4000, signal: ctl.signal });
    if (talk !== sent) return;
    if (!data.reply_en || !data.reply_en.trim()) throw { code: "bad_output" };
    talk.msgs.push({ role: "assistant", content });
    if (!talk.scene && data.scene_ja) {
      talk.scene = clip(data.scene_ja, 200); talk.goal = clip(data.goal_ja, 60);
      if (!talk.partner && data.partner_name) talk.partner = { name: clip(data.partner_name, 40), ja: clip(data.partner_ja, 60) };
      store.stats.recentScenes = [...store.stats.recentScenes, talk.scene].slice(-5); save();
    }
    if (data.goal_done) talk.done = true;
    talk.items.push({ who: "ai", en: clip(data.reply_en, 400), ja: clip(data.reply_ja, 400),
      hints: (data.hints || []).slice(0, 3).map((h) => ({ en: clip(h.en, 200), ja: clip(h.ja, 200) })).filter((h) => h.en), showJa: settings.showJa });
    talk.busy = false; talk.hintsOpen = false;
    persistTalk(); renderTalk();
    if (settings.autoplay) say(talk.items[talk.items.length - 1].en);
    scrollEnd();
  } catch (e) {
    if (talk !== sent) return;
    talk.busy = false;
    if (e && e.code === "cancelled") { renderTalk(); return; }
    const last = talk.msgs[talk.msgs.length - 1];           // take the unanswered line back so it can be sent again
    if (talk.msgs.length > 1 && last.role === "user") {
      talk.msgs.pop();
      const it = talk.items[talk.items.length - 1];
      if (it && it.who === "me") { talk.items.pop(); talk.draft = it.text; }
    }
    talk.err = errCopy(e);
    renderTalk();
  }
}
function send(text) {
  text = clip((text || "").trim(), 600);
  if (!text || !talk || talk.busy || talk.phase !== "chat") return;
  micStop();
  if (!talk.items.length) { talk.draft = text; ask(); return; }     // the opening line failed earlier: fetch it first
  talk.msgs.push({ role: "user", content: text });
  talk.items.push({ who: "me", text });
  talk.draft = "";
  markDay(); save(); renderStats();
  ask(); scrollEnd();
}
function scrollEnd() { requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" })); }

/* ---------- after the conversation: one review, saved to the notebook ---------- */
async function finishTalk() {
  if (!talk || talk.busy || !talk.items.some((i) => i.who === "me")) return;
  micStop(); talk.ctl && talk.ctl.abort();
  talk.phase = "reviewing"; talk.err = ""; renderTalk();
  const sent = talk;
  const targets = talk.targets.map(phraseById).filter(Boolean);
  const lines = talk.items.map((i) => (i.who === "ai" ? "P: " + i.en : "L: " + i.text)).join("\n");
  const system = `You are a kind English teacher reviewing a finished practice conversation for a Japanese adult who is an absolute beginner at speaking. Your review is saved to the learner's mistake notebook, so each entry must be something they can re-read and practice saying.
The learner spoke through speech recognition: ignore capitalization, punctuation and spelling completely, because they did not type them. If a word looks like a mishearing of what they clearly meant (a wrong word that sounds similar), report it with category "発音".

Look only at the learner's (L) lines. Report every line that has a mistake, is unnatural, or was said in Japanese (the learner could not say it in English). At most 8, the most useful first. Leave out lines that are already fine and fixed help phrases such as "Sorry?".
For each mistake:
- said: the learner's exact words
- correct: natural, simple English a beginner can say (keep it short)
- ja: the Japanese meaning of "correct"
- reason_ja: one short, kind sentence in Japanese explaining the point (at most 45 characters)
- category: "言えなかった" when the learner used Japanese; otherwise the one that fits best
Also:
- good_ja: 1 or 2 concrete things the learner did well, each one short Japanese sentence
- summary_ja: one encouraging Japanese sentence about this conversation
- new_facts_ja: up to 3 facts about the learner's real life that they revealed in this conversation and that are not already in their known profile, each as one short Japanese phrase (for example 「先週末に長野で登山をした」). Only real-life facts, not things invented to play the scene; when unsure, leave it empty.
- recap_ja: one Japanese sentence saying what happened in this conversation, shown to the learner next time as "last time".
- partner_memory_en: 2 to 4 short English notes of what the partner would remember about the learner from this conversation (things the learner said about themselves, anything that was agreed or left open), so that the same partner can pick the relationship up next time.
- retries: one entry per past expression listed by the user, by its index. status "ok" if the learner said it (or an equally correct version) correctly this time, "again" if they tried and it was still wrong, "not_used" otherwise. Empty when none are listed.`;
  const known = profileLines(store.profile);
  const user = `Scene: ${clip(talk.scene, 200)}

Known profile of the learner:
${known.length ? known.join("\n") : "- (empty)"}

Transcript (P = partner, L = learner):
${lines}
${targets.length ? `
Sentences the learner is practising, which the partner tried to bring up:
${targets.map((m, i) => `[${i}] "${clip(m.en, 120)}" (${clip(m.ja, 80)})`).join("\n")}` : ""}`;
  try {
    const { data } = await ai({ model: settings.reviewModel, system, messages: [{ role: "user", content: user }], schema: ReviewSchema, effort: "medium", maxTokens: 16000 });
    if (talk !== sent) return;
    talk.review = applyReview(data, targets);
    talk.phase = "review";
    store.stats.convs = (store.stats.convs || 0) + 1; markDay(); save();
    lsDel(K.talk);
    renderAll(); window.scrollTo({ top: 0 });
  } catch (e) {
    if (talk !== sent) return;
    talk.phase = "chat"; talk.err = "ふり返りを作れませんでした。" + errCopy(e);
    renderTalk();
  }
}
function applyReview(data, targets) {
  const now = Date.now(), out = { summary: clip(data.summary_ja, 200), good: [], ids: [], retries: [], facts: [] };
  const have = new Set(store.profile.facts.map((f) => f.text));
  out.facts = (data.new_facts_ja || []).slice(0, 3).map((f) => clip(f, 120).trim()).filter((f) => f && !have.has(f));
  out.good = (data.good_ja || []).slice(0, 2).map((g) => clip(g, 120)).filter(Boolean);
  const touched = new Set();
  (data.mistakes || []).slice(0, 8).forEach((x, i) => {
    const correct = clip(x.correct, 200).trim(); if (!correct) return;
    const cat = CATS.includes(x.category) ? x.category : "不自然な言い方";
    const err = { said: clip(x.said, 300), reason: clip(x.reason_ja, 120), cat, at: now, context: clip(talk.scene, 120) };
    let m = allPhrases().find((o) => norm(o.en) === norm(correct));     // one record per sentence, whatever its origin
    if (m) { m.err = { ...err, reason: err.reason || (m.err ? m.err.reason : ""), count: errCount(m) + 1, first: m.err ? m.err.first : now }; m.seen = true; m.ok = 0; m.mastered = false; }
    else {
      m = { id: "p" + now.toString(36) + "m" + i, en: correct, ja: clip(x.ja, 200), src: "mistake", err: { ...err, count: 1, first: now }, seen: true, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now };
      store.phrases[m.id] = m;
    }
    touched.add(m.id); out.ids.push(m.id);
  });
  (data.retries || []).forEach((r) => {
    const m = targets[Number(r.index)]; if (!m || touched.has(m.id)) return;
    if (r.status !== "not_used") m.seen = true;
    if (r.status === "ok") { m.ok = (m.ok || 0) + 1; if (m.ok >= 2) m.mastered = true; out.retries.push({ id: m.id, ok: true }); }
    else if (r.status === "again") { m.ok = 0; if (m.err) { m.err.count += 1; m.err.at = now; } out.retries.push({ id: m.id, ok: false }); }
  });
  // the course step, if this was one
  const step = courseSteps().find((x) => x.id === talk.stepId);
  if (step) { step.tries = (step.tries || 0) + 1; if (talk.done) step.passed = true; out.step = { title: step.title, passed: step.passed }; planUi.sel = null; }
  const mine = store.scenes[talk.sceneId];
  if (mine) { mine.tries = (mine.tries || 0) + 1; if (talk.done) mine.passed = true; out.scene = { title: mine.title, passed: talk.done }; }
  // The partner. A course step or a registered scene keeps its own character; only free conversations add someone to meet again.
  const owner = step || mine;
  if (owner) { if (!owner.partner && talk.partner && talk.partner.name) owner.partner = { name: talk.partner.name, ja: talk.partner.ja }; }
  else if (talk.partner && talk.partner.name) {
    const id = talk.personId || "p" + now.toString(36), prev = store.people[id] || {};
    store.people[id] = { id, name: talk.partner.name, ja: talk.partner.ja, memory: [...(prev.memory || []), ...(data.partner_memory_en || []).slice(0, 4).map((x) => clip(x, 160))].slice(-10),
      last: clip(data.recap_ja, 160), meets: (prev.meets || 0) + 1, at: now };
    Object.values(store.people).sort((x, y) => y.at - x.at).slice(12).forEach((x) => { delete store.people[x.id]; });
    out.person = id;
  }
  // next conversation's difficulty
  const turns = talk.items.filter((i) => i.who === "me").length, ms = data.mistakes || [];
  out.level = updateLevel(turns, ms.length, ms.filter((x) => x.category === "言えなかった").length, talk.hintCount || 0);
  save();
  return out;
}

/* ---------- rendering: talk ---------- */
function mistakeCard(m, opts = {}) {
  const top = el("div", { class: "entry-top" },
    el("span", { class: "row", style: "gap:6px" }, el("span", { class: "tag" }, m.err.cat),
      m.err.count > 1 ? el("span", { class: "tag" }, "×" + m.err.count) : null,
      m.mastered ? el("span", { class: "tag done" }, "克服") : (m.ok ? el("span", { class: "tag done" }, "あと1回で克服") : null)),
    el("span", null, shortDate(m.err.at)));
  const card = el("div", { class: "entry" }, top,
    el("div", { class: "said" }, m.err.said || "（言えなかった）"),
    el("div", { class: "correct", lang: "en" }, el("span", null, m.en), spk(m.en)),
    el("div", { class: "meaning" }, m.ja),
    m.err.reason ? el("div", { class: "reason" }, m.err.reason) : null);
  if (opts.removable) {
    let armed = false;
    const b = el("button", { class: "btn ghost small", style: "align-self:flex-end", onclick: () => {
      if (!armed) { armed = true; b.textContent = "本当に消す"; return; }
      if (m.src === "mistake") delete store.phrases[m.id]; else delete m.err;   // a prepared sentence stays; only its mistake record goes
      save(); renderAll();
    } }, "消す");
    card.append(b);
  }
  return card;
}
function profileCard() {
  const p = store.profile, filled = profileFilled(p);
  if (filled && !editProfile) {
    const n = PROFILE_ITEMS.filter((f) => p.fields[f.k]).length;
    return el("div", { class: "card" },
      el("div", { class: "row", style: "justify-content:space-between" }, el("h3", null, "あなたのこと（" + n + " / " + PROFILE_ITEMS.length + " 項目）"),
        el("button", { class: "btn ghost small", onclick: () => { editProfile = true; renderTalk(); } }, "見る・変える")),
      el("p", { class: "tip" }, "AIはこの内容から毎回1〜2個を選んで、あなたが自分のことを英語で話す場面を作ります。項目が多いほど、話題が広がります。"),
      PROFILE_ITEMS.filter((f) => p.fields[f.k]).slice(0, 4).map((f) => el("div", { class: "me-line" }, el("span", null, f.label), p.fields[f.k])),
      n > 4 ? el("div", { class: "tip" }, "ほか " + (n - 4) + " 項目") : null,
      p.facts.length ? el("div", { class: "tip" }, "会話や訂正から追加：" + p.facts.length + " 件") : null);
  }
  const card = el("div", { class: "card" },
    el("h2", null, "あなたのことを教えてください"),
    el("p", { class: "tip" }, "すべて任意です。日本語でOK。書いた内容はこのスマホに保存され、会話を作るときにだけClaudeに送られます。初心者がいちばん早く話せるようになるのは「自分のこと」なので、ここが会話の材料になります。"));
  PROFILE.forEach((sec) => {
    card.append(el("h3", null, sec.sec));
    sec.items.forEach((f) => card.append(el("div", { class: "field" }, el("label", { for: "pf-" + f.k }, f.label),
      el("input", { id: "pf-" + f.k, type: "text", maxlength: String(f.max || 160), placeholder: f.ph, value: p.fields[f.k] || "", autocomplete: "off" }))));
  });
  if (p.facts.length) {
    card.append(el("h3", null, "会話や訂正から追加されたこと"));
    p.facts.forEach((x) => card.append(el("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" }, el("span", { class: "me-line" }, el("span", null, x.src === "fix" ? "訂正" : "会話"), x.text),
      el("button", { class: "btn ghost small", "aria-label": "消す", onclick: () => { p.facts = p.facts.filter((y) => y.id !== x.id); save(); renderTalk(); } }, "消す"))));
  }
  card.append(el("div", { class: "row" },
    el("button", { class: "btn primary wide", onclick: () => {
      PROFILE_ITEMS.forEach((f) => { const v = $("#pf-" + f.k).value.trim(); if (v) p.fields[f.k] = v; else delete p.fields[f.k]; });
      save(); editProfile = false; renderTalk(); window.scrollTo({ top: 0 });
    } }, "保存する"),
    filled ? el("button", { class: "btn wide", onclick: () => { editProfile = false; renderTalk(); window.scrollTo({ top: 0 }); } }, "やめる") : null));
  return card;
}
function courseCard() {
  const steps = courseSteps();
  if (!steps.length) {
    if (!profileFilled(store.profile)) return null;
    return el("div", { class: "card" }, el("h2", null, "あなた専用のコースを作る"),
      el("p", { class: "tip" }, "プロフィールをもとに、10ステップの会話コースと、あなたが実際に言う文（約40個）を作ります。1分ほどかかり、ふり返り用のモデルを1回使います。"),
      el("button", { class: "btn primary", disabled: !apiKey || planUi.busy ? true : null, onclick: makePlan }, planUi.busy ? "作っています…（1分ほど）" : "コースを作る"),
      planUi.err ? el("div", { class: "err", role: "alert" }, planUi.err) : null);
  }
  const passed = steps.filter((x) => x.passed).length;
  const cur = steps.find((x) => x.id === planUi.sel) || steps.find((x) => !x.passed) || steps[steps.length - 1];
  const own = ownPhrases().filter((p) => p.stepId === cur.id), curNo = steps.indexOf(cur) + 1;
  const card = el("div", { class: "card" },
    el("div", { class: "row", style: "justify-content:space-between" }, el("h3", null, "あなたのコース　" + passed + " / " + steps.length),
      el("button", { class: "btn ghost small", onclick: () => { planUi.open = !planUi.open; renderTalk(); } }, planUi.open ? "とじる" : "すべてのステップ")),
    planUi.open ? el("div", { class: "steps-list" }, steps.map((x) => el("button", { class: "step" + (x.id === cur.id ? " cur" : ""), onclick: () => { planUi.sel = x.id; planUi.open = false; renderTalk(); } },
      el("span", { class: "step-n" + (x.passed ? " done" : "") }, x.passed ? "✓" : String(steps.indexOf(x) + 1)), el("span", null, x.title)))) : null,
    el("div", null, el("div", { class: "tip" }, "ステップ " + curNo + (cur.passed ? "（達成済み）" : "")), el("h2", null, cur.title), el("div", { class: "goal-line" }, "目標：" + cur.goal)));
  if (own.length) card.append(el("h3", null, "このステップで使う、あなたの文（先に聞いて、まねしてみよう）"),
    ownList(own));
  card.append(el("button", { class: "btn primary", disabled: apiKey ? null : true, onclick: () => startTalk({ step: cur }) }, "このステップを話す"));
  return card;
}
function renderStart(root) {
  if (!apiKey) root.append(el("div", { class: "card" },
    el("h2", null, "はじめに：APIキーを設定します"),
    el("p", { class: "tip" }, "AIと話すには、Claude ConsoleのAPIキーが必要です。キーはこのスマホの中だけに保存されます。"),
    el("a", { class: "btn primary", href: "#settings", style: "text-decoration:none" }, "設定をひらく")));
  const saved = savedTalk();
  if (saved) root.append(el("div", { class: "card" },
    el("h3", null, "途中の会話があります"),
    el("div", { class: "tip" }, saved.scene || ""),
    el("div", { class: "row" },
      el("button", { class: "btn primary wide", disabled: apiKey ? null : true, onclick: () => resumeTalk(saved) }, "つづける"),
      el("button", { class: "btn wide", onclick: () => { lsDel(K.talk); renderTalk(); } }, "捨てる"))));
  if (editProfile || !profileFilled(store.profile)) { root.append(profileCard()); if (editProfile) return; }
  const cc = courseCard(); if (cc) root.append(cc);
  root.append(scenesSection());

  const people = Object.values(store.people || {}).sort((a, b) => b.at - a.at);
  if (people.length) root.append(el("div", { class: "stack", style: "gap:10px" }, el("h2", null, "続きから話す"),
    el("p", { class: "tip" }, "前に話した相手は、あなたのことを覚えています。"),
    people.slice(0, 5).map((x) => {
      let armed = false;
      const del = el("button", { class: "btn ghost small", onclick: () => { if (!armed) { armed = true; del.textContent = "本当に消す"; return; } delete store.people[x.id]; save(); renderTalk(); } }, "消す");
      return el("div", { class: "card person" },
        el("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" }, el("div", null, el("b", null, x.name), el("span", { class: "tip" }, "　" + x.ja + "・" + x.meets + "回")), del),
        x.last ? el("div", { class: "tip" }, "前回：" + x.last) : null,
        el("button", { class: "btn", disabled: apiKey ? null : true, onclick: () => startTalk({ person: x }) }, x.name + " とまた話す"));
    })));

  const sec = el("div", { class: "stack", style: "gap:10px" }, el("h2", null, "自由に話す"),
    el("p", { class: "tip" }, "会話中は間違いを指摘しません。終わってから、まとめてふり返ります。いまのレベル：" + levelNow() + "（" + LEVELS[levelNow()].name + "）"));
  const grid = el("div", { class: "cat-grid" });
  CATEGORIES.forEach((c) => grid.append(el("button", { class: "cat", disabled: apiKey ? null : true, onclick: () => startTalk({ cat: c }) },
    el("b", null, c.name), el("small", null, c.desc))));
  sec.append(grid);
  root.append(sec);
  if (profileFilled(store.profile)) root.append(profileCard());
}
function renderChat(root) {
  root.append(el("div", { class: "scene" },
    el("b", null, "場面" + (talk.partner && talk.partner.name ? "　相手：" + talk.partner.name + "（" + talk.partner.ja + "）" : "")), el("div", null, talk.scene || "場面を考えています…"),
    talk.goal ? el("div", null, el("b", null, talk.done ? "目標達成：" : "目標："), talk.goal) : null));
  root.append(el("div", { class: "settings" },
    el("label", null, el("input", { type: "checkbox", id: "opt-autoplay", checked: settings.autoplay ? true : null,
      onchange: (e) => { settings.autoplay = e.target.checked; saveSettings(); } }), "返事を自動で読み上げ"),
    el("label", null, el("input", { type: "checkbox", id: "opt-showja", checked: settings.showJa ? true : null,
      onchange: (e) => { settings.showJa = e.target.checked; saveSettings(); } }), "訳を最初から表示")));
  const log = el("div", { class: "log", "aria-live": "polite" });
  talk.items.forEach((it) => {
    if (it.who === "ai") {
      const b = el("div", { class: "bubble" }, el("div", { class: "en-line", lang: "en" }, it.en));
      if (it.showJa) b.append(el("div", { class: "ja-line" }, it.ja));
      b.append(el("div", { class: "mini" },
        synthOK ? [el("button", { onclick: () => say(it.en) }, icon("speaker"), "聞く"), el("button", { onclick: () => say(it.en, true) }, icon("slow"), "ゆっくり")] : null,
        it.showJa ? null : el("button", { onclick: () => { it.showJa = true; renderTalk(); } }, icon("eye"), "訳を見る")));
      log.append(el("div", { class: "msg ai" }, b));
    } else log.append(el("div", { class: "msg me" }, el("div", { class: "bubble" }, it.text)));
  });
  if (talk.busy) log.append(el("div", { class: "msg ai" }, el("div", { class: "bubble thinking" }, "考えています…")));
  root.append(log);

  const lastAi = talk.items[talk.items.length - 1];
  if (lastAi && lastAi.who === "ai" && !talk.busy && lastAi.hints.length) {
    if (!talk.hintsOpen) root.append(el("button", { class: "btn small", style: "align-self:flex-start", onclick: () => { talk.hintsOpen = true; talk.hintCount = (talk.hintCount || 0) + 1; persistTalk(); renderTalk(); } }, "返事が出てこない → ヒントを見る"));
    else root.append(el("div", { class: "hints" }, el("h3", null, "こう返せます（タップで聞いて、まねして言おう）"),
      lastAi.hints.map((h) => el("button", { class: "hint", onclick: () => say(h.en) }, el("span", { class: "en", lang: "en" }, h.en), el("small", null, h.ja)))));
  }
  if (talk.err) root.append(el("div", { class: "err", role: "alert" }, talk.err));
  if (!talk.items.length && !talk.busy) root.append(el("button", { class: "btn primary", onclick: ask }, "もう一度はじめる"));
  const spoke = talk.items.some((i) => i.who === "me");
  if (spoke) root.append(el("button", { class: "btn" + (talk.done ? " primary" : ""), disabled: talk.busy ? true : null, onclick: finishTalk },
    talk.done ? "目標達成！ 会話を終えてふり返る" : "会話を終えてふり返る"));

  const ta = el("textarea", { id: "talk-input", rows: "1", placeholder: SR ? "話した言葉がここに出ます（直すこともできます）" : "キーボードのマイクで英語を話そう",
    oninput: (e) => { talk.draft = e.target.value; },
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(e.target.value); } } });
  ta.value = talk.draft || "";
  const helpers = el("div", { class: "helpers", "aria-label": "聞き返しのひとこと" });
  HELPERS.forEach((h) => helpers.append(el("button", { disabled: talk.busy ? true : null, onclick: () => send(h) }, h)));
  root.append(el("div", { class: "composer" }, helpers,
    el("div", { class: "compose-row" }, ta,
      el("button", { class: "icon-btn primary", "aria-label": "送る", disabled: talk.busy ? true : null, onclick: () => send($("#talk-input").value) }, icon("send"))),
    SR ? el("div", { class: "talk-row" }, micButtons("#talk-input", (t) => { talk.draft = t; }, renderTalk, talk.busy)) : null,
    micMsg ? el("div", { class: "err" }, micMsg) : null,
    SR ? null : el("div", { class: "tip", style: "font-size:.75rem" }, "このブラウザでは音声認識が使えません。AndroidのChromeで開くか、キーボードのマイクを使ってください。")));
  root.append(el("button", { class: "btn ghost small", style: "align-self:center", onclick: () => { micStop(); talk.ctl && talk.ctl.abort(); lsDel(K.talk); talk = null; renderTalk(); } }, "ふり返らずにやめる"));
}
function renderReview(root) {
  const r = talk.review;
  root.append(el("div", { class: "stack", style: "gap:6px" }, el("h2", null, "ふり返り"), el("div", { class: "tip" }, talk.scene)));
  if (r.summary) root.append(el("p", null, r.summary));
  const notesLine = [];
  if (r.step) notesLine.push(r.step.passed ? "コースの「" + r.step.title + "」を達成しました。次のステップに進めます。" : "コースの「" + r.step.title + "」は、目標まであと少し。もう一度話してみましょう。");
  if (r.scene) notesLine.push(r.scene.passed ? "「" + r.scene.title + "」の目標を達成しました。何度でも話せます。" : "「" + r.scene.title + "」は、目標まであと少し。もう一度話してみましょう。");
  if (r.level && r.level.to > r.level.from) notesLine.push("レベルが " + r.level.from + " → " + r.level.to + " に上がりました。次から相手の話が少し長くなります。");
  else if (r.level && r.level.to < r.level.from) notesLine.push("次の会話は、相手がもう少しやさしく話します（レベル " + r.level.from + " → " + r.level.to + "）。");
  else if (r.level && r.level.almost) notesLine.push("この調子でもう1回話せたら、レベルが上がります。");
  if (r.person && store.people[r.person]) notesLine.push(store.people[r.person].name + " とは「続きから話す」でまた会えます。");
  if (notesLine.length) root.append(el("div", { class: "insight" }, notesLine.map((t) => el("div", null, t))));
  if (r.good.length) root.append(el("div", { class: "good-list" }, el("h3", null, "よかったところ"), r.good.map((g) => el("div", null, g))));
  if (r.retries.length) root.append(el("div", { class: "card" }, el("h3", null, "練習中の文を、会話で使えたか"),
    r.retries.map((x) => { const m = phraseById(x.id); if (!m) return null;
      return el("div", { class: "me-line" }, el("span", null, x.ok ? (m.mastered ? "身についた" : "言えた") : "もう一度"), m.en); })));
  if (r.facts && r.facts.length) root.append(el("div", { class: "card" }, el("h3", null, "会話から分かったあなたのこと"),
    el("p", { class: "tip" }, "追加すると、次からの会話の話題になります。"),
    r.facts.map((f) => el("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" }, el("span", { class: "me-line" }, f),
      store.profile.facts.some((x) => x.text === f) ? el("span", { class: "tag done" }, "追加済み")
        : el("button", { class: "btn small", onclick: () => { addFact(f, "talk"); save(); renderTalk(); } }, "追加")))));
  const ms = r.ids.map((id) => store.phrases[id]).filter(Boolean);
  root.append(el("h3", null, ms.length ? "今回の間違い " + ms.length + "件（ノートに記録しました）" : "今回の間違い"));
  if (ms.length) ms.forEach((m) => root.append(mistakeCard(m)));
  else root.append(el("div", { class: "notice" }, "直すところは見つかりませんでした。この調子です。"));
  root.append(el("div", { class: "row" },
    ms.length ? el("a", { class: "btn wide", href: "#retry", style: "text-decoration:none" }, "言い直しをする") : null,
    el("button", { class: "btn primary wide", onclick: () => { talk = null; renderTalk(); window.scrollTo({ top: 0 }); } }, "もう一度会話する")));
}
function renderTalk() {
  const root = $("#view-talk"); root.replaceChildren();
  syncWakeLock();
  if (!talk) return renderStart(root);
  if (talk.phase === "reviewing") {
    root.append(el("div", { class: "card", role: "status" }, el("h2", null, "ふり返りを作っています…"),
      el("p", { class: "tip" }, "会話を読み返して、間違いをまとめています。30秒〜1分ほどかかります。このままお待ちください。")));
    return;
  }
  if (talk.phase === "review") return renderReview(root);
  renderChat(root);
}

/* ---------- rendering: notebook ---------- */
const notes = { cat: null, sort: "new" };
function renderNotes() {
  const root = $("#view-notes"); root.replaceChildren();
  const all = withErr();
  root.append(el("h2", null, "まちがいノート"));
  if (!all.length) {
    root.append(el("div", { class: "notice" }, "まだ記録がありません。会話をして「会話を終えてふり返る」を押すと、あなたの文・正しい言い方・理由がここにたまっていきます。"));
    return;
  }
  const counts = CATS.map((c) => ({ c, n: all.filter((m) => m.err.cat === c).reduce((s, m) => s + m.err.count, 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const max = counts[0].n;
  const chart = el("div", { class: "card" }, el("h3", null, "苦手の傾向（間違えた回数・タップでしぼりこみ）"));
  const bars = el("div", { class: "bars" });
  counts.forEach((x) => bars.append(el("button", { class: "bar-row", "aria-pressed": notes.cat === x.c ? "true" : "false", title: x.c + "：" + x.n + "回",
    onclick: () => { notes.cat = notes.cat === x.c ? null : x.c; renderNotes(); } },
    el("span", null, x.c), el("span", { class: "bar-track" }, el("span", { class: "bar", style: "width:" + Math.max(2, Math.round(x.n / max * 100)) + "%" })),
    el("span", { class: "bar-n" }, x.n))));
  chart.append(bars);
  const focus = notes.cat || counts[0].c;
  chart.append(el("div", { class: "insight" }, el("b", null, (notes.cat ? "" : "いちばん多いのは") + "「" + focus + "」" + (notes.cat ? "" : "です") + "　"), CAT_TIPS[focus] || ""));
  root.append(chart);

  const list = all.filter((m) => !notes.cat || m.err.cat === notes.cat);
  list.sort(notes.sort === "new" ? (a, b) => b.err.at - a.err.at : (a, b) => b.err.count - a.err.count || b.err.at - a.err.at);
  root.append(el("div", { class: "row", style: "justify-content:space-between" },
    el("h3", null, (notes.cat ? "「" + notes.cat + "」 " : "すべて ") + list.length + "件"),
    el("span", { class: "row", style: "gap:6px" },
      el("button", { class: "btn small" + (notes.sort === "new" ? " primary" : ""), "aria-pressed": notes.sort === "new" ? "true" : "false", onclick: () => { notes.sort = "new"; renderNotes(); } }, "新しい順"),
      el("button", { class: "btn small" + (notes.sort === "many" ? " primary" : ""), "aria-pressed": notes.sort === "many" ? "true" : "false", onclick: () => { notes.sort = "many"; renderNotes(); } }, "多い順"))));
  list.forEach((m) => root.append(mistakeCard(m, { removable: true })));
}

/* ---------- rendering: say-it-again quiz ---------- */
let quiz = null; // {id, answer, result:{ok,note}|null, busy, gaveUp, err}
let quizMode = "";   // "mistake" | "bank"
const quizPool = () => (quizMode === "bank" ? openOwn() : openErr());
function nextQuiz(skipId) {
  const pos = (p) => { const i = p.stepId ? stepIndex(p.stepId) : -1; return i < 0 ? 99 : i; };
  const order = (a, b) => (a.quizAt || 0) - (b.quizAt || 0) || pos(a) - pos(b) || errCount(b) - errCount(a);
  const q = quizPool().filter((m) => m.id !== skipId).sort(order);
  const m = q[0] || quizPool()[0];
  quiz = m ? { id: m.id, answer: "", result: null, busy: false, gaveUp: false, err: "" } : null;
}
function settleQuiz(m, ok, note) {
  m.quizAt = Date.now();
  if (ok) { m.ok = (m.ok || 0) + 1; if (m.ok >= 2) m.mastered = true; } else m.ok = 0;
  markDay(); save();
  quiz.result = { ok, note }; quiz.busy = false;
  renderRetry(); renderStats();
  if (!ok) say(m.en);
}
async function checkQuiz() {
  const m = quiz && phraseById(quiz.id); if (!m || quiz.busy) return;
  micStop();
  const ans = clip(($("#quiz-input") ? $("#quiz-input").value : quiz.answer).trim(), 300);
  if (!ans) return;
  quiz.answer = ans; quiz.err = "";
  if (norm(ans) === norm(m.en)) return settleQuiz(m, true, "お手本どおりに言えました。");
  quiz.busy = true; renderRetry();
  const q = quiz;
  try {
    const { data } = await ai({ model: settings.chatModel, effort: "low", maxTokens: 2000, schema: QuizSchema,
      system: `A Japanese beginner is practising saying an English sentence from memory, inside a practice app. They speak through speech recognition, so ignore spelling, capitalization and punctuation.
Decide whether the learner's answer is correct English that conveys the meaning. Other correct wordings count as correct.
note_ja: one short, kind sentence in Japanese (at most 40 characters): praise if ok, otherwise the one point to fix.`,
      messages: [{ role: "user", content: `Meaning (Japanese): ${clip(m.ja, 200)}\nModel answer: ${clip(m.en, 200)}\nLearner's answer now: ${ans}` }] });
    if (quiz !== q) return;
    settleQuiz(m, !!data.ok, clip(data.note_ja, 120));
  } catch (e) {
    if (quiz !== q) return;
    quiz.busy = false; quiz.err = errCopy(e); renderRetry();
  }
}
function renderRetry() {
  const root = $("#view-retry"); root.replaceChildren();
  root.append(el("h2", null, "言い直し"));
  if (!quizMode) quizMode = openErr().length || !ownPhrases().length ? "mistake" : "bank";
  if (ownPhrases().length) root.append(el("div", { class: "row" },
    [["mistake", "まちがえた文 " + openErr().length], ["bank", "自分の文 " + openOwn().length]].map(([k, label]) =>
      el("button", { class: "btn small" + (quizMode === k ? " primary" : ""), "aria-pressed": quizMode === k ? "true" : "false", onclick: () => { micStop(); quizMode = k; quiz = null; renderRetry(); } }, label))));
  const open = quizPool();
  if (!open.length && !(quiz && quiz.result)) {
    root.append(el("div", { class: "notice" }, quizMode === "bank" ? "自分の文はぜんぶ言えるようになりました。プロフィールを増やしてコースを作り直すと、新しい文が加わります。"
      : withErr().length ? "いま言い直す表現はありません。ぜんぶ克服しました。会話をして、新しい表現に出会いましょう。"
      : "ここでは、会話で間違えた文をもう一度英語で言い直します。まず会話をして、ふり返りをしてみてください。"));
    return;
  }
  if (!quiz || !phraseById(quiz.id) || (phraseById(quiz.id).mastered && !quiz.result)) nextQuiz();
  const m = phraseById(quiz.id), isBank = quizMode === "bank";
  root.append(el("p", { class: "tip" }, "のこり " + open.length + "件。2回つづけて言えたら「" + (isBank ? "言える" : "克服") + "」です。"));
  const stepNo = m.stepId ? stepIndex(m.stepId) + 1 : 0;
  const card = el("div", { class: "card" },
    el("div", { class: "entry-top" }, el("span", { class: "tag" }, isBank ? (store.scenes[m.sceneId] ? "場面：" + store.scenes[m.sceneId].title : stepNo ? "ステップ" + stepNo + " " + courseSteps()[stepNo - 1].title : "自分の文") : m.err.cat), el("span", null, m.ok && !m.mastered ? "あと1回" : "")));
  if (!m.seen) {
    // first meeting with one's own sentence: listen and copy before being asked to recall it
    card.append(el("h3", null, "まず聞いて、まねして言ってみよう"),
      el("div", { style: "font-size:1.1rem;font-weight:700" }, m.ja),
      el("div", { class: "correct", lang: "en", style: "font-size:1.35rem" }, el("span", null, m.en)),
      synthOK ? el("div", { class: "row" }, el("button", { class: "btn", onclick: () => say(m.en) }, icon("speaker"), "聞く"), el("button", { class: "btn", onclick: () => say(m.en, true) }, icon("slow"), "ゆっくり")) : null,
      el("button", { class: "btn primary", onclick: () => { m.seen = true; m.quizAt = Date.now(); markDay(); save(); nextQuiz(m.id); renderRetry(); renderStats(); } }, "3回まねして言えた → 次へ"));
    root.append(card); return;
  }
  card.append(el("h3", null, "これを英語で言うと？"), el("div", { style: "font-size:1.3rem;font-weight:700;line-height:1.45" }, m.ja));
  if (!quiz.result) {
    const ta = el("textarea", { id: "quiz-input", rows: "2", lang: "en", placeholder: SR ? "話した言葉がここに出ます" : "キーボードのマイクで英語を話そう",
      oninput: (e) => { quiz.answer = e.target.value; } });
    ta.value = quiz.answer || "";
    card.append(ta);
    if (SR) card.append(el("div", { class: "talk-row" }, micButtons("#quiz-input", (t) => { quiz.answer = t; }, renderRetry, quiz.busy).slice(1)));
    if (micMsg) card.append(el("div", { class: "err" }, micMsg));
    if (quiz.err) card.append(el("div", { class: "err", role: "alert" }, quiz.err));
    card.append(el("div", { class: "row" },
      el("button", { class: "btn wide", disabled: quiz.busy ? true : null, onclick: () => { micStop(); quiz.gaveUp = true; settleQuiz(m, false, "お手本を聞いて、まねして言ってみましょう。"); } }, "わからない"),
      el("button", { class: "btn primary wide", disabled: quiz.busy ? true : null, onclick: checkQuiz }, quiz.busy ? "たしかめています…" : "答え合わせ")));
  } else {
    if (!quiz.gaveUp) card.append(el("div", { class: "said" }, quiz.answer));
    card.append(el("div", { class: quiz.result.ok ? "good-list" : "insight" },
      el("b", null, quiz.result.ok ? (m.mastered ? (isBank ? "もう自分の言葉です！" : "克服しました！") : "言えました！") : "おしい"), el("div", null, quiz.result.note)));
    card.append(el("h3", null, "お手本"), el("div", { class: "correct", lang: "en" }, el("span", null, m.en), spk(m.en)));
    if (m.err && m.err.reason) card.append(el("div", { class: "reason" }, m.err.reason));
    card.append(el("div", { class: "row" },
      el("button", { class: "btn primary wide", onclick: () => { nextQuiz(m.id); renderRetry(); } }, quizPool().length ? "次へ" : "おわり")));
  }
  root.append(card);
}

/* ---------- rendering: settings ---------- */
const setUi = { keyMsg: "", keyOk: false, testing: false, backupMsg: "", pending: null };
function usageUsd() {
  let usd = 0;
  for (const [k, u] of Object.entries(store.usage || {})) { const m = MODELS[k]; if (m) usd += (u.in / 1e6) * m.inUsd + (u.out / 1e6) * m.outUsd; }
  return usd;
}
async function testKey() {
  setUi.testing = true; setUi.keyMsg = ""; renderSettings();
  try {
    await ai({ model: "haiku", effort: "low", maxTokens: 1000, schema: PingSchema, system: "This is a connection test from an app. Reply with ok set to true.", messages: [{ role: "user", content: "ping" }] });
    setUi.keyOk = true; setUi.keyMsg = "つながりました。会話を始められます。";
  } catch (e) { setUi.keyOk = false; setUi.keyMsg = errCopy(e); }
  setUi.testing = false; renderSettings(); renderTalk();
}
function exportBackup() {
  const blob = new Blob([JSON.stringify({ app: "hitokoto", version: DATA_VERSION, exported: new Date().toISOString(), data: store }, null, 2)], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "hitokoto-backup-" + dayStr() + ".json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setUi.backupMsg = "バックアップを書き出しました。"; renderSettings();
}
// Restoring a backup replaces what is on this device. The file is checked and migrated first; nothing changes until the learner confirms.
async function importBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    if (!j || j.app !== "hitokoto" || !j.data || typeof j.data !== "object") throw new Error("format");
    const d = migrate(j.data);
    setUi.pending = d;
    setUi.backupMsg = "このバックアップ（" + clip(j.exported || "", 10) + "）には、文 " + Object.keys(d.phrases).length + " 件・会話 " + d.stats.convs + " 回の記録があります。";
  } catch { setUi.pending = null; setUi.backupMsg = "このファイルは読み込めませんでした。このアプリで書き出したバックアップを選んでください。"; }
  renderSettings();
}
function applyImport() {
  if (!setUi.pending) return;
  lsSet(K0.beforeImport, store);                 // one step of undo, kept on the device
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, setUi.pending);
  setUi.pending = null; setUi.backupMsg = "バックアップの内容に置きかえました。";
  lsDel(K.talk); talk = null; quiz = null; save(); renderAll();
}
function renderSettings() {
  const root = $("#view-settings"); root.replaceChildren();
  root.append(el("h2", null, "設定"));

  const keyCard = el("div", { class: "card" }, el("h3", null, "Claude APIキー"));
  if (apiKey) {
    keyCard.append(el("div", { class: "kv" }, el("span", null, "設定済み"), el("b", null, "…" + apiKey.slice(-4))),
      el("div", { class: "row" },
        el("button", { class: "btn wide", disabled: setUi.testing ? true : null, onclick: testKey }, setUi.testing ? "確かめています…" : "接続テスト"),
        el("button", { class: "btn wide", onclick: () => { apiKey = ""; lsDel(K.key); setUi.keyMsg = "キーをこのスマホから消しました。"; setUi.keyOk = true; renderSettings(); renderTalk(); } }, "キーを消す")));
  } else {
    keyCard.append(
      el("ol", { class: "steps" },
        el("li", null, "PCかスマホのブラウザで ", el("a", { href: "https://platform.claude.com/settings/keys", target: "_blank", rel: "noopener" }, "Claude Console の「APIキー」"), " を開く"),
        el("li", null, "「キーを作成」で、このアプリ専用のキーを新しく作る"),
        el("li", null, "表示されたキー（sk-ant- で始まる文字列）をコピーして、下に貼りつける")),
      el("div", { class: "field" }, el("label", { for: "key-input" }, "APIキー"),
        el("input", { id: "key-input", type: "password", placeholder: "sk-ant-…", autocomplete: "off", autocapitalize: "off", spellcheck: "false" })),
      el("button", { class: "btn primary", onclick: () => {
        const v = $("#key-input").value.trim();
        if (!v) { setUi.keyOk = false; setUi.keyMsg = "キーを貼りつけてください。"; return renderSettings(); }
        apiKey = v; try { localStorage.setItem(K.key, v); } catch {}
        testKey();
      } }, "保存して接続テスト"));
  }
  if (setUi.keyMsg) keyCard.append(el("div", { class: setUi.keyOk ? "ok" : "err", role: "status" }, setUi.keyMsg));
  keyCard.append(el("p", { class: "tip" }, "キーはこのスマホのブラウザの中だけに保存され、Claudeとの通信にだけ使われます。スマホをなくしたときや心配なときは、Consoleでこのキーを無効にしてください。使いすぎを防ぐには、Consoleで利用上限を設定しておくと安心です。"));
  root.append(keyCard);

  const sel = (id, label, cur, onchange) => el("div", { class: "field" }, el("label", { for: id }, label),
    el("select", { id, onchange: (e) => onchange(e.target.value) }, Object.entries(MODELS).map(([k, m]) => el("option", { value: k, selected: k === cur ? true : null }, m.label))));
  root.append(el("div", { class: "card" }, el("h3", null, "AIのモデル"),
    sel("model-chat", "会話と言い直しの判定", settings.chatModel, (v) => { settings.chatModel = v; saveSettings(); }),
    sel("model-review", "ふり返り（間違いの指摘）", settings.reviewModel, (v) => { settings.reviewModel = v; saveSettings(); }),
    el("p", { class: "tip" }, "会話は返事の速さ、ふり返りは指摘のていねいさを優先した組み合わせが初期設定です。")));

  const lv = levelNow();
  const setLevel = (n) => { store.level = { n: Math.min(5, Math.max(1, n)), up: 0 }; save(); renderSettings(); renderTalk(); };
  root.append(el("div", { class: "card" }, el("h3", null, "会話のレベル"),
    el("div", { class: "kv" }, el("span", null, "いま"), el("b", null, lv + " / 5　" + LEVELS[lv].name)),
    el("p", { class: "tip" }, "会話のたびに、間違いの数・日本語になった回数・ヒントを見た回数から自動で上下します。合わないときはここで変えられます。"),
    el("div", { class: "row" }, el("button", { class: "btn wide", disabled: lv <= 1 ? true : null, onclick: () => setLevel(lv - 1) }, "やさしくする"),
      el("button", { class: "btn wide", disabled: lv >= 5 ? true : null, onclick: () => setLevel(lv + 1) }, "むずかしくする"))));
  if (courseSteps().length) root.append(el("div", { class: "card" }, el("h3", null, "コースと自分の文"),
    el("div", { class: "kv" }, el("span", null, "コース"), el("b", null, courseSteps().filter((x) => x.passed).length + " / " + courseSteps().length)),
    el("div", { class: "kv" }, el("span", null, "自分の文（言える / 全部）"), el("b", null, ownPhrases().filter((p) => p.mastered).length + " / " + ownPhrases().length)),
    el("p", { class: "tip" }, "プロフィールを書き足したら作り直せます。ステップの達成はリセットされますが、練習した文の記録は残ります。"),
    el("button", { class: "btn small", style: "align-self:flex-start", disabled: !apiKey || planUi.busy ? true : null, onclick: makePlan }, planUi.busy ? "作っています…（1分ほど）" : "プロフィールから作り直す"),
    planUi.err ? el("div", { class: "err", role: "alert" }, planUi.err) : null));

  const u = store.usage || {};
  root.append(el("div", { class: "card" }, el("h3", null, "このスマホでの利用量（目安）"),
    Object.entries(MODELS).map(([k, m]) => { const x = u[k] || { in: 0, out: 0 };
      return el("div", { class: "kv" }, el("span", null, m.label.split("（")[0]), el("b", null, Math.round((x.in + x.out) / 1000).toLocaleString() + "K tokens")); }),
    el("div", { class: "kv" }, el("span", null, "料金の目安"), el("b", null, "$" + usageUsd().toFixed(usageUsd() < 1 ? 3 : 2))),
    el("p", { class: "tip" }, "公開されている単価から計算した概算です。正確な金額はClaude Consoleで確認してください。"),
    el("button", { class: "btn small", style: "align-self:flex-start", onclick: () => { store.usage = {}; save(); renderSettings(); } }, "ゼロにもどす")));

  root.append(el("div", { class: "card" }, el("h3", null, "バックアップ"),
    el("p", { class: "tip" }, "「読み込む」は、いまのデータをバックアップの内容に置きかえます。ノートと記録はこのスマホのブラウザの中にあります。ブラウザのデータを消すと一緒に消えるので、ときどき書き出しておくと安心です（APIキーは含まれません）。"),
    el("div", { class: "row" },
      el("button", { class: "btn wide", onclick: exportBackup }, "書き出す"),
      el("button", { class: "btn wide", onclick: () => $("#backup-file").click() }, "読み込む")),
    el("input", { id: "backup-file", type: "file", accept: "application/json,.json", hidden: true, onchange: (e) => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ""; } }),
    setUi.backupMsg ? el("div", { class: "ok", role: "status" }, setUi.backupMsg) : null,
    setUi.pending ? el("div", { class: "row" },
      el("button", { class: "btn primary wide", onclick: applyImport }, "いまのデータと置きかえる"),
      el("button", { class: "btn wide", onclick: () => { setUi.pending = null; setUi.backupMsg = ""; renderSettings(); } }, "やめる")) : null));

  root.append(el("div", { class: "card" }, el("h3", null, "このアプリについて"),
    standalone() ? el("p", { class: "tip" }, "インストール済みです。GitHubを更新すると、次に開いたときに自動で新しい版になります。")
      : shell.installPrompt ? el("button", { class: "btn primary", onclick: async () => { const p = shell.installPrompt; shell.installPrompt = null; p.prompt(); try { await p.userChoice; } catch {} renderSettings(); } }, "アプリとしてインストール")
      : el("p", { class: "tip" }, "Chromeの右上のメニュー（︙）から「ホーム画面に追加」または「アプリをインストール」を選ぶと、アプリのように開けます。"),
    el("div", { class: "kv" }, el("span", null, "版"), el("b", null, typeof __BUILD__ === "string" ? __BUILD__ : "dev")),
    el("div", { class: "kv" }, el("span", null, "データの保護"), el("b", null, shell.persisted === true ? "有効" : shell.persisted === false ? "未設定" : "確認中")),
    el("div", { class: "kv" }, el("span", null, "音声認識"), el("b", null, SR ? "使えます" : "使えません")),
    el("div", { class: "kv" }, el("span", null, "読み上げ"), el("b", null, synthOK ? "使えます" : "使えません"))));
}

const shell = { installPrompt: null, persisted: null };
let wakeLock = null;
const standalone = () => window.matchMedia("(display-mode: standalone)").matches;

/* ---------- views ---------- */
const VIEWS = ["talk", "notes", "retry", "settings"];
function showView() {
  const h = location.hash.slice(1), v = VIEWS.includes(h) ? h : "talk";
  micStop();
  for (const n of VIEWS) {
    $("#view-" + n).hidden = v !== n;
    $("#tab-" + n).setAttribute("aria-current", v === n ? "page" : "false");
  }
  if (v === "notes") renderNotes();
  if (v === "retry") renderRetry();
  if (v === "settings") renderSettings();
}
function renderAll() { renderStats(); renderTalk(); renderNotes(); renderRetry(); renderSettings(); }
window.addEventListener("hashchange", () => { showView(); window.scrollTo({ top: 0 }); });
renderAll(); showView();

/* ---------- app shell: updates, offline, install, screen ---------- */
const banner = { offline: !navigator.onLine, update: false };
function renderBanner() {
  const b = $("#banner"); b.replaceChildren();
  if (banner.update) b.append(el("span", null, "新しい版があります。"), el("button", { onclick: () => location.reload() }, "更新する"));
  else if (banner.offline) b.append(el("span", null, "オフラインです。ノートは見られますが、AIとの会話と答え合わせにはネットが必要です。"));
  b.hidden = !b.childNodes.length;
}
window.addEventListener("online", () => { banner.offline = false; renderBanner(); });
window.addEventListener("offline", () => { banner.offline = true; renderBanner(); });
renderBanner();

const busyNow = () => (talk && talk.phase !== "review") || (quiz && !quiz.result && quiz.answer) || planUi.busy || !!sceneUi.busyId || sceneUi.adding || !!fixUi.id;
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    // Look for a new version whenever the app comes back to the front, and once an hour while open.
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    setInterval(check, 60 * 60 * 1000);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;                    // first install: nothing to update
    if (busyNow()) { banner.update = true; renderBanner(); }   // don't interrupt a conversation
    else location.reload();
  });
}

// Ask the browser not to clear the notebook when storage runs low.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then((ok) => { shell.persisted = ok; }).catch(() => {});

// Install button (Chrome offers the prompt once the app is installable).
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); shell.installPrompt = e; renderSettings(); });
window.addEventListener("appinstalled", () => { shell.installPrompt = null; renderSettings(); });

// Keep the screen on during a conversation.
async function syncWakeLock() {
  const want = !!talk && talk.phase !== "review" && document.visibilityState === "visible";
  try {
    if (want && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); }
    else if (!want && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener("visibilitychange", syncWakeLock);

// Leaving the app: stop the microphone and any speech.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { micStop(); if (synthOK) speechSynthesis.cancel(); } });
