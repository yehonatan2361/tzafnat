import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "../../support/fixtures.js";
import { emailDestinationConfig, stubEmailEndpointUrl } from "../../support/constants.js";
import { configureSite, respondServerError, respondSuccessTrue, stubEmailEndpoint } from "../../support/site-config.js";
import { expectFormValuesKept, fillContactForm, submitContactForm } from "../../support/contact-form-helpers.js";
import { removeAbortSignalTimeout, setAccessibility } from "../../support/page-helpers.js";
import { createGate, privacyDialog, readInertState, waitForFramesToPass } from "../../support/privacy-dialog-helpers.js";

const opener = page => page.locator("[data-open-contact]");
const contactDialog = page => page.locator("#contact-dialog");
const thanksMessage = page => contactDialog(page).locator("#thanks");

async function openContactDialog(page) {
   await page.goto("/index.html");
   await opener(page).click();
   await expect(contactDialog(page)).toBeVisible();
}

async function recordThanksDuration(page) {
   await page.evaluate(() => {
      const dialog = document.querySelector(".contact-dialog");
      let shownAt = null;
      window.thanksDuration = new Promise(resolve => {
         new MutationObserver(() => {
            const isThanksShown = document.querySelector("#thanks")?.hidden === false;
            if (isThanksShown) shownAt ??= performance.now();
            if (shownAt !== null && dialog.hidden) resolve(performance.now() - shownAt);
         }).observe(dialog, { attributes: true, childList: true, subtree: true });
      });
   });
}

async function connectForm(context, respond) {
   await configureSite(context, { contactForm: emailDestinationConfig });
   await stubEmailEndpoint(context, stubEmailEndpointUrl, respond);
}

test.describe("contact dialog on the home page", () => {
   test("opens over the home page with the form only", async ({ page }) => {
      await openContactDialog(page);
      await expect(page).toHaveURL(/index\.html$/);
      await expect(contactDialog(page).locator("#contact-form")).toBeVisible();
      await expect(contactDialog(page)).not.toContainText("מענה מהיר");
      await expect(contactDialog(page)).not.toContainText("הצעת מחיר");
      await expect(contactDialog(page).locator(".detail, iframe")).toHaveCount(0);
      const state = await readInertState(page);
      expect(state.isBodyLocked).toBe(true);
      expect(state.inert.main).toEqual([true]);
   });

   test("closes with the button, Escape and a click outside, keeps the typed values and returns focus", async ({ page }) => {
      await openContactDialog(page);
      const values = await fillContactForm(page);
      const closeActions = [
         () => contactDialog(page).locator(".close").click(),
         () => page.keyboard.press("Escape"),
         () => page.locator(".contact-dialog").click({ position: { x: 3, y: 3 } })
      ];
      for (const close of closeActions) {
         await close();
         await expect(contactDialog(page)).toBeHidden();
         await expect(opener(page)).toBeFocused();
         await opener(page).click();
         await expectFormValuesKept(page, values);
      }
   });

   test("shows the thanks message for two seconds, returns to the home page and opens a fresh form next time", async ({ page, context }) => {
      await connectForm(context, respondSuccessTrue);
      await openContactDialog(page);
      await fillContactForm(page);
      await recordThanksDuration(page);
      await submitContactForm(page);
      await expect(thanksMessage(page)).toBeVisible();
      const duration = await page.evaluate(() => window.thanksDuration);
      expect(duration).toBeGreaterThanOrEqual(1950);
      expect(duration).toBeLessThan(3000);
      await expect(contactDialog(page)).toBeHidden();
      await expect(page).toHaveURL(/index\.html$/);
      await expect(opener(page)).toBeFocused();
      const state = await readInertState(page);
      expect(state.isBodyLocked).toBe(false);
      expect(state.inert.main).toEqual([false]);
      await opener(page).click();
      await expect(contactDialog(page).locator("#contact-form")).toBeVisible();
      await expect(page.locator("#full-name")).toHaveValue("");
      await page.waitForTimeout(2500);
      await expect(contactDialog(page)).toBeVisible();
   });

   test("stays open with the typed values when sending fails", async ({ page, context }) => {
      await connectForm(context, respondServerError);
      await openContactDialog(page);
      const values = await fillContactForm(page);
      await submitContactForm(page);
      await expect(page.locator("#form-status")).toContainText("הפנייה לא נשלחה");
      await page.waitForTimeout(2500);
      await expect(contactDialog(page)).toBeVisible();
      await expectFormValuesKept(page, values);
   });

   test("Escape in the privacy window returns to the contact dialog", async ({ page }) => {
      await openContactDialog(page);
      await contactDialog(page).locator("[data-open-privacy]").click();
      await expect(privacyDialog(page)).toBeVisible();
      await expect(privacyDialog(page).locator("h3").first()).toBeVisible();
      await privacyDialog(page).locator(".close").click({ trial: true });
      await page.keyboard.press("Escape");
      await expect(privacyDialog(page)).toBeHidden();
      await expect(contactDialog(page)).toBeVisible();
      await expect(contactDialog(page).locator("[data-open-privacy]")).toBeFocused();
      const state = await readInertState(page);
      expect(state.isBodyLocked).toBe(true);
      expect(state.inert.main).toEqual([true]);
   });

   test("closing the privacy window after the enquiry was sent underneath focuses the thanks message, then returns to the opener", async ({ page, context }) => {
      const gate = createGate();
      await connectForm(context, async (route, corsHeaders) => {
         await gate.promise;
         await respondSuccessTrue(route, corsHeaders);
      });
      await openContactDialog(page);
      await fillContactForm(page);
      await submitContactForm(page);
      await contactDialog(page).locator("[data-open-privacy]").click();
      await expect(privacyDialog(page).locator("h3").first()).toBeVisible();
      gate.release();
      await expect(contactDialog(page).locator("#contact-form")).toBeHidden();

      const focusedId = await page.evaluate(() => {
         document.querySelector("#privacy-dialog .close").click();
         return document.activeElement.id;
      });

      expect(focusedId).toBe("thanks");
      await expect(privacyDialog(page)).toBeHidden();
      await expect(contactDialog(page)).toBeHidden();
      await expect(opener(page)).toBeFocused();
   });

   test("goes to the contact page when the form cannot be loaded", async ({ page }) => {
      await page.route("**/contact.html", route => route.request().resourceType() === "document" ? route.continue() : route.abort());
      await page.goto("/index.html");
      await opener(page).click();
      await expect(page.locator("body")).toHaveAttribute("data-page", "contact");
   });

   for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
      test(`fits ${viewport.width}x${viewport.height}, reaches the send button and passes axe`, async ({ page }) => {
         await page.setViewportSize(viewport);
         await openContactDialog(page);
         const box = await contactDialog(page).boundingBox();
         expect(box.x).toBeGreaterThanOrEqual(0);
         expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
         expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
         await page.screenshot({ path: test.info().outputPath("dialog.png") });
         const send = contactDialog(page).locator("[type=submit]");
         await send.scrollIntoViewIfNeeded();
         await expect(send).toBeInViewport({ ratio: 0.99 });
         const results = await new AxeBuilder({ page }).include("#contact-dialog").analyze();
         expect(results.violations).toEqual([]);
      });
   }

   for (const width of [320, 390]) {
      test(`does not overflow sideways at ${width} wide in the largest text size`, async ({ page }) => {
         await page.setViewportSize({ width, height: 844 });
         await page.goto("/index.html");
         await setAccessibility(page, { textSteps: 4 });
         await openContactDialog(page);
         const overflow = await page.locator("#contact-dialog .statement-body").evaluate(body => body.scrollWidth - body.clientWidth);
         expect(overflow).toBeLessThanOrEqual(0);
         const send = contactDialog(page).locator("[type=submit]");
         await send.scrollIntoViewIfNeeded();
         await expect(send).toBeInViewport({ ratio: 0.99 });
      });
   }
});

test.describe("contact dialog in a browser without AbortSignal.timeout", () => {
   test("opens over the home page and sends the enquiry", async ({ page, context }) => {
      await removeAbortSignalTimeout(page);
      await connectForm(context, respondSuccessTrue);
      await openContactDialog(page);
      await expect(page).toHaveURL(/index\.html$/);
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(thanksMessage(page)).toBeVisible();
   });
});

test.describe("contact dialog with a slow contact page", () => {
   test("leaves a single window when the accessibility statement was opened meanwhile, and closing it frees the page", async ({ page }) => {
      const gate = createGate();
      await page.addInitScript(() => {
         AbortSignal.timeout = () => new AbortController().signal;
      });
      await page.route("**/contact.html", async route => {
         await gate.promise;
         await route.continue();
      });
      await page.goto("/index.html");
      await opener(page).click();
      await page.locator(".site-footer [data-open-statement]").click();
      await expect(page.locator("#statement")).toBeVisible();
      const answer = page.waitForResponse("**/contact.html");

      gate.release();
      await (await answer).finished();
      await waitForFramesToPass(page);

      const openWindows = page.locator(".statement:visible");
      await expect(openWindows).toHaveCount(1);
      await openWindows.locator(".close").click();
      await expect(openWindows).toHaveCount(0);
      const state = await readInertState(page);
      expect(state.isBodyLocked).toBe(false);
      expect(state.inert.main).toEqual([false]);
      expect(state.inert[".site-footer"]).toEqual([false]);
   });
});

test.describe("studio signature over the contact dialog", () => {
   const signature = page => page.locator("dialog.studio-signature");

   async function openSignatureOverContactDialog(page) {
      await page.evaluate(() => addEventListener("keydown", event => {
         if (event.code === "KeyY") window.wasContactDialogOpen = !document.querySelector(".contact-dialog").hidden;
      }, true));
      await page.keyboard.press("Control+Shift+Y");
      await expect(signature(page)).toBeVisible();
      expect(await page.evaluate(() => window.wasContactDialogOpen)).toBe(true);
   }

   test("leaves the page unlocked when the sent contact dialog closed itself underneath", async ({ page, context }) => {
      await connectForm(context, respondSuccessTrue);
      await openContactDialog(page);
      await fillContactForm(page);
      await submitContactForm(page);
      await expect(thanksMessage(page)).toBeVisible();
      await openSignatureOverContactDialog(page);
      await expect(contactDialog(page)).toBeHidden();

      await page.keyboard.press("Escape");

      await expect(signature(page)).toBeHidden();
      await expect(page.locator("body")).not.toHaveClass(/is-locked/);
   });

   test("keeps the page locked when the contact dialog is still open underneath", async ({ page }) => {
      await openContactDialog(page);
      await openSignatureOverContactDialog(page);

      await page.keyboard.press("Escape");

      await expect(signature(page)).toBeHidden();
      await expect(contactDialog(page)).toBeVisible();
      await expect(page.locator("body")).toHaveClass(/is-locked/);
   });
});
