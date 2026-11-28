import { expect, test } from "@playwright/test";
import { fakeClaude, fakeMic, seed, stored, V1, watchErrors } from "./helpers";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => { await fakeMic(page); });

test("first run: set the key, fill the profile, make the course", async ({ page, context }) => {
  const errs = watchErrors(page); await fakeClaude(context);
  await page.goto("/");
  await page.getByRole("link", { name: "設定をひらく" }).click();
  await page.fill("#key-input", "sk-ant-test");
  await page.getByRole("button", { name: "保存して接続テスト" }).click();
  await expect(page.getByText("つながりました")).toBeVisible();
  await page.click("#tab-talk");
  await page.fill("#pf-role", "CTO"); await page.fill("#pf-from", "東京");
  await page.getByRole("button", { name: "保存する" }).click();
  await page.getByRole("button", { name: "コースを作る" }).click();
  await expect(page.getByText("あなたのコース 1　0 / 10")).toBeVisible();
  const d = await stored(page);
  expect(d.profile.fields).toEqual({ role: "CTO", from: "東京" });
  expect(d.course.steps).toHaveLength(10);
  expect(d.phrases.filter((p: any) => p.src === "course" && p.stepId === d.course.steps[0].id)).toHaveLength(4);
  expect(errs).toEqual([]);
});

test("a course step: speak by microphone, review, and the results are recorded once", async ({ page, context }) => {
  const errs = watchErrors(page); const fake = await fakeClaude(context);
  await seed(page, { v: 2, profile: { fields: { role: "CTO" }, facts: [] } });
  await page.goto("/");
  await page.getByRole("button", { name: "コースを作る" }).click();
  await page.getByRole("button", { name: "このステップを話す" }).click();
  await expect(page.getByText("Hi! What do you do?")).toBeVisible();
  await page.getByRole("button", { name: "押して英語で話す" }).click();
  await expect(page.locator("#talk-input")).toHaveValue("I CTO");
  await page.getByRole("button", { name: "送る" }).click();
  await expect(page.getByText("Nice. Where are you from?")).toBeVisible();
  await page.getByRole("button", { name: /会話を終えてふり返る/ }).click();
  await expect(page.getByText("今回の間違い 1件")).toBeVisible();
  await expect(page.getByText("を達成しました")).toBeVisible();
  await page.getByRole("button", { name: "追加", exact: true }).click();

  // the partner was told which sentences to draw out, at the current level
  expect(fake.systems[1]).toContain('"I am the CTO number 0."');
  expect(fake.systems[1]).toContain("difficulty level 2 of 5");
  // thinking blocks go back unchanged on the next turn
  const second = fake.bodies.find((b) => b.messages.length === 3);
  expect(second.messages[1].content[0]).toEqual({ type: "thinking", thinking: "", signature: "sig" });

  const d = await stored(page);
  expect(d.course.steps[0]).toMatchObject({ passed: true, tries: 1, partner: { name: "Alex" } });
  expect(d.people).toHaveLength(0);                              // a course partner is not someone to "meet again"
  const mistake = d.phrases.filter((p: any) => p.err);
  expect(mistake).toHaveLength(1);
  expect(mistake[0]).toMatchObject({ en: "I'm the CTO.", src: "mistake", err: { count: 1, cat: "動詞の形" } });
  expect(d.phrases.find((p: any) => p.en === "I am the CTO number 0.")).toMatchObject({ seen: true, ok: 1 });
  expect(d.profile.facts.map((f: any) => [f.text, f.src])).toEqual([["長野で登山をした", "talk"]]);
  expect(d.stats.convs).toBe(1);
  // the conversation is logged for the progress charts: one learner turn of two English words, one mistake, no hints
  expect(d.talks).toHaveLength(1);
  expect(d.talks[0]).toMatchObject({ kind: "step", turns: 1, words: 2, english: 1, mistakes: 1, hints: 0, level: 2 });
  expect(d.talks[0].ms).toBeGreaterThan(0);
  expect(errs).toEqual([]);
});

test("a free conversation adds a partner who can be met again", async ({ page, context }) => {
  const fake = await fakeClaude(context);
  await seed(page, { v: 2, profile: { fields: { role: "CTO" }, facts: [] } });
  await page.goto("/");
  await page.getByRole("button", { name: /^仕事/ }).click();
  await expect(page.getByText("Hi! What do you do?")).toBeVisible();
  await page.fill("#talk-input", "I am CTO"); await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /会話を終えてふり返る/ }).click();
  await page.getByRole("button", { name: "もう一度会話する" }).click();
  await page.getByRole("button", { name: "Alex とまた話す" }).click();
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(1);        // the reply itself, not the "thinking" bubble
  expect(fake.systems.at(-1)).toContain("You are Alex (取引先のエンジニア)");
  expect(fake.systems.at(-1)).toContain("- The learner is a CTO.");
  expect((await stored(page)).people).toHaveLength(1);
});

test("a registered scene is prepared, rehearsed and keeps its sentences", async ({ page, context }) => {
  const errs = watchErrors(page); await fakeClaude(context);
  await seed(page, { v: 2, profile: { fields: { role: "CTO" }, facts: [] } });
  await page.goto("/");
  await page.getByRole("button", { name: "＋ 場面を登録する" }).click();
  await page.selectOption("#sc-kind", "past");
  await page.fill("#sc-text", "懇親会で自社のことを聞かれて答えられなかった");
  await page.getByRole("button", { name: "登録して準備する" }).click();
  await expect(page.getByText("We build software for logistics companies.")).toBeVisible();
  await page.getByRole("button", { name: "この場面を話す" }).click();
  await page.fill("#talk-input", "We build software"); await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /会話を終えてふり返る/ }).click();
  await expect(page.getByText("の目標を達成しました")).toBeVisible();
  let d = await stored(page);
  expect(d.scenes[0]).toMatchObject({ title: "懇親会の立ち話", kind: "past", ready: true, tries: 1, passed: true });
  expect(d.phrases.filter((p: any) => p.sceneId === d.scenes[0].id)).toHaveLength(2);

  // removing the scene keeps the sentence that was practised and drops the untouched one
  await page.getByRole("button", { name: "もう一度会話する" }).click();
  const card = page.locator(".card.person", { hasText: "懇親会の立ち話" });
  await card.getByRole("button", { name: "消す" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("練習済みの文は「自分の文」に残ります");
  await page.getByRole("alertdialog").getByRole("button", { name: "削除する" }).click();
  await expect(card).toHaveCount(0);
  d = await stored(page);
  expect(d.scenes).toHaveLength(0);
  expect(d.phrases.filter((p: any) => p.src === "scene").map((p: any) => [p.en, p.sceneId])).toEqual([["We build software for logistics companies.", undefined]]);
  expect(errs).toEqual([]);
});

test("correcting a prepared sentence rewrites it and remembers why", async ({ page, context }) => {
  await fakeClaude(context, { plan: { course: [{ title_ja: "自己紹介", goal_ja: "出身を言う", situation_en: "x" }], sentences: [{ en: "I'm from Yokohama, Japan.", ja: "横浜出身です。", step: 0 }] } });
  await seed(page, { v: 2, profile: { fields: { from: "横浜" }, facts: [] } });
  await page.goto("/");
  await page.getByRole("button", { name: "コースを作る" }).click();
  await page.getByRole("button", { name: "直す" }).click();
  await page.fill("#fix-note", "横浜は3歳までなので東京と言う");
  await page.getByRole("dialog").getByRole("button", { name: "この文を直す" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("I'm from Tokyo, Japan.")).toBeVisible();
  const d = await stored(page);
  expect(d.phrases.map((p: any) => p.en)).toEqual(["I'm from Tokyo, Japan."]);
  expect(d.profile.facts.map((f: any) => [f.text, f.src])).toEqual([["出身は東京と言う", "fix"]]);
});

test("practising own sentences: copy first, then recall; two in a row masters it", async ({ page, context }) => {
  await fakeClaude(context);
  await seed(page, { v: 2, phrases: { a: { id: "a", en: "I live in Sapporo.", ja: "札幌に住んでいます。", src: "course", seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: 1 } } });
  await page.goto("/#retry");
  await expect(page.getByText("まず聞いて、まねして言ってみよう")).toBeVisible();
  await page.getByRole("button", { name: /3回まねして言えた/ }).click();
  for (const label of ["言えました！", "もう自分の言葉です！"]) {
    await page.fill("#quiz-input", "i live in sapporo");
    await page.getByRole("button", { name: "答え合わせ" }).click();
    await expect(page.getByText(label)).toBeVisible();
    if (label === "言えました！") await page.getByRole("button", { name: "次へ" }).click();
  }
  expect((await stored(page)).phrases[0]).toMatchObject({ seen: true, ok: 2, mastered: true });
});

test("data from the old version is carried over, and a backup can be restored", async ({ page, context }, info) => {
  const errs = watchErrors(page); await fakeClaude(context);
  await seed(page, V1);
  await page.goto("/");
  await expect(page.getByText("あなたのコース 1　1 / 2")).toBeVisible();
  await expect(page.locator("#st-done-lbl")).toHaveText("克服 / 2");
  await expect(page.locator("#retry-pip")).toHaveText("2");
  await expect(page.getByRole("button", { name: "Mia とまた話す" })).toHaveCount(1);     // duplicates merged
  let d = await stored(page);
  expect(d.meta).toEqual({ v: 6 });
  expect(d.phrases.map((p: any) => [p.id, p.src, p.stepId || p.sceneId || "-", p.err ? p.err.count : 0]).sort()).toEqual(
    [["b1", "course", "sA", 0], ["b2", "course", "sB", 1], ["b3", "scene", "c1", 0], ["m1", "mistake", "-", 2]]);
  expect(d.profile).toMatchObject({ fields: { from: "横浜", role: "CTO" }, facts: [{ text: "長野で登山をした", src: "talk" }] });
  expect(d.level).toEqual({ n: 3, up: 1 });
  const kept = await page.evaluate(() => ({ v1: !!localStorage.getItem("hitokoto-data-v1"), moved: !!localStorage.getItem("hitokoto-data-moved-to-idb"), live: localStorage.getItem("hitokoto-data") }));
  expect(kept).toEqual({ v1: true, moved: true, live: null });

  await page.click("#tab-notes");
  await expect(page.locator(".entry")).toHaveCount(2);
  await page.reload();                                           // a second start reads IndexedDB, not localStorage
  await expect(page.locator(".entry")).toHaveCount(2);

  // save → wipe → restore → undo the restore
  await page.click("#tab-settings");
  const card = page.locator("#data-card");
  await expect(card).toContainText("まだ一度も保存していません");
  await expect(card.locator(".kv", { hasText: "文の数" })).toContainText("4 件");
  await expect(card.getByRole("button", { name: "読み込む前の状態に戻す" })).toHaveCount(0);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "端末に保存" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^hitokoto-backup-\d{8}-\d{4}\.json$/);
  await expect(card).not.toContainText("まだ一度も保存していません");
  await expect(card.locator(".kv", { hasText: "最後に保存した日時" })).not.toContainText("まだありません");
  const file = info.outputPath("backup.json"); await dl.saveAs(file);
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("hitokoto"); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.reload();
  await page.click("#tab-settings");
  await page.setInputFiles("#backup-file", file);
  await expect(page.getByRole("alertdialog")).toContainText("文 4 件・会話 3 回");
  await page.getByRole("alertdialog").getByRole("button", { name: "いまのデータと置きかえる" }).click();
  await expect(page.getByText("置きかえました")).toBeVisible();
  d = await stored(page);
  expect(d.phrases).toHaveLength(4); expect(d.course.steps).toHaveLength(2); expect(d.stats.convs).toBe(3);
  await page.getByRole("button", { name: "読み込む前の状態に戻す" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "読み込む前に戻す" }).click();
  await expect(page.getByText("読み込む前の状態に戻しました")).toBeVisible();
  d = await stored(page);
  expect(d.phrases).toHaveLength(0); expect(d.stats.convs).toBe(0);  // the wiped state it replaced
  await expect(page.getByRole("button", { name: "読み込む前の状態に戻す" })).toHaveCount(0);   // one step only
  expect(errs).toEqual([]);
});

test("hints open in a drawer, and the profile is edited in a sheet", async ({ page, context }) => {
  const errs = watchErrors(page); await fakeClaude(context);
  await seed(page, { v: 3, profile: { fields: { role: "CTO" }, facts: [] }, course: { n: 1, made: 1, steps: [{ id: "s1", title: "自己紹介", goal: "名前", situation: "x", passed: true, tries: 1 }, { id: "s2", title: "仕事", goal: "役職", situation: "y", passed: false, tries: 0 }] } });
  await page.goto("/");
  await expect(page.getByRole("progressbar", { name: "コースの進み具合" })).toHaveAttribute("aria-valuenow", "1");

  await page.getByRole("button", { name: "見る・変える" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("あなたのこと");
  await sheet.locator("#pf-hobby").fill("登山");
  await sheet.getByRole("button", { name: "保存する" }).click();
  await expect(sheet).toHaveCount(0);
  expect((await stored(page)).profile.fields).toEqual({ role: "CTO", hobby: "登山" });

  await page.getByRole("button", { name: "すべてのステップ" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "自己紹介" }).click();
  await expect(page.getByRole("heading", { name: "自己紹介" })).toBeVisible();
  await page.getByRole("button", { name: "このステップを話す" }).click();
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(1);
  await page.getByRole("button", { name: /ヒントを見る/ }).click();
  await expect(page.getByRole("dialog")).toContainText("I'm the CTO.");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.fill("#talk-input", "I'm the CTO"); await page.keyboard.press("Enter");
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(2);
  expect(errs).toEqual([]);
});

test("the theme can be set to dark or light regardless of the device, and is remembered", async ({ page }) => {
  await seed(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/#settings");
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await bg()).toBe("rgb(238, 242, 246)");
  await page.getByRole("button", { name: "ダーク" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await bg()).toBe("rgb(14, 20, 32)");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "ダーク" })).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByRole("button", { name: "ライト" }).click();
  expect(await bg()).toBe("rgb(238, 242, 246)");
  await page.getByRole("button", { name: "端末と同じ" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  expect(await bg()).toBe("rgb(14, 20, 32)");
});
