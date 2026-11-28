import { test } from "vitest";
import assert from "node:assert/strict";
import { migrate, repair, emptyStore, VERSION } from "../src/data";

// A version-1 store as the app wrote it before versions existed.
const v1 = () => ({
  profile: { from: "横浜", role: "CTO", learned: ["先週末に長野で登山をした", "出身は東京と言う"] },
  stats: { days: ["2026-11-27", "2026-11-28"], convs: 3, scenes: ["会議室です。"] },
  level: { n: 3, up: 1 },
  usage: { haiku: { in: 1000, out: 200 } },
  course: { made: 5, steps: [{ id: "sA", i: 0, title: "自己紹介", goal: "名前を言う", situation: "x", passed: true, tries: 2 }, { id: "sB", i: 1, title: "仕事", goal: "役職を言う", situation: "y", passed: false, tries: 0 }] },
  scenes: { c1: { id: "c1", kind: "past", text: "懇親会", want: "", title: "懇親会", goal: "説明", situation: "z", ready: true, tries: 1, passed: false, at: 9 } },
  bank: {
    b1: { id: "b1", correct: "I'm from Tokyo.", ja: "東京出身です。", step: 0, seen: true, ok: 2, mastered: true, at: 1, quizAt: 7 },
    b2: { id: "b2", correct: "I'm the CTO.", ja: "CTOです。", step: 1, seen: false, ok: 0, mastered: false, at: 1 },
    b3: { id: "b3", correct: "We build software.", ja: "ソフトを作っています。", step: -1, scene: "c1", seen: true, ok: 1, mastered: false, at: 2 },
    b4: { id: "b4", correct: "Old sentence.", ja: "古い文", step: -1, seen: true, ok: 0, mastered: false, at: 2 },
  },
  mistakes: {
    m1: { id: "m1", said: "I want coffee hot", correct: "I want a hot coffee.", ja: "ホットコーヒーがほしい", reason: "語順", cat: "語順", scene: "カフェ", at: 20, first: 10, count: 2, ok: 1, mastered: false },
    m2: { id: "m2", said: "I CTO", correct: "I'm the CTO.", ja: "CTOです。", reason: "am", cat: "動詞の形", at: 30, first: 30, count: 1, ok: 0, mastered: false },
  },
  people: {
    p1: { id: "p1", name: "Alex", ja: "取引先", memory: ["a"], last: "x", meets: 1, at: 100 },
    p2: { id: "p2", name: "Alex", ja: "取引先", memory: ["b"], last: "y", meets: 1, at: 200 },
    p3: { id: "p3", name: "Mia", ja: "同僚", memory: [], last: "", meets: 2, at: 50 },
  },
});

test("empty or broken input gives an empty current store", () => {
  for (const x of [null, undefined, 5, "x", [], {}]) assert.deepEqual(migrate(x), emptyStore());
});

test("v1: profile fields and facts are separated", () => {
  const d = migrate(v1());
  assert.equal(d.v, VERSION);
  assert.deepEqual(d.profile.fields, { from: "横浜", role: "CTO" });
  assert.deepEqual(d.profile.facts.map((f) => f.text), ["先週末に長野で登山をした", "出身は東京と言う"]);
});

test("v1: sentences become one collection that points at steps and scenes by id", () => {
  const d = migrate(v1());
  assert.equal(d.phrases.b1.en, "I'm from Tokyo.");
  assert.equal(d.phrases.b1.stepId, "sA");
  assert.equal(d.phrases.b2.stepId, "sB");
  assert.equal(d.phrases.b3.sceneId, "c1");
  assert.equal(d.phrases.b3.src, "scene");
  assert.equal(d.phrases.b4.stepId, undefined);
  assert.equal(d.phrases.b1.mastered, true);
  assert.equal(d.phrases.b1.quizAt, 7);
  assert.equal("i" in d.course!.steps[0], false);
  assert.equal(d.course!.steps[0].passed, true);
  assert.equal(d.course!.n, 1);
  assert.deepEqual(d.history, []);
});

test("v1: mistakes carry their details in err, and a sentence tracked twice becomes one record", () => {
  const d = migrate(v1());
  assert.equal(d.phrases.m1.src, "mistake");
  assert.deepEqual(d.phrases.m1.err, { said: "I want coffee hot", reason: "語順", cat: "語順", count: 2, at: 20, first: 10, context: "カフェ" });
  assert.equal(d.phrases.m2, undefined);
  assert.equal(d.phrases.b2.err?.said, "I CTO");
  assert.equal(d.phrases.b2.seen, true);
  assert.equal(Object.keys(d.phrases).length, 5);
});

test("v1: duplicate partners are merged, others kept", () => {
  const d = migrate(v1());
  assert.deepEqual(Object.keys(d.people).sort(), ["p2", "p3"]);
  assert.equal(d.people.p2.meets, 2);
  assert.deepEqual(d.people.p2.memory, ["a", "b"]);
});

test("v1: stats, level and usage survive", () => {
  const d = migrate(v1());
  assert.deepEqual(d.stats, { days: ["2026-11-27", "2026-11-28"], convs: 3, recentScenes: ["会議室です。"] });
  assert.deepEqual(d.level, { n: 3, up: 1 });
  assert.deepEqual(d.usage, { haiku: { in: 1000, out: 200 } });
});

test("migrating twice changes nothing", () => {
  const once = migrate(v1());
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(once))), once);
});

test("repair drops references to missing steps and scenes", () => {
  const d = migrate(v1());
  d.course = null; delete d.scenes.c1;
  const r = repair(d);
  assert.equal(r.phrases.b1.stepId, undefined);
  assert.equal(r.phrases.b3.sceneId, undefined);
});

test("v2: the course gets a number and an empty history; a later course is numbered after its history", () => {
  const v2 = { v: 2, course: { made: 1, steps: [{ id: "s1", title: "a", goal: "b", situation: "c", passed: true, tries: 1 }] }, phrases: { p: { id: "p", en: "Hi.", ja: "", src: "course", stepId: "s1" } } };
  const d = migrate(v2);
  assert.equal(d.v, 6);
  assert.deepEqual(d.transcripts, {});
  assert.deepEqual(d.episodes, {});
  assert.deepEqual([d.talks, d.heard, d.checks, d.sounds], [{}, {}, {}, null]);
  assert.equal(d.course!.n, 1);
  assert.deepEqual(d.history, []);
  assert.equal(d.phrases.p.stepId, "s1");
  const later = repair({ v: 3, course: { made: 2, steps: [{ id: "s9" }] }, history: [{ made: 1, steps: [{ id: "s1" }] }], phrases: { p: { id: "p", en: "Hi.", src: "course", stepId: "s1" } } });
  assert.equal(later.history[0].n, 1);
  assert.equal(later.course!.n, 2);
  assert.equal(later.phrases.p.stepId, "s1");            // a sentence may still point at a step of a finished course
});

test("v5: a sentence that points at a removed story loses the pointer but stays", () => {
  const d = repair({ v: 5, episodes: {}, phrases: { p: { id: "p", en: "We got lost in Taipei.", src: "episode", episodeId: "gone", seen: true } } });
  assert.equal(d.phrases.p.episodeId, undefined);
  assert.equal(d.phrases.p.src, "episode");
});
