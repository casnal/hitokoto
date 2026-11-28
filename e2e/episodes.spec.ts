import { expect, test } from "@playwright/test";
import { fakeClaude, fakeMic, hear, seed, stored, watchErrors } from "./helpers";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => { await fakeMic(page); });

test("a story written in Japanese becomes an English story with tags, and its sentences join the learner's own", async ({ page, context }) => {
  const errs = watchErrors(page); const fake = await fakeClaude(context);
  await seed(page, { v: 5, profile: { fields: { role: "CTO" }, facts: [] }, level: { n: 3, up: 0 } });
  await page.goto("/");
  await page.getByRole("button", { name: "＋ 話を登録する" }).click();
  await page.getByRole("dialog").locator("#ep-text").fill("先月、家族で台北に行った。夜市で迷子になったけど、屋台のおばさんが道を教えてくれた。");
  await page.getByRole("dialog").getByRole("button", { name: "登録して準備する" }).click();
  const card = page.locator(".card.person", { hasText: "台北の夜市" });
  await expect(card).toContainText("I got lost at a night market in Taipei.");
  await expect(card.locator(".tag")).toHaveText(["旅行", "雑談"]);
  await expect(card).toContainText("先月家族で台北に行った");                      // a fact to add to the profile
  await card.getByRole("button", { name: "追加" }).click();

  const i = fake.systems.findIndex((s) => s.includes("Turn it into a short story"));
  expect(fake.systems[i]).toContain("speaking level is 3 of 5");
  expect(fake.systems[i]).toContain("at most 13 words per sentence");
  expect(fake.bodies[i].messages[0].content).toContain("夜市で迷子になった");

  const d = await stored(page);
  expect(d.meta).toEqual({ v: 6 });
  expect(d.episodes[0]).toMatchObject({ title: "台北の夜市", ready: true, level: 3, tags: ["旅行", "雑談"], keywords: ["Taipei", "family", "night market", "lost", "kind woman"] });
  const sents = d.phrases.filter((p: any) => p.episodeId === d.episodes[0].id);
  expect(sents.map((p: any) => [p.src, p.en])).toEqual([["episode", "Last month I went to Taipei with my family."], ["episode", "We got lost at a night market."], ["episode", "A kind woman showed us the way."]]);
  expect(d.profile.facts.map((f: any) => f.text)).toEqual(["先月家族で台北に行った"]);

  // the sentences can be practised in 言い直し, labelled with the story
  await page.click("#tab-retry");
  await page.getByRole("button", { name: /自分の文/ }).click();
  await expect(page.locator(".entry-top .tag").first()).toHaveText("ネタ：台北の夜市");
  expect(errs).toEqual([]);
});

const ready = () => ({ v: 5, profile: { fields: { role: "CTO" }, facts: [] },
  episodes: { e1: { id: "e1", text: "台北", title: "台北の夜市", tags: ["旅行", "雑談"], ready: true, level: 2, oneLine: { en: "I got lost at a night market in Taipei.", ja: "台北の夜市で迷子に。" },
    keywords: ["Taipei", "lost"], questions: [{ q: "Was the food good?", qJa: "食べ物は？", a: "Yes.", aJa: "はい。" }], retells: 0, told: 0, at: 1 },
    e2: { id: "e2", text: "会議", title: "初めての英語会議", tags: ["仕事"], ready: true, level: 2, oneLine: { en: "My first meeting in English was hard.", ja: "初めての英語会議は大変だった。" }, keywords: [], questions: [], retells: 0, told: 0, at: 2 } },
  phrases: { s1: { id: "s1", en: "Last month I went to Taipei.", ja: "先月台北に行きました。", src: "episode", episodeId: "e1", seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: 1 },
    s2: { id: "s2", en: "We got lost.", ja: "迷子になりました。", src: "episode", episodeId: "e1", seen: true, ok: 1, mastered: false, quizAt: 0, tryAt: 0, at: 2 } } });

test("practising a story: listen, then retell from keywords and from nothing", async ({ page, context }) => {
  const errs = watchErrors(page); const fake = await fakeClaude(context);
  await seed(page, ready());
  await page.goto("/");
  await page.locator(".card.person", { hasText: "台北の夜市" }).getByRole("button", { name: "練習する" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel).toContainText("Last month I went to Taipei.");
  await expect(panel).toContainText("Was the food good?");
  await panel.getByRole("button", { name: "次へ：キーワードで話す" }).click();
  await expect(panel.locator(".tag")).toHaveText(["Taipei", "lost"]);
  await hear(page, "I went to Taipei and got lost");
  await panel.getByRole("button", { name: "押して英語で話す" }).click();
  await expect(panel.locator("#story-input")).toHaveValue("I went to Taipei and got lost");
  await panel.getByRole("button", { name: "伝わったかたしかめる" }).click();
  await expect(panel).toContainText("話が伝わりました");
  await expect(panel).toContainText("親切な女性");
  const body = fake.bodies.at(-1).messages[0].content;
  expect(body).toContain("Last month I went to Taipei. We got lost.");
  expect(body).toContain("I went to Taipei and got lost");
  await panel.getByRole("button", { name: "次へ：何も見ずに話す" }).click();
  await expect(panel.locator(".tag")).toHaveCount(0);
  await panel.locator("#story-input").fill("I got lost in Taipei");
  await panel.getByRole("button", { name: "伝わったかたしかめる" }).click();
  await expect(panel).toContainText("話が伝わりました");
  await panel.getByRole("button", { name: "とじる" }).click();
  await expect(page.locator(".card.person", { hasText: "台北の夜市" })).toContainText("練習 2回");
  expect(errs).toEqual([]);
});

test("a free conversation invites a story that suits it, and the review records that it was told", async ({ page, context }) => {
  const errs = watchErrors(page);
  const fake = await fakeClaude(context, { review: { summary_ja: "よし", good_ja: [], mistakes: [], new_facts_ja: [], recap_ja: "", partner_memory_en: [], retries: [], stories: [{ index: 0, status: "told" }] } });
  await seed(page, ready());
  await page.goto("/");
  await page.getByRole("button", { name: /^海外旅行/ }).click();
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(1);
  const rules = fake.systems.at(-1)!;
  expect(rules).toContain("- 台北の夜市: I got lost at a night market in Taipei.");
  expect(rules).not.toContain("初めての英語会議");                                       // tagged for work, not travel
  await page.fill("#talk-input", "I got lost in Taipei"); await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /会話を終えてふり返る/ }).click();
  await expect(page.getByText("話のネタ「台北の夜市」を話せました。")).toBeVisible();
  expect(fake.bodies.at(-1).messages[0].content).toContain("[0] 台北の夜市: I got lost at a night market in Taipei.");
  const d = await stored(page);
  expect(d.episodes.find((e: any) => e.id === "e1")).toMatchObject({ told: 1 });
  expect(d.episodes.find((e: any) => e.id === "e1").toldAt).toBeGreaterThan(0);
  expect(errs).toEqual([]);
});

test("deleting a story keeps the sentences already practised", async ({ page, context }) => {
  await fakeClaude(context);
  await seed(page, ready());
  await page.goto("/");
  const card = page.locator(".card.person", { hasText: "台北の夜市" });
  await card.getByRole("button", { name: "消す" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "削除する" }).click();
  await expect(card).toHaveCount(0);
  const d = await stored(page);
  expect(d.episodes.map((e: any) => e.id)).toEqual(["e2"]);
  expect(d.phrases.map((p: any) => [p.id, p.src, p.episodeId])).toEqual([["s2", "episode", undefined]]);
});
