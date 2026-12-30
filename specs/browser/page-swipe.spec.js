import { test, expect } from "../../support/fixtures.js";
import { emailDestinationConfig, stubEmailEndpointUrl } from "../../support/constants.js";
import { fillContactForm, submitContactForm } from "../../support/contact-form-helpers.js";
import { gotoAndSettle, openMenu, selectors, setAccessibility } from "../../support/page-helpers.js";
import { configureSite, respondSuccessTrue, stubEmailEndpoint } from "../../support/site-config.js";

const swipeSize = { width: 393, height: 760 };
const toNextPage = { fromX: 120, toX: 300 };
const toPreviousPage = { fromX: 300, toX: 120 };

test.use({ viewport: swipeSize, hasTouch: true });

async function dispatchSwipe(page, { fromX, toX, fromY = 250, toY = fromY + 5, selector = null }) {
   await page.evaluate(({ fromX, toX, fromY, toY, selector }) => {
      const target = selector ? document.querySelector(selector) : document.elementFromPoint(fromX, fromY);
      const dispatchTouch = (type, clientX, clientY) => {
         const event = new Event(type, { bubbles: true });
         const touch = { clientX, clientY };
         Object.assign(event, { touches: type === "touchend" ? [] : [touch], changedTouches: [touch] });
         target.dispatchEvent(event);
      };
      dispatchTouch("touchstart", fromX, fromY);
      dispatchTouch("touchend", toX, toY);
   }, { fromX, toX, fromY, toY, selector });
}

async function swipeTo(page, route, swipe) {
   await dispatchSwipe(page, swipe);
   await page.waitForURL(`**${route}`);
   await expect(page.locator("html")).not.toHaveAttribute("data-swipe");
}

async function expectToStayOn(page, route) {
   await page.waitForTimeout(500);
   expect(new URL(page.url()).pathname).toBe(route);
}

test("a swipe to the right walks through the pages in menu order and a swipe to the left walks back", async ({ page }) => {
   await gotoAndSettle(page, "/index.html");
   for (const route of ["/services.html", "/faq.html", "/contact.html"]) {
      await swipeTo(page, route, toNextPage);
   }
   for (const route of ["/faq.html", "/services.html", "/index.html"]) {
      await swipeTo(page, route, { ...toPreviousPage, fromY: 130 });
   }
});

test("the first and the last page have nowhere further to go", async ({ page }) => {
   await gotoAndSettle(page, "/index.html");
   await dispatchSwipe(page, toPreviousPage);
   await expectToStayOn(page, "/index.html");
   await gotoAndSettle(page, "/contact.html");
   await dispatchSwipe(page, { ...toNextPage, fromY: 130 });
   await expectToStayOn(page, "/contact.html");
});

for (const [name, swipe] of [
   ["starts at the screen edge", { fromX: 10, toX: 250 }],
   ["is short", { fromX: 120, toX: 170 }],
   ["is mostly vertical", { fromX: 120, toX: 200, fromY: 450, toY: 250 }],
   ["starts on the testimonials", { ...toNextPage, selector: ".testimonial p" }],
   ["starts on the header", { ...toNextPage, selector: ".brand" }]
]) {
   test(`a swipe that ${name} keeps the page`, async ({ page }) => {
      await gotoAndSettle(page, "/index.html");
      await dispatchSwipe(page, swipe);
      await expectToStayOn(page, "/index.html");
   });
}

test("a swipe keeps the page while the menu is open", async ({ page }) => {
   await gotoAndSettle(page, "/index.html");
   await openMenu(page);
   await dispatchSwipe(page, { ...toNextPage, selector: ".hero" });
   await expectToStayOn(page, "/index.html");
});

test("a swipe never leaves a form that has text in it", async ({ page }) => {
   await gotoAndSettle(page, "/contact.html");
   await page.locator("#full-name").fill("ישראל");
   await dispatchSwipe(page, { ...toPreviousPage, fromY: 130 });
   await expectToStayOn(page, "/contact.html");
   await page.locator("#full-name").fill("");
   await dispatchSwipe(page, { ...toPreviousPage, fromY: 130 });
   await page.waitForURL("**/faq.html");
});

test("a swipe keeps the page after text was typed in the contact window and the window was closed", async ({ page }) => {
   await gotoAndSettle(page, "/index.html");
   await page.locator("[data-open-contact]").click();
   const contactDialog = page.locator("#contact-dialog");
   await contactDialog.locator("#full-name").fill("ישראל");
   await contactDialog.locator(".close").click();
   await expect(contactDialog).toBeHidden();

   await dispatchSwipe(page, { ...toNextPage, selector: "main h1" });

   await expectToStayOn(page, "/index.html");
   await page.locator("[data-open-contact]").click();
   await expect(contactDialog.locator("#full-name")).toHaveValue("ישראל");
});

test("a swipe works again after the contact form was sent", async ({ page }) => {
   await configureSite(page.context(), { contactForm: emailDestinationConfig });
   await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respondSuccessTrue);
   await gotoAndSettle(page, "/contact.html");
   await fillContactForm(page);
   await submitContactForm(page);
   await expect(page.locator(selectors.thanks)).toBeVisible();

   await dispatchSwipe(page, { ...toPreviousPage, selector: "main h1" });

   await page.waitForURL("**/faq.html", { timeout: 8000 });
});

test("a swipe still changes the page when animations are stopped", async ({ page }) => {
   await gotoAndSettle(page, "/index.html");
   await setAccessibility(page, { options: ["motion"] });
   await dispatchSwipe(page, toNextPage);
   await page.waitForURL("**/services.html");
   expect(await page.evaluate(() => sessionStorage.getItem("tzafnat-page-swipe"))).toBeNull();
});

test.describe("real touch in Chromium", () => {
   test.skip(({ browserName }) => browserName !== "chromium", "touch input is sent through the Chromium protocol");

   async function recordTransitions(context) {
      await context.addInitScript(() => {
         window.addEventListener("pagereveal", event => {
            window.hadTransition = Boolean(event.viewTransition);
            window.revealDirection = document.documentElement.dataset.swipe ?? null;
         });
      });
   }

   async function sendRealSwipe(page, { fromX, toX, y }) {
      const session = await page.context().newCDPSession(page);
      const sendTouch = (type, x) => session.send("Input.dispatchTouchEvent", { type, touchPoints: x === null ? [] : [{ x, y }] });
      await sendTouch("touchStart", fromX);
      for (let step = 1; step <= 8; step += 1) await sendTouch("touchMove", fromX + (toX - fromX) * step / 8);
      await sendTouch("touchEnd", null);
   }

   test("a real swipe slides to the next page and cleans up after itself", async ({ page, context }) => {
      await recordTransitions(context);
      await gotoAndSettle(page, "/index.html");
      await sendRealSwipe(page, { ...toNextPage, y: 250 });
      await page.waitForURL("**/services.html");
      await expect.poll(() => page.evaluate(() => [window.hadTransition, window.revealDirection])).toEqual([true, "next"]);
      await expect(page.locator("html")).not.toHaveAttribute("data-swipe");
   });

   test("a real swipe on the testimonials moves only the testimonials", async ({ page }) => {
      await gotoAndSettle(page, "/index.html");
      const track = page.locator(".testimonial-track");
      await track.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
      const box = await track.boundingBox();
      await sendRealSwipe(page, { fromX: 100, toX: 330, y: box.y + 60 });
      await expect.poll(() => track.evaluate(element => element.scrollLeft)).toBeLessThan(-100);
      await expectToStayOn(page, "/index.html");
   });

   test("a menu link opens its page without the slide", async ({ page, context }) => {
      await recordTransitions(context);
      await gotoAndSettle(page, "/index.html");
      await openMenu(page);
      await page.locator('.site-menu a[href="faq.html"]').click();
      await page.waitForURL("**/faq.html");
      await expect.poll(() => page.evaluate(() => window.hadTransition)).toBe(false);
   });
});
