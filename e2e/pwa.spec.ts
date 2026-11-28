import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

test("opens offline once installed, and says that it is offline", async ({ page, context }) => {
  await seed(page);
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(page.getByRole("heading", { name: "自由に話す" })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "自由に話す" })).toBeVisible();
  await expect(page.locator("#banner")).toContainText("オフラインです");
});
