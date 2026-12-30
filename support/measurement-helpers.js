import { expect } from "@playwright/test";
import { testGoogleAnalyticsId } from "./constants.js";
import { clearDataLayerLog, installDataLayerRecorder, readDataLayerEntries, readEvents } from "./data-layer.js";
import { configureSite } from "./site-config.js";
import { blockExternalProtocolNavigation, selectors } from "./page-helpers.js";

export async function prepareMeasuredSite(page, { googleAnalyticsId = testGoogleAnalyticsId, contactForm = {} } = {}) {
   await configureSite(page.context(), { googleAnalyticsId, contactForm });
   await installDataLayerRecorder(page.context());
   await blockExternalProtocolNavigation(page.context());
}

export const cookieBanner = page => page.locator(selectors.cookieBanner);

export async function acceptCookies(page, network) {
   await expect(cookieBanner(page)).toBeVisible();
   await page.locator(`${selectors.cookieBanner} ${selectors.cookieAccept}`).click();
   await expect(cookieBanner(page)).toBeHidden();
   await expect.poll(() => network.tagManagerScriptRequests().length).toBe(1);
   await expect.poll(async () => (await readEvents(page)).filter(event => event.name === "page_view").length).toBeGreaterThan(0);
}

export async function refuseCookies(page) {
   await page.evaluate(() => localStorage.setItem("tzafnat-cookie-consent", "denied"));
   await page.reload();
   await expect(cookieBanner(page)).toBeHidden();
}

export async function eventCount(page) {
   return (await readEvents(page)).length;
}

export async function eventsSince(page, mark, eventName) {
   const events = (await readEvents(page)).slice(mark);
   return eventName ? events.filter(event => event.name === eventName) : events;
}

export async function settleEvents(page) {
   await page.waitForTimeout(700);
}

export async function latestPageName(page) {
   const pageViews = (await readEvents(page)).filter(event => event.name === "page_view");
   return pageViews.at(-1)?.params.page_name;
}

export function normalizeWhitespace(text) {
   return text.replace(/\s+/g, " ").trim();
}

export { clearDataLayerLog, readDataLayerEntries, readEvents };
