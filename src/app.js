import { askJSON, MODELS, CATS, ChatSchema, ReviewSchema, QuizSchema, PingSchema } from "./ai.js";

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
    { k: "from", label: "出身", ph: "例：福岡", en: "hometown" },
  ] },
  { sec: "家族・くらし", items: [
    { k: "family", label: "家族構成", ph: "例：妻、小学生の娘が2人", en: "family" },
    { k: "pets", label: "ペット", ph: "例：柴犬のモモ", en: "pets" },
    { k: "home", label: "いま住んでいる場所", ph: "例：横浜", en: "lives in" },
    { k: "lived", label: "住んだことがある場所", ph: "例：大阪に5年、シンガポールに2年", en: "has lived in" },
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
const profileFilled = (p) => PROFILE_ITEMS.some((f) => p && p[f.k]) || ((p && p.learned) || []).length > 0;
// The learner's profile as lines for a prompt.
function profileLines(p) {
  const out = PROFILE_ITEMS.filter((f) => p[f.k]).map((f) => `- ${f.en}: ${clip(p[f.k], f.max || 160)}`);
  (p.learned || []).forEach((x) => out.push("- " + clip(x, 120)));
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
const store = Object.assign({ profile: {}, stats: { days: [], convs: 0, scenes: [] }, mistakes: {}, usage: {} }, lsGet(K.store) || {});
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
const allMistakes = () => Object.values(store.mistakes);
const openMistakes = () => allMistakes().filter((m) => !m.mastered);
function renderStats() {
  const all = allMistakes();
  $("#st-streak").textContent = streak();
  $("#st-convs").textContent = store.stats.convs || 0;
  $("#st-done").textContent = all.filter((m) => m.mastered).length;
  $("#st-done-lbl").textContent = "克服 / " + all.length;
  const n = openMistakes().length, pip = $("#retry-pip");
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
  u.lang = "en-US"; u.rate = slow ? 0.7 : 0.95;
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
  lsSet(K.talk, { cat: talk.cat, system: talk.system, msgs: talk.msgs, items: talk.items, targets: talk.targets, scene: talk.scene, goal: talk.goal, done: talk.done });
}
function pickTargets() {
  return openMistakes().sort((a, b) => (a.tryAt || 0) - (b.tryAt || 0) || (b.count || 1) - (a.count || 1)).slice(0, 3);
}
function rulesFor(cat, targets) {
  const about = profileLines(store.profile);
  const recent = (store.stats.scenes || []).slice(-4);
  return `You are role-playing a spoken English conversation with a Japanese adult learner, inside a practice app.
Learner: an absolute beginner at SPEAKING (cannot build sentences yet), but understands some simple spoken English. They answer by voice through speech recognition, so their lines arrive without reliable spelling, capitalization or punctuation; guess kindly when a word looks misheard. Your reply_en is read aloud by a text-to-speech voice.
About the learner (true facts about their real life, some in Japanese):
${about.length ? about.join("\n") : "- (nothing given yet)"}
How to use these facts: a beginner learns fastest by talking about their own life, so build the scene and your questions around one or two of these facts each time, in a way that makes the learner say them in English (their work, family, where they live, what they like). Pick different facts in different conversations. Never recite the profile back, and never ask about something the profile shows is not part of their life.

Conversation type: ${cat.en}
Invent ONE specific, realistic scene of this type that fits this learner, and play the other person in it.${recent.length ? "\nChoose a scene different from these recent ones: " + recent.map((s) => "「" + clip(s, 60) + "」").join(" ") : ""}
${targets.length ? `
The learner had trouble with these expressions before. Do not mention, teach or say them yourself. Steer the conversation with your questions so that the learner naturally needs to say something like each one:
${targets.map((m) => `- "${clip(m.correct, 120)}" (${clip(m.ja, 80)})`).join("\n")}
` : ""}
How to talk:
- reply_en is 1 or 2 very short sentences, at most 14 words in total, using only very common words. End with one easy question so the learner knows what to say next.
- Never correct, praise or comment on the learner's English during the conversation. Just understand what they mean and continue, like a kind real person. Their mistakes are reviewed afterwards, elsewhere.
- If the learner speaks Japanese, understand it and continue in English as if they had said it in English.
- If the learner says "Sorry?", "Could you say that again?", "Could you speak slowly, please?" or similar, say your previous line again in even simpler words.
- If the learner asks what something means, explain in very simple English.

Fields of your reply:
- scene_ja: two short Japanese sentences telling the learner where they are and who is talking to them. Same text every turn.
- goal_ja: the learner's one small goal in this scene, in Japanese, at most 20 characters. Same text every turn.
- reply_en: your spoken line. reply_ja: its natural Japanese translation.
- hints: exactly 3 things the learner could say next in reply to reply_en: first 1-3 words, second a short simple sentence, third a slightly longer sentence. Each with a natural Japanese translation.
- goal_done: true once the learner has achieved the goal. After about 8 learner turns, wind the scene down with a friendly goodbye.`;
}
function startTalk(cat) {
  const targets = pickTargets(), now = Date.now();
  targets.forEach((m) => { m.tryAt = now; });
  save(); lsDel(K.talk);
  talk = { cat: cat.id, phase: "chat", system: rulesFor(cat, targets), msgs: [{ role: "user", content: START_LINE }], items: [], targets: targets.map((m) => m.id),
    scene: "", goal: "", done: false, busy: false, err: "", draft: "", hintsOpen: false, review: null };
  renderTalk(); ask();
}
function resumeTalk(t) {
  talk = { cat: t.cat, phase: "chat", system: t.system, msgs: t.msgs, items: t.items, targets: t.targets || [], scene: t.scene || "", goal: t.goal || "", done: !!t.done,
    busy: false, err: "", draft: "", hintsOpen: false, review: null };
  renderTalk();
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
      store.stats.scenes = [...(store.stats.scenes || []), talk.scene].slice(-5); save();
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
  const targets = talk.targets.map((id) => store.mistakes[id]).filter(Boolean);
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
- retries: one entry per past expression listed by the user, by its index. status "ok" if the learner said it (or an equally correct version) correctly this time, "again" if they tried and it was still wrong, "not_used" otherwise. Empty when none are listed.`;
  const known = profileLines(store.profile);
  const user = `Scene: ${clip(talk.scene, 200)}

Known profile of the learner:
${known.length ? known.join("\n") : "- (empty)"}

Transcript (P = partner, L = learner):
${lines}
${targets.length ? `
Expressions the learner got wrong in the past, which the partner tried to bring up again:
${targets.map((m, i) => `[${i}] "${clip(m.correct, 120)}" (${clip(m.ja, 80)})`).join("\n")}` : ""}`;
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
  const have = new Set(store.profile.learned || []);
  out.facts = (data.new_facts_ja || []).slice(0, 3).map((f) => clip(f, 120).trim()).filter((f) => f && !have.has(f));
  out.good = (data.good_ja || []).slice(0, 2).map((g) => clip(g, 120)).filter(Boolean);
  const touched = new Set();
  (data.mistakes || []).slice(0, 8).forEach((x, i) => {
    const correct = clip(x.correct, 200).trim(); if (!correct) return;
    const cat = CATS.includes(x.category) ? x.category : "不自然な言い方";
    let m = allMistakes().find((o) => norm(o.correct) === norm(correct));
    if (m) { m.count = (m.count || 1) + 1; m.said = clip(x.said, 300); m.reason = clip(x.reason_ja, 120) || m.reason; m.at = now; m.ok = 0; m.mastered = false; }
    else {
      m = { id: "m" + now.toString(36) + i, said: clip(x.said, 300), correct, ja: clip(x.ja, 200), reason: clip(x.reason_ja, 120), cat,
        scene: clip(talk.scene, 120), at: now, first: now, count: 1, ok: 0, mastered: false };
      store.mistakes[m.id] = m;
    }
    touched.add(m.id); out.ids.push(m.id);
  });
  (data.retries || []).forEach((r) => {
    const m = targets[Number(r.index)]; if (!m || touched.has(m.id)) return;
    if (r.status === "ok") { m.ok = (m.ok || 0) + 1; if (m.ok >= 2) m.mastered = true; out.retries.push({ id: m.id, ok: true }); }
    else if (r.status === "again") { m.ok = 0; m.count = (m.count || 1) + 1; m.at = now; out.retries.push({ id: m.id, ok: false }); }
  });
  save();
  return out;
}

/* ---------- rendering: talk ---------- */
function mistakeCard(m, opts = {}) {
  const top = el("div", { class: "entry-top" },
    el("span", { class: "row", style: "gap:6px" }, el("span", { class: "tag" }, m.cat),
      (m.count || 1) > 1 ? el("span", { class: "tag" }, "×" + m.count) : null,
      m.mastered ? el("span", { class: "tag done" }, "克服") : (m.ok ? el("span", { class: "tag done" }, "あと1回で克服") : null)),
    el("span", null, shortDate(m.at)));
  const card = el("div", { class: "entry" }, top,
    el("div", { class: "said" }, m.said || "（言えなかった）"),
    el("div", { class: "correct", lang: "en" }, el("span", null, m.correct), spk(m.correct)),
    el("div", { class: "meaning" }, m.ja),
    m.reason ? el("div", { class: "reason" }, m.reason) : null);
  if (opts.removable) {
    let armed = false;
    const b = el("button", { class: "btn ghost small", style: "align-self:flex-end", onclick: () => {
      if (!armed) { armed = true; b.textContent = "本当に消す"; return; }
      delete store.mistakes[m.id]; save(); renderAll();
    } }, "消す");
    card.append(b);
  }
  return card;
}
function profileCard() {
  const p = store.profile, filled = profileFilled(p);
  if (filled && !editProfile) {
    const n = PROFILE_ITEMS.filter((f) => p[f.k]).length;
    return el("div", { class: "card" },
      el("div", { class: "row", style: "justify-content:space-between" }, el("h3", null, "あなたのこと（" + n + " / " + PROFILE_ITEMS.length + " 項目）"),
        el("button", { class: "btn ghost small", onclick: () => { editProfile = true; renderTalk(); } }, "見る・変える")),
      el("p", { class: "tip" }, "AIはこの内容から毎回1〜2個を選んで、あなたが自分のことを英語で話す場面を作ります。項目が多いほど、話題が広がります。"),
      PROFILE_ITEMS.filter((f) => p[f.k]).slice(0, 4).map((f) => el("div", { class: "me-line" }, el("span", null, f.label), p[f.k])),
      n > 4 ? el("div", { class: "tip" }, "ほか " + (n - 4) + " 項目") : null,
      (p.learned || []).length ? el("div", { class: "tip" }, "会話から追加：" + p.learned.length + " 件") : null);
  }
  const card = el("div", { class: "card" },
    el("h2", null, "あなたのことを教えてください"),
    el("p", { class: "tip" }, "すべて任意です。日本語でOK。書いた内容はこのスマホに保存され、会話を作るときにだけClaudeに送られます。初心者がいちばん早く話せるようになるのは「自分のこと」なので、ここが会話の材料になります。"));
  PROFILE.forEach((sec) => {
    card.append(el("h3", null, sec.sec));
    sec.items.forEach((f) => card.append(el("div", { class: "field" }, el("label", { for: "pf-" + f.k }, f.label),
      el("input", { id: "pf-" + f.k, type: "text", maxlength: String(f.max || 160), placeholder: f.ph, value: p[f.k] || "", autocomplete: "off" }))));
  });
  if ((p.learned || []).length) {
    card.append(el("h3", null, "会話から追加されたこと"));
    p.learned.forEach((x) => card.append(el("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" }, el("span", { class: "me-line" }, x),
      el("button", { class: "btn ghost small", "aria-label": "消す", onclick: () => { p.learned = p.learned.filter((y) => y !== x); save(); renderTalk(); } }, "消す"))));
  }
  card.append(el("div", { class: "row" },
    el("button", { class: "btn primary wide", onclick: () => {
      PROFILE_ITEMS.forEach((f) => { const v = $("#pf-" + f.k).value.trim(); if (v) p[f.k] = v; else delete p[f.k]; });
      save(); editProfile = false; renderTalk(); window.scrollTo({ top: 0 });
    } }, "保存する"),
    filled ? el("button", { class: "btn wide", onclick: () => { editProfile = false; renderTalk(); window.scrollTo({ top: 0 }); } }, "やめる") : null));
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
  root.append(profileCard());
  const sec = el("div", { class: "stack", style: "gap:10px" }, el("h2", null, "どんな場面で話しますか？"),
    el("p", { class: "tip" }, "会話中は間違いを指摘しません。終わってから、まとめてふり返ります。"));
  const grid = el("div", { class: "cat-grid" });
  CATEGORIES.forEach((c) => grid.append(el("button", { class: "cat", disabled: apiKey ? null : true, onclick: () => startTalk(c) },
    el("b", null, c.name), el("small", null, c.desc))));
  sec.append(grid);
  root.append(sec);
  const targets = pickTargets();
  if (targets.length) root.append(el("div", { class: "card" },
    el("h3", null, "次の会話で、もう一度出てくる表現"),
    el("p", { class: "tip" }, "前に間違えた表現を使う場面を、AIがさりげなく作ります。"),
    el("div", { class: "retry-list" }, targets.map((m) => el("div", { class: "retry-item" }, m.ja)))));
}
function renderChat(root) {
  root.append(el("div", { class: "scene" },
    el("b", null, "場面"), el("div", null, talk.scene || "場面を考えています…"),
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
    if (!talk.hintsOpen) root.append(el("button", { class: "btn small", style: "align-self:flex-start", onclick: () => { talk.hintsOpen = true; renderTalk(); } }, "返事が出てこない → ヒントを見る"));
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
  if (r.good.length) root.append(el("div", { class: "good-list" }, el("h3", null, "よかったところ"), r.good.map((g) => el("div", null, g))));
  if (r.retries.length) root.append(el("div", { class: "card" }, el("h3", null, "前に間違えた表現"),
    r.retries.map((x) => { const m = store.mistakes[x.id]; if (!m) return null;
      return el("div", { class: "me-line" }, el("span", null, x.ok ? (m.mastered ? "克服！" : "言えた") : "もう一度"), m.correct); })));
  if (r.facts && r.facts.length) root.append(el("div", { class: "card" }, el("h3", null, "会話から分かったあなたのこと"),
    el("p", { class: "tip" }, "追加すると、次からの会話の話題になります。"),
    r.facts.map((f) => el("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" }, el("span", { class: "me-line" }, f),
      (store.profile.learned || []).includes(f) ? el("span", { class: "tag done" }, "追加済み")
        : el("button", { class: "btn small", onclick: () => { store.profile.learned = [...(store.profile.learned || []), f].slice(-40); save(); renderTalk(); } }, "追加")))));
  const ms = r.ids.map((id) => store.mistakes[id]).filter(Boolean);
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
  const all = allMistakes();
  root.append(el("h2", null, "まちがいノート"));
  if (!all.length) {
    root.append(el("div", { class: "notice" }, "まだ記録がありません。会話をして「会話を終えてふり返る」を押すと、あなたの文・正しい言い方・理由がここにたまっていきます。"));
    return;
  }
  const counts = CATS.map((c) => ({ c, n: all.filter((m) => m.cat === c).reduce((s, m) => s + (m.count || 1), 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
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

  const list = all.filter((m) => !notes.cat || m.cat === notes.cat);
  list.sort(notes.sort === "new" ? (a, b) => b.at - a.at : (a, b) => (b.count || 1) - (a.count || 1) || b.at - a.at);
  root.append(el("div", { class: "row", style: "justify-content:space-between" },
    el("h3", null, (notes.cat ? "「" + notes.cat + "」 " : "すべて ") + list.length + "件"),
    el("span", { class: "row", style: "gap:6px" },
      el("button", { class: "btn small" + (notes.sort === "new" ? " primary" : ""), "aria-pressed": notes.sort === "new" ? "true" : "false", onclick: () => { notes.sort = "new"; renderNotes(); } }, "新しい順"),
      el("button", { class: "btn small" + (notes.sort === "many" ? " primary" : ""), "aria-pressed": notes.sort === "many" ? "true" : "false", onclick: () => { notes.sort = "many"; renderNotes(); } }, "多い順"))));
  list.forEach((m) => root.append(mistakeCard(m, { removable: true })));
}

/* ---------- rendering: say-it-again quiz ---------- */
let quiz = null; // {id, answer, result:{ok,note}|null, busy, gaveUp, err}
function nextQuiz(skipId) {
  const q = openMistakes().filter((m) => m.id !== skipId).sort((a, b) => (a.quizAt || 0) - (b.quizAt || 0) || (b.count || 1) - (a.count || 1));
  const m = q[0] || openMistakes()[0];
  quiz = m ? { id: m.id, answer: "", result: null, busy: false, gaveUp: false, err: "" } : null;
}
function settleQuiz(m, ok, note) {
  m.quizAt = Date.now();
  if (ok) { m.ok = (m.ok || 0) + 1; if (m.ok >= 2) m.mastered = true; } else m.ok = 0;
  markDay(); save();
  quiz.result = { ok, note }; quiz.busy = false;
  renderRetry(); renderStats();
  if (!ok) say(m.correct);
}
async function checkQuiz() {
  const m = quiz && store.mistakes[quiz.id]; if (!m || quiz.busy) return;
  micStop();
  const ans = clip(($("#quiz-input") ? $("#quiz-input").value : quiz.answer).trim(), 300);
  if (!ans) return;
  quiz.answer = ans; quiz.err = "";
  if (norm(ans) === norm(m.correct)) return settleQuiz(m, true, "お手本どおりに言えました。");
  quiz.busy = true; renderRetry();
  const q = quiz;
  try {
    const { data } = await ai({ model: settings.chatModel, effort: "low", maxTokens: 2000, schema: QuizSchema,
      system: `A Japanese beginner is re-trying an English sentence they got wrong before, inside a practice app. They speak through speech recognition, so ignore spelling, capitalization and punctuation.
Decide whether the learner's answer is correct English that conveys the meaning. Other correct wordings count as correct.
note_ja: one short, kind sentence in Japanese (at most 40 characters): praise if ok, otherwise the one point to fix.`,
      messages: [{ role: "user", content: `Meaning (Japanese): ${clip(m.ja, 200)}\nModel answer: ${clip(m.correct, 200)}\nLearner's answer now: ${ans}` }] });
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
  const open = openMistakes();
  if (!open.length && !(quiz && quiz.result)) {
    root.append(el("div", { class: "notice" }, allMistakes().length
      ? "いま言い直す表現はありません。ぜんぶ克服しました。会話をして、新しい表現に出会いましょう。"
      : "ここでは、会話で間違えた文をもう一度英語で言い直します。まず会話をして、ふり返りをしてみてください。"));
    return;
  }
  if (!quiz || !store.mistakes[quiz.id] || (store.mistakes[quiz.id].mastered && !quiz.result)) nextQuiz();
  const m = store.mistakes[quiz.id];
  root.append(el("p", { class: "tip" }, "のこり " + open.length + "件。2回つづけて言えたら「克服」です。"));
  const card = el("div", { class: "card" },
    el("div", { class: "entry-top" }, el("span", { class: "tag" }, m.cat), el("span", null, m.ok && !m.mastered ? "あと1回で克服" : "")),
    el("h3", null, "これを英語で言うと？"),
    el("div", { style: "font-size:1.3rem;font-weight:700;line-height:1.45" }, m.ja));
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
      el("b", null, quiz.result.ok ? (m.mastered ? "克服しました！" : "言えました！") : "おしい"), el("div", null, quiz.result.note)));
    card.append(el("h3", null, "お手本"), el("div", { class: "correct", lang: "en" }, el("span", null, m.correct), spk(m.correct)));
    if (m.reason) card.append(el("div", { class: "reason" }, m.reason));
    card.append(el("div", { class: "row" },
      el("button", { class: "btn primary wide", onclick: () => { nextQuiz(m.id); renderRetry(); } }, openMistakes().length ? "次へ" : "おわり")));
  }
  root.append(card);
}

/* ---------- rendering: settings ---------- */
const setUi = { keyMsg: "", keyOk: false, testing: false, backupMsg: "" };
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
  const blob = new Blob([JSON.stringify({ app: "hitokoto", version: 1, exported: new Date().toISOString(), data: store }, null, 2)], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "hitokoto-backup-" + dayStr() + ".json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setUi.backupMsg = "バックアップを書き出しました。"; renderSettings();
}
async function importBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    const d = j && j.app === "hitokoto" && j.data;
    if (!d || typeof d.mistakes !== "object") throw new Error("format");
    for (const [id, m] of Object.entries(d.mistakes)) if (m && m.correct && (!store.mistakes[id] || (m.at || 0) > (store.mistakes[id].at || 0))) store.mistakes[id] = m;
    if (d.profile && !profileFilled(store.profile)) store.profile = d.profile;
    if (d.stats) {
      store.stats.days = [...new Set([...(d.stats.days || []), ...store.stats.days])].sort().slice(-365);
      store.stats.convs = Math.max(store.stats.convs || 0, d.stats.convs || 0);
    }
    save(); setUi.backupMsg = "読み込みました。ノートに追加されています。"; renderAll();
  } catch { setUi.backupMsg = "このファイルは読み込めませんでした。このアプリで書き出したバックアップを選んでください。"; renderSettings(); }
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

  const u = store.usage || {};
  root.append(el("div", { class: "card" }, el("h3", null, "このスマホでの利用量（目安）"),
    Object.entries(MODELS).map(([k, m]) => { const x = u[k] || { in: 0, out: 0 };
      return el("div", { class: "kv" }, el("span", null, m.label.split("（")[0]), el("b", null, Math.round((x.in + x.out) / 1000).toLocaleString() + "K tokens")); }),
    el("div", { class: "kv" }, el("span", null, "料金の目安"), el("b", null, "$" + usageUsd().toFixed(usageUsd() < 1 ? 3 : 2))),
    el("p", { class: "tip" }, "公開されている単価から計算した概算です。正確な金額はClaude Consoleで確認してください。"),
    el("button", { class: "btn small", style: "align-self:flex-start", onclick: () => { store.usage = {}; save(); renderSettings(); } }, "ゼロにもどす")));

  root.append(el("div", { class: "card" }, el("h3", null, "バックアップ"),
    el("p", { class: "tip" }, "ノートと記録はこのスマホのブラウザの中にあります。ブラウザのデータを消すと一緒に消えるので、ときどき書き出しておくと安心です（APIキーは含まれません）。"),
    el("div", { class: "row" },
      el("button", { class: "btn wide", onclick: exportBackup }, "書き出す"),
      el("button", { class: "btn wide", onclick: () => $("#backup-file").click() }, "読み込む")),
    el("input", { id: "backup-file", type: "file", accept: "application/json,.json", hidden: true, onchange: (e) => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ""; } }),
    setUi.backupMsg ? el("div", { class: "ok", role: "status" }, setUi.backupMsg) : null));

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

const busyNow = () => (talk && talk.phase !== "review") || (quiz && !quiz.result && quiz.answer);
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
