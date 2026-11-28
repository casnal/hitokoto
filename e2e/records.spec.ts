import { expect, test } from "@playwright/test";
import { fakeClaude, fakeMic, seed, stored, watchErrors } from "./helpers";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => { await fakeMic(page); });

async function talkOnce(page: import("@playwright/test").Page) {
  await page.click("#tab-talk");
  await page.getByRole("button", { name: /^仕事/ }).click();
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(1);
  await page.fill("#talk-input", "I CTO"); await page.keyboard.press("Enter");
  await expect(page.locator(".msg.ai .en-line")).toHaveCount(2);
  await page.getByRole("button", { name: /会話を終えてふり返る/ }).click();
  await expect(page.getByText("今回の間違い 1件")).toBeVisible();
  await page.getByRole("button", { name: "もう一度会話する" }).click();
}

test("full conversation records are off by default, and kept only after turning them on", async ({ page, context }) => {
  const errs = watchErrors(page); await fakeClaude(context);
  await seed(page, { v: 6, profile: { fields: { role: "CTO" }, facts: [] } });
  await page.goto("/");
  await talkOnce(page);
  expect((await stored(page)).transcripts).toHaveLength(0);

  await page.click("#tab-settings");
  await expect(page.locator("#opt-transcripts")).not.toBeChecked();
  await page.locator("#opt-transcripts").check();
  await talkOnce(page);

  const d = await stored(page);
  expect(d.transcripts).toHaveLength(1);
  const r = d.transcripts[0];
  expect(r).toMatchObject({ kind: "free", scene: "会議室です。Alexが話しかけます。", partner: "Alex（取引先のエンジニア）", chatModel: "claude-haiku-5-5", reviewModel: "claude-opus-5-5", level: 2 });
  expect(r.build).toMatch(/^\d{8}-\d{4}$/);
  expect(r.system).toContain("You are role-playing a spoken English conversation");
  expect(r.system).toContain("- job title: CTO");
  // (the fake partner's line depends on how many turns it has answered in this test, so only the shape is checked here)
  expect(r.lines.map((l: any) => l.who)).toEqual(["ai", "me", "ai"]);
  expect(r.lines[1].text).toBe("I CTO");
  expect(r.lines[0].text).toMatch(/\?$/);
  expect(r.lines[1].ms).toBeGreaterThanOrEqual(0);
  expect(r.review.mistakes).toEqual([{ said: "I CTO", correct: "I'm the CTO.", reason: "am が必要です。", cat: "動詞の形" }]);

  // the record is part of the backup, and can be cleared
  await page.click("#tab-settings");
  await expect(page.locator(".kv", { hasText: "残っている会話" })).toContainText("1 件");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "書き出す" }).click()]);
  const backup = JSON.parse(await (await import("node:fs/promises")).readFile(await dl.path(), "utf8"));
  expect(Object.values(backup.data.transcripts)).toHaveLength(1);
  await page.getByRole("button", { name: "すべて消す" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "すべて消す" }).click();
  await expect(page.locator(".kv", { hasText: "残っている会話" })).toContainText("0 件");
  expect((await stored(page)).transcripts).toHaveLength(0);
  expect(errs).toEqual([]);
});

test("the backup can be shared as a text file, and a shared .txt backup can be read back", async ({ page, context }, info) => {
  await fakeClaude(context);
  // a share sheet that accepts files, and keeps what it was given
  await page.addInitScript(() => {
    (navigator as any).canShare = (d: any) => !!(d && d.files);
    (navigator as any).share = async (d: any) => { const f = d.files[0]; (window as any).__shared = { name: f.name, type: f.type, text: await f.text(), title: d.title }; };
  });
  await seed(page, { v: 6, profile: { fields: { role: "CTO" }, facts: [] }, stats: { days: [], convs: 4, recentScenes: [] } });
  await page.goto("/#settings");
  await page.getByRole("button", { name: /共有する/ }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__shared)).toBe(true);
  const shared = await page.evaluate(() => (window as any).__shared);
  expect(shared.name).toMatch(/^hitokoto-backup-\d{4}-\d{2}-\d{2}\.txt$/);
  expect(shared.type).toBe("text/plain");
  const json = JSON.parse(shared.text);
  expect(json).toMatchObject({ app: "hitokoto", version: 6, data: { profile: { fields: { role: "CTO" } }, stats: { convs: 4 } } });
  expect(shared.text).not.toContain("sk-test");                     // the API key is never in a backup

  const file = info.outputPath("shared.txt");
  await (await import("node:fs/promises")).writeFile(file, shared.text);
  await page.setInputFiles("#backup-file", file);
  await expect(page.getByRole("alertdialog")).toContainText("会話 4 回");
});

test("without a share sheet, only 書き出す is offered", async ({ page, context }) => {
  await fakeClaude(context);
  await page.addInitScript(() => { delete (Navigator.prototype as any).share; delete (Navigator.prototype as any).canShare; });
  await seed(page);
  await page.goto("/#settings");
  await expect(page.getByRole("button", { name: "書き出す" })).toBeVisible();
  await expect(page.getByRole("button", { name: /共有する/ })).toHaveCount(0);
});
