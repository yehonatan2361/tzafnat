import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, expect } from "../../support/fixtures.js";
import { serverOrigin, siteRoot, sitePages } from "../../support/constants.js";
import {
   gotoAndSettle,
   openAccessibilityPanel,
   openMenu,
   openStatement,
   selectors,
   trackProblems
} from "../../support/page-helpers.js";

const noProblems = { consoleErrors: [], pageErrors: [], failedLocalRequests: [], badLocalResponses: [] };

async function scrollThroughPage(page) {
   await page.evaluate(async () => {
      const step = Math.max(200, window.innerHeight / 2);
      for (let position = 0; position <= document.documentElement.scrollHeight; position += step) {
         window.scrollTo(0, position);
         await new Promise(resolve => requestAnimationFrame(resolve));
      }
      window.scrollTo(0, 0);
   });
}

test.describe("requirement 3 - clean console and network", () => {
   for (const sitePage of sitePages) {
      test(`${sitePage.file} loads and scrolls without console errors, page errors or failed local requests`, async ({ page }) => {
         const problems = trackProblems(page);

         await gotoAndSettle(page, sitePage.route);
         await scrollThroughPage(page);
         await page.waitForLoadState("networkidle");

         expect(problems).toEqual(noProblems);
      });

      test(`${sitePage.file} menu, accessibility panel and statement work without console errors`, async ({ page }) => {
         const problems = trackProblems(page);

         await gotoAndSettle(page, sitePage.route);
         await openMenu(page);
         await page.keyboard.press("Escape");
         await openAccessibilityPanel(page);
         for (const button of await page.locator("#a11y-panel [data-option]").all()) await button.click();
         await page.locator('#a11y-panel [data-step="1"]').click();
         await page.locator(selectors.resetButton).click();
         await page.locator(selectors.openStatementButton).click();
         await page.keyboard.press("Escape");
         await page.waitForLoadState("networkidle");

         expect(problems).toEqual(noProblems);
      });
   }

   test("a nested unknown address answers 404 with working assets and no errors", async ({ page }) => {
      const problems = trackProblems(page);

      const response = await page.goto("/a/b/c", { waitUntil: "load" });
      await page.waitForLoadState("networkidle");

      expect(response.status()).toBe(404);
      await expect(page.locator("body")).toHaveAttribute("data-page", "not-found");
      await expect(page.locator("h1")).toBeVisible();
      expect(await page.evaluate(() => getComputedStyle(document.querySelector("header")).position)).toBe("fixed");
      expect(problems.pageErrors).toEqual([]);
      expect(problems.failedLocalRequests).toEqual([]);
      expect(problems.badLocalResponses).toEqual([]);
      expect(problems.consoleErrors.filter(text => !text.includes("/a/b/c"))).toEqual([]);
   });

   test("the 404 page link home leads to the home page from a nested unknown address", async ({ page }) => {
      await page.goto("/a/b/c");

      await page.locator("main").getByRole("link", { name: /דף הבית|בית|חזרה/ }).first().click();

      await expect(page.locator("body")).toHaveAttribute("data-page", "home");
      expect(new URL(page.url()).pathname).toMatch(/^\/(index\.html)?$/);
   });

   test("the 404 page keeps its menu working from a nested unknown address", async ({ page }) => {
      await page.goto("/a/b/c");

      await openMenu(page);
      await page.locator(selectors.menu).getByRole("link", { name: "יצירת קשר" }).click();

      await expect(page.locator("body")).toHaveAttribute("data-page", "contact");
   });
});

test.describe("requirement 3 - index.html from file://", () => {
   const indexFileUrl = pathToFileURL(path.join(siteRoot, "index.html")).href;

   test("opens with styles and scripts working and without console errors", async ({ page }) => {
      const problems = trackProblems(page);

      await page.goto(indexFileUrl, { waitUntil: "load" });
      await page.waitForLoadState("networkidle");

      await expect(page.locator("h1")).toBeVisible();
      expect(await page.evaluate(() => getComputedStyle(document.querySelector("header")).position)).toBe("fixed");
      await openMenu(page);
      await expect(page.locator(selectors.menuToggle)).toHaveAttribute("aria-expanded", "true");
      expect(await page.evaluate(() => typeof siteConfig)).toBe("object");
      expect(problems).toEqual(noProblems);
      expect(serverOrigin).toContain("127.0.0.1");
   });

   test("opens the accessibility panel from file://", async ({ page }) => {
      await page.goto(indexFileUrl, { waitUntil: "load" });

      await openAccessibilityPanel(page);

      await expect(page.locator(selectors.accessibilityPanel)).toBeVisible();
   });
});
