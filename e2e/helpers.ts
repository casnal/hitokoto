import type { BrowserContext, Page } from "@playwright/test";

type Reply = Record<string, unknown>;
export interface Fake { systems: string[]; bodies: any[]; chat: (n: number) => Reply; plan: Reply; review: Reply; prep: Reply; fix: Reply; quiz: Reply; check: Reply; sounds: Reply; episode: Reply; retell: Reply }

/** Answer every Claude API call from canned replies, chosen by what the system prompt is for. */
export async function fakeClaude(context: BrowserContext, over: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = {
    systems: [], bodies: [],
    chat: (n) => ({ scene_ja: "会議室です。Alexが話しかけます。", goal_ja: "自己紹介する", partner_name: "Alex", partner_ja: "取引先のエンジニア", reply_en: n === 1 ? "Hi! What do you do?" : "Nice. Where are you from?", reply_ja: "お仕事は？", hints: [{ en: "I'm the CTO.", ja: "CTOです。" }], goal_done: n > 1 }),
    plan: { course: Array.from({ length: 10 }, (_, i) => ({ title_ja: "ステップ" + (i + 1) + "の題", goal_ja: "目標" + (i + 1), situation_en: "You are a vendor engineer. Step " + i })),
      sentences: Array.from({ length: 40 }, (_, i) => ({ en: "I am the CTO number " + i + ".", ja: "私はCTOです" + i, step: Math.floor(i / 4) })) },
    review: { summary_ja: "よくできました。", good_ja: ["返事が速い"], mistakes: [{ said: "I CTO", correct: "I'm the CTO.", ja: "私はCTOです。", reason_ja: "am が必要です。", category: "動詞の形" }],
      new_facts_ja: ["長野で登山をした"], recap_ja: "自己紹介をしました。", partner_memory_en: ["The learner is a CTO."], retries: [{ index: 0, status: "ok" }], stories: [] },
    prep: { title_ja: "懇親会の立ち話", goal_ja: "自社を一言で説明", situation_en: "You are an engineer at a conference party.", sentences: [{ en: "We build software for logistics companies.", ja: "物流会社向けのソフトを作っています。" }, { en: "What does your company do?", ja: "御社は何をしていますか？" }] },
    fix: { en: "I'm from Tokyo, Japan.", ja: "東京出身です。", fact_ja: "出身は東京と言う" },
    quiz: { ok: true, note_ja: "言えています。" },
    episode: { title_ja: "台北の夜市", tags: ["旅行", "雑談"], one_line: { en: "I got lost at a night market in Taipei.", ja: "台北の夜市で迷子になりました。" },
      story: [{ en: "Last month I went to Taipei with my family.", ja: "先月、家族で台北に行きました。" }, { en: "We got lost at a night market.", ja: "夜市で迷子になりました。" }, { en: "A kind woman showed us the way.", ja: "親切な女性が道を教えてくれました。" }],
      keywords: ["Taipei", "family", "night market", "lost", "kind woman"], questions: [{ q_en: "Was the food good?", q_ja: "食べ物はおいしかった？", a_en: "Yes, very good.", a_ja: "はい、とても。" }],
      facts_ja: ["先月家族で台北に行った"] },
    retell: { conveyed: true, got_ja: ["台北に行った", "迷子になった"], missing_ja: ["親切な女性"], note_ja: "話の流れが伝わりました。" },
    check: { convey: 3, grammar: 2, vocab: 2, cefr: "A1", can_ja: ["名前と仕事を短い文で言える"], next_ja: ["過去のことを文で話す"], summary_ja: "自己紹介は伝わります。過去形を使えると伸びます。", notes_ja: ["名前が言えた", "役職が言えた", "場所が言えた", "趣味が言えた", "注文できた", "答えなし"] },
    sounds: { sounds: [{ label_ja: "i と ee の長さ", examples: ["live → leave"], tip_ja: "live は短く、口をあまり横に引かずに言います。", drill: [{ en: "I live in this city.", ja: "この町に住んでいます。" }] }] },
    ...over,
  };
  let chats = 0;
  await context.route("https://api.anthropic.com/**", async (route) => {
    const body = JSON.parse(route.request().postData() || "{}"); const s: string = body.system || "";
    fake.systems.push(s); fake.bodies.push(body);
    const out = s.includes("design a personal speaking course") ? fake.plan
      : s.includes("reviewing a finished") ? fake.review
      : s.includes("Turn it into a role-play") ? fake.prep
      : s.includes("One prepared sentence is wrong") ? fake.fix
      : s.includes("telling a short story in English from memory") ? fake.retell
      : s.includes("from memory") ? fake.quiz
      : s.includes("score a short speaking check") ? fake.check
      : s.includes("Turn it into a short story") ? fake.episode
      : s.includes("into a speech recogniser") ? fake.sounds
      : s.includes("connection test") ? { ok: true }
      : fake.chat(++chats);
    await route.fulfill({ status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
      body: JSON.stringify({ id: "msg", type: "message", role: "assistant", model: body.model, content: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: JSON.stringify(out) }], stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 20 } }) });
  });
  return fake;
}

/** Start with an API key set and, optionally, data already on the device (old localStorage format). */
export async function seed(page: Page, data?: unknown) {
  await page.addInitScript((d) => {
    if (localStorage.getItem("hitokoto-api-key")) return;        // only on the first load, so reloads keep what the app wrote
    localStorage.setItem("hitokoto-api-key", "sk-test");
    if (d) localStorage.setItem("hitokoto-data", JSON.stringify(d));
  }, data);
}

/** Read what the app stored in IndexedDB. */
export async function stored(page: Page): Promise<any> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("hitokoto");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, out: any = {}, names = ["phrases", "scenes", "people", "talks", "heard", "checks", "episodes", "transcripts", "kv"];
      const tx = db.transaction(names, "readonly");
      names.forEach((n) => { const r = tx.objectStore(n).getAll(); r.onsuccess = () => { out[n] = r.result; }; });
      tx.oncomplete = () => { db.close(); const kv = Object.fromEntries(out.kv.map((x: any) => [x.k, x.v])); resolve({ ...kv, phrases: out.phrases, scenes: out.scenes, people: out.people, talks: out.talks, heard: out.heard, checks: out.checks, episodes: out.episodes, transcripts: out.transcripts }); };
    };
  }));
}

export function watchErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/net::|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  return errs;
}

/** A version-1 store, as the app wrote it before data versions existed. */
export const V1 = {
  profile: { from: "横浜", role: "CTO", learned: ["長野で登山をした"] }, stats: { days: ["2026-11-28"], convs: 3, scenes: ["会議室です。"] }, level: { n: 3, up: 1 }, usage: {},
  course: { made: 5, steps: [{ id: "sA", i: 0, title: "自己紹介", goal: "名前を言う", situation: "x", passed: true, tries: 2 }, { id: "sB", i: 1, title: "仕事", goal: "役職を言う", situation: "y", passed: false, tries: 0 }] },
  scenes: { c1: { id: "c1", kind: "past", text: "懇親会で困った", want: "", title: "懇親会", goal: "説明", situation: "z", ready: true, tries: 1, passed: false, at: 9 } },
  bank: { b1: { id: "b1", correct: "I'm from Tokyo.", ja: "東京出身です。", step: 0, seen: true, ok: 2, mastered: true, at: 1 }, b2: { id: "b2", correct: "I'm the CTO.", ja: "CTOです。", step: 1, seen: false, ok: 0, mastered: false, at: 1 },
    b3: { id: "b3", correct: "We build software.", ja: "ソフトを作っています。", step: -1, scene: "c1", seen: true, ok: 1, mastered: false, at: 2 } },
  mistakes: { m1: { id: "m1", said: "I want coffee hot", correct: "I want a hot coffee.", ja: "ホットコーヒーがほしい", reason: "hot は前", cat: "語順", scene: "カフェ", at: 20, first: 10, count: 2, ok: 1, mastered: false },
    m2: { id: "m2", said: "I CTO", correct: "I'm the CTO.", ja: "CTOです。", reason: "am が必要", cat: "動詞の形", at: 30, first: 30, count: 1, ok: 0, mastered: false } },
  people: { p1: { id: "p1", name: "Mia", ja: "同僚", memory: ["a"], last: "x", meets: 1, at: 100 }, p2: { id: "p2", name: "Mia", ja: "同僚", memory: ["b"], last: "y", meets: 1, at: 200 } },
};

/** A microphone that hears whatever the test last set with `hear()` (default "I CTO"). */
export async function fakeMic(page: Page) {
  await page.addInitScript(() => {
    class FakeSR { lang = ""; onresult: any; onend: any;
      start() { setTimeout(() => { this.onresult?.({ results: [Object.assign([{ transcript: (window as any).__hear ?? "I CTO" }], { isFinal: true })] }); this.onend?.(); }, 100); }
      stop() { this.onend?.(); } }
    (window as any).SpeechRecognition = FakeSR;
  });
}
export const hear = (page: Page, text: string) => page.evaluate((t) => { (window as any).__hear = t; }, text);
