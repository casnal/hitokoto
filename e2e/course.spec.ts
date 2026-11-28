import { expect, test } from "@playwright/test";
import { fakeClaude, seed, stored, watchErrors } from "./helpers";

test.use({ serviceWorkers: "block" });

const phrase = (id: string, en: string, stepId: string, extra: object = {}) => ({ id, en, ja: en + "（訳）", src: "course", stepId, seen: true, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: 1, ...extra });
/** A course of two steps with the first already passed, one mastered sentence, one unfinished, one never practised. */
const almostDone = () => ({
  v: 3, profile: { fields: { role: "CTO" }, facts: [] }, level: { n: 3, up: 0 },
  course: { n: 1, made: 1, steps: [{ id: "s1", title: "自己紹介", goal: "名前を言う", situation: "x", passed: true, tries: 1 }, { id: "s2", title: "仕事の話", goal: "役職を言う", situation: "y", passed: false, tries: 0 }] },
  scenes: { c1: { id: "c1", kind: "future", text: "来月の懇親会", want: "", title: "懇親会", goal: "説明", situation: "z", ready: true, tries: 0, passed: false, at: 1 } },
  phrases: {
    a: phrase("a", "I'm Ken.", "s1", { mastered: true, ok: 2 }),
    b: phrase("b", "I'm the CTO.", "s2", { err: { said: "I CTO", reason: "am", cat: "動詞の形", count: 3, at: 5, first: 1, context: "" } }),
    c: phrase("c", "I lead the engineering team.", "s2", { seen: false }),
  },
});
const nextPlan = { course: Array.from({ length: 10 }, (_, i) => ({ title_ja: "次の題" + (i + 1), goal_ja: "次の目標" + (i + 1), situation_en: "Follow-on step " + i })),
  sentences: [{ en: "I'm the CTO.", ja: "重複", step: 1 }, ...Array.from({ length: 36 }, (_, i) => ({ en: "New sentence " + i + ".", ja: "新しい文" + i, step: 1 + Math.floor(i / 4) }))] };

test("finishing the last step offers the next course, built from how this one went", async ({ page, context }) => {
  const errs = watchErrors(page);
  const fake = await fakeClaude(context, { plan: nextPlan, review: { summary_ja: "よくできました。", good_ja: [], mistakes: [], new_facts_ja: [], recap_ja: "話しました。", partner_memory_en: [], retries: [], stories: [] } });
  await seed(page, almostDone());
  await page.goto("/");
  await expect(page.getByText("あなたのコース 1　1 / 2")).toBeVisible();
  await page.getByRole("button", { name: "このステップを話す" }).click();
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(1);
  await page.fill("#talk-input", "I am the CTO"); await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /会話を終えてふり返る/ }).click();
  await expect(page.getByText("コースのすべてのステップを終えました")).toBeVisible();
  await page.getByRole("button", { name: "もう一度会話する" }).click();

  await expect(page.getByRole("heading", { name: "コース 1 を修了しました" })).toBeVisible();
  await expect(page.getByText("3 個のうち 1 個が「言える」")).toBeVisible();
  await expect(page.getByText("まだの 2 個は、次のコースの最初のステップ")).toBeVisible();
  await page.getByRole("button", { name: "次のコースを作る" }).click();
  await expect(page.getByText("あなたのコース 2　0 / 10")).toBeVisible();

  // what the planner was told
  const i = fake.systems.findIndex((s) => s.includes("design a personal speaking course"));
  expect(fake.systems[i]).toContain("FOLLOW-ON course");
  const user: string = fake.bodies[i].messages[0].content;
  expect(user).toContain("course number 2");
  expect(user).toContain("Learner's current level: 3 of 5. Sentence length: at most 13 words");
  expect(user).toContain("- 自己紹介（名前を言う）");
  expect(user).toContain("- 動詞の形: 3");
  expect(user).toContain("- 懇親会：来月の懇親会");
  expect(user).toContain("- I lead the engineering team.");

  const d = await stored(page);
  expect(d.meta).toEqual({ v: 6 });
  expect(d.course).toMatchObject({ n: 2 });
  expect(d.history).toHaveLength(1);
  expect(d.history[0]).toMatchObject({ n: 1, steps: [{ passed: true }, { passed: true }] });
  expect(d.history[0].doneAt).toBeGreaterThan(0);
  const by = Object.fromEntries(d.phrases.map((p: any) => [p.id, p]));
  expect(by.a.stepId).toBe("s1");                                  // mastered: stays with the finished course
  expect(by.b.stepId).toBe(d.course.steps[0].id);                  // unfinished: carried to the review step
  expect(by.c.stepId).toBe(d.course.steps[0].id);
  expect(by.b.err.count).toBe(3);                                  // its history comes along
  expect(d.phrases.filter((p: any) => p.en === "I'm the CTO.")).toHaveLength(1);     // the planner's duplicate was not added
  expect(d.phrases.filter((p: any) => p.en.startsWith("New sentence"))).toHaveLength(36);

  // the finished course can still be opened, and a step talked through again
  await page.getByRole("button", { name: "ひらく" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "自己紹介" }).click();
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(1);
  expect(fake.systems.at(-1)).toContain("Scene to play (fixed, part of the learner's course):\nx");
  expect(errs).toEqual([]);
});

test("redoing the course asks first, then keeps practice on sentences that return", async ({ page, context }) => {
  await fakeClaude(context, { plan: { course: [{ title_ja: "新しい題", goal_ja: "新しい目標", situation_en: "n" }], sentences: [{ en: "I'm the CTO.", ja: "CTOです。", step: 0 }, { en: "Brand new.", ja: "新規", step: 0 }] } });
  await seed(page, almostDone());
  await page.goto("/#settings");
  const dialog = page.getByRole("alertdialog");
  await page.getByRole("button", { name: "作り直す" }).click();
  await expect(dialog).toContainText("コース 1 を作り直しますか？");
  await expect(dialog).toContainText("元には戻せません");
  expect((await stored(page)).course.steps).toHaveLength(2);        // nothing has happened yet
  await dialog.getByRole("button", { name: "やめる" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "作り直す" }).click();
  await dialog.getByRole("button", { name: "作り直す" }).click();
  await expect.poll(async () => (await stored(page)).course.steps.length).toBe(1);
  const d = await stored(page), step = d.course.steps[0].id;
  expect(d.course.n).toBe(1); expect(d.history).toHaveLength(0);
  const by = Object.fromEntries(d.phrases.map((p: any) => [p.en, p]));
  expect(by["I'm the CTO."]).toMatchObject({ id: "b", stepId: step, err: { count: 3 } });   // same wording: same record, progress kept
  expect(by["I'm Ken."].stepId).toBeUndefined();                                             // practised, not in the new course: kept without a step
  expect(by["I lead the engineering team."]).toBeUndefined();                                // never practised: gone
  expect(by["Brand new."]).toMatchObject({ stepId: step, seen: false });
});

test("deleting the course asks first and keeps what was practised", async ({ page, context }) => {
  await fakeClaude(context);
  await seed(page, almostDone());
  await page.goto("/#settings");
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("コース 1 を削除しますか？");
  await page.getByRole("alertdialog").getByRole("button", { name: "削除する" }).click();
  await expect(page.getByText("コースと自分の文")).toHaveCount(0);
  const d = await stored(page);
  expect(d.course).toBeNull();
  expect(d.phrases.map((p: any) => [p.id, p.stepId]).sort()).toEqual([["a", undefined], ["b", undefined]]);
  expect(d.scenes).toHaveLength(1);
  await page.click("#tab-talk");
  await expect(page.getByRole("button", { name: "コースを作る" })).toBeVisible();
});
