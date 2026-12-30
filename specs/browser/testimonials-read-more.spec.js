import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "../../support/fixtures.js";
import { installPausedClock, selectors } from "../../support/page-helpers.js";

const card = (page, index) => page.locator(".testimonial-track .testimonial").nth(index);
const toggles = page => page.locator(".testimonial-toggle:visible");
const readHeight = locator => locator.evaluate(element => element.offsetHeight);
const lastSentence = "אני ממליץ עליה מכל הלב ובטוח בהצלחתה בדרכה העצמאית החדשה.";

async function isLastSentenceVisible(page) {
   return card(page, 0).evaluate((element, sentence) => {
      const paragraph = [...element.querySelectorAll("p")].find(item => item.textContent === sentence);
      return paragraph.getBoundingClientRect().bottom <= element.querySelector(".testimonial-text").getBoundingClientRect().bottom + 12;
   }, lastSentence);
}

for (const viewport of [{ width: 1280, height: 720 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
   test.describe(`read more at ${viewport.width}px`, () => {
      test.beforeEach(async ({ page }) => {
         await page.setViewportSize(viewport);
         await page.goto("/index.html");
         await page.evaluate(() => document.fonts.ready);
      });

      test("cut texts, and only they, have a button", async ({ page }) => {
         const states = await page.locator(".testimonial").evaluateAll(cards => cards.map(item => {
            const text = item.querySelector(".testimonial-text");
            return { isCut: text.scrollHeight > text.clientHeight + 1, hasButton: !item.querySelector("button").hidden };
         }));

         expect(states[0]).toEqual({ isCut: true, hasButton: true });
         expect(states.every(state => state.isCut === state.hasButton)).toBe(true);
         if (viewport.width >= 390 && viewport.width !== 768) expect(states.filter(state => state.hasButton)).toHaveLength(1);
      });

      test("opens in place and closes again", async ({ page }) => {
         const button = card(page, 0).locator("button");
         const closedHeight = await readHeight(card(page, 0));
         const neighborHeight = await readHeight(card(page, 1));
         expect(await isLastSentenceVisible(page)).toBe(false);

         await button.click();

         await expect(button).toHaveText("סגירה");
         await expect(button).toHaveAttribute("aria-expanded", "true");
         expect(await isLastSentenceVisible(page)).toBe(true);
         expect(await readHeight(card(page, 0))).toBeGreaterThan(closedHeight + 100);
         expect(await readHeight(card(page, 1))).toBe(neighborHeight);

         await button.click();

         await expect(button).toHaveText("קראו עוד");
         expect(await readHeight(card(page, 0))).toBe(closedHeight);
         await expect(card(page, 0)).toBeInViewport();
      });

      test("does not widen the page", async ({ page }) => {
         await toggles(page).first().click();
         expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      });
   });
}

test("works with the keyboard", async ({ page }) => {
   await page.goto("/index.html");
   await page.locator(selectors.testimonialTrack).focus();
   await page.keyboard.press("Tab");
   const button = card(page, 0).locator("button");
   await expect(button).toBeFocused();
   await page.keyboard.press("Enter");
   await expect(button).toHaveAttribute("aria-expanded", "true");
   await expect(button).toBeFocused();
});

test("does not advance by itself while a testimonial is open", async ({ page }) => {
   await page.setViewportSize({ width: 1280, height: 720 });
   await installPausedClock(page);
   await page.goto("/index.html");
   await toggles(page).first().click();
   await page.evaluate(() => document.activeElement.blur());
   await page.mouse.move(2, 2);
   await page.clock.runFor(20000);
   await page.waitForTimeout(1000);
   expect(await page.locator(selectors.testimonialTrack).evaluate(element => Math.abs(element.scrollLeft))).toBeLessThan(5);
});

test("keeps an open testimonial open when the window size and text size change", async ({ page }) => {
   await page.goto("/index.html");
   await toggles(page).first().click();
   await page.setViewportSize({ width: 390, height: 844 });
   await page.waitForTimeout(500);
   await expect(card(page, 0)).toHaveClass(/is-expanded/);
   await page.evaluate(() => document.documentElement.classList.add("a11y-large"));
   await page.waitForTimeout(500);
   await expect(card(page, 0)).toHaveClass(/is-expanded/);
});

test("has no automatic accessibility violations open, closed and in high contrast", async ({ page }) => {
   await page.goto("/index.html");
   const scan = async () => (await new AxeBuilder({ page }).include(".testimonials").analyze()).violations.map(item => item.id);
   expect(await scan()).toEqual([]);
   await toggles(page).first().click();
   expect(await scan()).toEqual([]);
   await page.evaluate(() => document.documentElement.classList.add("a11y-contrast"));
   expect(await scan()).toEqual([]);
});

test.describe("without JavaScript", () => {
   test.use({ javaScriptEnabled: false });

   test("shows the whole text and no button", async ({ page }) => {
      await page.goto("/index.html");
      await expect(page.locator(".testimonial-toggle")).toHaveCount(0);
      await expect(page.getByText(lastSentence)).toBeVisible();
   });
});
