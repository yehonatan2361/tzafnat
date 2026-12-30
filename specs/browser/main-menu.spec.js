import { test, expect } from "../../support/fixtures.js";
import { mainPages, sitePages } from "../../support/constants.js";
import { normalizeQuotes, openMenu, selectors } from "../../support/page-helpers.js";

const expectedMenuLabels = ["דף הבית", "שירותי הנה״ח", "שאלות ותשובות", "יצירת קשר"];

test.describe("requirement 4 - main menu", () => {
   test.beforeEach(async ({ page }) => {
      await page.goto("/index.html");
   });

   test("starts closed with the toggle reporting aria-expanded false", async ({ page }) => {
      await expect(page.locator(selectors.menu)).toBeHidden();
      await expect(page.locator(selectors.menuToggle)).toHaveAttribute("aria-expanded", "false");
   });

   test("toggle has an accessible name and controls the menu", async ({ page }) => {
      const toggle = page.locator(selectors.menuToggle);

      await expect(toggle).toHaveAttribute("aria-controls", "site-menu");
      expect(((await toggle.getAttribute("aria-label")) || (await toggle.innerText())).trim().length).toBeGreaterThan(0);
   });

   test("opens and closes by clicking the toggle", async ({ page }) => {
      const toggle = page.locator(selectors.menuToggle);

      await toggle.click();
      await expect(page.locator(selectors.menu)).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await toggle.click();

      await expect(page.locator(selectors.menu)).toBeHidden();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
   });

   test("closes when clicking outside the header", async ({ page }) => {
      await openMenu(page);

      await page.locator("main").click({ position: { x: 4, y: 200 } });

      await expect(page.locator(selectors.menu)).toBeHidden();
      await expect(page.locator(selectors.menuToggle)).toHaveAttribute("aria-expanded", "false");
   });

   test("closes with Escape and returns focus to the toggle", async ({ page }) => {
      await openMenu(page);

      await page.keyboard.press("Escape");

      await expect(page.locator(selectors.menu)).toBeHidden();
      await expect(page.locator(selectors.menuToggle)).toBeFocused();
   });

   test("opens with the keyboard", async ({ page }) => {
      await page.locator(selectors.menuToggle).focus();

      await page.keyboard.press("Enter");

      await expect(page.locator(selectors.menu)).toBeVisible();
   });

   test("lists the four pages with the mockup labels", async ({ page }) => {
      await openMenu(page);

      const items = await page.locator(`${selectors.menu} a, ${selectors.menu} button`).allInnerTexts();

      expect(items.map(item => normalizeQuotes(item.trim()))).toEqual(expectedMenuLabels.map(normalizeQuotes));
   });

   test("menu links point at the four pages", async ({ page }) => {
      const expectedPaths = {
         "דף הבית": /^\/(index\.html)?$/,
         "שירותי הנה״ח": /^\/services(\.html)?$/,
         "שאלות ותשובות": /^\/faq(\.html)?$/,
         "יצירת קשר": /^\/contact(\.html)?$/
      };

      for (const [label, expectedPath] of Object.entries(expectedPaths)) {
         const linkLocator = page.locator(selectors.menu).locator("a").filter({ hasText: label === "שירותי הנה״ח" ? /שירותי הנה.{1,2}ח/ : label });
         const href = await linkLocator.evaluate(link => link.href);
         expect(new URL(href).pathname, label).toMatch(expectedPath);
      }
   });

   test("clicking a menu link navigates to that page", async ({ page }) => {
      await openMenu(page);

      await page.locator(selectors.menu).getByRole("link", { name: "שאלות ותשובות" }).click();

      await expect(page.locator("body")).toHaveAttribute("data-page", "faq");
   });

   test("the brand link leads to the home page", async ({ page }) => {
      await page.goto("/faq.html");

      await page.locator("header a").first().click();

      await expect(page.locator("body")).toHaveAttribute("data-page", "home");
   });
});

test.describe("requirement 4 - current page marking", () => {
   for (const sitePage of mainPages) {
      test(`${sitePage.file} marks only its own menu item with aria-current`, async ({ page }) => {
         await page.goto(sitePage.route);
         await openMenu(page);

         const marked = page.locator(`${selectors.menu} [aria-current]`);

         await expect(marked).toHaveCount(1);
         expect(normalizeQuotes((await marked.innerText()).trim())).toBe(normalizeQuotes(sitePage.menuLabel));
         await expect(marked).toHaveAttribute("aria-current", "page");
      });
   }

   for (const sitePage of sitePages.filter(candidate => candidate.menuLabel === null)) {
      test(`${sitePage.file} marks no menu item as current`, async ({ page }) => {
         await page.goto(sitePage.route);
         await openMenu(page);

         await expect(page.locator(`${selectors.menu} [aria-current]`)).toHaveCount(0);
      });
   }
});
