import { test, expect } from "../../support/fixtures.js";
import { sitePages } from "../../support/constants.js";
import {
   allAccessibilityOptions,
   readRect,
   selectors,
   setAccessibility
} from "../../support/page-helpers.js";
import { fillContactForm, submitContactForm } from "../../support/contact-form-helpers.js";

const servicesViewports = [
   [1366, 768],
   [1366, 650],
   [1280, 720],
   [390, 844],
   [390, 664],
   [360, 640]
];

const overflowViewports = [
   [320, 568],
   [390, 844],
   [768, 1024],
   [1440, 900]
];

const services = ["company", "licensed", "exempt"];
const tolerance = 0.75;

async function readAreaBetweenHeaderAndContactBar(page) {
   const header = await readRect(page.locator(selectors.header).first());
   const contactBar = await readRect(page.locator(selectors.contactBar));
   return { headerBottom: header.bottom, barTop: contactBar.top };
}

async function readServiceLayout(page) {
   return page.evaluate(() => {
      const cards = [...document.querySelectorAll(".service-card")].map(card => {
         const rect = card.getBoundingClientRect();
         const heading = card.querySelector("h2");
         const headingRect = heading.getBoundingClientRect();
         const hit = document.elementFromPoint(headingRect.left + headingRect.width / 2, headingRect.top + headingRect.height / 2);
         const hitCard = hit ? hit.closest(".service-card") : null;
         return {
            service: card.dataset.service,
            isSelected: card.classList.contains("is-selected"),
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            headingTop: headingRect.top,
            headingBottom: headingRect.bottom,
            headingHitService: hitCard ? hitCard.dataset.service : null
         };
      });
      return { cards, scrollY: window.scrollY, innerWidth: window.innerWidth };
   });
}

async function readHorizontalScrollState(page) {
   return page.evaluate(() => {
      const documentElement = document.documentElement;
      window.scrollTo(100000, 0);
      const farRight = window.scrollX;
      window.scrollTo(-100000, 0);
      const farLeft = window.scrollX;
      window.scrollTo(0, 0);
      const offenders = [...document.querySelectorAll("body *")]
         .filter(element => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return rect.width > 0 && style.position !== "fixed" && (rect.right > window.innerWidth + 1 || rect.left < -1);
         })
         .slice(0, 6)
         .map(element => `${element.tagName.toLowerCase()}.${element.className}`);
      return {
         scrollWidth: documentElement.scrollWidth,
         innerWidth: window.innerWidth,
         bodyScrollWidth: document.body.scrollWidth,
         canScrollHorizontally: farRight !== 0 || farLeft !== 0,
         offenders
      };
   });
}

function expectNoHorizontalOverflow(state) {
   expect(state.canScrollHorizontally, `offenders: ${state.offenders.join(", ")}`).toBe(false);
   expect(state.scrollWidth).toBeLessThanOrEqual(state.innerWidth);
   expect(state.bodyScrollWidth).toBeLessThanOrEqual(state.innerWidth);
}

test.describe("requirement 6 - services page fits between header and contact bar", () => {
   for (const [width, height] of servicesViewports) {
      test(`all three cards are fully visible at ${width}x${height} without a selection`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         await page.goto("/services.html");
         await page.evaluate(() => document.fonts.ready);

         const area = await readAreaBetweenHeaderAndContactBar(page);
         const layout = await readServiceLayout(page);

         expect(layout.scrollY).toBe(0);
         expect(layout.cards).toHaveLength(3);
         for (const card of layout.cards) {
            expect(card.top, `${card.service} top`).toBeGreaterThanOrEqual(area.headerBottom - tolerance);
            expect(card.bottom, `${card.service} bottom`).toBeLessThanOrEqual(area.barTop + tolerance);
            expect(card.left, `${card.service} left`).toBeGreaterThanOrEqual(-tolerance);
            expect(card.right, `${card.service} right`).toBeLessThanOrEqual(layout.innerWidth + tolerance);
         }
      });

      for (const selectedService of services) {
         test(`every heading stays in view with ${selectedService} selected at ${width}x${height}`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await page.goto("/services.html");
            await page.evaluate(() => document.fonts.ready);

            await page.locator(`.service-card[data-service="${selectedService}"] h2`).click();
            await page.waitForTimeout(500);
            const area = await readAreaBetweenHeaderAndContactBar(page);
            const layout = await readServiceLayout(page);

            expect(layout.cards.filter(card => card.isSelected).map(card => card.service)).toEqual([selectedService]);
            for (const card of layout.cards) {
               expect(card.headingTop, `${card.service} heading top`).toBeGreaterThanOrEqual(area.headerBottom - tolerance);
               expect(card.headingBottom, `${card.service} heading bottom`).toBeLessThanOrEqual(area.barTop + tolerance);
               expect([card.service, selectedService], `${card.service} heading is covered by ${card.headingHitService}`).toContain(card.headingHitService);
            }
         });
      }
   }
});

test.describe("requirement 6 - contact page form block", () => {
   test("name label to submit button is fully visible between header and contact bar at 390x844", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/contact.html");
      await page.evaluate(() => document.fonts.ready);

      const area = await readAreaBetweenHeaderAndContactBar(page);
      const label = await readRect(page.locator('label[for="full-name"]'));
      const submit = await readRect(page.locator(`${selectors.form} button[type="submit"]`));

      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(label.top).toBeGreaterThanOrEqual(area.headerBottom - tolerance);
      expect(submit.bottom).toBeLessThanOrEqual(area.barTop + tolerance);
   });

   test("name label to submit button block fits the area between header and contact bar at 390x664", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await page.goto("/contact.html");
      await page.evaluate(() => document.fonts.ready);

      const area = await readAreaBetweenHeaderAndContactBar(page);
      const label = await readRect(page.locator('label[for="full-name"]'));
      const submit = await readRect(page.locator(`${selectors.form} button[type="submit"]`));

      expect(submit.bottom - label.top).toBeLessThanOrEqual(area.barTop - area.headerBottom + tolerance);
   });

   test("the two promises sit on one row at 390 wide", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/contact.html");

      const tops = await page.locator(".promises li").evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().top)));
      const lineCounts = await page.locator(".promises li").evaluateAll(items => items.map(item => {
         const range = document.createRange();
         range.selectNodeContents(item);
         return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
      }));
      const promisesRect = await readRect(page.locator(".promises"));

      expect(tops).toHaveLength(2);
      expect(Math.abs(tops[0] - tops[1])).toBeLessThanOrEqual(2);
      expect(lineCounts.every(count => count === 1)).toBe(true);
      expect(promisesRect.left).toBeGreaterThanOrEqual(0);
      expect(promisesRect.right).toBeLessThanOrEqual(390);
   });

   test("the legal note sits on one row at 390 wide", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/faq.html");

      const lineCount = await page.locator(".legal-note").evaluate(note => {
         const range = document.createRange();
         range.selectNodeContents(note);
         return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
      });
      const noteRect = await readRect(page.locator(".legal-note"));

      expect(lineCount).toBe(1);
      expect(noteRect.left).toBeGreaterThanOrEqual(0);
      expect(noteRect.right).toBeLessThanOrEqual(390);
   });
});

test.describe("builder credit row", () => {
   for (const width of [320, 390, 1280]) {
      test(`is centered under the legal links on every page at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height: 800 });
         for (const sitePage of sitePages) {
            await page.goto(sitePage.route);
            await page.evaluate(() => document.fonts.ready);
            const credit = await readRect(page.locator(".studio-link"));
            const privacyLink = await readRect(page.locator(".privacy-link"));
            const bar = await readRect(page.locator(".contact-bar"));

            expect(credit.top, sitePage.file).toBeGreaterThanOrEqual(privacyLink.bottom - 1);
            expect(Math.abs((credit.left + credit.right - bar.left - bar.right) / 2), sitePage.file).toBeLessThanOrEqual(1);
         }
      });
   }
});

test.describe("requirement 6 - no horizontal overflow", () => {
   for (const [width, height] of overflowViewports) {
      test(`no page overflows horizontally at ${width}px in normal text size`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         for (const sitePage of sitePages) {
            await page.goto(sitePage.route);
            await page.evaluate(() => document.fonts.ready);
            expectNoHorizontalOverflow(await readHorizontalScrollState(page));
         }
      });

      test(`no page overflows horizontally at ${width}px in the largest text size`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         await page.goto("/index.html");
         await setAccessibility(page, { textSteps: 4 });
         for (const sitePage of sitePages) {
            await page.goto(sitePage.route);
            await page.evaluate(() => document.fonts.ready);
            expectNoHorizontalOverflow(await readHorizontalScrollState(page));
         }
      });
   }

   test("no page overflows horizontally at 390px with every accessibility option on at the largest text size", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/index.html");
      await setAccessibility(page, { textSteps: 4, options: allAccessibilityOptions });

      for (const sitePage of sitePages) {
         await page.goto(sitePage.route);
         await page.evaluate(() => document.fonts.ready);
         const state = await readHorizontalScrollState(page);
         expect(state.canScrollHorizontally, `${sitePage.file} offenders: ${state.offenders.join(", ")}`).toBe(false);
         expect(state.scrollWidth, sitePage.file).toBeLessThanOrEqual(state.innerWidth);
      }
   });

   test("the open accessibility panel does not overflow at 320px with the largest text size", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto("/index.html");
      await setAccessibility(page, { textSteps: 4 });

      await page.locator(selectors.accessibilityTab).click();

      const panelRect = await readRect(page.locator(selectors.accessibilityPanel));
      expect(panelRect.left).toBeGreaterThanOrEqual(-tolerance);
      expect(panelRect.right).toBeLessThanOrEqual(320 + tolerance);
      expectNoHorizontalOverflow(await readHorizontalScrollState(page));
   });
});

const promiseWidths = [320, 360, 390, 1280, 1440];

async function readPromisesState(page) {
   return page.evaluate(() => {
      const items = [...document.querySelectorAll(".promises li")];
      const rects = items.map(item => item.getBoundingClientRect());
      const lineCounts = items.map(item => {
         const range = document.createRange();
         range.selectNodeContents(item);
         return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
      });
      const list = document.querySelector(".promises");
      const listStyle = getComputedStyle(list);
      const form = document.getElementById("contact-form");
      const formStyle = getComputedStyle(form);
      return {
         itemCount: items.length,
         tops: rects.map(rect => Math.round(rect.top)),
         lineCounts,
         leftmost: Math.min(...rects.map(rect => rect.left)),
         rightmost: Math.max(...rects.map(rect => rect.right)),
         fontSize: parseFloat(listStyle.fontSize),
         marginLeft: parseFloat(listStyle.marginLeft),
         marginRight: parseFloat(listStyle.marginRight),
         flexDirection: listStyle.flexDirection,
         formContentWidth: form.clientWidth - parseFloat(formStyle.paddingLeft) - parseFloat(formStyle.paddingRight),
         rootFontSize: parseFloat(getComputedStyle(document.documentElement).fontSize)
      };
   });
}

async function resolveLength(page, cssValue) {
   return page.evaluate(value => {
      const probe = document.createElement("div");
      probe.style.cssText = `position:absolute;visibility:hidden;width:${value}`;
      document.body.append(probe);
      const width = probe.getBoundingClientRect().width;
      probe.remove();
      return width;
   }, cssValue);
}

test.describe("requirement 2 - the promises on the contact form", () => {
   for (const width of promiseWidths) {
      test(`both promises sit on one row, each on one line, inside the screen at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height: 844 });
         await page.goto("/contact.html");
         await page.evaluate(() => document.fonts.ready);

         const state = await readPromisesState(page);

         expect(state.itemCount).toBe(2);
         expect(Math.abs(state.tops[0] - state.tops[1])).toBeLessThanOrEqual(2);
         expect(state.lineCounts).toEqual([1, 1]);
         expect(state.leftmost).toBeGreaterThanOrEqual(0);
         expect(state.rightmost).toBeLessThanOrEqual(width);
      });
   }

   test("are larger than the old size at 390 wide", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/contact.html");

      const state = await readPromisesState(page);

      expect(state.fontSize).toBeGreaterThan(13.65);
   });

   for (const [width, isPhone] of [[320, true], [390, true], [1280, false]]) {
      test(`their size follows the width of the form at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height: 844 });
         await page.goto("/contact.html");
         await page.evaluate(() => document.fonts.ready);

         const state = await readPromisesState(page);

         const smallestSize = 0.8125 * state.rootFontSize;
         const largestSize = 2 * state.rootFontSize;
         const sizeOffset = (isPhone ? 0.11875 : 0.1875) * state.rootFontSize;
         const preferredSize = (isPhone ? 0.052 : 0.051) * state.formContentWidth - sizeOffset;
         const expectedSize = Math.min(Math.max(preferredSize, isPhone ? 0.8125 * state.rootFontSize : smallestSize), largestSize);
         expect(Math.abs(state.fontSize - expectedSize)).toBeLessThanOrEqual(0.3);
      });
   }

   for (const [width, height] of [[390, 844], [1280, 720]]) {
      test(`have no negative side margin at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         await page.goto("/contact.html");

         const state = await readPromisesState(page);

         expect(state.marginLeft).toBeGreaterThanOrEqual(0);
         expect(state.marginRight).toBeGreaterThanOrEqual(0);
      });
   }

   test("follow the enlarged-text override: a column in the medium text size", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/contact.html");
      await setAccessibility(page, { textSteps: 1 });

      const state = await readPromisesState(page);

      expect(state.flexDirection).toBe("column");
      const overrideSize = await resolveLength(page, "var(--text-md)");
      expect(Math.abs(state.fontSize - overrideSize)).toBeLessThanOrEqual(0.05);
   });

   test("stay inside the screen at 320 wide with the largest text size", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto("/contact.html");
      await setAccessibility(page, { textSteps: 4 });

      const state = await readPromisesState(page);

      expect(state.leftmost).toBeGreaterThanOrEqual(0);
      expect(state.rightmost).toBeLessThanOrEqual(320);
   });
});

test.describe("requirement 2 - the send button on the contact form", () => {
   for (const [width, height] of [[360, 640], [375, 667], [390, 664]]) {
      test(`is fully above the contact bar at ${width}x${height} without scrolling, with phone on its own row under the name`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         await page.goto("/contact.html");
         await page.evaluate(() => document.fonts.ready);
         const submit = page.locator(`${selectors.form} button[type="submit"]`);

         await expect.poll(async () => (await readRect(submit)).bottom - (await readAreaBetweenHeaderAndContactBar(page)).barTop).toBeLessThanOrEqual(0);
         const name = await readRect(page.locator("#full-name"));
         const phone = await readRect(page.locator("#phone"));
         expect(phone.top).toBeGreaterThanOrEqual(name.bottom);
         expect(Math.abs(phone.width - name.width)).toBeLessThanOrEqual(1);
         expect(Math.abs(phone.right - name.right)).toBeLessThanOrEqual(1);
      });
   }

   test("is fully above the contact bar at 390x844 without scrolling", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/contact.html");
      await page.evaluate(() => document.fonts.ready);

      const area = await readAreaBetweenHeaderAndContactBar(page);
      const submit = await readRect(page.locator(`${selectors.form} button[type="submit"]`));
      const feeNote = await readRect(page.locator("p.fee-note"));

      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(submit.top).toBeGreaterThanOrEqual(area.headerBottom);
      expect(submit.bottom).toBeLessThanOrEqual(area.barTop + tolerance);
      expect(feeNote.bottom).toBeLessThanOrEqual(submit.top);
   });

   for (const [width, height] of [[1280, 720], [801, 720], [800, 720], [390, 844], [320, 568]]) {
      test(`sits one form row gap below the fee note at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         await page.goto("/contact.html");
         await page.evaluate(() => document.fonts.ready);

         const feeNote = await readRect(page.locator("p.fee-note"));
         const submit = await readRect(page.locator(`${selectors.form} button[type="submit"]`));

         const expectedGap = await page.locator(selectors.form).evaluate(element => parseFloat(getComputedStyle(element).rowGap));
         expect(Math.abs(submit.top - feeNote.bottom - expectedGap)).toBeLessThanOrEqual(1);
      });
   }
});

test.describe("requirement 2 - the not-sent notice on the contact form", () => {
   test("never breaks the phone number across two lines at any phone width", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/contact.html");
      await fillContactForm(page);
      await submitContactForm(page);
      await expect(page.locator(selectors.formStatus).locator("bdi")).toHaveText("050-8858483");

      const brokenWidths = [];
      for (let width = 320; width <= 420; width += 4) {
         await page.setViewportSize({ width, height: 844 });
         const lineCount = await page.locator(`${selectors.formStatus} bdi`).evaluate(phone => {
            const range = document.createRange();
            range.selectNodeContents(phone);
            return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
         });
         if (lineCount !== 1) brokenWidths.push(width);
      }

      expect(brokenWidths).toEqual([]);
   });

   test("does not overflow the page horizontally at 320 wide with the notice shown", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto("/contact.html");
      await fillContactForm(page);
      await submitContactForm(page);
      await expect(page.locator(selectors.formStatus)).toBeVisible();

      expectNoHorizontalOverflow(await readHorizontalScrollState(page));
   });

   test("does not overflow the page horizontally at 320 wide with every error shown", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto("/contact.html");
      await submitContactForm(page);
      await expect(page.locator("#consent-error")).not.toHaveText("");

      expectNoHorizontalOverflow(await readHorizontalScrollState(page));
   });

   test("does not overflow the page horizontally at 320 wide on the untouched form", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto("/contact.html");
      await page.evaluate(() => document.fonts.ready);

      expectNoHorizontalOverflow(await readHorizontalScrollState(page));
   });
});

async function readLineCounts(locator) {
   return locator.evaluateAll(elements => elements.map(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
   }));
}

const phoneTextSizes = [
   { name: "the normal text size", textSteps: 0 },
   { name: "the largest text size", textSteps: 4 }
];

test.describe("requirement 2 - phone numbers stay on one line at 320 wide", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
   });

   for (const { name, textSteps } of phoneTextSizes) {
      test(`the phone number in the contact card in ${name}`, async ({ page }) => {
         await page.goto("/contact.html");
         await page.evaluate(() => document.fonts.ready);
         await setAccessibility(page, { textSteps });

         const lineCounts = await readLineCounts(page.locator('.details a[href^="tel:"] bdi'));

         expect(lineCounts).toEqual([1]);
      });

      test(`the phone number in the form status message in ${name}`, async ({ page }) => {
         await page.goto("/contact.html");
         await setAccessibility(page, { textSteps });
         await fillContactForm(page);
         await submitContactForm(page);
         await expect(page.locator(selectors.formStatus).locator("bdi")).toHaveText("050-8858483");

         const lineCounts = await readLineCounts(page.locator(`${selectors.formStatus} bdi`));

         expect(lineCounts).toEqual([1]);
      });

      test(`the phone numbers in the privacy page text in ${name}`, async ({ page }) => {
         await page.goto("/privacy.html");
         await page.evaluate(() => document.fonts.ready);
         await setAccessibility(page, { textSteps });

         const lineCounts = await readLineCounts(page.locator(".prose bdi"));

         expect(lineCounts.length).toBeGreaterThan(0);
         expect(lineCounts.every(count => count === 1)).toBe(true);
      });

      test(`the phone numbers in the privacy window text in ${name}`, async ({ page }) => {
         await page.goto("/index.html");
         await setAccessibility(page, { textSteps });
         await page.locator(".site-footer .privacy-link").click();
         await expect(page.locator("#privacy-dialog .statement-body h3").first()).toBeVisible();

         const lineCounts = await readLineCounts(page.locator("#privacy-dialog .statement-body bdi"));

         expect(lineCounts.length).toBeGreaterThan(0);
         expect(lineCounts.every(count => count === 1)).toBe(true);
      });
   }
});
