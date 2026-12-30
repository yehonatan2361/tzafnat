import { test, expect } from "../../support/phone-fixtures.js";
import { emailDestinationConfig, sitePages, stubEmailEndpointUrl } from "../../support/constants.js";
import { fieldIds, submitButton } from "../../support/contact-form-helpers.js";
import { faqItem, faqSummary, closeAllQuestions } from "../../support/faq-scroll-helpers.js";
import { cookieBanner, prepareMeasuredSite } from "../../support/measurement-helpers.js";
import { gotoAndSettle, readRect, selectors, trackProblems } from "../../support/page-helpers.js";
import { collectPostedFields, configureSite, respondServerError, respondSuccessTrue, stubEmailEndpoint } from "../../support/site-config.js";

const visitor = { name: "Dana Levi", phone: "0501234567", email: "dana.test@example.co.il", message: "Hello from a phone" };
const towardsNextPage = [{ x: 90, y: 300 }, { x: 330, y: 305 }];
const towardsPreviousPage = [{ x: 330, y: 300 }, { x: 90, y: 305 }];
const contactWindow = page => page.locator("#contact-dialog");
const pathOf = page => new URL(page.url()).pathname;

async function swipeToPage(phone, page, [from, to], route) {
   await phone.swipe(page, from, to);
   await page.waitForURL(`**${route}`);
   await page.waitForLoadState("load");
   await expect(page.locator("html")).not.toHaveAttribute("data-swipe");
}

async function expectToStayOn(page, route) {
   await page.waitForTimeout(800);
   expect(pathOf(page)).toBe(route);
}

async function expectAboveKeyboard(field) {
   await expect.poll(() => field.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return rect.top >= visualViewport.offsetTop && rect.top + 24 <= visualViewport.offsetTop + visualViewport.height;
   }), { message: "the field stays above the keyboard" }).toBe(true);
}

async function typeInField(phone, page, selector, text) {
   const field = page.locator(selector);
   await phone.tap(page, field);
   await expect(field).toBeFocused();
   await expect.poll(() => phone.isKeyboardShown()).toBe(true);
   await phone.typeOnKeyboard(text);
   await expect(field).toHaveValue(text);
   await expectAboveKeyboard(field);
   await phone.hideKeyboard();
   await expect.poll(() => phone.isKeyboardShown()).toBe(false);
}

async function fillFormByFinger(phone, page) {
   await typeInField(phone, page, fieldIds.name, visitor.name);
   await typeInField(phone, page, fieldIds.phone, visitor.phone);
   await typeInField(phone, page, fieldIds.email, visitor.email);
   await typeInField(phone, page, fieldIds.message, visitor.message);
   await phone.tap(page, page.locator(fieldIds.consent));
   await expect(page.locator(fieldIds.consent)).toBeChecked();
}

async function connectForm(context, respond) {
   await configureSite(context, { contactForm: emailDestinationConfig });
   return stubEmailEndpoint(context, stubEmailEndpointUrl, respond);
}

async function expectNoSidewaysOverflow(page, label) {
   const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
   expect(overflow, `${label} sideways overflow`).toBeLessThanOrEqual(0);
}

test("every page loads without errors and fits the phone, upright and on its side", async ({ page, phone }) => {
   const problems = trackProblems(page);
   for (const rotation of [0, 1]) {
      await phone.rotate(rotation);
      for (const sitePage of sitePages) {
         await gotoAndSettle(page, sitePage.route);
         await expect.poll(() => page.evaluate(() => innerWidth > innerHeight)).toBe(rotation === 1);
         await expectNoSidewaysOverflow(page, `${sitePage.file} rotation ${rotation}`);
         await expect(page.locator("h1").first()).toBeVisible();
      }
   }
   expect(problems.pageErrors).toEqual([]);
   expect(problems.badLocalResponses).toEqual([]);
});

test.describe("moving with a finger", () => {
   test("a sideways swipe walks through the pages and back", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      for (const route of ["/services.html", "/faq.html", "/contact.html"]) await swipeToPage(phone, page, towardsNextPage, route);
      const alongTheTitle = towardsPreviousPage.map(point => ({ ...point, y: 130 }));
      await swipeToPage(phone, page, alongTheTitle, "/faq.html");
   });

   test("scrolling up and down keeps the page", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      await phone.swipe(page, { x: 200, y: 600 }, { x: 215, y: 250 });
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
      await expectToStayOn(page, "/index.html");
   });

   test("a swipe on the testimonials moves only the testimonials", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      const track = page.locator(selectors.testimonialTrack);
      await track.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
      const box = await track.boundingBox();
      await phone.swipe(page, { x: 90, y: box.y + 60 }, { x: 330, y: box.y + 60 });
      await expect.poll(() => track.evaluate(element => element.scrollLeft)).toBeLessThan(-100);
      await expectToStayOn(page, "/index.html");
   });

   test("the menu opens with a tap and leads to a page", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      await phone.tap(page, page.locator(selectors.menuToggle));
      await expect(page.locator(selectors.menu)).toBeVisible();
      await phone.tap(page, page.locator('.site-menu a[href="faq.html"]'));
      await page.waitForURL("**/faq.html");
   });

   test("the phone link opens the dialer", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      await phone.tap(page, page.locator(`${selectors.contactBar} a[href^="tel:"]`));
      await expect.poll(() => phone.readFrontApp(), { timeout: 15000 }).toMatch(/dialer/);
      await phone.run("input keyevent KEYCODE_HOME");
   });
});

test.describe("sending an enquiry with the phone keyboard", () => {
   test("the contact page sends what was typed and thanks the visitor", async ({ page, context, phone }) => {
      const received = await connectForm(context, respondSuccessTrue);
      await gotoAndSettle(page, "/contact.html");
      await fillFormByFinger(phone, page);

      await phone.tap(page, submitButton(page));

      await expect(page.locator(selectors.thanks)).toBeVisible();
      expect(received.length).toBe(1);
      const posted = Object.fromEntries(collectPostedFields(received[0].body).map(field => [field.name, field.value]));
      expect(posted).toMatchObject(visitor);
   });

   test("every field of the contact page is above the keyboard as soon as it opens", async ({ page, phone }) => {
      await gotoAndSettle(page, "/contact.html");
      for (const selector of [fieldIds.name, fieldIds.phone, fieldIds.email, fieldIds.message]) {
         await phone.tap(page, page.locator(selector));
         await expect.poll(() => phone.isKeyboardShown()).toBe(true);
         await expectAboveKeyboard(page.locator(selector));
         await phone.hideKeyboard();
         await expect.poll(() => phone.isKeyboardShown()).toBe(false);
      }
   });

   test("a failed send keeps the typed text and offers a phone number", async ({ page, context, phone }) => {
      await connectForm(context, respondServerError);
      await gotoAndSettle(page, "/contact.html");
      await fillFormByFinger(phone, page);

      await phone.tap(page, submitButton(page));

      await expect(page.locator(selectors.formStatus)).toContainText("הפנייה לא נשלחה.");
      await expect(page.locator(`${selectors.formStatus} a[href^="tel:"]`)).toBeVisible();
      await expect(page.locator(fieldIds.name)).toHaveValue(visitor.name);
      await expect(page.locator(fieldIds.message)).toHaveValue(visitor.message);
   });

   test("an empty form is not sent and shows what is missing", async ({ page, context, phone }) => {
      const received = await connectForm(context, respondSuccessTrue);
      await gotoAndSettle(page, "/contact.html");

      await phone.tap(page, submitButton(page));

      await expect(page.locator("#full-name-error")).not.toBeEmpty();
      await expect(page.locator(fieldIds.name)).toBeFocused();
      expect(received.length).toBe(0);
   });

   test("the window on the home page sends and returns to the page", async ({ page, context, phone }) => {
      const received = await connectForm(context, respondSuccessTrue);
      await gotoAndSettle(page, "/index.html");
      await phone.tap(page, page.locator("[data-open-contact]"));
      await expect(contactWindow(page)).toBeVisible();
      await fillFormByFinger(phone, page);

      await phone.tap(page, submitButton(page));

      await expect.poll(() => received.length).toBe(1);
      await expect(contactWindow(page)).toBeHidden();
      expect(pathOf(page)).toBe("/index.html");
   });

   test("text typed in the window survives closing it and swiping", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      await phone.tap(page, page.locator("[data-open-contact]"));
      await typeInField(phone, page, fieldIds.name, visitor.name);
      await phone.tap(page, contactWindow(page).locator(".close"));
      await expect(contactWindow(page)).toBeHidden();
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));

      await phone.swipe(page, ...towardsNextPage);

      await expectToStayOn(page, "/index.html");
      await expect(page.locator(fieldIds.name)).toHaveValue(visitor.name);
   });
});

test.describe("windows, notices and accessibility", () => {
   test("the privacy policy opens over the form and closes back to it", async ({ page, phone }) => {
      await gotoAndSettle(page, "/contact.html");
      await phone.tap(page, page.locator(`${selectors.form} [data-open-privacy]`));
      const policy = page.locator("#privacy-dialog");
      await expect(policy.locator("h3").first()).toBeVisible();

      await phone.tap(page, policy.locator(".close"));

      await expect(policy).toBeHidden();
      expect(pathOf(page)).toBe("/contact.html");
   });

   test("on a first visit an opened answer ends above the cookie notice", async ({ page, phone }) => {
      await prepareMeasuredSite(page);
      await gotoAndSettle(page, "/faq.html");
      await expect(cookieBanner(page)).toBeVisible();
      await closeAllQuestions(page);
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      const summary = await faqSummary(page, 1).boundingBox();

      await phone.tapPoint(page, { x: summary.x + summary.width / 2, y: summary.y + summary.height / 2 });

      await expect(faqItem(page, 1)).toHaveAttribute("open", "");
      if (await cookieBanner(page).isVisible()) {
         await expect.poll(async () => (await readRect(faqItem(page, 1))).bottom - (await readRect(cookieBanner(page))).top).toBeLessThanOrEqual(0);
      }
      const headerBottom = (await readRect(page.locator(selectors.header).first())).bottom;
      expect((await readRect(faqSummary(page, 1))).top).toBeGreaterThanOrEqual(headerBottom - 1);
   });

   test("a tap outside the accessibility panel only closes it", async ({ page, phone }) => {
      await gotoAndSettle(page, "/services.html");
      await phone.tap(page, page.locator(selectors.accessibilityTab));
      await expect(page.locator(selectors.accessibilityPanel)).toBeVisible();
      const point = await page.evaluate(() => {
         for (let y = innerHeight - 5; y > 0; y -= 10) {
            for (let x = 10; x < innerWidth; x += 10) {
               const element = document.elementsFromPoint(x, y).find(candidate => !candidate.closest("[inert]"));
               const panel = document.querySelector("#a11y-panel").getBoundingClientRect();
               const isOverPanel = x >= panel.left && x <= panel.right && y >= panel.top && y <= panel.bottom;
               const card = [...document.querySelectorAll(".service-card")].map(candidate => candidate.getBoundingClientRect()).find(rect => x > rect.left + 8 && x < rect.right - 8 && y > rect.top + 8 && y < rect.bottom - 8);
               const isCovered = element?.closest(".contact-bar, .site-header");
               if (card && !isOverPanel && !isCovered) return { x, y };
            }
         }
         return null;
      });
      expect(point, "a card area that the panel does not cover").not.toBeNull();
      const before = await page.locator(selectors.serviceCard).evaluateAll(cards => cards.map(card => card.outerHTML));

      await phone.tapPoint(page, point);

      await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();
      await page.waitForTimeout(500);
      expect(await page.locator(selectors.serviceCard).evaluateAll(cards => cards.map(card => card.outerHTML))).toEqual(before);
   });

   test("settings chosen on another page are kept after the phone's Back button", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      await phone.tap(page, page.locator(selectors.menuToggle));
      await phone.tap(page, page.locator('.site-menu a[href="faq.html"]'));
      await page.waitForURL("**/faq.html");
      await phone.tap(page, page.locator(selectors.accessibilityTab));
      await phone.tap(page, page.locator('#a11y-panel [data-option="contrast"]'));
      await phone.tap(page, page.locator('#a11y-panel [data-step="1"]'));
      await expect(page.locator("html")).toHaveClass(/a11y-contrast/);

      await phone.pressBack();

      await page.waitForURL("**/index.html");
      await expect(page.locator("html")).toHaveClass(/a11y-contrast/);
      await expect(page.locator("html")).toHaveClass(/a11y-large/);
   });

   test("the largest text still fits the phone on every page", async ({ page, phone }) => {
      await gotoAndSettle(page, "/index.html");
      await phone.tap(page, page.locator(selectors.accessibilityTab));
      for (let step = 0; step < 3; step += 1) await phone.tap(page, page.locator('#a11y-panel [data-step="1"]'));
      await expect(page.locator("#text-size-label")).toHaveText("הכי גדול");
      for (const sitePage of sitePages) {
         await gotoAndSettle(page, sitePage.route);
         await expect(page.locator("html")).toHaveClass(/a11y-large/);
         await expectNoSidewaysOverflow(page, sitePage.file);
      }
   });
});
