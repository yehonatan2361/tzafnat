import { readRect, selectors } from "./page-helpers.js";

export const faqSummary = (page, index) => page.locator(".faq summary").nth(index);
export const faqItem = (page, index) => page.locator(".faq details").nth(index);

export async function clickSummary(page, index) {
   const rect = await readRect(faqSummary(page, index));
   await page.mouse.click(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

export async function closeAllQuestions(page) {
   await page.evaluate(() => document.querySelectorAll(".faq details").forEach(details => { details.open = false; }));
}

export async function readScrollY(page) {
   return page.evaluate(() => Math.round(window.scrollY));
}

export async function scrollInstantlyTo(page, top) {
   await page.evaluate(position => window.scrollTo({ top: position, behavior: "instant" }), top);
}

export async function placeSummaryBottomAboveBar(page, index, gapAboveBar = 4) {
   await page.evaluate(({ questionIndex, gap }) => {
      const summary = document.querySelectorAll(".faq summary")[questionIndex];
      const barTop = document.querySelector(".contact-bar").getBoundingClientRect().top;
      window.scrollBy({ top: summary.getBoundingClientRect().bottom - (barTop - gap), behavior: "instant" });
   }, { questionIndex: index, gap: gapAboveBar });
}

export async function placeSummaryTopAt(page, index, viewportTop) {
   await page.evaluate(({ questionIndex, top }) => {
      const summary = document.querySelectorAll(".faq summary")[questionIndex];
      window.scrollBy({ top: summary.getBoundingClientRect().top - top, behavior: "instant" });
   }, { questionIndex: index, top: viewportTop });
}

export async function waitForScrollToSettle(page) {
   await page.evaluate(() => new Promise(resolve => {
      let lastPosition = window.scrollY;
      let quietFrames = 0;
      const startedAt = performance.now();
      const check = () => {
         quietFrames = window.scrollY === lastPosition ? quietFrames + 1 : 0;
         lastPosition = window.scrollY;
         if (quietFrames >= 24 || performance.now() - startedAt > 4000) resolve();
         else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
   }));
}

export async function startRecordingScrollFrames(page) {
   await page.evaluate(() => {
      window.__scrollFrames = [];
      window.__isRecordingScroll = true;
      const record = () => {
         window.__scrollFrames.push(window.scrollY);
         if (window.__isRecordingScroll) requestAnimationFrame(record);
      };
      requestAnimationFrame(record);
   });
}

export async function stopRecordingScrollFrames(page) {
   return page.evaluate(() => {
      window.__isRecordingScroll = false;
      const frames = window.__scrollFrames;
      return frames.filter((position, index) => index === 0 || position !== frames[index - 1]);
   });
}

export async function readQuestionGeometry(page, index) {
   const item = await readRect(faqItem(page, index));
   const summary = await readRect(faqSummary(page, index));
   const header = await readRect(page.locator(selectors.header).first());
   const bar = await readRect(page.locator(selectors.contactBar));
   return {
      itemTop: item.top,
      itemBottom: item.bottom,
      itemHeight: item.height,
      summaryTop: summary.top,
      headerBottom: header.bottom,
      barTop: bar.top
   };
}
