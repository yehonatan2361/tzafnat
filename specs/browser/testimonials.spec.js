import { test, expect } from "../../support/fixtures.js";
import { installPausedClock, setAccessibility, selectors, waitForSidewaysScrollToRest } from "../../support/page-helpers.js";
import { approvedThirdTestimonial } from "../../support/spec-data.js";

const track = page => page.locator(selectors.testimonialTrack);
const phoneSize = { width: 390, height: 844 };
const testimonialAuthors = ["כהן גקי", "יחיאל אזולאי", approvedThirdTestimonial.author];

async function readScrollMagnitude(page) {
   return track(page).evaluate(element => Math.abs(element.scrollLeft));
}

async function startWithFakeClock(page, { reducedMotion = false } = {}) {
   if (reducedMotion) await page.emulateMedia({ reducedMotion: "reduce" });
   await installPausedClock(page);
   await page.goto("/index.html");
   await page.evaluate(() => document.fonts.ready);
}

async function runClockAndSettle(page, milliseconds) {
   await page.clock.runFor(milliseconds);
   await page.waitForTimeout(1200);
}

async function dragTrack(page, deltaX) {
   const rect = await track(page).evaluate(element => {
      const box = element.getBoundingClientRect();
      return { left: box.left, top: box.top, width: box.width, height: box.height };
   });
   const startX = rect.left + rect.width / 2;
   const startY = rect.top + Math.min(rect.height / 2, 60);
   await page.mouse.move(startX, startY);
   await page.mouse.down();
   await page.mouse.move(startX + deltaX / 2, startY, { steps: 6 });
   await page.mouse.move(startX + deltaX, startY, { steps: 6 });
   await page.mouse.up();
}

test.describe("requirement 9 - structure", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
   });

   test("has exactly three real testimonials", async ({ page }) => {
      await expect(page.locator(".testimonial-track .testimonial")).toHaveCount(3);
      const texts = await page.locator(".testimonial-track .testimonial").allInnerTexts();
      expect(texts.every(text => text.trim().length > 40)).toBe(true);
   });

   test("has no empty placeholder card", async ({ page }) => {
      await expect(track(page)).toBeVisible();
      await expect(page.locator(".testimonial.is-empty")).toHaveCount(0);
   });

   test("hides no testimonial from assistive technology", async ({ page }) => {
      const hiddenFlags = await page.locator(".testimonial-track .testimonial").evaluateAll(items => items.map(item => item.getAttribute("aria-hidden")));

      expect(hiddenFlags).toEqual([null, null, null]);
   });

   test("has no carousel buttons and no paging dots", async ({ page }) => {
      const section = page.locator("section").filter({ has: track(page) });

      await expect(section.locator("button:not(.testimonial-toggle)")).toHaveCount(0);
      await expect(section.locator("[class*='dot']")).toHaveCount(0);
   });

   test("is a keyboard focusable named group", async ({ page }) => {
      await expect(track(page)).toHaveAttribute("tabindex", "0");
      await expect(page.getByRole("group", { name: /המלצות/ })).toBeVisible();
   });

   test("is scrollable sideways on a phone", async ({ page }) => {
      await page.setViewportSize(phoneSize);

      await expect.poll(() => track(page).evaluate(element => element.scrollWidth > element.clientWidth + 10)).toBe(true);
   });
});

test.describe("requirement 9 - all testimonials side by side on a wide screen", () => {
   for (const width of [1280, 801]) {
      test(`shows all three cards fully with nothing to scroll at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height: 720 });
         await page.goto("/index.html");
         await page.evaluate(() => document.fonts.ready);
         await track(page).scrollIntoViewIfNeeded();

         const layout = await track(page).evaluate(element => {
            const trackRect = element.getBoundingClientRect();
            const rects = [...element.querySelectorAll(".testimonial")].map(card => card.getBoundingClientRect());
            return {
               hiddenWidth: element.scrollWidth - element.clientWidth,
               areInsideTrack: rects.map(rect => rect.left >= trackRect.left - 1 && rect.right <= trackRect.right + 1),
               areInsideScreen: rects.map(rect => rect.width > 0 && rect.left >= 0 && rect.right <= document.documentElement.clientWidth)
            };
         });

         expect(layout.hiddenWidth).toBeLessThanOrEqual(1);
         expect(layout.areInsideTrack).toEqual([true, true, true]);
         expect(layout.areInsideScreen).toEqual([true, true, true]);
      });
   }
});

test.describe("requirement 1 - the third testimonial", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
   });

   const third = page => page.locator(".testimonial-track .testimonial").nth(2);

   test("is a block quote exposed to assistive technology", async ({ page }) => {
      const details = await third(page).evaluate(element => ({ tag: element.tagName.toLowerCase(), classes: [...element.classList], ariaHidden: element.getAttribute("aria-hidden") }));

      expect(details.tag).toBe("blockquote");
      expect(details.classes).toContain("testimonial");
      expect(details.ariaHidden).toBeNull();
   });

   test("holds the four approved paragraphs", async ({ page }) => {
      await expect(third(page).locator("p")).toHaveText(approvedThirdTestimonial.paragraphs);
   });

   test("names Firas Lehwani in its footer", async ({ page }) => {
      await expect(third(page).locator("footer")).toHaveText(approvedThirdTestimonial.author);
   });

   test("has no other text than the paragraphs and the footer", async ({ page }) => {
      const text = (await third(page).innerText()).replace(/\s+/g, " ").trim();

      expect(text).toBe([...approvedThirdTestimonial.paragraphs, approvedThirdTestimonial.author].join(" "));
   });

   test("comes last, after the two earlier testimonials", async ({ page }) => {
      const order = await page.locator(".testimonial-track .testimonial").evaluateAll(items => items.map(item => item.querySelector("footer").firstChild.textContent.trim()));

      expect(order).toEqual(testimonialAuthors);
   });
});

test.describe("requirement 9 - automatic advance", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize(phoneSize);
   });

   test("moves on its own after a while", async ({ page }) => {
      await startWithFakeClock(page);
      const before = await readScrollMagnitude(page);

      await runClockAndSettle(page, 10000);

      expect(await readScrollMagnitude(page)).toBeGreaterThan(before + 20);
   });

   test("pauses while the pointer hovers over it", async ({ page }) => {
      await startWithFakeClock(page);
      await track(page).scrollIntoViewIfNeeded();
      await track(page).hover();
      const before = await readScrollMagnitude(page);

      await runClockAndSettle(page, 30000);

      expect(await readScrollMagnitude(page)).toBe(before);
   });

   test("pauses while it has keyboard focus", async ({ page }) => {
      await startWithFakeClock(page);
      await track(page).focus();
      const before = await readScrollMagnitude(page);

      await runClockAndSettle(page, 30000);

      expect(await readScrollMagnitude(page)).toBe(before);
   });

   test("resumes after the pointer leaves", async ({ page }) => {
      await startWithFakeClock(page);
      await track(page).scrollIntoViewIfNeeded();
      await track(page).hover();
      await runClockAndSettle(page, 12000);
      const whileHovered = await readScrollMagnitude(page);

      await page.mouse.move(2, 2);
      await runClockAndSettle(page, 12000);

      expect(await readScrollMagnitude(page)).toBeGreaterThan(whileHovered + 20);
   });

   test("does not move when the system prefers reduced motion", async ({ page }) => {
      await startWithFakeClock(page, { reducedMotion: true });
      const before = await readScrollMagnitude(page);

      await runClockAndSettle(page, 40000);

      expect(await readScrollMagnitude(page)).toBe(before);
   });

   test("does not move when the stop-animations option is on", async ({ page }) => {
      await page.goto("/index.html");
      await setAccessibility(page, { options: ["motion"] });
      await installPausedClock(page);
      await page.reload();
      await page.evaluate(() => document.fonts.ready);
      const before = await readScrollMagnitude(page);

      await runClockAndSettle(page, 40000);

      expect(await readScrollMagnitude(page)).toBe(before);
   });
});

async function isTrackKeyboardFocused(page) {
   return track(page).evaluate(element => document.activeElement === element && element.matches(":focus-visible"));
}

async function dispatchTouch(page, eventName) {
   await track(page).evaluate((element, name) => element.dispatchEvent(new Event(name, { bubbles: true })), eventName);
}

test.describe("requirement 9 - automatic advance pause sources", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize(phoneSize);
      await startWithFakeClock(page);
      await track(page).scrollIntoViewIfNeeded();
   });

   test("stays paused when the pointer leaves while the track still has keyboard focus", async ({ page }) => {
      await track(page).focus();
      await track(page).hover();

      await page.mouse.move(2, 2);

      expect(await isTrackKeyboardFocused(page)).toBe(true);
      const before = await readScrollMagnitude(page);
      await runClockAndSettle(page, 30000);
      expect(await readScrollMagnitude(page)).toBe(before);
   });

   test("stays paused when keyboard focus leaves while the pointer still hovers the track", async ({ page }) => {
      await track(page).hover();
      await track(page).focus();
      expect(await isTrackKeyboardFocused(page)).toBe(true);

      await track(page).evaluate(element => element.blur());

      await expect(track(page)).not.toBeFocused();
      const before = await readScrollMagnitude(page);
      await runClockAndSettle(page, 30000);
      expect(await readScrollMagnitude(page)).toBe(before);
   });

   test("resumes after a mouse click on the track once the pointer leaves", async ({ page }) => {
      await track(page).click();
      await expect(track(page)).toBeFocused();
      expect(await isTrackKeyboardFocused(page)).toBe(false);
      await runClockAndSettle(page, 12000);
      const whileClicked = await readScrollMagnitude(page);

      await page.mouse.move(2, 2);
      await runClockAndSettle(page, 12000);

      expect(await readScrollMagnitude(page)).toBeGreaterThan(whileClicked + 20);
   });

   test("moves again after a touch that starts and is then cancelled", async ({ page }) => {
      const beforeTouch = await readScrollMagnitude(page);
      await dispatchTouch(page, "touchstart");
      await runClockAndSettle(page, 12000);
      const whileTouched = await readScrollMagnitude(page);
      expect(whileTouched).toBe(beforeTouch);

      await dispatchTouch(page, "touchcancel");
      await runClockAndSettle(page, 12000);

      expect(await readScrollMagnitude(page)).toBeGreaterThan(whileTouched + 20);
   });

   test("moves again after a touch that starts and then ends", async ({ page }) => {
      const beforeTouch = await readScrollMagnitude(page);
      await dispatchTouch(page, "touchstart");
      await runClockAndSettle(page, 12000);
      const whileTouched = await readScrollMagnitude(page);
      expect(whileTouched).toBe(beforeTouch);

      await dispatchTouch(page, "touchend");
      await runClockAndSettle(page, 12000);

      expect(await readScrollMagnitude(page)).toBeGreaterThan(whileTouched + 20);
   });

   test("stays paused while a touch has started and has not ended", async ({ page }) => {
      await dispatchTouch(page, "touchstart");
      const before = await readScrollMagnitude(page);

      await runClockAndSettle(page, 30000);

      expect(await readScrollMagnitude(page)).toBe(before);
   });
});

test.describe("requirement 9 - manual movement", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize(phoneSize);
      await page.goto("/index.html");
      await track(page).scrollIntoViewIfNeeded();
   });

   test("ArrowLeft moves to the next testimonial in right-to-left order", async ({ page }) => {
      await track(page).focus();
      const before = await readScrollMagnitude(page);

      await page.keyboard.press("ArrowLeft");

      await expect.poll(() => readScrollMagnitude(page)).toBeGreaterThan(before + 20);
   });

   test("ArrowRight moves back to the previous testimonial", async ({ page }) => {
      await track(page).focus();
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => readScrollMagnitude(page)).toBeGreaterThan(20);
      await waitForSidewaysScrollToRest(track(page));
      const afterNext = await readScrollMagnitude(page);

      await page.keyboard.press("ArrowRight");

      await expect.poll(() => readScrollMagnitude(page)).toBeLessThan(afterNext - 20);
   });

   test("dragging with the mouse to the right reveals the next testimonials", async ({ page }) => {
      const before = await readScrollMagnitude(page);

      await dragTrack(page, 150);

      await expect.poll(() => readScrollMagnitude(page)).toBeGreaterThan(before + 100);
   });

   test("dragging with the mouse to the left returns to the previous testimonials", async ({ page }) => {
      await dragTrack(page, 150);
      await expect.poll(() => readScrollMagnitude(page)).toBeGreaterThan(100);
      await waitForSidewaysScrollToRest(track(page));
      const afterFirstDrag = await readScrollMagnitude(page);

      await dragTrack(page, -150);

      await expect.poll(() => readScrollMagnitude(page)).toBeLessThan(afterFirstDrag - 80);
   });

   test("Alt+ArrowLeft is left to the browser and does not move the track", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.evaluate(() => {
         window.__altArrowPreventions = [];
         addEventListener("keydown", event => {
            if (event.key !== "ArrowLeft") return;
            window.__altArrowPreventions.push(event.defaultPrevented);
            event.preventDefault();
         });
      });
      await track(page).focus();
      await waitForSidewaysScrollToRest(track(page));
      const before = await readScrollMagnitude(page);

      await page.keyboard.press("Alt+ArrowLeft");
      await page.waitForTimeout(600);
      await waitForSidewaysScrollToRest(track(page));

      expect(await page.evaluate(() => window.__altArrowPreventions)).toEqual([false]);
      expect(await readScrollMagnitude(page)).toBe(before);
   });

   test("dragging does not follow a link or select text", async ({ page }) => {
      await dragTrack(page, 150);

      const selectedText = await page.evaluate(() => String(window.getSelection()).trim());
      expect(selectedText).toBe("");
      expect(new URL(page.url()).pathname).toMatch(/^\/index\.html$|^\/$/);
   });
});
