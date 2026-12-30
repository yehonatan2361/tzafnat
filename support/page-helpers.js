import { expect } from "@playwright/test";
import { serverOrigin } from "./constants.js";

export const selectors = {
   header: "header",
   menuToggle: ".menu-toggle",
   menu: "#site-menu",
   contactBar: ".contact-bar",
   accessibilityTab: ".a11y-button",
   accessibilityPanel: "#a11y-panel",
   statement: "#statement",
   openStatementButton: "#open-statement",
   resetButton: ".reset",
   serviceCard: ".service-card",
   testimonialTrack: ".testimonial-track",
   skipLink: "a.skip-link",
   cookieBanner: "section.cookie-banner",
   cookieAccept: ".cookie-accept",
   measurementToggle: "[data-measurement-toggle]",
   formStatus: "#form-status",
   thanks: "#thanks",
   form: "#contact-form"
};

export const closeButtonName = /סגירה|סגירת|סגור/;

export function panelCloseButton(page) {
   return page.locator(selectors.accessibilityPanel).getByRole("button", { name: closeButtonName });
}

export function statementCloseButton(page) {
   return page.locator(selectors.statement).getByRole("button", { name: closeButtonName });
}

export async function readRect(locator) {
   return locator.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
   });
}

export function rectsOverlap(first, second) {
   return first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top;
}

export async function openMenu(page) {
   await page.locator(selectors.menuToggle).click();
   await expect(page.locator(selectors.menu)).toBeVisible();
}

export async function openAccessibilityPanel(page) {
   await page.locator(selectors.accessibilityTab).click();
   await expect(page.locator(selectors.accessibilityPanel)).toBeVisible();
}

export async function closeAccessibilityPanel(page) {
   await panelCloseButton(page).click();
   await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();
}

export async function openStatement(page) {
   await openAccessibilityPanel(page);
   await page.locator(selectors.openStatementButton).click();
   await expect(page.locator(selectors.statement)).toBeVisible();
}

export async function setAccessibility(page, { textSteps = 0, options = [] } = {}) {
   await openAccessibilityPanel(page);
   const enlargeButton = page.locator('#a11y-panel [data-step="1"]');
   for (let step = 0; step < textSteps; step += 1) {
      if (await enlargeButton.isEnabled()) await enlargeButton.click();
   }
   for (const option of options) {
      const button = page.locator(`#a11y-panel [data-option="${option}"]`);
      if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
   }
   await closeAccessibilityPanel(page);
}

export const allAccessibilityOptions = ["contrast", "gray", "links", "font", "motion", "focus", "cursor"];

export async function gotoAndSettle(page, route) {
   const response = await page.goto(route, { waitUntil: "load" });
   await page.evaluate(() => document.fonts.ready);
   return response;
}

export async function setViewport(page, width, height) {
   await page.setViewportSize({ width, height });
}

export async function blockExternalProtocolNavigation(context) {
   await context.addInitScript(() => {
      document.addEventListener("click", event => {
         const link = event.target instanceof Element ? event.target.closest("a[href^='tel:'], a[href^='mailto:']") : null;
         if (link) event.preventDefault();
      }, true);
   });
}

export function trackProblems(page) {
   const problems = { consoleErrors: [], pageErrors: [], failedLocalRequests: [], badLocalResponses: [] };
   const isLocalUrl = url => url.startsWith("file:") || url.startsWith(serverOrigin);
   page.on("console", message => {
      if (message.type() === "error") problems.consoleErrors.push(`${message.text()} @ ${message.location().url}`);
   });
   page.on("pageerror", error => problems.pageErrors.push(error.message));
   page.on("requestfailed", request => {
      if (isLocalUrl(request.url())) problems.failedLocalRequests.push(`${request.url()} ${request.failure()?.errorText}`);
   });
   page.on("response", response => {
      const request = response.request();
      const isDocumentNavigation = request.isNavigationRequest() && request.frame() === page.mainFrame();
      if (isLocalUrl(response.url()) && response.status() >= 400 && !isDocumentNavigation) {
         problems.badLocalResponses.push(`${response.status()} ${response.url()}`);
      }
   });
   return problems;
}

export function normalizeText(text) {
   return text.replace(/\s+/g, " ").trim();
}

export function normalizeQuotes(text) {
   return text.replace(/[\u05F4\u201C\u201D"]/g, "\"").replace(/[\u05F3\u2018\u2019']/g, "'");
}

export function tokenize(text) {
   const normalized = normalizeText(text);
   return normalized ? normalized.split(" ") : [];
}

export function describeFirstDifference(actualText, expectedText) {
   const actualTokens = tokenize(actualText);
   const expectedTokens = tokenize(expectedText);
   const length = Math.max(actualTokens.length, expectedTokens.length);
   for (let index = 0; index < length; index += 1) {
      if (actualTokens[index] !== expectedTokens[index]) {
         return {
            wordIndex: index,
            actualContext: actualTokens.slice(Math.max(0, index - 4), index + 6).join(" "),
            expectedContext: expectedTokens.slice(Math.max(0, index - 4), index + 6).join(" "),
            actualWordCount: actualTokens.length,
            expectedWordCount: expectedTokens.length
         };
      }
   }
   return null;
}

export async function restoreFromBackForwardCache(page) {
   await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
}

export async function removeAbortSignalTimeout(page) {
   await page.addInitScript(() => {
      delete AbortSignal.timeout;
   });
}

export async function waitForSidewaysScrollToRest(locator) {
   await locator.evaluate(element => new Promise(resolve => {
      let lastPosition = element.scrollLeft;
      let quietFrames = 0;
      const check = () => {
         quietFrames = element.scrollLeft === lastPosition ? quietFrames + 1 : 0;
         lastPosition = element.scrollLeft;
         if (quietFrames >= 12) resolve();
         else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
   }));
}

export async function installPausedClock(page) {
   const startTime = new Date("2026-01-01T08:00:00");
   await page.clock.install({ time: startTime });
   await page.clock.pauseAt(new Date(startTime.getTime() + 1000));
}
