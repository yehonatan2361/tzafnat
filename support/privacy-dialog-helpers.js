import { expect } from "@playwright/test";
import { selectors } from "./page-helpers.js";
import { prepareMeasuredSite } from "./measurement-helpers.js";
import { privacyCloseButtonName, privacyHeadings } from "./spec-data.js";

export const privacyDialogSelector = "#privacy-dialog";
export const privacyBodySelector = "#privacy-dialog .statement-body";
export const privacyBoxSelector = "#privacy-dialog.statement-box, #privacy-dialog .statement-box";
export const privacyPagePathname = "/privacy.html";

export const privacyTriggers = {
   form: {
      label: "the consent link in the contact form",
      route: "/contact.html",
      isMeasured: false,
      locator: page => page.locator('label[for="consent"] a')
   },
   pageEnd: {
      label: "the privacy link at the end of the page",
      route: "/index.html",
      isMeasured: false,
      locator: page => page.locator(".site-footer .privacy-link")
   },
   cookieBanner: {
      label: "the privacy link in the cookie banner",
      route: "/index.html",
      isMeasured: true,
      locator: page => page.locator(`${selectors.cookieBanner} .cookie-privacy-link`)
   }
};

export const nonFormTriggers = [privacyTriggers.pageEnd, privacyTriggers.cookieBanner];

export const privacyDialog = page => page.locator(privacyDialogSelector);
export const privacyBody = page => page.locator(privacyBodySelector);
export const privacyCloseButton = page => privacyDialog(page).getByRole("button", { name: privacyCloseButtonName });

export async function gotoTriggerPage(page, trigger) {
   if (trigger.isMeasured) await prepareMeasuredSite(page);
   await page.goto(trigger.route);
   await page.evaluate(() => document.fonts.ready);
}

export async function openPrivacyDialog(page, trigger) {
   await trigger.locator(page).click();
   await expect(privacyDialog(page)).toBeVisible();
}

export async function openLoadedPrivacyDialog(page, trigger) {
   await openPrivacyDialog(page, trigger);
   await expect(privacyBody(page).locator("h3")).toHaveCount(privacyHeadings.length);
}

export function privacyFetchRequests(network) {
   return network.requests.filter(request => new URL(request.url).pathname === privacyPagePathname && request.resourceType !== "document");
}

export async function routePrivacyFetch(page, handleFetch) {
   await page.route(`**${privacyPagePathname}`, route => {
      if (route.request().resourceType() === "document") return route.continue();
      return handleFetch(route);
   });
}

export function createGate() {
   let release = () => undefined;
   const promise = new Promise(resolve => { release = resolve; });
   return { promise, release };
}

export async function waitForFramesToPass(page) {
   await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 250)))));
}

export async function readInertState(page) {
   return page.evaluate(() => {
      const inertSelectors = [".skip-link", ".site-header", "main", ".site-footer", ".a11y-button", ".cookie-banner"];
      return {
         inert: Object.fromEntries(inertSelectors.map(selector => [selector, [...document.querySelectorAll(selector)].map(element => element.inert)])),
         isBodyLocked: document.body.classList.contains("is-locked")
      };
   });
}

export async function installTimeoutThroughTimers(page) {
   await page.addInitScript(() => {
      AbortSignal.timeout = milliseconds => {
         const controller = new AbortController();
         setTimeout(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), milliseconds);
         return controller.signal;
      };
   });
}

export async function recordAndNeutralizeClicks(page) {
   await page.evaluate(() => {
      window.__recordedClicks = [];
      for (const eventName of ["click", "auxclick"]) {
         window.addEventListener(eventName, event => {
            window.__recordedClicks.push({ eventName, isDefaultPrevented: event.defaultPrevented });
            event.preventDefault();
         });
      }
   });
}

export async function readRecordedClicks(page) {
   return page.evaluate(() => window.__recordedClicks);
}
