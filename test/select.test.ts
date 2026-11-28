import { describe, expect, test } from "vitest";
import { checkDue, countWords, heardRate, isEnglish, matchWords, nextLevel } from "../src/select";

describe("matchWords: was each word heard as intended?", () => {
  test("a sentence heard exactly", () => {
    const m = matchWords("I live in Sapporo.", "i live in sapporo");
    expect([m.hit, m.total, m.misses]).toEqual([4, 4, []]);
    expect(m.words.map((w) => w.w)).toEqual(["I", "live", "in", "Sapporo."]);       // shown as written
  });
  test("one misheard word does not mark the rest wrong, and is paired with what was heard", () => {
    const m = matchWords("I live in Sapporo.", "I leave in Sapporo");
    expect(m.words.map((w) => w.ok)).toEqual([true, false, true, true]);
    expect(m.misses).toEqual([{ want: "live", got: "leave" }]);
  });
  test("a dropped word and an extra word", () => {
    expect(matchWords("Can I pay by card?", "can I pay card").misses).toEqual([{ want: "by", got: "" }]);
    const extra = matchWords("I want a hot coffee.", "I want a very hot coffee");
    expect([extra.hit, extra.total, extra.misses]).toEqual([5, 5, []]);
  });
  test("two words heard as others are paired in order", () => {
    expect(matchWords("I read rice books", "I lead lice books").misses).toEqual([{ want: "read", got: "lead" }, { want: "rice", got: "lice" }]);
  });
  test("apostrophes and case do not matter; nothing heard means nothing understood", () => {
    expect(matchWords("I'm the CTO.", "i’m the cto").hit).toBe(3);
    expect(matchWords("Hello there", "")).toMatchObject({ hit: 0, total: 2 });
  });
});

test("heardRate is the share of words understood, or null without records", () => {
  expect(heardRate([])).toBeNull();
  expect(heardRate([{ total: 4, hit: 3 }, { total: 1, hit: 0 }] as never)).toBe(0.6);
});
test("Japanese text is not counted as English words", () => {
  expect([isEnglish("I am CTO"), isEnglish("カードで払えますか"), countWords("I am the CTO"), countWords("はい")]).toEqual([true, false, 4, 0]);
});
test("the check is offered after three conversations, then at the chosen interval, and never when switched off", () => {
  const day = 86400000, now = 100 * day;
  expect(checkDue(null, 2, 30, now)).toBe(false);
  expect(checkDue(null, 3, 30, now)).toBe(true);
  expect(checkDue(now - 29 * day, 9, 30, now)).toBe(false);
  expect(checkDue(now - 30 * day, 9, 30, now)).toBe(true);
  expect(checkDue(now - 400 * day, 9, 0, now)).toBe(false);
});
test("level: one hard conversation lowers it, two easy ones in a row raise it", () => {
  expect(nextLevel({ n: 3, up: 0 }, 6, 5, 0, 0)).toMatchObject({ to: 2 });
  const once = nextLevel({ n: 3, up: 0 }, 6, 1, 0, 0);
  expect(once).toMatchObject({ to: 3, almost: true });
  expect(nextLevel(once.level, 6, 0, 0, 0)).toMatchObject({ to: 4 });
  expect(nextLevel({ n: 3, up: 1 }, 2, 0, 0, 0)).toMatchObject({ to: 3 });          // too short to judge
});
