import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, expect } from "../../support/fixtures.js";
import { emailDestinationConfig, siteRoot, stubEmailEndpointUrl } from "../../support/constants.js";
import { configureSite, respondSuccessTrue, stubEmailEndpoint } from "../../support/site-config.js";
import {
   approvedPrivacyPolicy,
   buildApprovedPrivacyBodyText,
   privacyCloseButtonName,
   privacyFailureText,
   privacyHeadings,
   privacyLoadingText,
   privacyNewTabLinkName
} from "../../support/spec-data.js";
import {
   describeFirstDifference,
   installPausedClock,
   normalizeQuotes,
   normalizeText,
   openAccessibilityPanel,
   openMenu,
   panelCloseButton,
   readRect,
   removeAbortSignalTimeout,
   selectors
} from "../../support/page-helpers.js";
import {
   expectFormValuesKept,
   fieldIds,
   fillContactForm,
   submitContactForm
} from "../../support/contact-form-helpers.js";
import {
   acceptCookies,
   cookieBanner,
   eventCount,
   eventsSince,
   prepareMeasuredSite,
   refuseCookies,
   settleEvents
} from "../../support/measurement-helpers.js";
import {
   createGate,
   gotoTriggerPage,
   installTimeoutThroughTimers,
   nonFormTriggers,
   openLoadedPrivacyDialog,
   openPrivacyDialog,
   privacyBody,
   privacyBoxSelector,
   privacyCloseButton,
   privacyDialog,
   privacyDialogSelector,
   privacyFetchRequests,
   privacyTriggers,
   readInertState,
   readRecordedClicks,
   recordAndNeutralizeClicks,
   routePrivacyFetch,
   waitForFramesToPass
} from "../../support/privacy-dialog-helpers.js";

const allTriggers = Object.values(privacyTriggers);

const closeMethods = [
   { name: "the close button", close: page => privacyCloseButton(page).click() },
   { name: "Escape", close: page => page.keyboard.press("Escape") },
   { name: "a click on the backdrop", close: page => page.mouse.click(10, 380) }
];

const failureModes = [
   { name: "a network failure", respond: route => route.abort("connectionfailed") },
   { name: "a 500 answer", respond: route => route.fulfill({ status: 500, contentType: "text/html", body: "<html><body>error</body></html>" }) },
   {
      name: "a 404 answer that still holds policy markup",
      respond: route => route.fulfill({ status: 404, contentType: "text/html", body: "<html><body><div class=\"prose\"><h2>x</h2><p>y</p></div></body></html>" })
   },
   {
      name: "a 200 answer without the policy text",
      respond: route => route.fulfill({ status: 200, contentType: "text/html", body: "<html><body><main><p>nothing here</p></main></body></html>" })
   }
];

const clickVariants = [
   { name: "Ctrl", options: { modifiers: ["Control"] } },
   { name: "Meta", options: { modifiers: ["Meta"] } },
   { name: "Shift", options: { modifiers: ["Shift"] } },
   { name: "Alt", options: { modifiers: ["Alt"] } },
   { name: "middle button", options: { button: "middle" } }
];

async function fillFormWithoutConsent(page) {
   return fillContactForm(page, {}, { shouldConsent: false });
}

test.describe("requirement 3 - opening from each trigger", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
   });

   for (const trigger of allTriggers) {
      test(`opens from ${trigger.label} and stays on the same address`, async ({ page }) => {
         await gotoTriggerPage(page, trigger);
         const addressBefore = page.url();

         await openLoadedPrivacyDialog(page, trigger);

         expect(page.url()).toBe(addressBefore);
      });

      test(`${trigger.label} carries the data-open-privacy marker`, async ({ page }) => {
         await gotoTriggerPage(page, trigger);

         await expect(trigger.locator(page)).toHaveAttribute("data-open-privacy", /.*/);
      });
   }

   for (const trigger of allTriggers.filter(candidate => !candidate.isMeasured)) {
      test(`shows the approved policy text when opened from ${trigger.label}`, async ({ page }) => {
         await gotoTriggerPage(page, trigger);

         await openLoadedPrivacyDialog(page, trigger);

         const shownText = normalizeText(await privacyBody(page).innerText());
         expect(describeFirstDifference(normalizeQuotes(shownText), normalizeQuotes(buildApprovedPrivacyBodyText()))).toBeNull();
      });
   }

   test("the form consent link also keeps a new-tab fallback", async ({ page }) => {
      await page.goto("/contact.html");

      const link = privacyTriggers.form.locator(page);

      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/);
      await expect(link).toHaveAttribute("href", /privacy(\.html)?$/);
   });

   test("opening from the consent link does not tick the consent box", async ({ page }) => {
      await page.goto("/contact.html");

      await openLoadedPrivacyDialog(page, privacyTriggers.form);
      await privacyCloseButton(page).click();

      await expect(page.locator(fieldIds.consent)).not.toBeChecked();
   });
});

test.describe("requirement 3 - what the window looks like", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
   });

   test("is a modal dialog named by its title", async ({ page }) => {
      await expect(page.getByRole("dialog", { name: "מדיניות פרטיות" })).toBeVisible();
      await expect(privacyDialog(page).locator("h2")).toHaveText("מדיניות פרטיות");
      const isModal = await page.evaluate(selector => {
         const element = document.querySelector(selector);
         const dialogElement = element.getAttribute("role") === "dialog" ? element : element.querySelector("[role='dialog']");
         return dialogElement.getAttribute("aria-modal");
      }, privacyDialogSelector);
      expect(isModal).toBe("true");
   });

   test("has a close button with its own accessible name", async ({ page }) => {
      await expect(privacyDialog(page).getByRole("button", { name: privacyCloseButtonName })).toBeVisible();
   });

   test("reuses the accessibility statement window classes", async ({ page }) => {
      const structure = await page.evaluate(selector => {
         const element = document.querySelector(selector);
         const wrapper = element.closest(".statement") || element.querySelector(".statement");
         return {
            hasWrapper: Boolean(wrapper),
            hasTzClass: Boolean(wrapper && wrapper.classList.contains("tz")),
            hasBox: Boolean(wrapper && wrapper.querySelector(".statement-box")),
            hasHead: Boolean(wrapper && wrapper.querySelector(".statement-head")),
            hasBody: Boolean(wrapper && wrapper.querySelector(".statement-body")),
            hasClose: Boolean(wrapper && wrapper.querySelector(".close"))
         };
      }, privacyDialogSelector);
      expect(structure).toEqual({ hasWrapper: true, hasTzClass: true, hasBox: true, hasHead: true, hasBody: true, hasClose: true });
   });

   test("shows the six policy headings as h3 and keeps h2 for the title only", async ({ page }) => {
      await expect(privacyBody(page).locator("h3")).toHaveText(privacyHeadings);
      await expect(privacyBody(page).locator("h2")).toHaveCount(0);
      await expect(privacyDialog(page).locator("h2")).toHaveCount(1);
   });

   test("shows the items as list items", async ({ page }) => {
      const itemCount = await privacyBody(page).locator("ul > li").count();

      expect(itemCount).toBe(approvedPrivacyPolicy.sections.reduce((total, section) => total + section.items.length, 0));
   });

   test("shows the bullets of the lists", async ({ page }) => {
      const listStyle = await privacyBody(page).locator("ul").first().evaluate(list => ({
         type: getComputedStyle(list).listStyleType,
         padding: parseFloat(getComputedStyle(list).paddingInlineStart)
      }));

      expect(listStyle.type).not.toBe("none");
      expect(listStyle.padding).toBeGreaterThan(0);
   });

   test("opens below the header and leaves the header on top", async ({ page }) => {
      const headerRect = await readRect(page.locator(selectors.header).first());
      const box = await readRect(page.locator(privacyBoxSelector));
      const isHeaderOnTop = await page.evaluate(() => {
         const header = document.querySelector("header");
         const rect = header.getBoundingClientRect();
         return header.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      });

      expect(isHeaderOnTop).toBe(true);
      expect(box.top).toBeGreaterThanOrEqual(headerRect.bottom - 1);
   });

   test("locks page scrolling while open and unlocks it after closing", async ({ page }) => {
      expect(await page.evaluate(() => document.body.classList.contains("is-locked"))).toBe(true);

      await privacyCloseButton(page).click();

      expect(await page.evaluate(() => document.body.classList.contains("is-locked"))).toBe(false);
   });

   test("makes the page content inert but leaves the header usable", async ({ page }) => {
      const state = await readInertState(page);

      expect(state.inert.main).toEqual([true]);
      expect(state.inert[".site-footer"]).toEqual([true]);
      expect(state.inert[".site-header"]).toEqual([false]);
   });

   test("moves focus into the window", async ({ page }) => {
      const isFocusInside = await page.evaluate(selector => Boolean(document.activeElement && document.activeElement.closest(selector)), privacyDialogSelector);

      expect(isFocusInside).toBe(true);
   });

   test("never lets focus reach the page content behind the window", async ({ page }) => {
      const isConfined = () => page.evaluate(() => {
         const active = document.activeElement;
         const isNowhere = !active || active === document.body || active === document.documentElement;
         return isNowhere || Boolean(active.closest("#privacy-dialog, header"));
      });

      for (let press = 0; press < 12; press += 1) {
         await page.keyboard.press("Tab");
         expect(await isConfined(), `forward press ${press + 1}`).toBe(true);
      }
      for (let press = 0; press < 12; press += 1) {
         await page.keyboard.press("Shift+Tab");
         expect(await isConfined(), `backward press ${press + 1}`).toBe(true);
      }
   });
});

test.describe("requirement 3 - size and scrolling", () => {
   test("fills most of the screen below the header at 390x844", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/index.html");

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      const headerRect = await readRect(page.locator(selectors.header).first());
      const box = await readRect(page.locator(privacyBoxSelector));
      expect(box.width).toBeGreaterThanOrEqual(390 * 0.85);
      expect(box.height).toBeGreaterThanOrEqual((844 - headerRect.bottom) * 0.8);
   });

   test("scrolls only its text while the page and the title stay put", async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 500 });
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      const titleBefore = await readRect(privacyDialog(page).locator("h2"));
      const box = await readRect(page.locator(privacyBoxSelector));
      await page.mouse.move(box.left + box.width / 2, box.top + box.height / 2 + 40);
      const pageScrollBefore = await page.evaluate(() => window.scrollY);

      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(300);

      const titleAfter = await readRect(privacyDialog(page).locator("h2"));
      expect(await privacyBody(page).evaluate(body => body.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBefore);
      expect(titleAfter.top).toBeCloseTo(titleBefore.top, 0);
   });
});

test.describe("requirement 3 - loading state", () => {
   test("shows the loading text until the policy arrives", async ({ page }) => {
      const gate = createGate();
      await routePrivacyFetch(page, async route => {
         await gate.promise;
         await route.continue();
      });
      await page.goto("/index.html");

      await openPrivacyDialog(page, privacyTriggers.pageEnd);

      await expect(privacyDialog(page)).toContainText(privacyLoadingText);
      await expect(privacyBody(page).locator("h3")).toHaveCount(0);
      gate.release();
      await expect(privacyBody(page).locator("h3")).toHaveCount(privacyHeadings.length);
      await expect(privacyDialog(page)).not.toContainText(privacyLoadingText);
   });
});

test.describe("requirement 3 - closing", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
   });

   for (const trigger of allTriggers) {
      for (const method of closeMethods) {
         test(`closes with ${method.name} and returns focus to ${trigger.label}`, async ({ page }) => {
            await gotoTriggerPage(page, trigger);
            await openLoadedPrivacyDialog(page, trigger);

            await method.close(page);

            await expect(privacyDialog(page)).toBeHidden();
            await expect(trigger.locator(page)).toBeFocused();
            const state = await readInertState(page);
            expect(state.isBodyLocked).toBe(false);
            expect(state.inert.main).toEqual([false]);
            expect(state.inert[".site-footer"]).toEqual([false]);
         });
      }
   }

   for (const method of closeMethods) {
      test(`closing with ${method.name} leaves the typed form text untouched`, async ({ page }) => {
         await page.goto("/contact.html");
         const values = await fillContactForm(page);
         await openLoadedPrivacyDialog(page, privacyTriggers.form);

         await method.close(page);

         await expect(privacyDialog(page)).toBeHidden();
         await expectFormValuesKept(page, values);
      });
   }

   test("the typed form text is also untouched while the window is open", async ({ page }) => {
      await page.goto("/contact.html");
      const values = await fillFormWithoutConsent(page);

      await openLoadedPrivacyDialog(page, privacyTriggers.form);

      await expect(page.locator(fieldIds.name)).toHaveValue(values.name);
      await expect(page.locator(fieldIds.message)).toHaveValue(values.message);
   });

   test("does not close when the text inside the window is clicked", async ({ page }) => {
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      const box = await readRect(page.locator(privacyBoxSelector));

      await page.mouse.click(box.left + box.width / 2, box.top + box.height / 2);

      await expect(privacyDialog(page)).toBeVisible();
   });

   test("can be opened again after it was closed", async ({ page }) => {
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      await privacyCloseButton(page).click();

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      await expect(privacyBody(page).locator("h3")).toHaveCount(privacyHeadings.length);
   });
});

test.describe("requirement 3 - the enquiry is sent while the window is open", () => {
   test("closing the window after the send succeeded puts focus on the page-end privacy link", async ({ page }) => {
      const gate = createGate();
      await configureSite(page.context(), { contactForm: emailDestinationConfig });
      const received = await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, async (route, corsHeaders) => {
         await gate.promise;
         await respondSuccessTrue(route, corsHeaders);
      });
      await page.goto("/contact.html");
      await fillContactForm(page);
      await submitContactForm(page);
      await expect.poll(() => received.length).toBe(1);
      await openLoadedPrivacyDialog(page, privacyTriggers.form);
      gate.release();
      await expect(page.locator(selectors.thanks)).toBeVisible();

      await privacyCloseButton(page).click();

      await expect(privacyDialog(page)).toBeHidden();
      await expect(privacyTriggers.pageEnd.locator(page)).toBeFocused();
   });
});

test.describe("requirement 3 - links that stay normal links", () => {
   for (const trigger of allTriggers) {
      for (const variant of clickVariants) {
         test(`a ${variant.name} click on ${trigger.label} is not intercepted`, async ({ page, network }) => {
            await gotoTriggerPage(page, trigger);
            await recordAndNeutralizeClicks(page);

            await trigger.locator(page).click(variant.options);

            const recorded = await readRecordedClicks(page);
            expect(recorded).toHaveLength(1);
            expect(recorded[0].isDefaultPrevented).toBe(false);
            await expect(privacyDialog(page)).toBeHidden();
            expect(privacyFetchRequests(network)).toEqual([]);
         });
      }
   }

   test("a plain left click on the page-end link is intercepted", async ({ page }) => {
      await page.goto("/index.html");
      await recordAndNeutralizeClicks(page);

      await privacyTriggers.pageEnd.locator(page).click();

      const recorded = await readRecordedClicks(page);
      expect(recorded).toHaveLength(1);
      expect(recorded[0].isDefaultPrevented).toBe(true);
   });
});

test.describe("requirement 3 - the policy is loaded once", () => {
   test("a second open sends no second request", async ({ page, network }) => {
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      expect(privacyFetchRequests(network)).toHaveLength(1);
      await privacyCloseButton(page).click();

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      expect(privacyFetchRequests(network)).toHaveLength(1);
   });

   test("opening from the form link and then the page-end link sends one request", async ({ page, network }) => {
      await page.goto("/contact.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.form);
      await privacyCloseButton(page).click();

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      expect(privacyFetchRequests(network)).toHaveLength(1);
   });

   test("sends no request before the first open", async ({ page, network }) => {
      await page.goto("/index.html");
      await page.waitForLoadState("networkidle");

      expect(privacyFetchRequests(network)).toEqual([]);
   });
});

test.describe("requirement 3 - failure to load", () => {
   for (const mode of failureModes) {
      test(`from the form link ${mode.name} keeps the window open with the message, a new-tab link and the typed text`, async ({ page, network }) => {
         await routePrivacyFetch(page, mode.respond);
         await page.goto("/contact.html");
         const values = await fillContactForm(page);
         const addressBefore = page.url();

         await openPrivacyDialog(page, privacyTriggers.form);

         await expect(privacyDialog(page)).toContainText(privacyFailureText);
         const newTabLink = privacyDialog(page).getByRole("link", { name: privacyNewTabLinkName });
         await expect(newTabLink).toBeVisible();
         await expect(newTabLink).toHaveAttribute("target", "_blank");
         await expect(newTabLink).toHaveAttribute("rel", /noopener/);
         await expect(newTabLink).toHaveAttribute("href", /privacy\.html$/);
         expect(page.url()).toBe(addressBefore);
         await expectFormValuesKept(page, values);
         expect(privacyFetchRequests(network)).toHaveLength(1);
      });

      for (const trigger of nonFormTriggers) {
         test(`from ${trigger.label} ${mode.name} goes to the privacy page in the same tab`, async ({ page }) => {
            await routePrivacyFetch(page, mode.respond);
            await gotoTriggerPage(page, trigger);

            await trigger.locator(page).click();

            await expect(page).toHaveURL(/\/privacy\.html$/);
            await expect(page.getByRole("heading", { level: 1, name: "מדיניות פרטיות" })).toBeVisible();
         });
      }
   }

   test("the failure state can still be closed with the close button", async ({ page }) => {
      await routePrivacyFetch(page, route => route.abort("connectionfailed"));
      await page.goto("/contact.html");
      await openPrivacyDialog(page, privacyTriggers.form);
      await expect(privacyDialog(page)).toContainText(privacyFailureText);

      await privacyCloseButton(page).click();

      await expect(privacyDialog(page)).toBeHidden();
      await expect(privacyTriggers.form.locator(page)).toBeFocused();
   });

   test("a failed load is not cached and the next open retries", async ({ page, network }) => {
      const state = { shouldFail: true };
      await routePrivacyFetch(page, route => (state.shouldFail ? route.abort("connectionfailed") : route.continue()));
      await page.goto("/contact.html");
      await openPrivacyDialog(page, privacyTriggers.form);
      await expect(privacyDialog(page)).toContainText(privacyFailureText);
      await privacyCloseButton(page).click();
      state.shouldFail = false;

      await privacyTriggers.form.locator(page).click();

      await expect(privacyBody(page).locator("h3")).toHaveCount(privacyHeadings.length);
      await expect(privacyDialog(page)).not.toContainText(privacyFailureText);
      expect(privacyFetchRequests(network)).toHaveLength(2);
   });
});

test.describe("requirement 3 - timeout counts as a failure", () => {
   test.beforeEach(async ({ page }) => {
      await installTimeoutThroughTimers(page);
      await installPausedClock(page);
      await routePrivacyFetch(page, () => new Promise(() => undefined));
   });

   test("from the form link the window shows the message only after ten seconds", async ({ page }) => {
      await page.goto("/contact.html");
      const values = await fillContactForm(page);
      await openPrivacyDialog(page, privacyTriggers.form);
      await expect(privacyDialog(page)).toContainText(privacyLoadingText);

      await page.clock.runFor(9000);

      await expect(privacyDialog(page)).toContainText(privacyLoadingText);
      await expect(privacyDialog(page)).not.toContainText(privacyFailureText);
      await page.clock.runFor(1500);
      await expect(privacyDialog(page)).toContainText(privacyFailureText);
      await expect(privacyDialog(page).getByRole("link", { name: privacyNewTabLinkName })).toBeVisible();
      await expectFormValuesKept(page, values);
   });

   test("from the page-end link the visitor goes to the privacy page after ten seconds", async ({ page }) => {
      await page.goto("/index.html");
      await openPrivacyDialog(page, privacyTriggers.pageEnd);
      await page.clock.runFor(9000);
      expect(new URL(page.url()).pathname).toBe("/index.html");

      await page.clock.runFor(1500);

      await expect(page).toHaveURL(/\/privacy\.html$/);
   });
});

test.describe("requirement 3 - closing while the policy is still loading", () => {
   async function openWhileHeld(page, trigger, answerAfterGate) {
      const gate = createGate();
      await routePrivacyFetch(page, async route => {
         await gate.promise;
         await answerAfterGate(route);
      });
      await gotoTriggerPage(page, trigger);
      await openPrivacyDialog(page, trigger);
      await expect(privacyDialog(page)).toContainText(privacyLoadingText);
      return gate;
   }

   for (const trigger of allTriggers) {
      test(`a failure after the visitor closed the window opened from ${trigger.label} does nothing`, async ({ page }) => {
         const gate = await openWhileHeld(page, trigger, route => route.abort("connectionfailed"));
         const addressBefore = page.url();
         await page.keyboard.press("Escape");
         await expect(privacyDialog(page)).toBeHidden();

         gate.release();
         await page.waitForEvent("requestfailed", request => request.url().endsWith("privacy.html"));
         await waitForFramesToPass(page);

         expect(page.url()).toBe(addressBefore);
         await expect(privacyDialog(page)).toBeHidden();
      });

      test(`a success after the visitor closed the window opened from ${trigger.label} does not reopen it`, async ({ page }) => {
         const gate = await openWhileHeld(page, trigger, route => route.continue());
         await privacyCloseButton(page).click();
         await expect(privacyDialog(page)).toBeHidden();

         gate.release();
         await page.waitForResponse(response => response.url().endsWith("privacy.html") && response.request().resourceType() !== "document");
         await waitForFramesToPass(page);

         await expect(privacyDialog(page)).toBeHidden();
         expect(await page.evaluate(() => document.body.classList.contains("is-locked"))).toBe(false);
      });
   }
});

test.describe("requirement 3 - an earlier open that fails late", () => {
   test("a first request from the form link that fails after a second open succeeded leaves the policy shown and the page where it is", async ({ page }) => {
      const firstRequestGate = createGate();
      const state = { requestCount: 0 };
      await routePrivacyFetch(page, async route => {
         state.requestCount += 1;
         if (state.requestCount > 1) return route.continue();
         await firstRequestGate.promise;
         return route.abort("connectionfailed");
      });
      await page.goto("/contact.html");
      await openPrivacyDialog(page, privacyTriggers.form);
      await expect(privacyDialog(page)).toContainText(privacyLoadingText);
      await privacyCloseButton(page).click();
      await expect(privacyDialog(page)).toBeHidden();
      await openPrivacyDialog(page, privacyTriggers.pageEnd);
      await expect(privacyBody(page).locator("h3")).toHaveCount(privacyHeadings.length);
      const addressBefore = page.url();
      const firstRequestFailed = page.waitForEvent("requestfailed", request => request.url().endsWith("privacy.html"));

      firstRequestGate.release();
      await firstRequestFailed;
      await waitForFramesToPass(page);

      expect(page.url()).toBe(addressBefore);
      await expect(privacyDialog(page)).toBeVisible();
      await expect(privacyBody(page).locator("h3")).toHaveCount(privacyHeadings.length);
      await expect(privacyDialog(page)).not.toContainText(privacyFailureText);
      expect(state.requestCount).toBe(2);
   });
});

test.describe("requirement 3 - the privacy page itself and other starting points", () => {
   test("on privacy.html the page-end link does not open a window and sends no request", async ({ page, network }) => {
      await page.goto("/privacy.html");

      await page.locator(".site-footer .privacy-link").click();
      await page.waitForLoadState("load");

      await expect(privacyDialog(page)).toBeHidden();
      expect(privacyFetchRequests(network)).toEqual([]);
      expect(await page.evaluate(() => document.body.classList.contains("is-locked"))).toBe(false);
   });

   test("on privacy.html the page text keeps its own h2 headings", async ({ page }) => {
      await page.goto("/privacy.html");

      await expect(page.locator("main .prose h2")).toHaveText(privacyHeadings);
      await expect(page.locator("main .prose h3")).toHaveCount(0);
   });

   test("works from 404.html at a deep address and stays on that address", async ({ page, network }) => {
      const response = await page.goto("/a/b/c");
      expect(response.status()).toBe(404);

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      expect(new URL(page.url()).pathname).toBe("/a/b/c");
      const requests = privacyFetchRequests(network);
      expect(requests).toHaveLength(1);
      expect(new URL(requests[0].url).pathname).toBe("/privacy.html");
   });

   test("from file addresses the page-end link is a normal link", async ({ page }) => {
      await page.goto(pathToFileURL(path.join(siteRoot, "index.html")).href);

      await privacyTriggers.pageEnd.locator(page).click();

      await expect(page).toHaveURL(/privacy\.html$/);
      await expect(privacyDialog(page)).toBeHidden();
   });

   test("from file addresses the form link opens the privacy page in a new tab and leaves the form alone", async ({ page, context }) => {
      await page.goto(pathToFileURL(path.join(siteRoot, "contact.html")).href);
      const values = await fillContactForm(page);
      const popupPromise = context.waitForEvent("page");

      await privacyTriggers.form.locator(page).click();

      const popup = await popupPromise;
      await popup.waitForLoadState("load");
      expect(popup.url()).toMatch(/privacy\.html$/);
      await expect(privacyDialog(page)).toBeHidden();
      await expectFormValuesKept(page, values);
   });
});

test.describe("requirement 3 - the menu while the window is open", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
   });

   test("the accessibility button closes the window, opens the panel and leaves the page inert like the normal path", async ({ page }) => {
      await page.goto("/index.html");
      await openAccessibilityPanel(page);
      const normalState = await readInertState(page);
      expect(normalState.inert.main).toEqual([true]);
      await page.reload();
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      await openAccessibilityPanel(page);

      await expect(privacyDialog(page)).toBeHidden();
      expect(await readInertState(page)).toEqual(normalState);
   });

   test("after the panel from that path is closed the page is usable again", async ({ page }) => {
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      await openAccessibilityPanel(page);

      await panelCloseButton(page).click();

      await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();
      const state = await readInertState(page);
      expect(state.inert.main).toEqual([false]);
      expect(state.inert[".site-footer"]).toEqual([false]);
      expect(state.isBodyLocked).toBe(false);
   });

   test("Escape with the menu open over the window closes only the menu", async ({ page }) => {
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      await openMenu(page);

      await page.keyboard.press("Escape");

      await expect(page.locator(selectors.menu)).toBeHidden();
      await expect(privacyDialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(privacyDialog(page)).toBeHidden();
   });
});

test.describe("requirement 3 - cookie settings inside the window", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
   });

   test("is hidden when no measurement id is configured", async ({ page }) => {
      await page.goto("/index.html");

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      await expect(privacyDialog(page).locator("[data-measurement-toggle]")).toBeHidden();
   });

   test("is visible when a measurement id is configured", async ({ page }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await refuseCookies(page);

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      await expect(privacyDialog(page).locator("[data-measurement-toggle]")).toBeVisible();
   });
});

test.describe("requirement 3 - contact links and measurement inside the window", () => {
   test("the phone and email links carry the privacy_page tracking attributes", async ({ page }) => {
      await page.goto("/index.html");

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      const phoneLink = privacyDialog(page).locator('a[href^="tel:"]');
      const emailLink = privacyDialog(page).locator('a[href^="mailto:"]');
      await expect(phoneLink).toHaveCount(1);
      await expect(emailLink).toHaveCount(1);
      await expect(phoneLink).toHaveAttribute("data-track-event", "phone_click");
      await expect(phoneLink).toHaveAttribute("data-track-location", "privacy_page");
      await expect(emailLink).toHaveAttribute("data-track-event", "email_click");
      await expect(emailLink).toHaveAttribute("data-track-location", "privacy_page");
   });

   test("clicking the phone link records phone_click with the privacy_page location", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await acceptCookies(page, network);
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      const mark = await eventCount(page);

      await privacyDialog(page).locator('a[href^="tel:"]').click();
      await settleEvents(page);

      const events = await eventsSince(page, mark, "phone_click");
      expect(events).toHaveLength(1);
      expect(events[0].params.click_location).toBe("privacy_page");
   });

   test("clicking the email link records email_click with the privacy_page location", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await acceptCookies(page, network);
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      const mark = await eventCount(page);

      await privacyDialog(page).locator('a[href^="mailto:"]').click();
      await settleEvents(page);

      const events = await eventsSince(page, mark, "email_click");
      expect(events).toHaveLength(1);
      expect(events[0].params.click_location).toBe("privacy_page");
   });

   test("opening and closing the window sends no analytics event", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await acceptCookies(page, network);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleEvents(page);
      const mark = await eventCount(page);

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      await privacyCloseButton(page).click();
      await settleEvents(page);

      expect(await eventsSince(page, mark)).toEqual([]);
   });
});

test.describe("requirement 3 - a browser without AbortSignal.timeout", () => {
   test("shows the policy in the window and stays on the same address", async ({ page }) => {
      await removeAbortSignalTimeout(page);
      await page.goto("/index.html");

      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);

      await expect(page).toHaveURL(/index\.html$/);
   });
});
