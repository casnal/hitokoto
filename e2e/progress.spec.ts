import { expect, test } from "@playwright/test";
import { fakeClaude, fakeMic, hear, seed, stored, watchErrors } from "./helpers";

test.use({ serviceWorkers: "block", launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }, permissions: ["microphone"] });
test.beforeEach(async ({ page }) => { await fakeMic(page); });

const own = (id: string, en: string, ja: string) => ({ id, en, ja, src: "course", seen: true, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: 1 });

test("a spoken answer shows which words were understood, and a missed word can be retried on its own", async ({ page, context }) => {
  const errs = watchErrors(page); await fakeClaude(context);
  await seed(page, { v: 4, phrases: { a: own("a", "I live in Sapporo.", "札幌に住んでいます。") } });
  await page.goto("/#retry");
  await hear(page, "I leave in Sapporo");
  await page.getByRole("button", { name: "押して英語で話す" }).click();
  await expect(page.locator("#quiz-input")).toHaveValue("I leave in Sapporo");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByText("4 語のうち 3 語が通じました")).toBeVisible();
  await expect(page.locator(".heard .w.ng")).toHaveText("live");

  await hear(page, "leave");
  await page.locator(".drill").getByRole("button", { name: "live", exact: true }).click();
  await expect(page.getByText("「leave」と聞き取られました")).toBeVisible();
  await hear(page, "live");
  await page.locator(".drill").getByRole("button", { name: "live", exact: true }).click();
  await expect(page.locator(".drill").getByText("通じました")).toBeVisible();

  const d = await stored(page);
  expect(d.heard.map((h: any) => [h.kind, h.target, h.heard, h.hit, h.total])).toEqual([
    ["sentence", "I live in Sapporo.", "I leave in Sapporo", 3, 4], ["word", "live", "leave", 0, 1], ["word", "live", "live", 1, 1]]);
  expect(d.heard[0].misses).toEqual([{ want: "live", got: "leave" }]);

  // a typed answer says nothing about pronunciation, so it is not recorded
  await page.getByRole("button", { name: "次へ" }).click();
  await page.fill("#quiz-input", "i live in sapporo");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByText("お手本どおりに言えました。")).toBeVisible();
  await expect(page.getByText("通じたか")).toHaveCount(0);
  expect((await stored(page)).heard).toHaveLength(3);
  expect(errs).toEqual([]);
});

test("your own voice can be recorded and played back against the model", async ({ page, context }) => {
  await fakeClaude(context);
  await seed(page, { v: 4, phrases: { a: { ...own("a", "I live in Sapporo.", "札幌に住んでいます。"), seen: false } } });
  await page.goto("/#retry");
  const play = page.getByRole("button", { name: "自分の声を聞く" });
  await expect(play).toBeDisabled();
  await page.getByRole("button", { name: "自分の声を録る" }).click();
  await page.getByRole("button", { name: "止める" }).click();
  await expect(play).toBeEnabled();
});

test("the fixed-task check: six prompts, one skipped, scored and kept; the progress tab shows it", async ({ page, context }) => {
  const errs = watchErrors(page); const fake = await fakeClaude(context);
  const day = 86400000, now = Date.now();
  await seed(page, { v: 4, stats: { days: [], convs: 4, recentScenes: [] },
    talks: Object.fromEntries(Array.from({ length: 6 }, (_, i) => ["t" + i, { id: "t" + i, at: now - (6 - i) * day, kind: "free", turns: 5, words: 10 + i * 4, english: 3 + (i > 2 ? 2 : 0), mistakes: 3, hints: 2, ms: 9000 - i * 500, level: 2 }])),
    heard: { h1: { id: "h1", at: now - day, kind: "sentence", target: "I live in Sapporo.", heard: "I leave in Sapporo", total: 4, hit: 3, misses: [{ want: "live", got: "leave" }] },
      ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => ["w" + i, { id: "w" + i, at: now - day + i, kind: "word", target: "live", heard: "leave", total: 1, hit: 0, misses: [{ want: "live", got: "leave" }] }])) } });
  await page.goto("/");
  await expect(page.getByText("定点チェックの時期です")).toBeVisible();          // no check yet, after a few conversations
  await page.getByRole("link", { name: "上達タブをひらく" }).click();

  // what is already known: conversation trends and pronunciation
  await expect(page.getByText("1回の発話あたりの語数")).toBeVisible();
  await expect(page.locator(".metric", { hasText: "英語で言えた割合" })).toContainText("はじめより良い");
  await expect(page.locator(".metric", { hasText: "通じた率" })).toContainText("38%");              // 3 of 8 words
  await page.getByRole("button", { name: "通じにくい音を分析する" }).click();
  await expect(page.getByText("i と ee の長さ")).toBeVisible();
  expect(fake.bodies.at(-1).messages[0].content).toContain("live → leave");

  // take the check
  await page.getByRole("button", { name: /定点チェックをはじめる/ }).click();
  const answers = ["I'm Ken.", "I am the CTO.", "I live in Sapporo.", "I like hiking.", "Coffee please. How much?"];
  for (let i = 0; i < 6; i++) {
    await expect(page.getByRole("heading", { name: `定点チェック ${i + 1} / 6` })).toBeVisible();
    if (i < 5) { await page.fill("#check-input", answers[i]); await page.getByRole("button", { name: "次へ" }).click(); }
    else await page.getByRole("button", { name: "とばす" }).click();
  }
  await expect(page.getByRole("heading", { name: "定点チェックの結果" })).toBeVisible();
  await expect(page.locator(".cefr")).toHaveText("A1");
  await expect(page.getByText("名前と仕事を短い文で言える")).toBeVisible();
  const scoring: string = fake.bodies.at(-1).messages[0].content;
  expect(scoring).toContain("[1] Prompt: Please introduce yourself.");
  expect(scoring).toContain("Answer: I'm Ken.");
  expect(scoring).toContain("[6] Prompt: What did you do yesterday? (昨日したことを話してください。)\nAnswer: (no answer)");

  const d = await stored(page);
  expect(d.checks).toHaveLength(1);
  expect(d.checks[0]).toMatchObject({ convey: 3, grammar: 2, vocab: 2, cefr: "A1", english: 5, words: 17 });
  expect(d.checks[0].answers.map((a: any) => a.text)).toEqual([...answers, ""]);
  expect(d.checks[0].heardRate).toBeCloseTo(3 / 8);

  await page.getByRole("button", { name: "とじる" }).click();
  await expect(page.getByRole("button", { name: /もう一度受ける/ })).toBeVisible();
  await page.click("#tab-talk");
  await expect(page.getByText("定点チェックの時期です")).toHaveCount(0);        // just taken
  expect(errs).toEqual([]);
});

test("the check interval is a setting, and 'never' stops the reminder", async ({ page, context }) => {
  await fakeClaude(context);
  await seed(page, { v: 4, stats: { days: [], convs: 5, recentScenes: [] } });
  await page.goto("/");
  await expect(page.getByText("定点チェックの時期です")).toBeVisible();
  await page.click("#tab-settings");
  await expect(page.locator("#check-days")).toHaveValue("30");
  await page.selectOption("#check-days", "0");
  await page.click("#tab-talk");
  await expect(page.getByText("定点チェックの時期です")).toHaveCount(0);
});
