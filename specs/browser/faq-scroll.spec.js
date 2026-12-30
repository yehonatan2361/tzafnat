import { test, expect } from "../../support/fixtures.js";
import { readRect, selectors, setAccessibility } from "../../support/page-helpers.js";
import { cookieBanner, prepareMeasuredSite } from "../../support/measurement-helpers.js";
import {
   clickSummary,
   closeAllQuestions,
   faqItem,
   faqSummary,
   placeSummaryBottomAboveBar,
   placeSummaryTopAt,
   readQuestionGeometry,
   readScrollY,
   scrollInstantlyTo,
   startRecordingScrollFrames,
   stopRecordingScrollFrames,
   waitForScrollToSettle
} from "../../support/faq-scroll-helpers.js";

const minimumClearance = 11;
const lastQuestionIndex = 5;

async function openFaqOnPhone(page, { width = 390, height = 664, reducedMotion = "no-preference" } = {}) {
   await page.emulateMedia({ reducedMotion });
   await page.setViewportSize({ width, height });
   await page.goto("/faq.html");
   await page.evaluate(() => document.fonts.ready);
   await closeAllQuestions(page);
}

async function fitViewportToQuestion(page, index, width = 390) {
   const neededHeight = await page.evaluate(questionIndex => {
      const summary = document.querySelectorAll(".faq summary")[questionIndex];
      const bar = document.querySelector(".contact-bar");
      return Math.ceil(summary.getBoundingClientRect().bottom + window.scrollY + bar.getBoundingClientRect().height + 4);
   }, index);
   await page.setViewportSize({ width, height: Math.max(neededHeight, 360) });
   await scrollInstantlyTo(page, 0);
}

async function openQuestionNearBar(page, index) {
   await placeSummaryBottomAboveBar(page, index);
   await clickSummary(page, index);
   await waitForScrollToSettle(page);
}

test.describe("requirement 5 - an opened answer does not stay behind the contact bar", () => {
   test.beforeEach(async ({ page }) => {
      await openFaqOnPhone(page);
   });

   for (const index of [1, 2, 3, 4, 5]) {
      test(`opening question ${index + 1} next to the bar ends with its answer above the bar and its question below the header`, async ({ page }) => {
         await fitViewportToQuestion(page, index);
         await openQuestionNearBar(page, index);

         await expect(faqItem(page, index)).toHaveAttribute("open", "");
         const geometry = await readQuestionGeometry(page, index);
         expect(geometry.barTop - geometry.itemBottom).toBeGreaterThanOrEqual(minimumClearance);
         expect(geometry.itemTop).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
      });
   }

   test("opening the last question ends with its answer above the bar", async ({ page }) => {
      await openQuestionNearBar(page, lastQuestionIndex);

      const geometry = await readQuestionGeometry(page, lastQuestionIndex);
      expect(geometry.itemBottom).toBeLessThanOrEqual(geometry.barTop - minimumClearance);
   });

   test("scrolls the page down to reveal the answer", async ({ page }) => {
      await placeSummaryBottomAboveBar(page, lastQuestionIndex);
      const before = await readScrollY(page);

      await clickSummary(page, lastQuestionIndex);
      await waitForScrollToSettle(page);

      expect(await readScrollY(page)).toBeGreaterThan(before);
   });

   test("does not scroll when the opened answer is already fully visible", async ({ page }) => {
      await placeSummaryTopAt(page, 2, 150);
      const before = await readScrollY(page);

      await clickSummary(page, 2);
      await waitForScrollToSettle(page);

      await expect(faqItem(page, 2)).toHaveAttribute("open", "");
      const geometry = await readQuestionGeometry(page, 2);
      expect(geometry.barTop - geometry.itemBottom).toBeGreaterThanOrEqual(minimumClearance);
      expect(await readScrollY(page)).toBe(before);
   });

   test("does not scroll when a question is closed, even if its answer ends behind the bar", async ({ page }) => {
      await openQuestionNearBar(page, lastQuestionIndex);
      const opened = await readQuestionGeometry(page, lastQuestionIndex);
      const targetOverlap = 20;
      await page.evaluate(distance => window.scrollBy({ top: distance, behavior: "instant" }), -(targetOverlap - (opened.itemBottom - opened.barTop)));
      const positioned = await readQuestionGeometry(page, lastQuestionIndex);
      expect(positioned.itemBottom).toBeGreaterThan(positioned.barTop);
      const before = await readScrollY(page);

      await clickSummary(page, lastQuestionIndex);
      await waitForScrollToSettle(page);

      await expect(faqItem(page, lastQuestionIndex)).not.toHaveAttribute("open", "");
      const maximumScroll = await page.evaluate(() => Math.round(document.documentElement.scrollHeight - window.innerHeight));
      expect(before).toBeLessThanOrEqual(maximumScroll);
      expect(await readScrollY(page)).toBe(before);
   });
});

test.describe("requirement 5 - on a smaller phone", () => {
   test("opening the last question at 360x640 ends with its answer above the bar", async ({ page }) => {
      await openFaqOnPhone(page, { width: 360, height: 640 });

      await openQuestionNearBar(page, lastQuestionIndex);

      const geometry = await readQuestionGeometry(page, lastQuestionIndex);
      expect(geometry.barTop - geometry.itemBottom).toBeGreaterThanOrEqual(minimumClearance);
      expect(geometry.itemTop).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
   });
});

test.describe("requirement 5 - how the page moves", () => {
   async function scrollWhileOpeningLastQuestion(page) {
      await placeSummaryBottomAboveBar(page, lastQuestionIndex);
      const before = await readScrollY(page);
      await startRecordingScrollFrames(page);

      await clickSummary(page, lastQuestionIndex);
      await waitForScrollToSettle(page);

      const frames = await stopRecordingScrollFrames(page);
      return { before, after: await readScrollY(page), frames };
   }

   test("is instant when the system asks for reduced motion", async ({ page }) => {
      await openFaqOnPhone(page, { reducedMotion: "reduce" });

      const result = await scrollWhileOpeningLastQuestion(page);

      expect(result.after).toBeGreaterThan(result.before);
      expect(result.frames.length).toBeLessThanOrEqual(2);
   });

   test("is instant when the stop-animations option is on", async ({ page }) => {
      await openFaqOnPhone(page);
      await setAccessibility(page, { options: ["motion"] });
      await closeAllQuestions(page);

      const result = await scrollWhileOpeningLastQuestion(page);

      expect(result.after).toBeGreaterThan(result.before);
      expect(result.frames.length).toBeLessThanOrEqual(2);
   });

   test("is smooth otherwise", async ({ page }) => {
      await openFaqOnPhone(page, { reducedMotion: "no-preference" });

      const result = await scrollWhileOpeningLastQuestion(page);

      expect(result.after).toBeGreaterThan(result.before);
      expect(result.frames.length).toBeGreaterThanOrEqual(3);
   });
});

test.describe("requirement 5 - an answer taller than the screen", () => {
   test("scrolls only up to the top of its question, which stays below the header", async ({ page }) => {
      await openFaqOnPhone(page, { width: 320, height: 640 });
      const tallIndex = 4;
      await page.evaluate(index => { document.querySelectorAll(".faq details")[index].open = true; }, tallIndex);
      const measured = await readQuestionGeometry(page, tallIndex);
      await closeAllQuestions(page);
      const barHeight = 640 - measured.barTop;
      const smallHeight = Math.round(measured.headerBottom + barHeight + measured.itemHeight * 0.6);
      await page.setViewportSize({ width: 320, height: smallHeight });

      await openQuestionNearBar(page, tallIndex);

      const geometry = await readQuestionGeometry(page, tallIndex);
      expect(geometry.itemHeight).toBeGreaterThan(geometry.barTop - geometry.headerBottom);
      expect(geometry.itemTop).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
      expect(geometry.itemTop).toBeLessThanOrEqual(geometry.headerBottom + 30);
   });
});

test.describe("requirement 5 - a question opened and closed again in the same task", () => {
   test("does not scroll the page", async ({ page }) => {
      const questionIndex = lastQuestionIndex;
      await openFaqOnPhone(page);
      await placeSummaryBottomAboveBar(page, questionIndex);
      const positioned = await readQuestionGeometry(page, questionIndex);
      expect(positioned.itemBottom).toBeGreaterThan(positioned.barTop - minimumClearance);
      const before = await readScrollY(page);

      await page.evaluate(index => {
         const summary = document.querySelectorAll(".faq summary")[index];
         summary.click();
         summary.click();
      }, questionIndex);
      await waitForScrollToSettle(page);

      await expect(faqItem(page, questionIndex)).not.toHaveAttribute("open", "");
      expect(await readScrollY(page)).toBe(before);
   });
});

test.describe("requirement 5 - a first visit with the cookie notice", () => {
   test("opening the second question ends with its answer above the notice and its question below the header", async ({ page }) => {
      await prepareMeasuredSite(page);
      await page.setViewportSize({ width: 390, height: 700 });
      await page.goto("/faq.html");
      await page.evaluate(() => document.fonts.ready);
      await expect(cookieBanner(page)).toBeVisible();

      await faqSummary(page, 1).click();

      await expect(faqItem(page, 1)).toHaveAttribute("open", "");
      await expect(cookieBanner(page)).toBeVisible();
      await expect.poll(async () => (await readRect(faqItem(page, 1))).bottom - (await readRect(cookieBanner(page))).top).toBeLessThanOrEqual(0);
      const headerBottom = (await readRect(page.locator(selectors.header).first())).bottom;
      expect((await readRect(faqSummary(page, 1))).top).toBeGreaterThanOrEqual(headerBottom - 1);
   });
});
