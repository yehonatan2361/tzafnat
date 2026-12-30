import { test, expect } from "../../support/fixtures.js";
import { emailDestinationConfig, stubEmailEndpointUrl } from "../../support/constants.js";
import { entriesToObjects, readDataLayerEntries } from "../../support/data-layer.js";
import { installPausedClock, openMenu, selectors, waitForSidewaysScrollToRest } from "../../support/page-helpers.js";
import { respondNetworkFailure, respondOk, respondServerError, respondSuccessFalse, stubEmailEndpoint } from "../../support/site-config.js";
import { fillContactForm, submitContactForm } from "../../support/contact-form-helpers.js";
import {
   acceptCookies,
   eventCount,
   eventsSince,
   latestPageName,
   normalizeWhitespace,
   prepareMeasuredSite,
   readEvents,
   refuseCookies,
   settleEvents
} from "../../support/measurement-helpers.js";

const track = page => page.locator(selectors.testimonialTrack);
const phoneSize = { width: 390, height: 844 };

async function startAccepted(page, network, route = "/index.html", options = {}) {
   await prepareMeasuredSite(page, options);
   await page.goto(route);
   await acceptCookies(page, network);
   await settleEvents(page);
}

async function gotoAndWaitForPageView(page, route) {
   const mark = await eventCount(page);
   await page.goto(route);
   await expect.poll(async () => (await eventsSince(page, mark, "page_view")).length).toBeGreaterThan(0);
   await settleEvents(page);
}

async function dragTrack(page, deltaX) {
   const rect = await track(page).evaluate(element => element.getBoundingClientRect().toJSON());
   const startX = rect.left + rect.width / 2;
   const startY = rect.top + Math.min(rect.height / 2, 60);
   await page.mouse.move(startX, startY);
   await page.mouse.down();
   await page.mouse.move(startX + deltaX / 2, startY, { steps: 6 });
   await page.mouse.move(startX + deltaX, startY, { steps: 6 });
   await page.mouse.up();
}

test.describe("requirement 10 - page_view", () => {
   test("carries page_name and traffic_source", async ({ page, network }) => {
      await startAccepted(page, network);

      const [pageView] = (await readEvents(page)).filter(event => event.name === "page_view");

      expect(typeof pageView.params.page_name).toBe("string");
      expect(pageView.params.page_name.length).toBeGreaterThan(0);
      expect(typeof pageView.params.traffic_source).toBe("string");
      expect(pageView.params.traffic_source.length).toBeGreaterThan(0);
   });

   test("uses a different page_name on each page", async ({ page, network }) => {
      await startAccepted(page, network);
      const names = [await latestPageName(page)];

      for (const route of ["/services.html", "/contact.html", "/faq.html", "/privacy.html"]) {
         await gotoAndWaitForPageView(page, route);
         names.push(await latestPageName(page));
      }

      expect(new Set(names).size).toBe(5);
   });

   test("reports the utm source as the traffic source", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html?utm_source=facebook&utm_campaign=december");

      await acceptCookies(page, network);

      const [pageView] = (await readEvents(page)).filter(event => event.name === "page_view");
      expect(pageView.params.traffic_source.toLowerCase()).toContain("facebook");
   });

   test("reports the referring site as the traffic source", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html", { referer: "https://www.google.com/" });

      await acceptCookies(page, network);

      const [pageView] = (await readEvents(page)).filter(event => event.name === "page_view");
      expect(pageView.params.traffic_source.toLowerCase()).toContain("google");
   });
});

test.describe("requirement 10 - page_view as a gtag command", () => {
   test("is pushed as an event command in an arguments object with page_name and traffic_source", async ({ page, network }) => {
      await startAccepted(page, network);

      const pageViewEntries = (await readDataLayerEntries(page)).filter(entry => entry.command === "event" && entry.args[0] === "page_view");

      expect(pageViewEntries).toHaveLength(1);
      expect(pageViewEntries[0].isArgumentsObject).toBe(true);
      expect(Object.keys(pageViewEntries[0].args[1])).toEqual(expect.arrayContaining(["page_name", "traffic_source"]));
   });

   test("is recorded once per page load, on first load, on navigation and on reload", async ({ page, network }) => {
      await startAccepted(page, network);
      const countPageViews = async () => (await readEvents(page)).filter(event => event.name === "page_view").length;
      expect(await countPageViews()).toBe(1);

      await gotoAndWaitForPageView(page, "/services.html");
      expect(await countPageViews()).toBe(2);

      const mark = await eventCount(page);
      await page.reload();
      await expect.poll(async () => (await eventsSince(page, mark, "page_view")).length).toBeGreaterThan(0);
      await settleEvents(page);
      expect(await eventsSince(page, mark, "page_view")).toHaveLength(1);
      expect(await countPageViews()).toBe(3);
   });

   test("is not repeated by scrolling or by opening the menu", async ({ page, network }) => {
      await startAccepted(page, network);

      await page.locator(selectors.menuToggle).click();
      await page.mouse.wheel(0, 1500);
      await settleEvents(page);

      expect((await readEvents(page)).filter(event => event.name === "page_view")).toHaveLength(1);
   });

   test("is not recorded before a choice", async ({ page }) => {
      await prepareMeasuredSite(page);

      await page.goto("/index.html");
      await settleEvents(page);

      expect((await readEvents(page)).filter(event => event.name === "page_view")).toEqual([]);
   });
});

test.describe("requirement 10 - custom events as gtag commands", () => {
   test("a faq click is pushed as an event command in an arguments object, never as an object with an event key", async ({ page, network }) => {
      await startAccepted(page, network, "/faq.html");
      const markEntries = (await readDataLayerEntries(page)).length;

      await page.locator(".faq summary").nth(2).click();
      await settleEvents(page);

      const newEntries = (await readDataLayerEntries(page)).slice(markEntries);
      const faqEntries = newEntries.filter(entry => entry.command === "event" && entry.args[0] === "faq_open");
      expect(faqEntries).toHaveLength(1);
      expect(faqEntries[0].isArgumentsObject).toBe(true);
      expect(faqEntries[0].args[1].question.length).toBeGreaterThan(0);
      expect(newEntries.every(entry => entry.isArgumentsObject === true)).toBe(true);
      expect(entriesToObjects(await readDataLayerEntries(page))).toEqual([]);
   });

   test("a phone click is pushed as an event command in an arguments object", async ({ page, network }) => {
      await startAccepted(page, network);
      const markEntries = (await readDataLayerEntries(page)).length;

      await page.locator('.contact-bar a[href^="tel:"]').click();
      await settleEvents(page);

      const newEntries = (await readDataLayerEntries(page)).slice(markEntries);
      const phoneEntries = newEntries.filter(entry => entry.command === "event" && entry.args[0] === "phone_click");
      expect(phoneEntries).toHaveLength(1);
      expect(phoneEntries[0].isArgumentsObject).toBe(true);
      expect(newEntries.every(entry => entry.isArgumentsObject === true)).toBe(true);
   });

   test("a tracked click as the first action starts measuring and is recorded once", async ({ page }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await expect(page.locator(selectors.cookieBanner)).toBeVisible();

      await page.locator('.contact-bar a[href^="tel:"]').click();
      await settleEvents(page);

      expect((await readEvents(page)).map(event => event.name)).toEqual(["page_view", "phone_click"]);
   });

   test("a tracked click after refusing pushes nothing and requests nothing from Google", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await refuseCookies(page);

      await page.locator('.contact-bar a[href^="tel:"]').click();
      await page.mouse.wheel(0, 1500);
      await settleEvents(page);

      expect(await readEvents(page)).toEqual([]);
      expect(network.googleMeasurementRequests()).toEqual([]);
   });
});

test.describe("requirement 10 - scroll_depth", () => {
   test.beforeEach(async ({ page, network }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await startAccepted(page, network);
   });

   test("records nothing until the visitor scrolls", async ({ page }) => {
      await settleEvents(page);

      expect(await eventsSince(page, 0, "scroll_depth")).toEqual([]);
   });

   test("records 25, 50, 75 and 90 once each with the page name while scrolling down", async ({ page }) => {
      const pageName = await latestPageName(page);
      const mark = await eventCount(page);

      await page.evaluate(async () => {
         const bottom = document.documentElement.scrollHeight;
         for (let position = 0; position <= bottom; position += 80) {
            window.scrollTo(0, position);
            await new Promise(resolve => setTimeout(resolve, 25));
         }
         window.scrollTo(0, bottom);
      });
      await settleEvents(page);

      const events = await eventsSince(page, mark, "scroll_depth");
      expect(events.map(event => Number(event.params.percent)).sort((first, second) => first - second)).toEqual([25, 50, 75, 90]);
      expect(events.every(event => event.params.page_name === pageName)).toBe(true);
   });

   test("does not repeat a threshold when scrolling back up and down again", async ({ page }) => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleEvents(page);
      const mark = await eventCount(page);

      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleEvents(page);

      expect(await eventsSince(page, mark, "scroll_depth")).toEqual([]);
   });

   test("starts counting again on the next page with that page name", async ({ page }) => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleEvents(page);
      await gotoAndWaitForPageView(page, "/faq.html");
      const faqPageName = await latestPageName(page);
      const mark = await eventCount(page);

      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleEvents(page);

      const events = await eventsSince(page, mark, "scroll_depth");
      expect(events.length).toBeGreaterThan(0);
      expect(events.every(event => event.params.page_name === faqPageName)).toBe(true);
      const percents = events.map(event => Number(event.params.percent));
      expect(new Set(percents).size).toBe(percents.length);
   });
});

test.describe("requirement 10 - business type events", () => {
   const ovals = [
      { label: "חברה", service: "company" },
      { label: "עוסק מורשה", service: "licensed" },
      { label: "עוסק פטור", service: "exempt" }
   ];

   test("clicking each oval records home_business_select with a distinct business_type", async ({ page, network }) => {
      await startAccepted(page, network);
      const types = [];

      for (const oval of ovals) {
         await page.goto("/index.html");
         await settleEvents(page);
         const mark = await eventCount(page);
         await page.locator(".ovals").getByRole("link", { name: oval.label, exact: true }).click();
         await expect(page.locator("body")).toHaveAttribute("data-page", "services");
         await settleEvents(page);
         const events = await eventsSince(page, mark, "home_business_select");
         expect(events, oval.label).toHaveLength(1);
         expect(typeof events[0].params.business_type).toBe("string");
         types.push(events[0].params.business_type);
      }

      expect(new Set(types).size).toBe(3);
   });

   test("toggling a service card records service_card_toggle highlight then unhighlight", async ({ page, network }) => {
      await startAccepted(page, network, "/services.html");
      const mark = await eventCount(page);

      await page.locator('.service-card[data-service="company"] h2').click();
      await settleEvents(page);
      await page.locator('.service-card[data-service="company"] h2').click();
      await settleEvents(page);

      const events = await eventsSince(page, mark, "service_card_toggle");
      expect(events).toHaveLength(2);
      expect(events[0].params.action).toBe("highlight");
      expect(events[1].params.action).toBe("unhighlight");
      expect(events[0].params.business_type).toBe(events[1].params.business_type);
      expect(events[0].params.business_type.length).toBeGreaterThan(0);
   });

   test("selecting another card records a highlight for the newly selected card", async ({ page, network }) => {
      await startAccepted(page, network, "/services.html");
      await page.locator('.service-card[data-service="licensed"] h2').click();
      await settleEvents(page);
      const mark = await eventCount(page);

      await page.locator('.service-card[data-service="exempt"] h2').click();
      await settleEvents(page);

      const events = await eventsSince(page, mark, "service_card_toggle");
      const highlights = events.filter(event => event.params.action === "highlight");
      expect(highlights).toHaveLength(1);
   });

   test("uses the same business_type names on the home ovals and the service cards", async ({ page, network }) => {
      await startAccepted(page, network);
      const fromOvals = {};
      for (const oval of ovals) {
         await page.goto("/index.html");
         await settleEvents(page);
         const mark = await eventCount(page);
         await page.locator(".ovals").getByRole("link", { name: oval.label, exact: true }).click();
         await expect(page.locator("body")).toHaveAttribute("data-page", "services");
         await settleEvents(page);
         fromOvals[oval.service] = (await eventsSince(page, mark, "home_business_select"))[0]?.params.business_type;
      }
      const fromCards = {};

      for (const oval of ovals) {
         await page.goto("/services.html");
         await settleEvents(page);
         const mark = await eventCount(page);
         await page.locator(`.service-card[data-service="${oval.service}"] h2`).click();
         await settleEvents(page);
         fromCards[oval.service] = (await eventsSince(page, mark, "service_card_toggle"))[0]?.params.business_type;
      }

      expect(fromCards).toEqual(fromOvals);
   });
});

test.describe("requirement 10 - faq_open", () => {
   test("opening a closed question records faq_open with the question text once", async ({ page, network }) => {
      await startAccepted(page, network, "/faq.html");
      const summary = page.locator(".faq summary").nth(2);
      const questionText = normalizeWhitespace(await summary.locator("h2").innerText());
      const mark = await eventCount(page);

      await summary.click();
      await settleEvents(page);

      const events = await eventsSince(page, mark, "faq_open");
      expect(events).toHaveLength(1);
      expect(normalizeWhitespace(events[0].params.question)).toBe(questionText);
   });

   test("closing an open question records nothing", async ({ page, network }) => {
      await startAccepted(page, network, "/faq.html");
      await page.locator(".faq summary").nth(3).click();
      await settleEvents(page);
      const mark = await eventCount(page);

      await page.locator(".faq summary").nth(3).click();
      await settleEvents(page);

      expect(await eventsSince(page, mark, "faq_open")).toEqual([]);
   });

   test("loading the page shows every question closed and records nothing", async ({ page, network }) => {
      await startAccepted(page, network);
      const mark = await eventCount(page);

      await page.goto("/faq.html");
      await expect(page.locator(".faq details[open]")).toHaveCount(0);
      await settleEvents(page);

      expect(await eventsSince(page, mark, "faq_open")).toEqual([]);
   });
});

test.describe("requirement 10 - open_files_click", () => {
   for (const { route, key, ctaSelector } of [
      { route: "/index.html", key: "home", ctaSelector: "main .cta" }
   ]) {
      test(`the orange button on ${key} records open_files_click with the page it was clicked on`, async ({ page, network }) => {
         await startAccepted(page, network, route);
         const pageName = await latestPageName(page);
         const mark = await eventCount(page);

         await page.locator(ctaSelector).first().click();
         await expect(page.locator("#contact-dialog")).toBeVisible();
         await settleEvents(page);

         const events = await eventsSince(page, mark, "open_files_click");
         expect(events).toHaveLength(1);
         expect(events[0].params.page_name).toBe(pageName);
      });
   }

   test("the form submit button does not record open_files_click", async ({ page, network }) => {
      await startAccepted(page, network, "/contact.html");
      await fillContactForm(page);
      const mark = await eventCount(page);

      await submitContactForm(page);
      await settleEvents(page);

      expect(await eventsSince(page, mark, "open_files_click")).toEqual([]);
   });
});

test.describe("requirement 10 - phone_click and email_click", () => {
   test("the footer phone records phone_click with a location and no email_click", async ({ page, network }) => {
      await startAccepted(page, network);
      const mark = await eventCount(page);

      await page.locator('.contact-bar a[href^="tel:"]').click();
      await settleEvents(page);

      const phoneEvents = await eventsSince(page, mark, "phone_click");
      expect(phoneEvents).toHaveLength(1);
      expect(phoneEvents[0].params.click_location.length).toBeGreaterThan(0);
      expect(await eventsSince(page, mark, "email_click")).toEqual([]);
   });

   test("the footer email records email_click with a location and no phone_click", async ({ page, network }) => {
      await startAccepted(page, network);
      const mark = await eventCount(page);

      await page.locator('.contact-bar a[href^="mailto:"]').click();
      await settleEvents(page);

      const emailEvents = await eventsSince(page, mark, "email_click");
      expect(emailEvents).toHaveLength(1);
      expect(emailEvents[0].params.click_location.length).toBeGreaterThan(0);
      expect(await eventsSince(page, mark, "phone_click")).toEqual([]);
   });

   test("the contact page phone reports a different location than the footer", async ({ page, network }) => {
      await startAccepted(page, network, "/contact.html");
      const footerMark = await eventCount(page);
      await page.locator('.contact-bar a[href^="tel:"]').click();
      await settleEvents(page);
      const footerLocation = (await eventsSince(page, footerMark, "phone_click"))[0].params.click_location;
      const pageMark = await eventCount(page);

      await page.locator('main a[href^="tel:"]').first().click();
      await settleEvents(page);

      const pageEvents = await eventsSince(page, pageMark, "phone_click");
      expect(pageEvents).toHaveLength(1);
      expect(pageEvents[0].params.click_location).not.toBe(footerLocation);
   });

   test("the contact page email reports a different location than the footer", async ({ page, network }) => {
      await startAccepted(page, network, "/contact.html");
      const footerMark = await eventCount(page);
      await page.locator('.contact-bar a[href^="mailto:"]').click();
      await settleEvents(page);
      const footerLocation = (await eventsSince(page, footerMark, "email_click"))[0].params.click_location;
      const pageMark = await eventCount(page);

      await page.locator('main a[href^="mailto:"]').first().click();
      await settleEvents(page);

      const pageEvents = await eventsSince(page, pageMark, "email_click");
      expect(pageEvents).toHaveLength(1);
      expect(pageEvents[0].params.click_location).not.toBe(footerLocation);
   });
});

test.describe("requirement 10 - menu_open", () => {
   test("opening the menu records menu_open and closing it does not", async ({ page, network }) => {
      await startAccepted(page, network);
      const mark = await eventCount(page);

      await openMenu(page);
      await settleEvents(page);
      expect(await eventsSince(page, mark, "menu_open")).toHaveLength(1);
      await page.locator(selectors.menuToggle).click();
      await settleEvents(page);
      expect(await eventsSince(page, mark, "menu_open")).toHaveLength(1);
      await openMenu(page);
      await page.keyboard.press("Escape");
      await settleEvents(page);

      expect(await eventsSince(page, mark, "menu_open")).toHaveLength(2);
   });

   test("opening the menu with the keyboard records menu_open", async ({ page, network }) => {
      await startAccepted(page, network);
      const mark = await eventCount(page);

      await page.locator(selectors.menuToggle).focus();
      await page.keyboard.press("Enter");
      await settleEvents(page);

      expect(await eventsSince(page, mark, "menu_open")).toHaveLength(1);
   });
});

test.describe("requirement 10 - testimonial_swipe", () => {
   test.beforeEach(async ({ page, network }) => {
      await page.setViewportSize(phoneSize);
      await startAccepted(page, network);
      await track(page).scrollIntoViewIfNeeded();
   });

   test("ArrowLeft records one swipe to the next testimonial", async ({ page }) => {
      const mark = await eventCount(page);
      await track(page).focus();

      await page.keyboard.press("ArrowLeft");
      await settleEvents(page);

      const events = await eventsSince(page, mark, "testimonial_swipe");
      expect(events).toHaveLength(1);
      expect(events[0].params.direction).toBe("next");
   });

   test("ArrowRight after ArrowLeft records one swipe to the previous testimonial", async ({ page }) => {
      await track(page).focus();
      await page.keyboard.press("ArrowLeft");
      await settleEvents(page);
      const mark = await eventCount(page);

      await page.keyboard.press("ArrowRight");
      await settleEvents(page);

      const events = await eventsSince(page, mark, "testimonial_swipe");
      expect(events).toHaveLength(1);
      expect(events[0].params.direction).toBe("previous");
   });

   test("ArrowLeft at the end of the track records nothing", async ({ page }) => {
      await track(page).focus();
      for (let press = 0; press < 2; press += 1) {
         await page.keyboard.press("ArrowLeft");
         await settleEvents(page);
         await waitForSidewaysScrollToRest(track(page));
      }
      const endPosition = await track(page).evaluate(element => element.scrollLeft);
      expect(await track(page).evaluate(element => Math.abs(element.scrollLeft) + element.clientWidth >= element.scrollWidth - 4)).toBe(true);
      const mark = await eventCount(page);

      await page.keyboard.press("ArrowLeft");
      await settleEvents(page);

      expect(await eventsSince(page, mark, "testimonial_swipe")).toEqual([]);
      expect(await track(page).evaluate(element => element.scrollLeft)).toBe(endPosition);
   });

   test("a mouse drag to the right records one next swipe and a drag back records one previous swipe", async ({ page }) => {
      const mark = await eventCount(page);

      await dragTrack(page, 150);
      await settleEvents(page);
      const afterFirstDrag = await eventsSince(page, mark, "testimonial_swipe");
      await dragTrack(page, -150);
      await settleEvents(page);

      expect(afterFirstDrag.map(event => event.params.direction)).toEqual(["next"]);
      const allEvents = await eventsSince(page, mark, "testimonial_swipe");
      expect(allEvents.map(event => event.params.direction)).toEqual(["next", "previous"]);
   });
});

test.describe("requirement 10 - testimonial_swipe from a real finger", () => {
   test.use({ viewport: phoneSize, hasTouch: true, isMobile: true });
   test.skip(({ browserName }) => browserName !== "chromium", "touch input is sent through the Chromium protocol");

   async function swipeFinger(page, { fromX, toX }) {
      const box = await track(page).boundingBox();
      const y = box.y + 60;
      const session = await page.context().newCDPSession(page);
      const sendTouch = (type, x) => session.send("Input.dispatchTouchEvent", { type, touchPoints: x === null ? [] : [{ x, y }] });
      await sendTouch("touchStart", fromX);
      for (let step = 1; step <= 12; step += 1) {
         await sendTouch("touchMove", fromX + (toX - fromX) * step / 12);
         await page.waitForTimeout(16);
      }
      await sendTouch("touchEnd", null);
      await settleEvents(page);
      await waitForSidewaysScrollToRest(track(page));
   }

   const readPosition = page => track(page).evaluate(element => Math.abs(element.scrollLeft));

   test("records exactly one swipe for each finger swipe, in the direction the cards moved", async ({ page, network }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await startAccepted(page, network);
      await track(page).evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
      const mark = await eventCount(page);
      const readDirections = async () => (await eventsSince(page, mark, "testimonial_swipe")).map(event => event.params.direction);
      const start = await readPosition(page);

      await swipeFinger(page, { fromX: 80, toX: 330 });
      const afterNext = await readPosition(page);
      expect(afterNext).toBeGreaterThan(start + 20);
      expect(await readDirections()).toEqual(["next"]);

      await swipeFinger(page, { fromX: 330, toX: 80 });
      const afterPrevious = await readPosition(page);
      expect(afterPrevious).toBeLessThan(afterNext - 20);
      expect(await readDirections()).toEqual(["next", "previous"]);

      await swipeFinger(page, { fromX: 80, toX: 330 });
      expect(await readPosition(page)).toBeGreaterThan(afterPrevious + 20);
      expect(await readDirections()).toEqual(["next", "previous", "next"]);
   });
});

test.describe("requirement 10 - testimonial_swipe with all testimonials on screen", () => {
   test("ArrowLeft records no swipe at 1280 wide", async ({ page, network }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await startAccepted(page, network);
      await track(page).scrollIntoViewIfNeeded();
      await track(page).focus();
      const mark = await eventCount(page);

      await page.keyboard.press("ArrowLeft");
      await settleEvents(page);

      expect(await eventsSince(page, mark, "testimonial_swipe")).toEqual([]);
      expect(await track(page).evaluate(element => element.scrollLeft)).toBe(0);
   });
});

test.describe("requirement 10 - testimonial auto advance", () => {
   test("the automatic advance records no testimonial_swipe", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await installPausedClock(page);
      await page.setViewportSize(phoneSize);
      await page.goto("/index.html");
      await acceptCookies(page, network);
      await track(page).scrollIntoViewIfNeeded();
      await page.mouse.move(2, 2);
      const mark = await eventCount(page);

      await page.clock.runFor(20000);
      await page.waitForTimeout(1500);

      const moved = await track(page).evaluate(element => Math.abs(element.scrollLeft));
      expect(moved).toBeGreaterThan(20);
      expect(await eventsSince(page, mark, "testimonial_swipe")).toEqual([]);
   });
});

test.describe("requirement 10 - form events", () => {
   test("form_start is recorded once on the first typing and not on focus", async ({ page, network }) => {
      await startAccepted(page, network, "/contact.html");
      const mark = await eventCount(page);

      await page.locator("#full-name").click();
      await settleEvents(page);
      expect(await eventsSince(page, mark, "form_start")).toEqual([]);
      await page.keyboard.type("ד");
      await settleEvents(page);
      expect(await eventsSince(page, mark, "form_start")).toHaveLength(1);
      await page.keyboard.type("נה");
      await page.locator("#phone").fill("0501234567");
      await page.locator("#email").pressSequentially("a@b.co");
      await page.locator("#message").pressSequentially("שלום");
      await submitContactForm(page);
      await settleEvents(page);

      expect(await eventsSince(page, mark, "form_start")).toHaveLength(1);
   });

   test("form_start carries no typed value", async ({ page, network }) => {
      await startAccepted(page, network, "/contact.html");
      const mark = await eventCount(page);

      await page.locator("#full-name").pressSequentially("זבולון");
      await settleEvents(page);

      const [event] = await eventsSince(page, mark, "form_start");
      expect(JSON.stringify(event)).not.toContain("זבולון");
   });

   async function submitWithEndpoint(page, network, respond) {
      await prepareMeasuredSite(page, { contactForm: emailDestinationConfig });
      await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respond);
      await page.goto("/contact.html");
      await acceptCookies(page, network);
      await fillContactForm(page);
      const mark = await eventCount(page);
      await submitContactForm(page);
      await settleEvents(page);
      return mark;
   }

   test("form_submit_success is recorded once after a 200 answer with no personal data", async ({ page, network }) => {
      const mark = await submitWithEndpoint(page, network, respondOk);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      const events = await eventsSince(page, mark, "form_submit_success");
      expect(events).toHaveLength(1);
      const serialized = JSON.stringify(events[0]);
      for (const typedValue of ["דנה", "0501234567", "dana.test", "example.co.il", "פתיחת תיק"]) expect(serialized).not.toContain(typedValue);
   });

   test("form_submit_success is not recorded after a 500 answer", async ({ page, network }) => {
      const mark = await submitWithEndpoint(page, network, respondServerError);

      await expect(page.locator(selectors.formStatus)).toBeVisible();
      expect(await eventsSince(page, mark, "form_submit_success")).toEqual([]);
   });

   test("form_submit_success is not recorded after a 200 answer whose body says success false", async ({ page, network }) => {
      const mark = await submitWithEndpoint(page, network, respondSuccessFalse);

      await expect(page.locator(selectors.formStatus)).toBeVisible();
      await expect(page.locator(selectors.thanks)).toBeHidden();
      expect(await eventsSince(page, mark, "form_submit_success")).toEqual([]);
   });

   test("form_submit_success is not recorded after a network failure", async ({ page, network }) => {
      const mark = await submitWithEndpoint(page, network, respondNetworkFailure);

      await expect(page.locator(selectors.formStatus)).toBeVisible();
      expect(await eventsSince(page, mark, "form_submit_success")).toEqual([]);
   });

   test("form_submit_success is not recorded when no destination is configured", async ({ page, network }) => {
      await startAccepted(page, network, "/contact.html");
      await fillContactForm(page);
      const mark = await eventCount(page);

      await submitContactForm(page);
      await settleEvents(page);

      expect(await eventsSince(page, mark, "form_submit_success")).toEqual([]);
   });

   test("form_submit_success is not recorded when the form is invalid", async ({ page, network }) => {
      await prepareMeasuredSite(page, { contactForm: emailDestinationConfig });
      await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respondOk);
      await page.goto("/contact.html");
      await acceptCookies(page, network);
      const mark = await eventCount(page);

      await submitContactForm(page);
      await settleEvents(page);

      expect(await eventsSince(page, mark, "form_submit_success")).toEqual([]);
   });

   test("a retry that succeeds after a failure records exactly one form_submit_success", async ({ page, network }) => {
      const respondRef = { current: respondServerError };
      await prepareMeasuredSite(page, { contactForm: emailDestinationConfig });
      await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, (route, corsHeaders) => respondRef.current(route, corsHeaders));
      await page.goto("/contact.html");
      await acceptCookies(page, network);
      await fillContactForm(page);
      const mark = await eventCount(page);
      await submitContactForm(page);
      await expect(page.locator(selectors.formStatus)).toBeVisible();

      respondRef.current = respondOk;
      await submitContactForm(page);
      await expect(page.locator(selectors.thanks)).toBeVisible();
      await settleEvents(page);

      expect(await eventsSince(page, mark, "form_submit_success")).toHaveLength(1);
   });
});

test.describe("requirement 10 - privacy of measured data", () => {
   const typedValues = {
      name: "זבולון בדיקתי",
      phone: "052-7654321",
      email: "zevulun.unique@example.org",
      message: "הערה ייחודית 9137 לבדיקה"
   };
   const forbiddenFragments = ["זבולון", "בדיקתי", "052-7654321", "0527654321", "527654321", "7654321", "zevulun", "unique@", "example.org", "9137", "הערה ייחודית"];

   test("no typed value appears in the dataLayer or in any Google request", async ({ page, network }) => {
      await prepareMeasuredSite(page, { contactForm: emailDestinationConfig });
      await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respondOk);
      await page.goto("/contact.html");
      await acceptCookies(page, network);

      await fillContactForm(page, typedValues);
      await page.locator("#full-name").focus();
      await page.locator("#message").focus();
      await submitContactForm(page);
      await expect(page.locator(selectors.thanks)).toBeVisible();
      await settleEvents(page);

      const loggedEntries = JSON.stringify(await readDataLayerEntries(page));
      const liveDataLayer = await page.evaluate(() => JSON.stringify(window.dataLayer, (key, value) => (typeof value === "function" ? undefined : value)));
      expect(network.googleMeasurementRequests().length).toBeGreaterThan(0);
      const googleUrls = network.googleMeasurementRequests().map(request => decodeURIComponent(request.url) + (request.postData || "")).join("\n");
      for (const fragment of forbiddenFragments) {
         expect(loggedEntries, `logged dataLayer contains ${fragment}`).not.toContain(fragment);
         expect(liveDataLayer, `live dataLayer contains ${fragment}`).not.toContain(fragment);
         expect(googleUrls, `Google request contains ${fragment}`).not.toContain(fragment);
      }
   });

   test("no typed value appears after an invalid submit or a failed send", async ({ page, network }) => {
      await prepareMeasuredSite(page, { contactForm: emailDestinationConfig });
      await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respondServerError);
      await page.goto("/contact.html");
      await acceptCookies(page, network);

      await fillContactForm(page, { ...typedValues, email: "zevulun.unique" });
      await submitContactForm(page);
      await page.locator("#email").fill(typedValues.email);
      await submitContactForm(page);
      await settleEvents(page);

      const loggedEntries = JSON.stringify(await readDataLayerEntries(page));
      for (const fragment of forbiddenFragments) expect(loggedEntries, fragment).not.toContain(fragment);
   });
});
